// Local only. Drive the unmodified renderer through the first two Bayside
// bends, or supply --full to record the entire race through the finish gate.
// Supply steering from the same controller as the full simulation test.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {raceDriver} from './driver.mjs'
const require=createRequire(import.meta.url)
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser=await chromium.launch({
  headless:true,
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})
})

try {
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1})
  page.setDefaultTimeout(96000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))})
  // Only replace the input device in the local browser's copy. No test hooks
  // are exposed by the shipped game.
  const url='http://127.0.0.1:4173/'
  await page.route(url+'src/ui.js',async route=>{
    const response=await route.fetch(), original=await response.text()
    const prefix='function getInput(){'
    const controls='if(game?.drive?.race.phase==="racing"){window.stats=game.drive;return raceDriver(game.drive)}'
    await route.fulfill({response,body:raceDriver.toString()+'\n'+original.replace(prefix,prefix+controls)})
  })
  await page.goto(url+'?diagnostics=1')
  await page.locator('[data-mode=race]').click()
  await page.locator('#choose-route').click()
  await page.getByRole('button',{name:/Atlanta Downtown Loop/}).click()
  await page.locator('#launch').click()
  await page.waitForFunction(()=>window.stats?.race.time>1.35)
  const full=process.argv.includes('--full')
  const result=await page.evaluate(async wholeRace=>{
    const intervals=[],scales=new Set(),gates=new Set(),hitches=[]
    let last,start,topSpeed=0
    await new Promise(resolve=>{
      function tick(t){
        if(start===undefined)start=t
        if(last!==undefined)intervals.push(t-last)
        const {race,player}=window.stats
        if(t-last>33 && hitches.length<10)hitches.push([Math.round(t-last),Math.round(player.x),Math.round(player.z)])
        gates.add(race.checkpoint)
        last=t
        scales.add(document.getElementById('diagnostic').textContent.split(' · ')[2])
        topSpeed=Math.max(topSpeed,player.kmh)
        if(wholeRace ? race.phase==='finished'||t-start>300000 : t-start>45000)resolve()
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    intervals.sort((a,b)=>a-b)
    const at=q=>intervals[Math.floor(intervals.length*q)]
    return {finished:window.stats.race.phase==='finished',durationMs:last-start,frames:intervals.length,fps:intervals.length*1000/(last-start),
      p95Ms:at(.95),p99Ms:at(.99),slowestMs:intervals.at(-1),
      over33ms:intervals.filter(s=>s>33).length,hitches,topSpeed,scales:[...scales],gatesPassed:window.stats.race.phase==='finished'?gates.size:gates.size-1}
  },full)
  console.log(full?'Full Bayside drive':'45-second Bayside drive',result)
  if(full)assert.equal(result.finished,true,'The test driver must cross the finish line')
  assert.deepEqual(errors,[])
  assert.ok(result.gatesPassed>=9,'The test driver must reach the canal')
} finally {
  await browser.close()
}

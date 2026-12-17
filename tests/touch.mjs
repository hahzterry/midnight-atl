// Emulate coarse input and disable WebGPU in the test page to exercise fallback.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
const require = createRequire(import.meta.url)
const {chromium, devices} = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({
  headless: true,
  ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {}),
})

try {
  const context = await browser.newContext({...devices['Pixel 7'],
    viewport:{width:393, height:852}, deviceScaleFactor:2.75, hasTouch:true, isMobile:true})
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => { if (r.status() >= 400) errors.push([r.status(),r.url()]) })
  page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,300)) })
  await page.addInitScript(() => { delete Navigator.prototype.gpu })
  const url = new URL(process.argv[2] || 'http://127.0.0.1:4173/')
  url.searchParams.set('diagnostics','1')
  await page.goto(url.href)
  const tap = id => page.locator('#'+id).tap()
  await tap('launch')
  await page.locator('#diagnostic').waitFor({timeout:60000})
  assert.match(await page.locator('#diagnostic').textContent(), /WebGL 2/)
  const points = {}
  async function controls() {
    const viewport = page.viewportSize()
    let id = 0
    for (const key of ['throttle','right','left','handbrake','brake']) {
      const box = await page.locator('[data-input='+key+']').boundingBox()
      assert.ok(box && box.height>=42 && box.y>=0 && box.y+box.height<=viewport.height,key)
      assert.ok(box.x>=0 && box.x+box.width<=viewport.width,key)
      points[key] = {x:box.x+box.width/2,y:box.y+box.height/2,radiusX:6,radiusY:6,force:1,id:++id}
    }
  }
  function touch(...keys) {
    return cdp.send('Input.dispatchTouchEvent',{
      type: keys.length ? 'touchStart' : 'touchEnd', touchPoints:keys.map(k=>points[k])
    })
  }
  await controls()
  await tap('atlas-open')
  assert.equal(await page.locator('#places button').count(),5)
  await page.getByRole('button',{name:/Midtown Nightlife/}).tap()
  await page.locator('#dialog').waitFor({state:'hidden'})
  await touch('throttle')
  await page.waitForFunction(()=>+document.getElementById('speed').textContent>=34)
  await touch('throttle','right')
  await page.waitForTimeout(200)
  await touch('throttle','right','handbrake')
  await page.waitForFunction(()=>document.getElementById('grip').textContent==='DRIFT')
  await touch()
  await tap('pause')
  const frozen = await page.locator('#speed').textContent()
  await page.waitForTimeout(400)
  assert.equal(await page.locator('#speed').textContent(),frozen)
  await tap('recover')
  await page.waitForFunction(()=>+document.getElementById('speed').textContent===0)
  await touch('brake')
  await page.waitForFunction(()=>document.getElementById('gear').textContent==='R' && +document.getElementById('speed').textContent>4)
  await touch()
  await tap('pause')
  await tap('recover')
  await page.setViewportSize({width:852,height:393})
  await controls()
  await tap('pause')
  await tap('pause-settings')
  await page.selectOption('#opt-weather','storm')
  await tap('close-dialog')
  await tap('resume')
  await page.waitForTimeout(1500)
  const sample = await page.evaluate(async()=>{
    const intervals = []
    let previous
    await new Promise(resolve=>{
      function frame(t) {
        if (previous!==undefined) intervals.push(t-previous)
        previous=t
        if (intervals.length===180) resolve()
        else requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
    })
    const gl = document.querySelector('#world canvas').getContext('webgl2')
    return {error:gl.getError(), frames:intervals.length,
      fps:1000*intervals.length/intervals.reduce((a,b)=>a+b,0),
      p95Ms:intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)]}
  })
  console.log('852 × 393 WebGL 2 storm benchmark',sample)
  assert.equal(sample.error,0)
  await tap('pause')
  await tap('toggle-mode')
  await page.locator('#race-next').filter({hasText:/0:01\./}).waitFor()
  await tap('pause')
  await tap('quit')
  assert.equal(await page.locator('#home').isVisible(),true)
  assert.deepEqual(errors,[])
  console.log('Passed touch driving, drifting, pause, recovery, reverse, weather and race checks.')
} finally {
  await browser.close()
}

// Optional end-to-end and frame pacing check. Serve the repository before running.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=process.argv[2] || 'http://127.0.0.1:4173/';
const browser=await chromium.launch({
  headless:true,
  ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {}),
});

try {
  const page=await browser.newPage({viewport:{width:1280,height:800},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,400));});
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url());});
  page.setDefaultTimeout(60000);
  const tested=new URL(base);
  tested.searchParams.set('diagnostics','1');
  await page.goto(tested.href);

  await page.getByRole('button',{name:'Garage',exact:true}).click();
  await page.getByRole('button',{name:'Akari GT',exact:true}).click();
  await page.getByRole('button',{name:'Carmine',exact:true}).click();
  await page.locator('#world canvas').waitFor({state:'attached'});
  assert.equal(await page.getByRole('button',{name:'Carmine',exact:true}).getAttribute('aria-pressed'),'true');

  await page.getByRole('button',{name:'Back to drive'}).click();
  await page.getByRole('button',{name:'Start engine'}).click();
  await page.locator('#diagnostic').waitFor({state:'visible'});
  assert.equal(await page.locator('#hud-area').textContent(),'Midtown Nightlife');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>Number(document.getElementById('speed').textContent)>=35);
  await page.keyboard.up('w');
  for(let view=0;view<4;view++){
    await page.keyboard.press('c');
    await page.waitForTimeout(220);
  }
  await page.keyboard.press('r');
  await page.waitForFunction(()=>Number(document.getElementById('speed').textContent)<2);

  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Start circuit race'}).click();
  await page.locator('#race-next').filter({hasText:/0:01\./}).waitFor();
  await page.keyboard.down('w');
  const measure=page.evaluate(async()=>{
    const intervals=[];
    let last;
    await new Promise(resolve=>{
      function sample(now){
        if(last!==undefined)intervals.push(now-last);
        last=now;
        if(intervals.length===360)resolve();
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    const sorted=intervals.slice().sort((a,b)=>a-b);
    return {
      backend:document.getElementById('diagnostic').textContent,
      frames:intervals.length,
      fps:1000*intervals.length/intervals.reduce((a,b)=>a+b,0),
      p95Ms:sorted[Math.floor(sorted.length*.95)],
    };
  });
  await page.waitForTimeout(1700);
  await page.keyboard.up('w');
  const benchmark=await measure;
  console.log('1280 × 800 race benchmark',benchmark);
  if(process.env.GAME_SCREENSHOT) {
    await page.locator('#diagnostic').evaluate(el=>el.hidden=true);
    await page.screenshot({path:process.env.GAME_SCREENSHOT});
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Main menu'}).click();
  assert.equal(await page.getByRole('button',{name:'Start engine'}).isVisible(),true);
  // Exercise the second course, both launch paths, and the look-back view.
  await page.locator('#garage-tab').click();
  await page.locator('[data-trim=fastback]').click();
  await page.getByRole('button',{name:'Vermilion',exact:true}).click();
  await page.locator('#orbit-right').click();
  await page.locator('#garage-done').click();
  await page.locator('[data-mode=race]').click();
  await page.locator('#choose-route').click();
  await page.getByRole('button',{name:/Midtown After Dark/}).click();
  assert.equal(await page.locator('#route-name').textContent(),'Midtown After Dark');
  await page.locator('#launch').click();
  await page.locator('#hud').waitFor({state:'visible'});
  assert.equal(await page.locator('#hud-car').textContent(),'HIKARI RS');
  assert.equal(await page.locator('#hud-area').textContent(),'Midtown After Dark');
  assert.equal(await page.locator('#turn-advice').textContent(),'LEFT TURN');
  assert.match(await page.locator('#race-next').textContent(),/GATE 1 \/ 15/);
  await page.keyboard.down('q');
  await page.waitForTimeout(230);
  await page.keyboard.up('q');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>+document.getElementById('speed').textContent>=48);
  await page.keyboard.up('w');
  await page.keyboard.press('Escape');
  await page.locator('#choose-in-game').click();
  await page.getByRole('button',{name:/Peachtree Circuit/}).click();
  await page.locator('#hud-area').filter({hasText:'Peachtree Circuit'}).waitFor();
  assert.equal(await page.locator('#turn-advice').textContent(),'RIGHT TURN');
  await page.locator('#pause').click();
  await page.locator('#toggle-mode').click();
  await page.locator('#direction').waitFor({state:'hidden'});
  assert.equal(await page.locator('#hud-mode').textContent(),'FREE ROAM');
  for(const [place,district] of [
    ['SkyView Atlanta','Centennial Park'],['BeltLine East','BeltLine East'],
    ['Bank of America Plaza','SoNo District'],['Midtown Nightlife','Midtown Nightlife'],['Five Points MARTA','Downtown Atlanta']
  ]) {
    await page.locator('#atlas-open').click();
    await page.getByRole('button',{name:new RegExp(place)}).click();
    await page.locator('#dialog').waitFor({state:'hidden'});
    await page.waitForFunction(label=>document.getElementById('hud-area').textContent===label,district);
  }
  await page.locator('#pause').click();
  await page.locator('#choose-in-game').click();
  await page.getByRole('button',{name:/Atlanta Downtown Loop/}).click();
  await page.locator('#hud-area').filter({hasText:'Atlanta Downtown Loop'}).waitFor();
  assert.match(await page.locator('#race-next').textContent(),/GATE 1 \/ 37/);
  await page.keyboard.press('g');
  assert.equal(await page.locator('#places button').count(),0);
  await page.locator('#map-resume').click();
  await page.locator('#race-next').filter({hasText:/0:01\./}).waitFor();
  await page.keyboard.down('w');
  await page.waitForFunction(()=>+document.getElementById('speed').textContent>70);
  await page.keyboard.up('w');
  assert.deepEqual(errors,[]);
  console.log('Passed all three race starts, garage, driving, recovery, camera, map and five travel checks.');
} finally {
  await browser.close();
}

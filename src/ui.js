import {createAudio} from './audio.js';
import {circuits} from './routes.js';
import {drawHUD,clock} from './hud.js';
import {drawCircuit,drawAtlas,destinations} from './navigation.js';

const $=id=>document.getElementById(id);
const icons={
 chevron:'<path d="m9 5 7 7-7 7"/>',camera:'<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/>',
 moon:'<path d="M20.5 14a9 9 0 0 1-11-11A9.3 9.3 0 1 0 20.5 14z"/>',
 volume:'<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
 mute:'<path d="M11 5 6 9H3v6h3l5 4zM16 9l6 6m0-6-6 6"/>',
 settings:'<path d="m10 3-.8 2.6-2 .9-2.6-.6L3 8.7l1.8 2v2.5l-1.8 2L4.6 18l2.6-.6 2 .9.8 2.7h3.4l.9-2.7 2-.9 2.5.6 1.7-2.8-1.8-2v-2.5l1.8-2L19 5.9l-2.5.6-2-.9-.9-2.6z"/><circle cx="11.8" cy="12" r="3"/>',
 flag:'<path d="M4 21V4q4-2 8 0t8 0v10q-4 2-8 0t-8 0"/><path d="M5 5h3v3H5zm4 4h3v3H9zm5-3h3v3h-3zm3 4h3v3h-3z" fill="currentColor" stroke="none"/>',
 route:'<circle cx="5" cy="7" r="2"/><circle cx="19" cy="17" r="2"/><path d="M7 7h9a3 3 0 0 1 0 6H8a2.5 2.5 0 0 0 0 5h4"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',power:'<path d="M12 2v9m-4-6a8 8 0 1 0 8 0"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2.4"/>',
 rain:'<path d="M6 15a4 4 0 0 1 .5-8 5.5 5.5 0 0 1 10.4-.6A4.5 4.5 0 0 1 18 15M8 17l-1 2m6-2-1 2m6-2-1 2"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1M8 15h8"/>',
 pause:'<path d="M8 5v14m8-14v14" stroke-width="3"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'
};
const icon=(name)=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(i=>i.innerHTML=icon(i.dataset.icon));

const mobile=matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
document.documentElement.classList.toggle('touch-device',mobile);
const defaults={trim:'track',color:'#69717a',quality:mobile?'performance':'auto',weather:mobile?'clear':'auto',volume:.64,muted:false,circuit:'shinjuku'};
let options={...defaults};
try{options={...defaults,...JSON.parse(localStorage.getItem('midnight-atl/settings')||'{}')};}catch{}
function save(){try{localStorage.setItem('midnight-atl/settings',JSON.stringify(options));}catch{}}
const cars={
  street:['Akari GT','Progressive throttle and softer road suspension.'],
  track:['Akari GT-R','Higher boost and firmer suspension for the circuit.'],
  fastback:['Hikari RS','A low mid-engine fastback with quick turn-in.']
};
if (!Object.hasOwn(cars,options.trim)) options.trim=defaults.trim;
const paintColors={'#69717a':'Gunmetal','#c9c9c1':'Pearl','#ad2724':'Vermilion','#882825':'Carmine','#183e58':'Midnight blue','#b88234':'Amber'};
const audio=createAudio();
audio.setMuted(options.muted);
audio.setVolume(options.volume);
const keys=new Set(),touches=new Map();
let mode='roam', page='drive', active=false, busy=false, game, initialization, modalKind='';
function resetInputs(){keys.clear();touches.clear();document.querySelectorAll('[data-input].pressed').forEach(el=>el.classList.remove('pressed'));}
function getInput(){
  function held(key,arrow,touch){
    if (keys.has(key)||keys.has(arrow)) return true;
    for (const control of touches.values()) if(control===touch)return true;
    return false;
  }
  let pad;
  try{pad=navigator.getGamepads?.().find(p=>p?.connected);}catch{}
  const axis=pad?.axes[0]||0;
  const stick=Math.abs(axis)>.12 ? Math.sign(axis)*(Math.abs(axis)-.12)/.88 : 0;
  return {
    steer:Math.max(-1,Math.min(1,Number(held('KeyD','ArrowRight','right'))-Number(held('KeyA','ArrowLeft','left'))+stick)),
    throttle:Math.max(Number(held('KeyW','ArrowUp','throttle')),pad?.buttons[7]?.value||0),
    brake:Math.max(Number(held('KeyS','ArrowDown','brake')),pad?.buttons[6]?.value||0),
    handbrake:held('Space','Space','handbrake')||!!pad?.buttons[0]?.pressed,
    lookBack:keys.has('KeyQ')||!!pad?.buttons[3]?.pressed
  };
}
async function ensureGame(){
  if(!initialization){
    initialization=import('./game.js').then(m=>m.createGame({audio,getInput,onFrame:drawHUD,onFinish:showResult}))
      .then(g=>game=g).catch(err=>{initialization=null;throw err;});
  }
  return initialization;
}
function choose(selector, selected) {
  document.querySelectorAll(selector).forEach(button=>{
    const on=selected(button);
    button.classList.toggle('selected',on);
    button.setAttribute('aria-pressed',String(on));
  });
}
const selectedCircuit=()=>circuits.find(c=>c.id===options.circuit)||circuits[0];
const routeLength=c=>(c.length/1609.344).toFixed(2)+' mi  ×  '+c.laps+(c.laps===1?' LAP':' LAPS');
function refreshMenu(){
  $('sound').innerHTML=icon(options.muted?'mute':'volume');
  $('sound').title=$('sound').ariaLabel=options.muted?'Unmute audio':'Mute audio';
  $('menu-weather').textContent={auto:'Dynamic',rain:'Light rain',storm:'Heavy rain',clear:'Clear skies'}[options.weather];
  $('weather-icon').innerHTML=icon(options.weather==='clear'?'moon':'rain');
  $('car-caption').textContent=$('hud-car').textContent=cars[options.trim][0].toUpperCase();
  choose('[data-trim]',button=>options.trim===button.dataset.trim);
  choose('[data-mode]',button=>mode===button.dataset.mode);
  $('trim-info').textContent=cars[options.trim][1];
  $('paint-name').textContent='/ '+(paintColors[options.color]||'Custom').toUpperCase();
  choose('[data-paint]',button=>button.dataset.paint===options.color);
  $('choose-route').hidden=mode!=='race';
  $('drive-panel').classList.toggle('race-selected',mode==='race');
  const circuit=selectedCircuit();
  $('route-name').textContent=circuit.name;
  $('route-length').textContent=routeLength(circuit);
  drawCircuit($('route-thumb'),circuit.route);
}
function showGarageChoice(){
  save();refreshMenu();
  if(game&&page==='garage')game.showroom(options);
}
for(const [color,name] of Object.entries(paintColors)){
  const button=document.createElement('button');
  button.dataset.paint=color;button.style.setProperty('--paint',color);
  button.title=name;button.ariaLabel=name;
  button.onclick=()=>{options.color=color;showGarageChoice();};
  $('paints').append(button);
}
async function changePage(next){
  if(active||busy)return;
  page=next;
  const garage=next==='garage';
  $('drive-panel').hidden=garage;
  $('garage-panel').hidden=$('rotate-zone').hidden=!garage;
  for(const n of ['drive','garage']){
    const tab=$(n+'-tab');tab.classList.toggle('active',n===next);
    if(n===next)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');
  }
  $('home').classList.toggle('garage-open',garage);
  $('launch-status').textContent='';
  if(!garage){game?.idle();return;}
  $('preview-status').textContent='Loading vehicle…';
  try{
    const g=await ensureGame();
    if(page==='garage'&&!active){g.showroom(options);$('preview-status').textContent='';}
  }catch(e){
    console.error(e);
    $('preview-status').textContent='The 3D preview requires WebGPU or WebGL 2.';
  }
}
$('drive-tab').onclick=$('garage-done').onclick=()=>changePage('drive');
$('garage-tab').onclick=$('edit-car').onclick=()=>changePage('garage');
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;refreshMenu();});
document.querySelectorAll('[data-trim]').forEach(b=>b.onclick=()=>{options.trim=b.dataset.trim;showGarageChoice();});
const stage=$('rotate-zone');
let drag=null;
stage.onpointerdown=e=>{
  if (e.target.closest('button')||!game)return;
  stage.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX};
};
stage.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  game.orbit((e.clientX-drag.x)*.009);
  drag.x=e.clientX;
};
stage.onpointerup=stage.onlostpointercapture=stage.onpointercancel=()=>drag=null;
$('orbit-left').onclick=()=>game?.orbit(-Math.PI/4);
$('orbit-right').onclick=()=>game?.orbit(Math.PI/4);
function mute(){options.muted=!options.muted;audio.setMuted(options.muted);save();refreshMenu();}
$('sound').onclick=mute;
async function launch(requested=mode){
  if(busy)return;
  busy=true;
  audio.unlock();
  $('launch').disabled=true;
  $('launch-label').textContent='STARTING…';
  $('launch-status').textContent='Preparing the city';
  $('home').inert=true;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  try{
    const g=await ensureGame();
    resetInputs();
    $('hud-mode').textContent=requested==='race'?'CIRCUIT RACE':'FREE ROAM';
    $('speed').textContent='000';
    const started=g.start(requested,options);
    if($('dialog').open)$('dialog').close();
    await started;
    active=true;
    $('home').hidden=true;$('hud').hidden=false;
    $('launch-status').textContent='';
    if (document.hidden)pause();
  }catch(err){
    console.error('Game startup',err);
    game?.idle();
    active=false;$('home').hidden=false;$('hud').hidden=true;
    $('launch-status').textContent='Couldn’t start the 3D renderer. Enable hardware acceleration and try again.';
    audio.suspend();
  }finally{
    busy=false;$('home').inert=false;$('launch').disabled=false;
    $('launch-label').textContent='START ENGINE';
  }
}
$('launch').onclick=()=>launch();
function mainMenu(){
  active=false;resetInputs();audio.suspend();game?.idle();$('hud').hidden=true;$('home').hidden=false;
  if($('dialog').open)$('dialog').close();
  changePage('drive');
}
function show(kind,title,html){
  modalKind=kind;
  $('dialog').classList.toggle('atlas',kind==='map');
  $('dialog-body').innerHTML='<h2 id="dialog-title">'+title+'</h2>'+html;
  if(!$('dialog').open)$('dialog').showModal();
  $('close-dialog').focus({preventScroll:true});
}
function closeModal(){
  if(active&&['settings','controls','routes','map'].includes(modalKind)){pause();return;}
  if(active&&modalKind==='result'){mainMenu();return;}
  $('dialog').close();
  if(active){resetInputs();audio.unlock();game.resume();}
  else if(page==='garage')game?.showroom(options);
}
$('close-dialog').onclick=closeModal;
$('dialog').addEventListener('cancel',e=>{e.preventDefault();closeModal();});
function cityMap(){
  if(!active||busy)return;
  resetInputs();game.pause();audio.suspend();
  const roam=game.drive.race.phase==='roam';
  show('map','City map','<div class="atlas-grid"><canvas id="atlas" width="740" height="810" aria-label="Street map, north up"></canvas>'+
    '<div><small>'+(roam?'FAST TRAVEL':'CURRENT RACE')+'</small><div id="places"></div>'+
    '<p role="status" id="atlas-status">'+(roam?'Select a destination to move your car.':'The white marker shows your next gate.')+'</p>'+
    '<button class="launch" id="map-resume">RESUME DRIVE '+icon('arrow')+'</button></div></div>');
  drawAtlas($('atlas'),game.city,game.drive);
  function resume(){
    $('dialog').close();resetInputs();audio.unlock();game.resume();
  }
  $('map-resume').onclick=resume;
  if(!roam){$('places').textContent=game.drive.race.name;return;}
  destinations.forEach((place,i)=>{
    const button=document.createElement('button');
    button.className='menu-action';
    button.innerHTML='<b>'+(i+1)+'</b> '+place.name;
    button.onclick=()=>{
      if(game.travelTo(place))resume();
      else $('atlas-status').textContent='Traffic is blocking this spot. Try another destination.';
    };
    $('places').append(button);
  });
}
$('atlas-open').onclick=cityMap;
function routeDialog(){
  show('routes','Choose circuit','<div id="circuits"></div>');
  for(const circuit of circuits){
    const button=document.createElement('button');
    button.className='course';
    button.classList.toggle('selected',options.circuit===circuit.id);
    button.innerHTML='<canvas width="172" height="130"></canvas><span><b>'+circuit.name+'</b><small>'+routeLength(circuit)+'</small></span>'+icon('arrow');
    drawCircuit(button.querySelector('canvas'),circuit.route);
    button.onclick=()=>{
      options.circuit=circuit.id;mode='race';save();refreshMenu();
      if(active)launch('race');else closeModal();
    };
    $('circuits').append(button);
  }
}
$('choose-route').onclick=routeDialog;
function settings(){
 if(!active&&page==='garage')game?.pause();
 const choices=(key,items)=>'<select id="opt-'+key+'" aria-label="'+key+'">'+Object.entries(items).map(([v,l])=>'<option value="'+v+'" '+(options[key]===v?'selected':'')+'>'+l+'</option>').join('')+'</select>';
 show('settings','Settings','<label class="row">Graphics quality'+choices('quality',{auto:'Adaptive',high:'Cinematic',performance:'Performance'})+'</label><label class="row">Weather'+choices('weather',{auto:'Dynamic',clear:'Clear',rain:'Light rain',storm:'Heavy rain'})+'</label><label class="row">Game volume<input id="opt-vol" aria-label="Game volume" type="range" min="0" max="1" step=".02" value="'+options.volume+'"></label><label class="row">Sound<input id="opt-sound" aria-label="Sound" type="checkbox" '+(!options.muted?'checked':'')+'></label>');
 for(const k of ['quality','weather'])$('opt-'+k).onchange=e=>{options[k]=e.target.value;game?.configure(options);save();refreshMenu();};
 $('opt-vol').oninput=e=>{options.volume=Number(e.target.value);audio.setVolume(options.volume);save();};$('opt-sound').onchange=mute;
}
function controls(){
 if(!active&&page==='garage')game?.pause();
 const lines=mobile?[['Accelerate','GAS'],['Brake / reverse','BRAKE'],['Steer','‹ / ›'],['Drift','DRIFT'],['Camera','Camera icon'],['Recover','↻'],['City map','Tap minimap'],['Pause','Pause icon']]:[['Accelerate','W / ↑'],['Brake · hold to reverse','S / ↓'],['Steer','A D / ← →'],['Handbrake','SPACE'],['Cycle four cameras','C'],['Look behind','Hold Q'],['Recover car','R'],['City map','G'],['Pause','ESC']];
 show('controls','Controls',lines.map(([label,key])=>'<div class="row"><span>'+label+'</span><kbd>'+key+'</kbd></div>').join('')+'<p>On a gamepad, steer with the left stick, use the triggers to accelerate and brake, hold A to drift and Y to look behind.</p>');
}
$('settings').onclick=settings;$('controls').onclick=controls;

function pause(){
  if(!active||busy)return;
  game.pause();resetInputs();audio.suspend();
  const roam=game.drive.race.phase==='roam';
  const detail=roam ? (game.driftBest?'Drift best · '+game.driftBest.toLocaleString()+' pts':'') : game.drive.race.name+' · '+clock(game.drive.race.time);
  show('pause','Paused',
    (detail?'<p>'+detail+'</p>':'')+
    '<button class="launch" id="resume">RESUME DRIVE '+icon('arrow')+'</button>'+
    '<button class="menu-action" id="toggle-mode">'+(roam?'Start circuit race':'Return to free roam')+'</button>'+
    '<button class="menu-action" id="pause-map">'+(roam?'City map & fast travel':'City map')+'</button>'+
    '<button class="menu-action" id="choose-in-game">Choose circuit</button>'+
    '<button class="menu-action" id="recover">Recover car</button>'+
    '<button class="menu-action" id="pause-controls">Controls</button>'+
    '<button class="menu-action" id="pause-settings">Settings</button>'+
    '<button class="menu-action" id="quit">Main menu</button>');
  $('resume').onclick=closeModal;
  $('toggle-mode').onclick=()=>launch(roam?'race':'roam');
  $('choose-in-game').onclick=routeDialog;
  $('pause-map').onclick=cityMap;
  $('recover').onclick=()=>{game.reset();closeModal();};
  $('quit').onclick=mainMenu;
  $('pause-settings').onclick=settings;
  $('pause-controls').onclick=controls;
}
$('pause').onclick=pause;
$('view').onclick=()=>game?.switchView();
$('mobile-recover').onclick=()=>{if(active&&!busy&&!$('dialog').open){resetInputs();game?.reset();}};
function showResult(r){
 game.pause();audio.suspend();resetInputs();
 show('result','Race complete','<div class="row">Final position <b>'+r.position+' / 3</b></div><div class="row">Finish time <b>'+clock(r.time)+'</b></div><div class="row">Personal best <b>'+clock(r.best)+'</b></div><button class="launch" id="retry">RACE AGAIN '+icon('arrow')+'</button><button class="menu-action" id="roam">Free roam</button><button class="menu-action" id="end-menu">Main menu</button>');
 $('retry').onclick=()=>launch('race');$('roam').onclick=()=>launch('roam');$('end-menu').onclick=mainMenu;
}

addEventListener('keydown',e=>{
 if(e.code==='Escape'&&active&&!$('dialog').open){e.preventDefault();pause();return;}
 if(!active&&!busy&&page==='drive'&&!$('dialog').open&&e.code==='Enter'&&document.activeElement===document.body){launch();return;}
 if(!active||busy||$('dialog').open)return;
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyW','KeyA','KeyS','KeyD','KeyQ'].includes(e.code)){e.preventDefault();keys.add(e.code);}
 if(!e.repeat&&e.code==='KeyG')cityMap();
 if(!e.repeat&&e.code==='KeyR')game.reset();if(!e.repeat&&e.code==='KeyC')game.switchView();if(!e.repeat&&e.code==='KeyM')mute();
});
addEventListener('keyup',e=>keys.delete(e.code));
for(const el of document.querySelectorAll('[data-input]')){
 el.onpointerdown=e=>{if(!active||busy||$('dialog').open)return;e.preventDefault();el.setPointerCapture(e.pointerId);touches.set(e.pointerId,el.dataset.input);el.classList.add('pressed');};
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>{touches.delete(e.pointerId);el.classList.toggle('pressed',[...touches.values()].includes(el.dataset.input));};
}
addEventListener('orientationchange',resetInputs);
addEventListener('contextmenu',e=>{if(e.target.closest('#touch'))e.preventDefault();});
addEventListener('blur',()=>{resetInputs();if(active&&!$('dialog').open)pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){resetInputs();if(active&&!$('dialog').open)pause();audio.suspend();}});

refreshMenu();

// Motion is confined to the menu artwork and sleeps during play.
const drizzle=$('drizzle'), ctx=drizzle.getContext('2d');
const drops=Array.from({length:148},()=>[Math.random(),Math.random(),.5+Math.random()]);
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
function rainFrame(ms){
  if(!active&&page==='drive'&&!document.hidden){
    if(drizzle.width!==innerWidth||drizzle.height!==innerHeight){drizzle.width=innerWidth;drizzle.height=innerHeight;}
    ctx.clearRect(0,0,drizzle.width,drizzle.height);
    if(options.weather!=='clear'&&!reduceMotion.matches){
      ctx.strokeStyle=options.weather==='storm'?'#d7eaff40':'#d7eaff20';
      ctx.lineWidth=.85;ctx.beginPath();
      for(const [x,y,v] of drops){
        const py=(y*innerHeight+ms*.50*v)%(innerHeight+40)-20;
        const px=x*innerWidth-py*.14;
        ctx.moveTo(px,py);ctx.lineTo(px+2*v,py-14*v);
      }
      ctx.stroke();
    }
  }
}
setInterval(()=>{if(!active&&page==='drive'&&!document.hidden)rainFrame(performance.now());},50);

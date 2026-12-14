import {createAudio} from './audio.js';

const $=id=>document.getElementById(id);
const icons={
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
const defaults={trim:'track',color:'#69717a',quality:'auto',weather:'auto',volume:.64,muted:false};
let options={...defaults};
try{options={...defaults,...JSON.parse(localStorage.getItem('midnight-shift/settings')||'{}')};}catch{}
function save(){try{localStorage.setItem('midnight-shift/settings',JSON.stringify(options));}catch{}}
const paintColors={'#69717a':'Gunmetal','#c9c9c1':'Pearl','#882825':'Carmine','#183e58':'Midnight blue'};
let mode='roam',page='drive',active=false,busy=false,game,initialization,modalKind='';
const audio=createAudio();audio.setMuted(options.muted);audio.setVolume(options.volume);
const keys=new Set(),touches=new Map();
const trackName=()=>options.trim==='track'?'Akari GT-R':'Akari GT';
function resetInputs(){keys.clear();touches.clear();}
function getInput(){
 const has=(...codes)=>codes.some(c=>keys.has(c)||Array.from(touches.values()).includes(c));
 let pad;try{pad=Array.from(navigator.getGamepads?.()||[]).find(Boolean);}catch{}
 const axis=pad?.axes[0]||0,stick=Math.abs(axis)>.13?axis:0;
 return {steer:Math.max(-1,Math.min(1,Number(has('KeyD','ArrowRight','right'))-Number(has('KeyA','ArrowLeft','left'))+stick)),
   throttle:Math.max(Number(has('KeyW','ArrowUp','throttle')),pad?.buttons[7]?.value||0),brake:Math.max(Number(has('KeyS','ArrowDown','brake')),pad?.buttons[6]?.value||0),
   handbrake:has('Space','handbrake')||!!pad?.buttons[0]?.pressed};
}
function ensureGame(){
 if(!initialization)initialization=import('./game.js').then(m=>m.createGame({audio,getInput,onFrame:drawHUD,onFinish:showResult})).then(g=>game=g).catch(err=>{initialization=null;throw err;});
 return initialization;
}
function refreshMenu(){
 const muted=options.muted;
 $('sound').innerHTML=icon(muted?'mute':'volume');$('sound').title=$('sound').ariaLabel=muted?'Unmute audio':'Mute audio';
 $('menu-weather').textContent={auto:'Light rain',rain:'Light rain',storm:'Heavy rain',clear:'Clear skies'}[options.weather];
 $('car-caption').textContent=$('hud-car').textContent=trackName().toUpperCase();
 document.querySelectorAll('[data-trim]').forEach(b=>{const on=options.trim===b.dataset.trim;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
 document.querySelectorAll('[data-mode]').forEach(b=>{const on=mode===b.dataset.mode;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
 $('trim-info').textContent=options.trim==='track'?'Track suspension and quicker shifts.':'Road suspension and progressive throttle.';
 $('paint-name').textContent='/ '+(paintColors[options.color]||'Custom').toUpperCase();
 document.querySelectorAll('[data-paint]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.paint===options.color)));
}
for(const [color,name] of Object.entries(paintColors)){
 const button=document.createElement('button');button.dataset.paint=color;button.style.setProperty('--paint',color);button.title=name;button.ariaLabel=name;
 button.onclick=()=>{options.color=color;save();refreshMenu();if(game&&page==='garage')game.showroom(options);};$('paints').append(button);
}
async function changePage(next){
 if(active||busy)return;page=next;$('drive-panel').hidden=next!=='drive';$('garage-panel').hidden=next!=='garage';
 for(const n of ['drive','garage']){const tab=$(n+'-tab');tab.classList.toggle('active',n===next);if(n===next)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');}
 $('home').classList.toggle('garage-open',next==='garage');$('launch-status').textContent='';
 if(next==='garage'){
   try{const g=await ensureGame();if(page==='garage'&&!active)g.showroom(options);}catch(e){console.error(e);if(page==='garage')$('trim-info').textContent='3D preview requires WebGPU or WebGL 2.';}
 }else game?.idle();
}
$('drive-tab').onclick=()=>changePage('drive');$('garage-tab').onclick=()=>changePage('garage');$('garage-done').onclick=()=>changePage('drive');
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;refreshMenu();});
document.querySelectorAll('[data-trim]').forEach(b=>b.onclick=()=>{options.trim=b.dataset.trim;save();refreshMenu();if(game&&page==='garage')game.showroom(options);});
function mute(){options.muted=!options.muted;audio.setMuted(options.muted);save();refreshMenu();}
$('sound').onclick=mute;
async function launch(requested=mode){
 if(busy)return;busy=true;audio.unlock();$('launch').disabled=true;$('launch-label').textContent='STARTING…';$('launch-status').textContent='Preparing the city';
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
 try{
   const g=await ensureGame();g.start(requested,options);active=true;$('home').hidden=true;$('hud').hidden=false;
   $('hud-mode').textContent=requested==='race'?'CIRCUIT RACE':'FREE ROAM';$('hud-area').textContent='Shinjuku';$('speed').textContent='000';resetInputs();
   if($('dialog').open)$('dialog').close();
   $('launch-status').textContent='';
 }catch(err){console.error('Game startup',err);$('launch-status').textContent='Couldn’t start the 3D renderer. Enable hardware acceleration and try again.';audio.suspend();}
 finally{busy=false;$('launch').disabled=false;$('launch-label').textContent='START ENGINE';}
}
$('launch').onclick=()=>launch();
function mainMenu(){
 active=false;resetInputs();audio.suspend();game?.idle();$('hud').hidden=true;$('home').hidden=false;if($('dialog').open)$('dialog').close();changePage('drive');
}
function show(kind,title,html){
 modalKind=kind;$('dialog-body').innerHTML='<h2>'+title+'</h2>'+html;
 if(!$('dialog').open)$('dialog').showModal();$('close-dialog').focus({preventScroll:true});
}
function closeModal(){
 if(active&&['settings','controls'].includes(modalKind)){pause();return;}
 if(active&&modalKind==='result'){mainMenu();return;}
 $('dialog').close();if(active){resetInputs();audio.unlock();game.resume();}else if(page==='garage')game?.showroom(options);
}
$('close-dialog').onclick=closeModal;$('dialog').addEventListener('cancel',e=>{e.preventDefault();closeModal();});
function settings(){
 if(!active&&page==='garage')game?.pause();
 const choices=(key,items)=>'<select id="opt-'+key+'" aria-label="'+key+'">'+Object.entries(items).map(([v,l])=>'<option value="'+v+'" '+(options[key]===v?'selected':'')+'>'+l+'</option>').join('')+'</select>';
 show('settings','Settings','<label class="row">Graphics quality'+choices('quality',{auto:'Adaptive',high:'Cinematic',performance:'Performance'})+'</label><label class="row">Weather'+choices('weather',{auto:'Dynamic',clear:'Clear',rain:'Light rain',storm:'Heavy rain'})+'</label><label class="row">Engine volume<input id="opt-vol" aria-label="Engine volume" type="range" min="0" max="1" step=".02" value="'+options.volume+'"></label><label class="row">Sound<input id="opt-sound" aria-label="Sound" type="checkbox" '+(!options.muted?'checked':'')+'></label>');
 for(const k of ['quality','weather'])$('opt-'+k).onchange=e=>{options[k]=e.target.value;game?.configure(options);save();refreshMenu();};
 $('opt-vol').oninput=e=>{options.volume=Number(e.target.value);audio.setVolume(options.volume);save();};$('opt-sound').onchange=mute;
}
function controls(){
 if(!active&&page==='garage')game?.pause();
 const lines=[['Accelerate','W / ↑'],['Brake · hold to reverse','S / ↓'],['Steer','A D / ← →'],['Handbrake','SPACE'],['Change chase view','C'],['Recover car','R'],['Pause','ESC']];
 show('controls','Controls',lines.map(([label,key])=>'<div class="row"><span>'+label+'</span><kbd>'+key+'</kbd></div>').join('')+'<p>Gamepad: left stick steers, triggers accelerate and brake, and A operates the handbrake.</p>');
}
$('settings').onclick=settings;$('controls').onclick=controls;
function pause(){
 if(!active)return;game.pause();resetInputs();audio.suspend();
 show('pause','Paused','<button class="launch" id="resume">RESUME DRIVE '+icon('arrow')+'</button><button class="menu-action" id="toggle-mode">'+(game.drive.race.phase==='roam'?'Start circuit race':'Return to free roam')+'</button><button class="menu-action" id="recover">Recover car</button><button class="menu-action" id="pause-controls">Controls</button><button class="menu-action" id="pause-settings">Settings</button><button class="menu-action" id="quit">Main menu</button>');
 $('resume').onclick=closeModal;$('toggle-mode').onclick=()=>launch(game.drive.race.phase==='roam'?'race':'roam');$('recover').onclick=()=>{game.reset();closeModal();};$('quit').onclick=mainMenu;$('pause-settings').onclick=settings;$('pause-controls').onclick=controls;
}
$('pause').onclick=pause;
const clock=s=>{const ms=Math.floor(s*1000);return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');};
function showResult(r){
 game.pause();audio.suspend();resetInputs();
 show('result','Race complete','<div class="row">Final position <b>'+r.position+' / 3</b></div><div class="row">Finish time <b>'+clock(r.time)+'</b></div><div class="row">Personal best <b>'+clock(r.best)+'</b></div><button class="launch" id="retry">RACE AGAIN '+icon('arrow')+'</button><button class="menu-action" id="roam">Free roam</button><button class="menu-action" id="end-menu">Main menu</button>');
 $('retry').onclick=()=>launch('race');$('roam').onclick=()=>launch('roam');$('end-menu').onclick=mainMenu;
}
const ctx=$('minimap').getContext('2d'),mapW=384,mapH=258;
function drawMap(city,drive){
 const p=drive.player,r=drive.race,scale=1.35,b=city.bounds;
 const center=(value,min,max,half)=>Math.max(min+half,Math.min(max-half,value));
 const cx=center(p.x,b.minX-8,b.maxX+8,mapW/(2*scale));
 const cz=center(p.z-16,b.minZ-8,b.maxZ+8,mapH/(2*scale));
 const X=x=>mapW*.5+(x-cx)*scale,Z=z=>mapH*.5+(z-cz)*scale;
 ctx.clearRect(0,0,mapW,mapH);ctx.fillStyle='#151c23';ctx.fillRect(0,0,mapW,mapH);
 ctx.fillStyle='#232e36';
 for(const box of city.colliders)if(box.maxX-box.minX>3 && box.maxZ-box.minZ>3){
   ctx.fillRect(X(box.minX),Z(box.minZ),(box.maxX-box.minX)*scale,(box.maxZ-box.minZ)*scale);
 }
 const line=(a,b,c,d)=>{ctx.moveTo(X(a),Z(b));ctx.lineTo(X(c),Z(d));};
 for(const [color,width] of [['#54606a',6],['#343e48',3]]){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();for(const q of city.roads)line(q.x1,q.z1,q.x2,q.z2);ctx.stroke();}
 if(r.phase!=='roam'){
   ctx.strokeStyle='#d5584f';ctx.lineWidth=3;ctx.beginPath();r.route.forEach((q,i)=>{const last=r.route[(i+r.route.length-1)%r.route.length];line(last.x,last.z,q.x,q.z);});ctx.stroke();
   const next=r.route[r.checkpoint];ctx.strokeStyle='#fff0cf';ctx.lineWidth=3;ctx.strokeRect(X(next.x)-5,Z(next.z)-5,10,10);
   ctx.fillStyle='#60c8fb';for(const rival of drive.rivals){ctx.beginPath();ctx.arc(X(rival.x),Z(rival.z),3,0,Math.PI*2);ctx.fill();}
 }
 ctx.save();ctx.translate(X(p.x),Z(p.z));ctx.rotate(-p.heading);ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7.5,8);ctx.lineTo(0,5);ctx.lineTo(-7.5,8);ctx.closePath();ctx.fillStyle='#ff4235';ctx.strokeStyle='white';ctx.lineWidth=2;ctx.fill();ctx.stroke();ctx.restore();
 ctx.fillStyle='#d8e1e8';ctx.font='bold 17px monospace';ctx.fillText('N',mapW-26,23);
}
const diagnostic=new URLSearchParams(location.search).has('diagnostics');
function drawHUD(data){
 const {drive,city}=data,p=drive.player,r=drive.race;
 $('speed').textContent=String(Math.round(Math.abs(p.kmh))).padStart(3,'0');$('gear').textContent=p.gear<0?'R':p.gear||'N';$('rpm').style.transform='scaleX('+Math.min(1,p.rpm/8000)+')';$('grip').textContent=p.slip>.35?'DRIFT':'TRACTION';
 $('count').textContent=r.phase==='countdown'?String(Math.max(1,Math.ceil(r.countdown))):r.phase==='racing'&&r.time<.85?'GO':'';
 $('objective').hidden=r.phase==='roam';if(!$('objective').hidden){$('race-stats').textContent='LAP '+r.lap+'/'+r.laps+'  ·  P'+r.position+'/3';$('race-next').textContent=clock(r.time)+'  /  GATE '+(r.checkpoint+1)+' OF '+r.route.length;}
 $('street').textContent=Math.abs(p.x)<14?'CHŪŌ AVENUE':p.z<-130?'NORTH DISTRICT':p.x>60?'HIGASHI DISTRICT':'SHINJUKU';drawMap(city,drive);
 if(diagnostic){let d=$('diagnostic');if(!d){d=document.createElement('output');d.id='diagnostic';$('hud').append(d);}
 d.textContent=data.rendererName+' · '+data.fps.toFixed(1)+' FPS · '+data.scale.toFixed(2)+'×';}
}
addEventListener('keydown',e=>{
 if(e.code==='Escape'&&active&&!$('dialog').open){e.preventDefault();pause();return;}
 if(!active||$('dialog').open)return;
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyW','KeyA','KeyS','KeyD'].includes(e.code)){e.preventDefault();keys.add(e.code);}
 if(!e.repeat&&e.code==='KeyR')game.reset();if(!e.repeat&&e.code==='KeyC')game.switchView();if(!e.repeat&&e.code==='KeyM')mute();
});
addEventListener('keyup',e=>keys.delete(e.code));
for(const el of document.querySelectorAll('[data-input]')){
 el.onpointerdown=e=>{e.preventDefault();el.setPointerCapture(e.pointerId);touches.set(e.pointerId,el.dataset.input);};
 el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>touches.delete(e.pointerId);
}
addEventListener('blur',()=>{resetInputs();if(active&&!$('dialog').open)pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){resetInputs();if(active&&!$('dialog').open)pause();audio.suspend();}});
refreshMenu();

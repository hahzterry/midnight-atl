import {createMinimap, createTachometer, nextTurn, district} from './navigation.js';

const $ = id => document.getElementById(id);
const minimap = createMinimap($('minimap'));
const tachometer = createTachometer($('rpm'));
const diagnostics = new URLSearchParams(location.search).has('diagnostics');
const directions = {
  left: 'M18 21V9H4m6-6L4 9l6 6',
  right: 'M6 21V9h14m-6-6 6 6-6 6',
  uturn: 'M18 21V9a6 6 0 0 0-12 0v9m-4-4 4 5 4-5',
  flag: 'M5 22V4h14v10H5m0-5h14m-7-5v10',
  straight: 'M12 21V3m-7 7 7-7 7 7'
};

export function clock(seconds) {
  const ms = Math.floor(seconds*1000);
  const whole = String(Math.floor(ms/1000)%60).padStart(2,'0');
  return Math.floor(ms/60000)+':'+whole+'.'+String(ms%1000).padStart(3,'0');
}

let lastDirection;
function guide(race, player, wet) {
  const {direction, metres, title} = nextTurn(race, player);
  if (lastDirection !== direction) {
    $('turn-icon').innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="'+directions[direction]+'"/></svg>';
    lastDirection = direction;
  }
  const braking = (player.speed**2-8**2)/(2*(9.6-2.4*wet));
  const slow = (direction==='right'||direction==='left') && metres < braking + 8 && player.speed>12;
  $('direction').classList.toggle('brake',slow);
  $('turn-distance').textContent = Math.ceil(metres*3.28084)+' ft';
  $('turn-advice').textContent = slow ? 'BRAKE' : title.toUpperCase();
}

export function drawHUD({drive, city, wet, fps, rendererName, scale, drift, introducing}) {
  const {player:p, race:r} = drive;
  $('hud').classList.toggle('ignition',introducing);
  $('speed').textContent = String(Math.round(p.kmh*0.621371)).padStart(3,'0');
  $('gear').textContent = p.gear<0?'R':p.gear||'N';
  tachometer(p.rpm);
  const sliding = p.slip>.32;
  $('grip').textContent = sliding ? 'DRIFT' : 'TRACTION';
  $('grip').classList.toggle('sliding',sliding);
  $('count').textContent = r.phase==='countdown' ? String(Math.max(1,Math.ceil(r.countdown))) : r.phase==='racing' && r.time<.78 ? 'GO' : '';
  const racing = r.phase !== 'roam';
  $('direction').hidden = $('objective').hidden = !racing;
  if (racing) {
    $('race-stats').textContent = 'P'+r.position+' / 3   ·   LAP '+r.lap+' / '+r.laps;
    $('race-next').textContent = clock(r.time)+'   ·   GATE '+(r.checkpoint+1)+' / '+r.route.length;
    guide(r,p,wet);
  }
  $('skill').hidden = racing || drift.points<1;
  if (!$('skill').hidden) {
    $('skill-title').textContent = drift.title;
    $('skill-points').textContent = Math.floor(drift.points).toLocaleString('en-US')+' PTS';
  }
  const zone = district(p);
  $('hud-area').textContent = racing ? r.name : zone;
  $('street').textContent = Math.abs(p.x)<14 ? 'PEACHTREE ST NE' : zone==='Midtown Nightlife' ? 'PONCE DE LEON AVE' : zone.toUpperCase();
  minimap(city,drive);
  if (diagnostics) {
    let out=$('diagnostic');
    if(!out){out=document.createElement('output');out.id='diagnostic';$('hud').append(out);}
    out.textContent=rendererName+' · '+fps.toFixed(1)+' FPS · '+scale.toFixed(2)+'×';
  }
}

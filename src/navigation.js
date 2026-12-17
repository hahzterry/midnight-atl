// All positions are metres on the horizontal X/Z plane. The car points along -Z.
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function nextTurn(race, player) {
  const {route, checkpoint} = race;
  const count = route.length;
  const gate = route[checkpoint];
  const previous = route[(checkpoint + count - 1) % count];
  const incoming = route[(checkpoint + count - 2) % count];
  const forwardX = -Math.sin(player.heading), forwardZ = -Math.cos(player.heading);
  const toGate = distance(player, gate);
  const turnAround = metres => ({direction:'uturn', metres, title:'Turn around'});
  const turn = (cross, metres) => cross > 0
    ? {direction:'right', metres, title:'Right turn'}
    : {direction:'left', metres, title:'Left turn'};
  if (race.phase === 'finished') return {direction:'flag', metres:0, title:'Finish'};

  const length = distance(previous, gate);
  const outX = (gate.x - previous.x) / length, outZ = (gate.z - previous.z) / length;
  const dx = player.x - previous.x, dz = player.z - previous.z;
  const along = dx * outX + dz * outZ;
  const headingAlong = forwardX * outX + forwardZ * outZ;
  const inLength = distance(incoming, previous);
  const inX = (previous.x - incoming.x) / inLength, inZ = (previous.z - incoming.z) / inLength;
  const priorTurn = inX * outZ - inZ * outX;

  // Timing credits the intersection 8.6 m before its centre. Retain that turn
  // until the driver points down the exit or is clearly out of the junction.
  if (Math.abs(priorTurn) > .45 && Math.abs(along) < 9) {
    const beyond = dx * inX + dz * inZ;
    const headingIn = forwardX * inX + forwardZ * inZ;
    if (beyond > 10 && headingIn > .25) return turnAround(distance(player, previous));
    if (beyond < -10 && headingIn < -.25) return turnAround(distance(player, previous));
    if (headingAlong < .75 && Math.abs(headingIn) > .5) {
      // Returning from an overshoot reverses the required turn at this junction.
      return turn(priorTurn * Math.sign(headingIn), Math.max(0, -beyond * Math.sign(headingIn)));
    }
  }

  // The lap line has to be crossed in the race direction. Lead a driver who
  // missed it back to the approach, even when facing the flag from the far side.
  if (checkpoint === count - 1 && along >= length) {
    if (headingAlong > -.25) return turnAround(toGate);
    return {direction:'straight', metres:toGate, title:'Rejoin course'};
  }
  const ahead = (gate.x - player.x) * forwardX + (gate.z - player.z) * forwardZ;
  if ((toGate > 10 && ahead < -.26 * toGate) ||
      (checkpoint === count - 1 && headingAlong < -.5)) return turnAround(toGate);

  let metres = toGate;
  for (let step = 0; step < count; step++) {
    const i = (checkpoint + step) % count;
    const a = route[(i + count - 1) % count], b = route[i], c = route[(i + 1) % count];
    if (i === count - 1 && race.lap === race.laps) {
      return {direction:'flag', metres, title:'Finish'};
    }
    const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
    if (Math.abs(cross) > .45 * distance(a,b) * distance(b,c)) return turn(cross, metres);
    metres += distance(b,c);
  }
  return {direction:'straight', metres:toGate, title:'Straight ahead'};
}

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function strokeRoute(ctx, route, color, width, closed = false) {
  ctx.beginPath();
  for (const point of route) ctx.lineTo(point.x, point.z);
  if (closed) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

export function drawCircuit(canvas, route) {
  const ctx = canvas.getContext('2d');
  const xs = route.map(p => p.x), zs = route.map(p => p.z);
  const minX = Math.min(...xs), minZ = Math.min(...zs);
  const width = Math.max(...xs) - minX, height = Math.max(...zs) - minZ;
  const scale = Math.min((canvas.width - 28) / width, (canvas.height - 26) / height);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width/2, canvas.height/2);
  ctx.scale(scale, scale);
  ctx.translate(-minX-width/2, -minZ-height/2);
  strokeRoute(ctx, route, '#ff5747', 5/scale, true);
  const finish = route[route.length - 1];
  dot(ctx, finish.x, finish.z, 9/scale, '#11171b');
  dot(ctx, finish.x, finish.z, 6/scale, 'white');
  ctx.restore();
}

// Cache city footprints and road strokes once. Only the moving route layer
// and the cropped area surrounding the driver change as the camera turns.
function streetPlan(city) {
  const canvas = document.createElement('canvas');
  const b=city.bounds;
  const padding=48;
  const x=b.minX-padding,z=b.minZ-padding;
  const width=b.maxX-b.minX+2*padding,height=b.maxZ-b.minZ+2*padding;
  canvas.width=2*width;
  canvas.height=2*height;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  ctx.translate(-x,-z);
  ctx.fillStyle='#19506a';
  for(const water of city.water||[])ctx.fillRect(water.minX,water.minZ,water.maxX-water.minX,water.maxZ-water.minZ);
  ctx.fillStyle = '#202932';
  for (const b of city.colliders) {
    if (city.water?.includes(b)) continue;
    if (b.maxX-b.minX < 3 || b.maxZ-b.minZ < 3) continue;
    ctx.fillRect(b.minX, b.minZ, b.maxX-b.minX, b.maxZ-b.minZ);
  }
  for (const [edge, color] of [[1.5,'#67747f'],[0,'#38434d']]) {
    for (const {x1,z1,x2,z2} of city.roads) {
      strokeRoute(ctx,[{x:x1,z:z1},{x:x2,z:z2}],color,(x1===0 && x2===0 ? 14 : 9) + edge);
    }
  }
  return {canvas,x,z,width,height};
}

export const hotelRow={name:'Midtown Nightlife',x:-72.7,z:28,heading:0};
export const destinations=[
  {name:'Five Points MARTA',x:3,z:38,heading:0},
  {name:'BeltLine East',x:242,z:-165,heading:-Math.PI/2},
  {name:'SkyView Atlanta',x:-201,z:51,heading:Math.PI/2},
  {name:'Bank of America Plaza',x:3,z:-277,heading:0},
  hotelRow
];

export function district({x,z}) {
  if(x>191)return 'BeltLine East';
  if(x<-190)return 'Centennial Park';
  if(z<-226)return 'SoNo District';
  if(z>146)return 'South Downtown';
  if(Math.abs(x+72)<12&&z>=-168&&z<=120)return hotelRow.name;
  if(x<-40)return 'West Midtown';
  if(x>40)return 'Old Fourth Ward';
  return z<-130?'Midtown':'Downtown Atlanta';
}

export function drawAtlas(canvas,city,drive){
  const ctx=canvas.getContext('2d');
  const map=streetPlan(city);
  const scale=Math.min(canvas.width/map.width,canvas.height/map.height);
  const tx=(canvas.width-map.width*scale)/2-map.x*scale;
  const ty=(canvas.height-map.height*scale)/2-map.z*scale;
  ctx.fillStyle='#0d151e';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(tx,ty);
  ctx.scale(scale,scale);
  ctx.drawImage(map.canvas,map.x,map.z,map.width,map.height);
  if(drive.race.phase==='roam'){
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 26px Arial';
    destinations.forEach(({x,z},i)=>{
      dot(ctx,x,z,20,'#f0e9da');
      dot(ctx,x,z,18,'#b12c22');
      ctx.fillStyle='#fff';ctx.fillText(i+1,x,z+1);
    });
  }else{
    strokeRoute(ctx,drive.race.route,'#fc5341',6,true);
    const g=drive.race.route[drive.race.checkpoint];
    dot(ctx,g.x,g.z,10,'white');
  }
  const p=drive.player;
  ctx.translate(p.x,p.z);ctx.rotate(-p.heading);
  ctx.beginPath();ctx.moveTo(0,-21);ctx.lineTo(14,14);ctx.lineTo(0,9);ctx.lineTo(-14,14);ctx.closePath();
  ctx.lineWidth=3;ctx.strokeStyle='#112233';ctx.stroke();ctx.fillStyle='#80eeff';ctx.fill();
  ctx.restore();
}

export function createMinimap(canvas) {
  const ctx=canvas.getContext('2d');
  const center=canvas.width/2;
  let streets;
  return (city, drive) => {
    streets ??= streetPlan(city);
    const {player, race} = drive;
    const scale = 1.78 - clamp((player.kmh-40)/150,0,.36);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.translate(center,center+30);
    ctx.rotate(player.heading);
    ctx.scale(scale,scale);
    ctx.translate(-player.x,-player.z);
    ctx.drawImage(streets.canvas,streets.x,streets.z,streets.width,streets.height);
    for (const v of city.traffic) dot(ctx,v.x,v.z,2.3,'#bec8d4');
    if (race.phase !== 'roam') {
      const {route, checkpoint} = race;
      strokeRoute(ctx,route,'#e368567d',4,true);
      const previous = route[(checkpoint+route.length-1)%route.length];
      const next=route[checkpoint];
      const t=clamp(((player.x-previous.x)*(next.x-previous.x)+(player.z-previous.z)*(next.z-previous.z))/
        (distance(previous,next)**2 || 1),0,1);
      const nearest={x:previous.x+(next.x-previous.x)*t,z:previous.z+(next.z-previous.z)*t};
      const upcoming=[nearest,...route.slice(checkpoint,checkpoint+4)];
      if (race.lap < race.laps && upcoming.length<5) upcoming.push(...route.slice(0,5-upcoming.length));
      strokeRoute(ctx,upcoming,'#ff503e',5);
      dot(ctx,next.x,next.z,6,'#fff');
      dot(ctx,next.x,next.z,3,'#ff4938');
      for (const car of drive.rivals) dot(ctx,car.x,car.z,4,'#70e2ff');
    }
    ctx.restore();
    ctx.save();
    ctx.translate(center,center+30);
    ctx.beginPath();
    ctx.moveTo(0,-20);ctx.lineTo(14,15);ctx.lineTo(0,10);ctx.lineTo(-14,15);ctx.closePath();
    ctx.lineWidth=5;ctx.strokeStyle='#0b1520';ctx.stroke();
    ctx.fillStyle='white';ctx.fill();
    ctx.restore();
    const northX = center+Math.sin(player.heading)*(center-26);
    const northY = center-Math.cos(player.heading)*(center-26);
    dot(ctx,northX,northY,17,'#11161c');
    ctx.textAlign='center';ctx.font='bold 21px Arial';ctx.fillStyle='white';
    ctx.fillText('N',northX,northY+7);
  };
}

export function createTachometer(canvas) {
  const ctx=canvas.getContext('2d');
  const center=canvas.width/2;
  const start=Math.PI*.78, sweep=Math.PI*1.44;
  let last=-1;
  return rpm=>{
    const n=Math.round(clamp(rpm/8000,0,1)*80);
    if(n===last)return;
    last=n;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.translate(center,center);
    for(let i=0;i<=80;i++){
      const a=start+i*sweep/80;
      const heavy=i%10===0;
      ctx.save();ctx.rotate(a);
      ctx.fillStyle=i>=68?'#ff5343':i<=n?'#f4f5f6':'#818994b0';
      ctx.fillRect(center-22, -1.35, heavy ? -22 : -10, heavy ? 4 : 2.8);
      ctx.restore();
      if(heavy){
        ctx.fillStyle=i>=68?'#ff685a':'#e8edf2';
        ctx.font='bold 19px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(String(i/10),Math.cos(a)*(center-59),Math.sin(a)*(center-59));
      }
    }
    const r=center-11;
    ctx.lineWidth=7;ctx.lineCap='round';ctx.strokeStyle='#9ca9b24d';ctx.beginPath();ctx.arc(0,0,r,start,start+sweep);ctx.stroke();
    ctx.strokeStyle=n>=68?'#ff4938':'#f7fbff';ctx.beginPath();ctx.arc(0,0,r,start,start+sweep*n/80);ctx.stroke();
    ctx.restore();
  };
}

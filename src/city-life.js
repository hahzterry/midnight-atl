import * as THREE from 'three';
import { commuterGlazing } from './commuter.js';
import { hotelRow } from './navigation.js';
import { seededRandom, glowMap } from './city-textures.js';

let rng;
const pick=a=>a[Math.floor(rng()*a.length)];
const dummy=new THREE.Object3D();
dummy.rotation.order='YXZ';
const sides=[-1,1];
const black=0x151b23, rubber=0x212331, steel=0x737b81;
class Parts {
  constructor(){this.pos=[];this.col=[];this.ind=[];}
  geometry(g,x,y,z,rx,ry,rz,color) {
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(1,1,1);dummy.updateMatrix();
    g.applyMatrix4(dummy.matrix);
    const p=g.getAttribute('position'), c=new THREE.Color(color), index=this.pos.length/3;
    for(let i=0;i<p.count;i++) {
      this.pos.push(p.getX(i),p.getY(i),p.getZ(i));this.col.push(c.r,c.g,c.b);
    }
    if(g.index) for(const idx of g.index.array)this.ind.push(index+idx);
    else for(let i=0;i<p.count;i++)this.ind.push(index+i);
    g.dispose();
  }
  box(x,y,z,w,h,d,col,rx=0,ry=0,rz=0) {this.geometry(new THREE.BoxGeometry(w,h,d),x,y,z,rx,ry,rz,col);}
  cylinder(x,y,z,rt,rb,h,seg,col,rx=0,ry=0,rz=0) {this.geometry(new THREE.CylinderGeometry(rt,rb,h,seg),x,y,z,rx,ry,rz,col);}
  // Four-corner cross-sections, ordered from nose to tail.
  loft(stations,color) {
    const start=this.pos.length/3,c=new THREE.Color(color);
    for(const [z,w,y,topW,topY] of stations) for(const a of [[-w,y],[w,y],[topW,topY],[-topW,topY]]) {
      this.pos.push(a[0],a[1],z);this.col.push(c.r,c.g,c.b);
    }
    for(let s=0;s<stations.length-1;s++) for(let i=0;i<4;i++) {
      const j=(i+1)%4,a=start+s*4+i,b=start+s*4+j;
      this.ind.push(a,a+4,b+4,a,b+4,b);
    }
    this.ind.push(start,start+2,start+1,start,start+3,start+2);
    const end=start+(stations.length-1)*4;
    this.ind.push(end,end+1,end+2,end,end+2,end+3);
  }
  // Smooth sectional panels with shared vertices. Rings run clockwise when viewed from the nose.
  hull(rings,color) {
    const start=this.pos.length/3, n=rings[0].length, c=new THREE.Color(color);
    for(const ring of rings)for(const xyz of ring){
      this.pos.push(...xyz);this.col.push(c.r,c.g,c.b);
    }
    for(let row=0;row<rings.length-1;row++)for(let k=0;k<n;k++){
      const a=start+row*n+k,b=start+row*n+(k+1)%n;
      this.ind.push(a,b,b+n,a,b+n,a+n);
    }
    for(let k=1;k<n-1;k++){
      const end=start+(rings.length-1)*n;
      this.ind.push(start,start+k+1,start+k,end,end+k,end+k+1);
    }
  }
  quad(a,b,c,d,color) {
    const n=this.pos.length/3,t=new THREE.Color(color);
    for(const v of [a,b,c,d]){this.pos.push(...v);this.col.push(t.r,t.g,t.b);}
    this.ind.push(n,n+1,n+2,n,n+2,n+3);
  }
  finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));
    g.setIndex(this.ind);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

function stampedBody(mesh,van,taxi,w,len) {
  const axles=[-1.25,1.28],stops=[-len,-len+.08,-len+.22,-.51,0,.62,len-.26,len-.09,len];
  for(const axle of axles)for(const offset of [-.405,-.385,-.30,-.16,0,.16,.30,.385,.405])stops.push(axle+offset);
  const rings=stops.sort((a,b)=>a-b).map(z=>{
    const end=Math.max(0,(Math.abs(z)-len+.31)/.31);
    const axle=Math.min(Math.abs(z-axles[0]),Math.abs(z-axles[1]));
    const arch=axle<.405?.35+Math.sqrt(.405**2-axle**2):.257;
    const width=w*(1-.137*end**1.7);
    const belt=.795+.04*Math.exp(-(axle**2)/.16)-.098*end;
    const shoulder=belt+.018,hood=shoulder+(van?.006:taxi?.052:.069);
    const section=[[0,.251],[width*.72,.251],[width*.96,arch],[width,Math.max(arch+.015,belt-.115)],
      [width*.994,belt-.03],[width*.948,shoulder],[width*.799,hood-.014],[0,hood]];
    const ring=section.map(([x,y])=>[x,y,z]);
    for(let i=section.length-2;i>0;i--)ring.push([-section[i][0],section[i][1],z]);
    return ring;
  });
  mesh.hull(rings,0xffffff);
}

function detailedWheel(mesh,side,z,w) {
  // A turned rim, five split spokes and the brake disc share the same city-wide material.
  const x=side*(w-.028),r=.339;
  mesh.cylinder(x,.35,z,r,r,.18,18,0x171a20,0,0,Math.PI/2);
  const face=side*(w+.066),point=(radius,a,out=0)=>[face+side*out,.35+radius*Math.cos(a),z+radius*Math.sin(a)];
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9,b=(i+1)*Math.PI/9;
    mesh.quad(point(.268,a),point(.268,b),point(.239,b,.012),point(.239,a,.012),0x525658);
    mesh.quad(point(.239,a,.012),point(.239,b,.012),point(.217,b,.013),point(.217,a,.013),0xb0afb0);
    mesh.quad(point(.188,a,.005),point(.188,b,.005),point(.077,b,.005),point(.077,a,.005),0x53555a);
  }
  for(let i=0;i<5;i++){
    const a=i*2*Math.PI/5;
    mesh.quad(point(.066,a-.24,.024),point(.077,a+.25,.024),point(.226,a+.165,.018),point(.226,a+.008,.018),0xa9afb1);
    mesh.quad(point(.07,a+.02,.023),point(.076,a+.19,.023),point(.223,a+.415,.015),point(.223,a+.32,.015),0x848c92);
  }
  mesh.cylinder(side*(w+.087),.35,z,.077,.077,.024,10,0x868b90,0,0,Math.PI/2);
}

function makeCar(type) {
  const body=new Parts(), glass=new Parts(),dots=new Parts();
  const van=type===1,taxi=type===2;
  const len=van?2.43:2.16,w=van?.95:.91,top=van?1.93:1.37;
  stampedBody(body,van,taxi,w,len);
  const nose=van?-1.91:taxi?-1.27:-1.13, tail=van?2.23:taxi?1.59:1.42;
  const screenTop=nose+(van?.54:.69),rearTop=tail-(van?.16:.57);
  const roofWidth=w*(van?.88:.78);
  glass.loft([[nose,w*.90,.79,w*.90,.82],[screenTop,w*.92,.79,roofWidth,top],
    [rearTop,w*.92,.79,roofWidth,top+.01],[tail,w*.90,.79,w*.89,.84]],0x25303c);
  body.box(0,top+.025,(screenTop+rearTop)/2,roofWidth*2+.045,.07,rearTop-screenTop+.08,0xffffff);
  const screenRake=Math.atan2(screenTop-nose,top-.82);
  const rearRake=Math.atan2(tail-rearTop,top-.84);
  const frontHeight=Math.hypot(top-.82,screenTop-nose);
  const rearHeight=Math.hypot(top-.84,tail-rearTop);
  // Pillars bound the glass. The delivery van has a tall cargo box behind its front doors.
  for(const side of sides){
    const px=side*(roofWidth+w*.90)*.5;
    body.box(px,(top+.82)/2,(nose+screenTop)*.5,.103,frontHeight+.035,.098,0xffffff,screenRake,0,side*.084);
    body.box(px,(top+.84)/2,(tail+rearTop)*.5,.135,rearHeight+.035,.13,0xffffff,-rearRake,0,side*.084);
    glass.box(side*.36,.894,nose+.013,.60,.024,.037,0x161b21,.065,0,-.036);
    body.box(side*(w-.028),.771,.10,.068,.064,tail-nose-.43,0xdbdbdb);
    if(van) {
      body.box(side*.858,1.34,.858,.096,1.095,2.55,0xf4f5f4);
      glass.box(side*.913,1.13,.858,.013,.039,2.47,0x4f707d);
      glass.box(side*.914,1.25,-.294,.016,.115,.041,0x36454d);
      glass.box(side*.916,1.445,1.03,.013,.168,1.17,0x5b8487);
      glass.box(side*.918,1.445,1.03,.013,.105,.82,0xc7c4b8);
      dots.box(side*.766,1.867,-1.40,.088,.041,.093,0xffc773);
    }
  }
  if(van){
    body.box(0,1.625,2.17,1.73,.12,.063,0xffffff);
    body.box(0,1.336,2.206,.052,1.122,.064,0xe1e2dd);
    glass.box(0,.761,2.422,1.68,.123,.064,0x171d23);
    glass.box(0,.432,-2.43,1.58,.208,.059,0x2a3036);
    body.box(0,.812,-1.968,1.72,.069,.177,0xffffff);
    dots.box(0,1.87,2.113,.35,.062,.065,0xff5335);
  }
  glass.box(0,.256,len-.10,1.55,.12,.15,0x20242b);
  glass.box(0,.28,-len+.1,1.57,.129,.14,0x1d242b);
  glass.box(0,.557,len+.025,.50,.23,.027,0x1e252c);
  dots.box(0,.492,-len-.07,.338,.132,.019,0xf9dfb5);
  dots.box(0,.561,len+.042,.416,.157,.028,0xd8d7b7);
  dots.box(0,.553,len+.059,.260,.062,.008,0x405649);
  for(const side of sides) {
    body.box(side*(w-.09),1.055,.16,.065,top-.8,.11,0xe3e3e3,0,0,side*.16);
    body.box(side*(w+.06),.95,nose+.36,.25,.14,.19,0xf4f4f4);
    for(const z of [-1.25,1.28]) detailedWheel(glass,side,z,w);
    const sidewall=side*(w+.003);
    for(const door of van?[.05]:[-.77,.47]) {
      glass.box(sidewall,.581,door,.006,.303,.013,0x414853,0,0,side*.014);
      glass.box(sidewall,.696,door+.14,.022,.029,.138,0x92979c);
    }
    const point=(x,y,z)=>[side*x,y,z];
    // Separate optical housing, running-light blade, projector and amber corner.
    const noseZ=-len-.019,tailZ=len+.019;
    glass.quad(point(.32,.589,noseZ),point(.78,.603,noseZ+.015),point(.812,.708,noseZ+.04),point(.36,.715,noseZ),0x20252d);
    dots.quad(point(.338,.683,noseZ-.006),point(.782,.679,noseZ+.005),point(.79,.702,noseZ+.006),point(.35,.709,noseZ-.006),0xebf6ff);
    dots.cylinder(side*.58,.648,noseZ-.009,.044,.045,.027,12,0xfff1cd,Math.PI/2);
    dots.cylinder(side*.716,.652,noseZ+.003,.031,.031,.022,10,0xe5eff5,Math.PI/2);
    dots.quad(point(.774,.64,noseZ+.005),point(.803,.65,noseZ+.021),point(.811,.685,noseZ+.031),point(.778,.676,noseZ+.005),0xe4a253);
    glass.quad(point(.35,.553,tailZ),point(.8,.577,tailZ-.016),point(.798,.716,tailZ-.025),point(.331,.682,tailZ),0x490d18);
    for(let rib=0;rib<2;rib++){
      const y=.592+rib*.052;
      dots.quad(point(.381,y,tailZ+.005),point(.787,y+.018,tailZ+.001),point(.79,y+.041,tailZ+.001),point(.38,y+.018,tailZ+.005),rib===1?0xff4d34:0xd82b24);
    }
    // Beltline chrome, sail mirror glass, rocker moulding and a swept fender crease.
    glass.box(side*(w-.003),.343,.005,.02,.029,1.48,0x333a40);
    glass.box(side*(w+.065),.949,nose+.462,.182,.083,.013,0x69818a);
  }
  glass.box(0,.48,-len+.011,w*.91,.16,.08,black);
  for(let k=0;k<3;k++)glass.box(0,.426+k*.044,-len-.036,w*.76,.013,.02,steel);

  if(taxi) {dots.box(0,top+.15,-.06,.56,.20,.19,0xefe6c2);dots.box(0,top+.15,-.16,.21,.057,.018,0x4c8480);}
  return [body.finish(),glass.finish(),dots.finish()];
}

// Beyond reading distance, keep the wheel silhouettes and lamp placement in a single draw per type.
function distantCar(type) {
  const m=new Parts(),van=type===1,w=van?.95:.91,len=van?2.43:2.16,roof=van?1.93:1.37;
  m.loft([[-len,.78,.32,.76,.66],[-len+.30,w,.28,w,.77],[len-.26,w,.28,w,.80],[len,.78,.33,.76,.65]],0xffffff);
  const front=van?-1.88:-1.16,rear=van?2.11:1.44;
  m.loft([[front,.86,.76,.85,.79],[front+.58,.86,.77,.72,roof],[rear-.40,.86,.77,.72,roof],[rear,.84,.77,.83,.82]],0x3c4b56);
  m.box(0,roof+.03,(front+rear+.18)/2,1.46,.06,rear-front-.92,0xf4f4f0);
  for(const side of sides){
    if(van)m.box(side*.855,1.33,.79,.10,1.09,2.54,0xf0f0eb);
    for(const z of [-1.25,1.28])m.cylinder(side*(w-.03),.35,z,.34,.34,.15,9,rubber,0,0,Math.PI/2);
    m.box(side*.64,.66,-len-.024,.38,.095,.04,0xfff5dc);
    m.box(side*.64,.65,len+.024,.36,.079,.04,0xff4832);
  }
  if(type===2)m.box(0,roof+.13,-.04,.5,.16,.16,0xece2c1);
  return m.finish();
}

function instances(group,geometry,mat,count) {
  const mesh=new THREE.InstancedMesh(geometry,mat,count);
  mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(mesh);return mesh;
}

function smoothPath(points,lane) {
  const off=points.map((p,i)=>{
    const prev=points[(i+points.length-1)%points.length], next=points[(i+1)%points.length];
    const laneX=p[0]===0?8.45:lane;
    return new THREE.Vector2(p[0]+laneX*(Math.sign(p[1]-prev[1])+Math.sign(next[1]-p[1])),
      p[1]-lane*(Math.sign(p[0]-prev[0])+Math.sign(next[0]-p[0])));
  });
  const path=[];
  for(let i=0;i<off.length;i++) {
    const p=off[i], prev=off[(i+off.length-1)%off.length], next=off[(i+1)%off.length];
    const a=prev.clone().sub(p).normalize().multiplyScalar(4.0).add(p),b=next.clone().sub(p).normalize().multiplyScalar(4.0).add(p);
    for(let s=0;s<=6;s++) { const t=s/6,u=1-t;path.push(new THREE.Vector2(u*u*a.x+2*u*t*p.x+t*t*b.x,u*u*a.y+2*u*t*p.y+t*t*b.y)); }
  }
  const cum=[0];
  for(let i=0;i<path.length;i++)cum.push(cum[i]+path[i].distanceTo(path[(i+1)%path.length]));
  return {path,cum,length:cum[cum.length-1]};
}
function pedParts() {
  const coat=new Parts(),skin=new Parts(),legs=new Parts(),canopy=new Parts(),arm=new Parts();
  const jacket=[[-.34,.183,.131],[-.297,.199,.136],[-.12,.163,.119],[.085,.182,.135],
    [.161,.212,.134],[.204,.196,.117],[.258,.089,.082]].map(([y,rx,rz])=>
    Array.from({length:10},(_,i)=>{const a=i*2*Math.PI/10;return [rx*Math.sin(a),y,rz*Math.cos(a)];}));
  coat.hull(jacket,0xe7e6e3);
  coat.quad([-.083,.245,-.061],[-.013,.212,-.121],[.012,.011,-.132],[-.098,.155,-.111],0xc6c3bf);
  coat.quad([.081,.241,-.063],[.098,.155,-.111],[.012,.015,-.139],[-.005,.204,-.12],0xf1eee8);
  coat.box(0,-.15,-.129,.010,.278,.008,0x777a81);
  for(const side of sides)coat.box(side*.102,-.13,-.106,.071,.015,.016,0x9f9d99,0,side*.29,side*.26);
  // Separate upper limbs swing opposite the legs. A shorter second section bends at the elbow.
  arm.cylinder(0,-.139,0,.074,.057,.288,6,0xe4e4e4);
  arm.cylinder(0,-.392,-.036,.06,.042,.24,6,0xcbd0d2,.29);
  arm.cylinder(0,-.533,-.082,.046,.034,.088,6,0x746965,.25);
  skin.cylinder(0,.29,.01,.074,.068,.13,7,0xb89a83);
  skin.box(0,.409,-.123,.084,.047,.027,0xcfa98f);
  for(const side of sides)skin.box(side*.048,.442,-.121,.024,.012,.027,0x64564b);
  skin.box(0,.44,.094,.219,.15,.088,0x3b353a);
  skin.geometry(new THREE.SphereGeometry(.135,10,7).scale(.90,1.09,.94),0,.43,0,0,0,0,0xd1ac94);
  skin.geometry(new THREE.SphereGeometry(.14,10,6,0,Math.PI*2,0,Math.PI*.58).scale(.89,1.05,.94),0,.463,.006,0,0,0,0x383238);
  legs.cylinder(0,-.21,.014,.079,.062,.44,6,0x3b414e);
  legs.cylinder(0,-.55,0,.066,.048,.29,6,0x343b48);
  legs.box(0,-.715,-.045,.118,.10,.222,0x292c34);
  // Eight stretched fabric panels curve up to each spoke, with a scalloped rain edge.
  for(let i=0;i<16;i++){
    const point=(k,r,y)=>{const t=k*Math.PI/8;return [r*Math.sin(t),y-(k%2)*r*.034,r*Math.cos(t)];};
    const pigment=[0xbec4ce,0xbac2cb,0xc7cbd0,0xc8cbd0][i%4];
    const profile=[[.018,.771],[.188,.748],[.39,.682],[.545,.57]];
    for(let j=0;j<3;j++){
      const [r1,y1]=profile[j],[r2,y2]=profile[j+1];
      canopy.quad(point(i,r1,y1),point(i+1,r1,y1),point(i+1,r2,y2),point(i,r2,y2),pigment);
    }
    if(i%2===0){
      const tip=point(i,.545,.57);
      canopy.cylinder(tip[0],.563,tip[2],.011,.008,.029,4,0x8e9297);
    }
  }
  canopy.cylinder(0,.772,0,.014,.025,.061,6,0x878d93);
  canopy.cylinder(0,.234,0,.01,.01,.96,5,0xabb1b4);
  return [coat.finish(),skin.finish(),legs.finish(),canopy.finish(),arm.finish()];
}

function commuterTrain() {
  const train=new Parts();
  const rings=[[-5.64,1.015,2.58],[-5.48,1.10,2.74],[-5.28,1.13,2.80],[5.28,1.13,2.80],[5.48,1.10,2.74],[5.64,1.015,2.58]].map(([z,w,h])=>
    [[-.90,.14], [.90,.14],[w,.37],[w,2.46],[w-.032,h-.19],[w-.12,h-.07],[w-.25,h],[0,h+.04],
      [-w+.25,h],[-w+.12,h-.07],[-w+.032,h-.19],[-w,2.46],[-w,.37]].map(([x,y])=>[x,y,z]));
  train.hull(rings,0x8c979f);
  for(const side of sides) {
    train.box(side*1.135,.88,0,.033,.25,11.0,0x547c77);
    train.box(side*1.15,.72,0,.024,.055,10.93,0xcbb28d);
    for(let k=-4;k<=4;k++){
      const z=k*1.15;
      train.box(side*1.143,1.81,z,.038,1.0,.99,0x37434d);
      if(k%3===0)train.box(side*1.169,1.795,z,.011,.847,.031,0x66736f);
    }
    for(const z of [-2.87,2.87]) {
      train.box(side*1.163,1.32,z,.016,2.00,.024,0x414c50);
      for(const edge of [-.49,.49])train.box(side*1.148,1.32,z+edge,.018,2.0,.022,0x617077);
    }
    for(let k=0;k<3;k++)train.box(side*1.136,.40+k*.074,0,.013,.024,10.62,0x6a767d);
    for(const z of [-4.1,4.1])train.cylinder(side*.9,.19,z,.28,.28,.17,10,0x363c43,0,0,Math.PI/2);
  }
  for(const z of [-2.55,2.55]){
    train.box(0,2.91,z,1.4,.245,2.34,0x657178);
    for(let slot=0;slot<6;slot++)train.box(0,3.037,z-.84+slot*.31,1.03,.016,.15,0x414c50);
  }
  train.box(0,1.92,-5.66,1.73,.91,.06,0x394958);
  for(const x of [-.73,.73])train.box(x,1.08,-5.67,.26,.13,.05,0xffe7bd);
  train.box(0,.25,0,1.68,.3,8.25,0x42474d);
  return train.finish();
}

export function createCityLife(group,walkerSites) {
  rng=seededRandom(9471);
  const routes=[
    [[0,120],[0,-240],[-72,-240],[-72,120]],
    [[0,-240],[0,120],[72,120],[72,-240]],
    [[-144,48],[144,48],[144,-96],[-144,-96]],
    [[72,120],[72,-168],[-144,-168],[-144,120]],
    [[144,-240],[-72,-240],[-72,-24],[144,-24]],
    [[144,120],[144,-168],[0,-168],[0,120]]
  ].map(p=>smoothPath(p,3.15));
  const outerRoutes=[
    [[216,-384],[216,264],[288,264],[288,-384]],
    [[288,-312],[288,120],[144,120],[144,-312]],
    [[-288,192],[-288,-384],[-216,-384],[-216,192]],
    [[-216,-312],[-216,264],[-144,264],[-144,-312]],
    [[288,-384],[-288,-384],[-288,-312],[288,-312]],
    [[-288,264],[288,264],[288,192],[-288,192]],
    [[72,-384],[72,-240],[-144,-240],[-144,-384]],
    [[-72,264],[-72,120],[144,120],[144,264]]
  ].map(p=>smoothPath(p,3.15));
  const n=48,traffic=[];
  const wash=glowMap();
  const groundLight=new THREE.PlaneGeometry(1,1);
  groundLight.rotateX(-Math.PI/2);
  const halo=new THREE.MeshBasicMaterial({map:wash,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,opacity:.48,toneMapped:false});
  const contact=new THREE.MeshBasicMaterial({map:wash,transparent:true,depthWrite:false,color:0x000000,opacity:.93});
  const pools=instances(group,groundLight,halo,n*2),shadows=instances(group,groundLight,contact,n);
  pools.renderOrder=3;
  shadows.renderOrder=2;
  const cool=new THREE.Color(0xf9e6cc),stop=new THREE.Color(0xcc1914),brakeLens=new THREE.Color(0xff4631);
  const lens=instances(group,new THREE.PlaneGeometry(1,1),halo,n*4);
  lens.renderOrder=5;
  for(let i=0;i<n;i++){
    pools.setColorAt(i*2,cool);pools.setColorAt(i*2+1,stop);
    for(let j=0;j<4;j++)lens.setColorAt(i*4+j,j<2?cool:stop);
  }

  const train=instances(group,commuterTrain(),new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.37,metalness:.60}),4);
  const glazing=commuterGlazing();
  const cabin=instances(group,glazing.geo,new THREE.MeshBasicMaterial({map:glazing.map,side:THREE.DoubleSide,color:0xe6e1d6}),4);
  const bMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.34,side:THREE.DoubleSide});
  const gMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.38,side:THREE.DoubleSide});
  const eMat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:THREE.DoubleSide});
  const distant=[0,1,2].map(type=>instances(group,distantCar(type),bMat,n/3));
  const carGroups=[0,1,2].map(type=>makeCar(type).map((g,i)=>instances(group,g,[bMat,gMat,eMat][i],n/3)));
  for(let i=0;i<n;i++) {
    const type=i%3, idx=Math.floor(i/3);
    const route=i<24?routes[i%routes.length]:outerRoutes[i%outerRoutes.length];
    const colour=type===2?pick([0x5c8270,0x879697,0x74694b,0x405465]):
      pick([0xb3bcc5,0x8e4047,0x758ca2,0x475262,0xb4a398,0x444553,0xada8a0]);
    const paint=new THREE.Color(colour);
    // Stagger vehicles to keep sight lines clear on the starting grid.
    const fraction=i<24
      ? Math.floor(i/routes.length)*.25 + [.157,.134,.08,.06,.438,.433][i%6]
      : Math.floor((i-24)/outerRoutes.length)/3 + [.02,.04,.104,.215,.128,.163,.081,.114][i%8];
    let distance=fraction*route.length;
    // Start with an open stretch for acceleration and a clear rear camera.
    let section=0;
    while(section<route.path.length-1 && route.cum[section+1]<distance%route.length)section++;
    const start=route.path[section],end=route.path[(section+1)%route.path.length];
    const initial=(distance%route.length-route.cum[section])/(route.cum[section+1]-route.cum[section]);
    const initialX=start.x+(end.x-start.x)*initial,initialZ=start.y+(end.y-start.y)*initial;
    const dx=initialX-hotelRow.x,dz=initialZ-hotelRow.z;
    if(Math.hypot(dx,dz)<45 || (Math.abs(dx)<10 && dz>=-100 && dz<=0))
      distance=(distance+route.length*.15)%route.length;
    traffic.push({type,idx,paint,route,distance,cos:1,sin:0,segment:0,cruise:6+rng()*4.4,speed:0,x:0,z:0,heading:0,radius:type===1?1.55:1.39});
  }
  const pedMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  const pedestrians=walkerSites.map(site=>({...site,seed:rng()*15,rate:.45+rng()*.45,scale:.87+rng()*.17,
    umbrella:rng()>.38}));
  const models=pedParts(), coats=instances(group,models[0],pedMat,pedestrians.length);
  const heads=instances(group,models[1],pedMat,pedestrians.length),legs=instances(group,models[2],pedMat,pedestrians.length*2);
  const umbrellas=instances(group,models[3],pedMat,pedestrians.length);
  const arms=instances(group,models[4],pedMat,pedestrians.length*2);
  const footShadows=instances(group,groundLight,contact,pedestrians.length);
  pedestrians.forEach(p=>{
    p.color=new THREE.Color(pick([0x2f3749,0x3e4245,0x604f44,0x9a8c7d,0x425652,0x252735,0x776e6f,0xad675e]));
    p.fabric=new THREE.Color(pick([0x6b7386,0x9c3e32,0x324150,0x514360,0xa5a6a9]));
  });
  // Compact nearby walkers into contiguous GPU instance slots.
  const previousSlots=new Int32Array(pedestrians.length).fill(-1);
  const umbrellaSlots=new Int32Array(pedestrians.length).fill(-1);
  function set(mesh,index,x,y,z,rx,ry,rz,scale=1) {
    dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.setScalar(scale);
    dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
  }
  function targetSpeed(car, vehicle) {
    const fx=-car.sin,fz=-car.cos;
    const dx=vehicle.x-car.x,dz=vehicle.z-car.z;
    const ahead=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx);
    if(ahead<=0||ahead>22||side>1.65)return car.cruise;
    const speedAhead=vehicle.vx!==undefined
      ? Math.max(0,vehicle.vx*fx+vehicle.vz*fz)
      : Math.max(0,(vehicle.speed||0)*Math.cos((vehicle.heading||0)-car.heading));
    if(ahead<5.2)return 0;
    // Limit the closing velocity before reaching a two-car-length queue.
    return Math.min(car.cruise,speedAhead+Math.max(0,ahead-5.2)*.64);
  }
  const lightAt=(mesh,index,car,x,y,z,w,d,rotation=0)=>{
    const sin=car.sin,cos=car.cos;
    dummy.position.set(car.x+cos*x+sin*z,y,car.z+cos*z-sin*x);
    dummy.rotation.set(0,car.heading+rotation,0);
    dummy.scale.set(w,mesh===lens?d:1,mesh===lens?1:d);
    dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
  };
  const litStops=new Int8Array(n).fill(-1);
  const carSlots=carGroups.map(()=>new Int32Array(n/3).fill(-1));
  const visibleCars=[0,0,0],farCars=[0,0,0];
  const distantSlots=distant.map(()=>new Int32Array(n/3).fill(-1));
  const pedestrianMeshes=[coats,heads,legs,umbrellas,arms,footShadows];
  for(const m of [footShadows,pools,shadows])m.layers.set(1);
  // At the resolution of the adaptive mirror a pedestrian is a few pixels
  // across. Retain silhouettes and umbrella colours, omit small moving parts.
  for(const m of [legs,arms,heads,...distant])m.layers.set(2);
  const lightMeshes=[shadows,pools,lens];
  function update(dt,time,player,wet=1) {
    const trainX=(time*9.6+364)%800-381;
    train.visible=!player||(trainX-18-player.x)**2+(-24-player.z)**2<265**2;
    visibleCars.fill(0);farCars.fill(0);
    cabin.visible=train.visible;
    if(train.visible){
      for(let n=0;n<4;n++){
        set(train,n,trainX-n*11.75,8.81,-24,0,-Math.PI/2,0);
        cabin.setMatrixAt(n,dummy.matrix);
      }
      train.instanceMatrix.needsUpdate=cabin.instanceMatrix.needsUpdate=true;
    }
    for(const car of traffic) {
      const {route}=car;
      let desired=player?targetSpeed(car,player):car.cruise;
      for(const other of traffic)if(other!==car && desired>0&&Math.abs(other.x-car.x)<23&&Math.abs(other.z-car.z)<23)
        desired=Math.min(desired,targetSpeed(car,other));
      car.braking=dt>0&&(desired<car.speed-.12 || desired<.65);
      car.speed=dt===0?car.cruise:THREE.MathUtils.clamp(desired,car.speed-8*dt,car.speed+2.1*dt);
      const next=car.distance=(car.distance+dt*car.speed)%route.length;
      let i=car.segment;
      if(next<route.cum[i])i=0;
      while(i<route.path.length-1 && route.cum[i+1]<next)i++;
      car.segment=i;
      const a=route.path[i],b=route.path[(i+1)%route.path.length];
      const t=(next-route.cum[i])/(route.cum[i+1]-route.cum[i]);
      car.x=a.x+(b.x-a.x)*t;car.z=a.y+(b.y-a.y)*t;
      car.heading=Math.atan2(a.x-b.x,a.y-b.y);
      car.cos=Math.cos(car.heading);car.sin=Math.sin(car.heading);
      // Simulate the entire network, but submit only the nearby models. Keep
      // materials and instance counts stable when crossing neighbourhoods.
      const distanceSq=player?(car.x-player.x)**2+(car.z-player.z)**2:0;
      if(distanceSq>200**2)continue;
      if(distanceSq>72**2){
        const mesh=distant[car.type],slot=farCars[car.type]++;
        if(distantSlots[car.type][slot]!==car.idx){
          distantSlots[car.type][slot]=car.idx;
          mesh.setColorAt(slot,car.paint);mesh.instanceColor.needsUpdate=true;
        }
        set(mesh,slot,car.x,0,car.z,0,car.heading,0);
        continue;
      }
      const models=carGroups[car.type],slot=visibleCars[car.type]++;
      if(carSlots[car.type][slot]!==car.idx){
        carSlots[car.type][slot]=car.idx;
        models[0].setColorAt(slot,car.paint);
        models[0].instanceColor.needsUpdate=true;
      }
      set(models[0],slot,car.x,0,car.z,0,car.heading,0);
      models[1].setMatrixAt(slot,dummy.matrix);models[2].setMatrixAt(slot,dummy.matrix);
    }
    let lit=0;
    for(const car of traffic) {
      if(player&&(car.x-player.x)**2+(car.z-player.z)**2>115**2)continue;
      const len=car.type===1?2.43:2.16;
      lightAt(shadows,lit,car,0,.038,0,4.8,8.7);
      lightAt(pools,lit*2,car,0,.041,-4.2,4.4,9.6);
      const braking=car.braking?1:0;
      if(litStops[lit]!==braking){
        const color=braking?brakeLens:stop;
        pools.setColorAt(lit*2+1,color);
        lens.setColorAt(lit*4+2,color);lens.setColorAt(lit*4+3,color);
        pools.instanceColor.needsUpdate=lens.instanceColor.needsUpdate=true;
        litStops[lit]=braking;
      }
      lightAt(pools,lit*2+1,car,0,.041,2.72,2.6+braking*.3,4.7+braking*1.2);
      for(let side=0;side<2;side++) {
        const x=side===0?-.62:.62;
        lightAt(lens,lit*4+side,car,x,.64,-len-.086,1.92,.87,Math.PI);
        lightAt(lens,lit*4+side+2,car,x,.67,len+.075,1.29+braking*.32,.62+braking*.17);
      }
      lit++;
    }
    halo.opacity=.27+wet*.31;
    shadows.count=lit;pools.count=lit*2;lens.count=lit*4;
    for(const mesh of lightMeshes)mesh.instanceMatrix.needsUpdate=true;
    for(let i=0;i<carGroups.length;i++)for(const m of carGroups[i]){
      m.count=visibleCars[i];
      m.instanceMatrix.needsUpdate=true;
    }
    for(let i=0;i<distant.length;i++){
      distant[i].count=farCars[i];
      if(farCars[i])distant[i].instanceMatrix.needsUpdate=true;
    }
    let people=0,covers=0,recolour=false,coverChanged=false;
    for(let index=0;index<pedestrians.length;index++){
      const p=pedestrians[index];
      if(player&&(p.x-player.x)**2+(p.z-player.z)**2>80*80)continue;
      const loop=time*p.rate/p.range+p.seed,travel=Math.sin(loop)*p.range;
      const x=p.x+p.dx*travel,z=p.z+p.dz*travel;
      const dir=Math.cos(loop)>=0?1:-1,yaw=Math.atan2(-p.dx*dir,-p.dz*dir);
      const step=Math.sin(time*5.5*p.rate+p.seed)*Math.min(1,Math.abs(Math.cos(loop))*2), s=p.scale;
      const hip=.22+s*.77+.022*Math.abs(step),chest=hip+.31*s;
      const i=people++,cos=Math.cos(yaw),sin=Math.sin(yaw),sheltered=p.umbrella&&wet>.24;
      if(previousSlots[i]!==index){
        previousSlots[i]=index;
        coats.setColorAt(i,p.color);
        arms.setColorAt(i*2,p.color);arms.setColorAt(i*2+1,p.color);
        recolour=true;
      }
      set(coats,i,x,chest,z,.035,yaw,.023*step,s);set(heads,i,x,chest,z,0,yaw,.023*step,s);
      set(footShadows,i,x,.233,z,0,yaw,0,1.3*s);
      for(const side of sides) {
        const px=x+side*.081*s*cos,pz=z-side*.081*s*sin;
        const limb=2*i+(side+1)/2;
        set(legs,limb,px,hip,pz,step*.32*side,yaw,0,s);
        const swing=sheltered&&side===1?.87:-step*.35*side;
        set(arms,limb,x+side*.181*s*cos,chest+.18*s,z-side*.181*s*sin,swing,yaw,.08*side,s);
      }
      if(sheltered){
        if(umbrellaSlots[covers]!==index){
          umbrellaSlots[covers]=index;
          umbrellas.setColorAt(covers,p.fabric);
          coverChanged=true;
        }
        set(umbrellas,covers++,x+(.2*cos-.25*sin)*s,chest+.19*s,z-(.2*sin+.25*cos)*s,-.14,yaw,.072,s);
      }
    }
    if(recolour)coats.instanceColor.needsUpdate=arms.instanceColor.needsUpdate=true;
    if(coverChanged)umbrellas.instanceColor.needsUpdate=true;
    coats.count=heads.count=footShadows.count=people;
    legs.count=arms.count=people*2;
    umbrellas.count=covers;
    for(const m of pedestrianMeshes)m.instanceMatrix.needsUpdate=true;
  }
  update(0,0,null);
  return {traffic,update};
}

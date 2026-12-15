import * as THREE from 'three';
import { seededRandom, glowMap } from './city-textures.js';

let rng;
const pick=a=>a[Math.floor(rng()*a.length)];
const dummy=new THREE.Object3D();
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
  finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.col,3));
    g.setIndex(this.ind);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

function makeCar(type) {
  const body=new Parts(), glass=new Parts(),dots=new Parts();
  const van=type===1,taxi=type===2;
  const len=van?2.43:2.16,w=van?.95:.91,top=van?1.93:1.37;
  body.loft([[-len,w*.80,.35,w*.87,.66],[-len+.28,w,.28,w-.04,.77],[-.88,w,.26,w,.81],[1.19,w,.26,w,.81],[len-.18,w,.30,w-.03,.81],[len,w*.87,.36,w*.85,.72]],0xffffff);
  const nose=van?-1.91:-1.13, tail=van?2.23:1.42;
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
  for(const side of [-1,1]){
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
  for(const side of [-1,1]) {
    body.box(side*(w-.09),1.055,.16,.065,top-.8,.11,0xe3e3e3,0,0,side*.16);
    body.box(side*(w+.06),.95,nose+.36,.25,.14,.19,0xf4f4f4);
    for(const z of [-1.25,1.28]) {
      glass.cylinder(side*(w-.05),.35,z,.34,.34,.18,12,rubber,0,0,Math.PI/2);
      glass.cylinder(side*(w+.05),.35,z,.19,.19,.016,10,steel,0,0,Math.PI/2);
      glass.cylinder(side*(w+.067),.35,z,.087,.087,.012,8,black,0,0,Math.PI/2);
    }
    glass.box(side*w,.59,.43,.02,.039,.19,steel);
    dots.box(side*w*.70,.64,-len-.011,w*.46,.111,.055,0xffedc9);
    dots.box(side*w*.68,.67,len+.013,w*.47,.104,.055,0xff4d40);
    dots.box(side*w*.68,.53,len+.013,w*.29,.031,.045,0xfa7462);
  }
  glass.box(0,.48,-len+.011,w*.91,.16,.08,black);
  for(let k=0;k<3;k++)glass.box(0,.426+k*.044,-len-.036,w*.76,.013,.02,steel);

  if(taxi) {dots.box(0,top+.15,-.06,.56,.20,.19,0xefe6c2);dots.box(0,top+.15,-.16,.21,.057,.018,0x4c8480);}
  return [body.finish(),glass.finish(),dots.finish()];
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
  coat.cylinder(0,-.035,0,.211,.182,.52,8,0xeae9e8);
  coat.cylinder(0,.216,0,.087,.216,.13,8,0xf0ece9);
  coat.cylinder(0,-.282,0,.176,.201,.14,8,0xd0d4d2);
  coat.box(0,.014,-.184,.017,.406,.022,0x676972);
  // Separate upper limbs swing opposite the legs. A shorter second section bends at the elbow.
  arm.cylinder(0,-.139,0,.074,.057,.288,6,0xe4e4e4);
  arm.cylinder(0,-.392,-.036,.06,.042,.24,6,0xcbd0d2,.29);
  arm.cylinder(0,-.533,-.082,.046,.034,.088,6,0xe2cfb3,.25);
  skin.cylinder(0,.29,.01,.074,.068,.13,7,0xb89a83);
  skin.box(0,.409,-.123,.084,.047,.027,0xcfa98f);
  for(const side of [-1,1])skin.box(side*.048,.442,-.121,.024,.012,.027,0x64564b);
  skin.box(0,.44,.094,.219,.15,.088,0x3b353a);
  skin.geometry(new THREE.SphereGeometry(.135,8,6),0,.43,0,0,0,0,0xd1ac94);
  skin.geometry(new THREE.SphereGeometry(.14,8,6,0,Math.PI*2,0,Math.PI*.62),0,.455,.006,0,0,0,0x383238);
  legs.cylinder(0,-.21,.014,.079,.062,.44,6,0x3b414e);
  legs.cylinder(0,-.55,0,.066,.048,.29,6,0x343b48);
  legs.box(0,-.715,-.045,.118,.10,.222,0x292c34);
  canopy.cylinder(0,.719,0,.07,.35,.064,10,0xf7f7f7);
  canopy.cylinder(0,.626,0,.35,.56,.125,10,0xd1d4da);
  canopy.cylinder(0,.559,0,.56,.565,.019,10,0x858e9a);
  canopy.cylinder(0,.768,0,.021,.037,.066,6,0x878d93);
  canopy.cylinder(0,.234,0,.012,.012,.96,5,0xb8b9c1);
  return [coat.finish(),skin.finish(),legs.finish(),canopy.finish(),arm.finish()];
}

function commuterTrain() {
  const train=new Parts();
  train.loft([[-5.64,1.03,.20,1.02,2.61],[-5.35,1.13,.14,1.11,2.80],[5.35,1.13,.14,1.11,2.80],[5.64,1.03,.20,1.02,2.61]],0x79868b);
  for(const side of [-1,1]) {
    train.box(side*1.135,.88,0,.033,.25,11.0,0x547c77);
    train.box(side*1.15,.72,0,.024,.055,10.93,0xcbb28d);
    for(let k=-4;k<=4;k++){
      const z=k*1.15;
      train.box(side*1.143,1.81,z,.038,1.0,.99,0x37434d);
      train.box(side*1.167,1.82,z,.022,.85,.86,k%3===0?0xd5ba94:0xbcc1b5);
      train.box(side*1.181,1.45,z,.016,.18,.81,0x6c756d);
      train.box(side*1.184,1.81,z,.013,.82,.043,0x67716f);
    }
    for(const z of [-2.87,2.87]) train.box(side*1.162,1.39,z,.022,2.05,.041,0x4a5860);
    for(const z of [-4.1,4.1])train.cylinder(side*.9,.19,z,.28,.28,.17,10,0x363c43,0,0,Math.PI/2);
  }
  train.box(0,2.83,0,1.34,.26,3.1,0x586770);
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
  const cool=new THREE.Color(0xf9e6cc),stop=new THREE.Color(0xe51f18);
  const lens=instances(group,new THREE.PlaneGeometry(1,1),halo,n*4);
  lens.renderOrder=5;
  for(let i=0;i<n;i++){
    pools.setColorAt(i*2,cool);pools.setColorAt(i*2+1,stop);
    for(let j=0;j<4;j++)lens.setColorAt(i*4+j,j<2?cool:stop);
  }

  const train=instances(group,commuterTrain(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),4);
  const bMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.34,side:THREE.DoubleSide});
  const gMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.38,side:THREE.DoubleSide});
  const eMat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:THREE.DoubleSide});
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
    const distance=fraction*route.length;
    traffic.push({type,idx,paint,route,distance,cruise:6+rng()*4.4,speed:0,x:0,z:0,heading:0,radius:type===1?1.55:1.39});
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
    dummy.position.set(x,y,z);dummy.rotation.order='YXZ';dummy.rotation.set(rx,ry,rz);dummy.scale.setScalar(scale);
    dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
  }
  function targetSpeed(car, vehicle) {
    const fx=-Math.sin(car.heading),fz=-Math.cos(car.heading);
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
    const sin=Math.sin(car.heading),cos=Math.cos(car.heading);
    dummy.position.set(car.x+cos*x+sin*z,y,car.z+cos*z-sin*x);
    dummy.rotation.set(0,car.heading+rotation,0);
    dummy.scale.set(w,mesh===lens?d:1,mesh===lens?1:d);
    dummy.updateMatrix();mesh.setMatrixAt(index,dummy.matrix);
  };
  const carSlots=carGroups.map(()=>new Int32Array(n/3).fill(-1));
  const visibleCars=[0,0,0];
  function update(dt,time,player,wet=1) {
    const trainX=(time*9.6+364)%800-381;
    train.visible=!player||(trainX-18-player.x)**2+(-24-player.z)**2<265**2;
    visibleCars.fill(0);
    for(let n=0;n<4;n++)set(train,n,trainX-n*11.75,8.81,-24,0,-Math.PI/2,0);
    train.instanceMatrix.needsUpdate=true;
    for(const car of traffic) {
      const {route}=car;
      let desired=player?targetSpeed(car,player):car.cruise;
      for(const other of traffic)if(other!==car && desired>0&&Math.abs(other.x-car.x)<23&&Math.abs(other.z-car.z)<23)
        desired=Math.min(desired,targetSpeed(car,other));
      car.speed=dt===0?car.cruise:THREE.MathUtils.clamp(desired,car.speed-8*dt,car.speed+2.1*dt);
      const next=car.distance=(car.distance+dt*car.speed)%route.length;
      let i=0;while(i<route.path.length-1 && route.cum[i+1]<next)i++;
      const a=route.path[i],b=route.path[(i+1)%route.path.length];
      const t=(next-route.cum[i])/(route.cum[i+1]-route.cum[i]);
      car.x=a.x+(b.x-a.x)*t;car.z=a.y+(b.y-a.y)*t;
      car.heading=Math.atan2(a.x-b.x,a.y-b.y);
      // Simulate the entire network, but submit only the nearby models. Keep
      // materials and instance counts stable when crossing neighbourhoods.
      if(player&&(car.x-player.x)**2+(car.z-player.z)**2>200**2)continue;
      const models=carGroups[car.type],slot=visibleCars[car.type]++;
      if(carSlots[car.type][slot]!==car.idx){
        carSlots[car.type][slot]=car.idx;
        models[0].setColorAt(slot,car.paint);
        models[0].instanceColor.needsUpdate=true;
      }
      for(const m of models)set(m,slot,car.x,0,car.z,0,car.heading,0);
    }
    let lit=0;
    for(const car of traffic) {
      if(player&&(car.x-player.x)**2+(car.z-player.z)**2>115**2)continue;
      const len=car.type===1?2.43:2.16;
      lightAt(shadows,lit,car,0,.038,0,4.8,8.7);
      lightAt(pools,lit*2,car,0,.041,-4.2,4.4,9.6);
      lightAt(pools,lit*2+1,car,0,.041,2.72,2.8,6);
      for(let side=0;side<2;side++) {
        const x=side===0?-.62:.62;
        lightAt(lens,lit*4+side,car,x,.64,-len-.086,2.65,1.29,Math.PI);
        lightAt(lens,lit*4+side+2,car,x,.67,len+.075,1.62,.86);
      }
      lit++;
    }
    halo.opacity=.32+wet*.39;
    shadows.count=lit;pools.count=lit*2;lens.count=lit*4;
    for(const mesh of [shadows,pools,lens])mesh.instanceMatrix.needsUpdate=true;
    for(let i=0;i<carGroups.length;i++)for(const m of carGroups[i]){
      m.count=visibleCars[i];
      m.instanceMatrix.needsUpdate=true;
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
      for(const side of [-1,1]) {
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
    for(const m of [coats,heads,legs,umbrellas,arms,footShadows])m.instanceMatrix.needsUpdate=true;
  }
  update(0,0,null);
  return {traffic,update};
}

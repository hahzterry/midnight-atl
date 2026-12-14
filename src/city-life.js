import * as THREE from 'three';
import { seededRandom } from './city-textures.js';

const rng=seededRandom(9471);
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
  const nose=van?-1.69:-1.13, tail=van?2.10:1.42;
  glass.loft([[nose,w*.90,.79,w*.90,.82],[nose+(van?.41:.69),w*.92,.79,w*.77,top],[tail-(van?.18:.57),w*.92,.79,w*.78,top+.01],[tail,w*.90,.79,w*.89,.84]],0x2b3c4e);
  body.box(0,top+.022,(nose+tail)/2+(van?.11:.04),w*1.55,.06,tail-nose-(van?.57:1.24),0xffffff);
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
  dots.box(0,.47,len+.018,.39,.17,.024,0xd8d7b7);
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
    return new THREE.Vector2(p[0]+lane*(Math.sign(p[1]-prev[1])+Math.sign(next[1]-p[1])),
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
  const coat=new Parts(),skin=new Parts(),legs=new Parts(),canopy=new Parts();
  coat.loft([[-.12,.145,-.31,.185,.22],[-.05,.16,-.31,.19,.26],[.14,.15,-.31,.175,.19]],0xffffff);
  for(const s of [-1,1]) {
    coat.cylinder(s*.215,-.02,.012,.074,.058,.43,6,0xdddddd,0,0,s*.13);
    skin.cylinder(s*.245,-.26,.015,.044,.034,.09,6,0xf0c6a3);
  }
  skin.cylinder(0,.29,.01,.074,.068,.13,7,0xb89a83);
  skin.geometry(new THREE.SphereGeometry(.135,8,6),0,.43,0,0,0,0,0xd1ac94);
  skin.geometry(new THREE.SphereGeometry(.14,8,6,0,Math.PI*2,0,Math.PI*.62),0,.455,.006,0,0,0,0x383238);
  legs.cylinder(0,-.21,.014,.079,.062,.44,6,0x3b414e);
  legs.cylinder(0,-.55,0,.066,.048,.29,6,0x343b48);
  legs.box(0,-.715,-.045,.118,.10,.222,0x292c34);
  canopy.cylinder(0,.64,0,.088,.59,.19,9,0xffffff);
  canopy.cylinder(0,.75,0,.02,.086,.055,9,0xffffff);
  canopy.cylinder(0,.12,0,.016,.016,.83,6,0xa8a7a3);
  return [coat.finish(),skin.finish(),legs.finish(),canopy.finish()];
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
  const routes=[
    [[0,120],[0,-240],[-72,-240],[-72,120]],
    [[0,-240],[0,120],[72,120],[72,-240]],
    [[-144,48],[144,48],[144,-96],[-144,-96]],
    [[72,120],[72,-168],[-144,-168],[-144,120]],
    [[144,-240],[-72,-240],[-72,-24],[144,-24]],
    [[144,120],[144,-168],[0,-168],[0,120]]
  ].map(p=>smoothPath(p,3.15));
  const n=24,traffic=[];
  const train=instances(group,commuterTrain(),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}),4);
  const bMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.34,side:THREE.DoubleSide});
  const gMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.45,metalness:.38,side:THREE.DoubleSide});
  const eMat=new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:THREE.DoubleSide});
  const carGroups=[0,1,2].map(type=>makeCar(type).map((g,i)=>instances(group,g,[bMat,gMat,eMat][i],n/3)));
  for(let i=0;i<n;i++) {
    const type=i%3, idx=Math.floor(i/3),route=routes[i%routes.length];
    const colour=type===2?pick([0x5c8270,0x879697,0x74694b,0x405465]):
      pick([0xb3bcc5,0x8e4047,0x758ca2,0x475262,0xb4a398,0x444553,0xada8a0]);
    carGroups[type][0].setColorAt(idx,new THREE.Color(colour));
    const distance=(Math.floor(i/routes.length)*.25 + [.29,.38,.08,.06,.41,.52][i%6])*route.length;
    traffic.push({type,idx,route,distance,cruise:6+rng()*4.4,speed:0,x:0,z:0,heading:0,radius:type===1?1.55:1.39});
  }
  const pedMat=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide});
  const pedestrians=walkerSites.map(site=>({...site,seed:rng()*15,rate:.45+rng()*.45,scale:.87+rng()*.17,
    umbrella:rng()>.55}));
  const models=pedParts(), coats=instances(group,models[0],pedMat,pedestrians.length);
  const heads=instances(group,models[1],pedMat,pedestrians.length),legs=instances(group,models[2],pedMat,pedestrians.length*2);
  const umbrellas=instances(group,models[3],pedMat,pedestrians.length);
  pedestrians.forEach((p,i)=>{
    coats.setColorAt(i,new THREE.Color(pick([0x566173,0x474c58,0x6d5a59,0x9a8c7d,0x5d6a65,0x41414c,0x7a697b])));
    umbrellas.setColorAt(i,new THREE.Color(pick([0x7a8394,0x8c5a54,0x3c515e,0x676d85,0xa5a6a9])));
  });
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
  function update(dt,time,player,wet=1) {
    const trainX=(time*9.6+202)%448-219;
    for(let n=0;n<4;n++)set(train,n,trainX-n*11.75,8.81,-24,0,-Math.PI/2,0);
    train.instanceMatrix.needsUpdate=true;
    for(const car of traffic) {
      const {route}=car;
      let desired=player?targetSpeed(car,player):car.cruise;
      for(const other of traffic)if(other!==car && desired>0)desired=Math.min(desired,targetSpeed(car,other));
      car.speed=dt===0?car.cruise:THREE.MathUtils.clamp(desired,car.speed-8*dt,car.speed+2.1*dt);
      const next=car.distance=(car.distance+dt*car.speed)%route.length;
      let i=0;while(i<route.path.length-1 && route.cum[i+1]<next)i++;
      const a=route.path[i],b=route.path[(i+1)%route.path.length];
      const t=(next-route.cum[i])/(route.cum[i+1]-route.cum[i]);
      car.x=a.x+(b.x-a.x)*t;car.z=a.y+(b.y-a.y)*t;
      car.heading=Math.atan2(a.x-b.x,a.y-b.y);
      for(const m of carGroups[car.type])set(m,car.idx,car.x,0,car.z,0,car.heading,0);
    }
    for(const g of carGroups)for(const m of g)m.instanceMatrix.needsUpdate=true;
    pedestrians.forEach((p,i)=>{
      const loop=time*p.rate/p.range+p.seed,travel=Math.sin(loop)*p.range;
      const x=p.x+p.dx*travel,z=p.z+p.dz*travel;
      const dir=Math.cos(loop)>=0?1:-1,yaw=Math.atan2(-p.dx*dir,-p.dz*dir);
      const step=Math.sin(time*4.5*p.rate+p.seed), s=p.scale;
      const hip=.22+s*.77+.022*Math.abs(step),chest=hip+.31*s;
      set(coats,i,x,chest,z,0,yaw,.023*step,s);set(heads,i,x,chest,z,0,yaw,0,s);
      for(const side of [-1,1]) {
        const px=x+side*.081*s*Math.cos(yaw),pz=z-side*.081*s*Math.sin(yaw);
        set(legs,2*i+(side+1)/2,px,hip,pz,step*.26*side,yaw,0,s);
      }
      set(umbrellas,i,x+.14,chest+.15*s,z+.04,0,yaw,.07,p.umbrella&&wet>.24?s:0);
    });
    for(const m of [coats,heads,legs,umbrellas])m.instanceMatrix.needsUpdate=true;
  }
  update(0,0,null);
  return {traffic,update};
}

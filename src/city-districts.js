import * as THREE from 'three';
import { seededRandom } from './city-textures.js';

function tile(size,draw) {
  const c=document.createElement('canvas');
  c.width=c.height=size;
  draw(c.getContext('2d'),seededRandom(729));
  const map=new THREE.CanvasTexture(c);
  map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=2;
  return map;
}

export function pavementMap(){
  return tile(256,(c,rand)=>{
    c.fillStyle='#191c22';c.fillRect(0,0,256,256);
    for(let j=0;j<16;j++)for(let i=-1;i<8;i++){
      const x=i*32+(j%2)*16,y=j*16;
      const v=41+Math.floor(rand()*11);
      c.fillStyle='rgb('+v+','+(v+3)+','+(v+8)+')';c.fillRect(x,y,31,15);
      c.fillStyle='rgba(175,191,208,.16)';c.fillRect(x,y,31,1);
    }
    for(let i=0;i<8500;i++){
      c.fillStyle=rand()<.44?'rgba(169,171,174,.085)':'rgba(5,10,19,.18)';
      c.fillRect(rand()*256,rand()*256,rand()*3,1);
    }
  });
}

function canalMap(){
  return tile(512,(c,rand)=>{
    const g=c.createLinearGradient(0,0,512,0);
    for(const [t,col] of [[0,'#0b1521'],[.25,'#162d39'],[.54,'#344655'],[.77,'#16313c'],[1,'#0b1521']])g.addColorStop(t,col);
    c.fillStyle=g;c.fillRect(0,0,512,512);
    for(let j=0;j<21000;j++){
      const x=rand()*512,y=rand()*512;
      const band=(x+Math.sin(y*.23)*3+rand()*17)%82;
      c.fillStyle=band<5?'rgba(231,165,118,.42)':band<11?'rgba(121,205,216,.3)':
        rand()>.53?'rgba(96,127,141,.19)':'rgba(7,18,25,.35)';
      c.fillRect(x,y,rand()*11,rand()*2.4);
    }
  });
}

// Every cross street becomes a bridge. Railings remain beyond the drivable
// shoulder, while the water polygons are shared by the minimap and physics.
export function createWaterfront(tools,zs){
  const {solid,bright,glows,pools,streaks,box,beam,ground,face,group,Batch,colliders,walkers,pavement}=tools;
  const water=[],map=canalMap();
  const river=new Batch(new THREE.MeshStandardMaterial({map,metalness:.44,roughness:.29,envMapIntensity:.55}));
  const center=252;
  for(let i=1;i<zs.length;i++){
    const n=zs[i-1]+8,s=zs[i]-8,z=(n+s)*.5;
    const bounds={minX:224,maxX:280,minZ:n,maxZ:s};
    water.push(bounds);colliders.push(bounds);
    ground(river,center,z,56,56,.047,[0,0,1,2]);
    for(const side of [-1,1]){
      // Tiled quay, metal coping, twin guard rails and recessed bollard lights.
      for(const cross of [true,false]){
        const x=cross?center:center+side*26.35;
        const cz=cross?z+side*26.35:z;
        const along=(u,v)=>cross?[x+u,cz+side*v]:[x+side*v,cz+u];
        const w=cross?49.4:3.3,d=cross?3.3:56;
        box(solid,x,.045,cz,w,.17,d,0x62686f);
        ground(pavement,x,cz,w,d,.223,[0,0,w/5.8,d/5.8]);
        const [rx,rz]=along(0,-1.48);
        for(const h of [.21,.58,1.06]){
          const a=h===.21?.21:.064;
          box(solid,rx,h,rz,cross?49.9:a,a,cross?a:49.9,0x84909b);
        }
        for(let k=-8;k<=8;k++){
          const [px,pz]=along(k*3.1,-1.48);
          box(solid,px,.23,pz,.095,.87,.095,0x74818a);
          if(k%4!==0)continue;
          box(solid,px,.23,pz,.28,1.19,.28,0x5e6a72);
          box(bright,px,1.29,pz,.31,.11,.31,0xffcf97,false);
          face(glows,px,pz,cross?0:-side,cross?-side:0,2.8,.04,2.8,undefined,0xffc787,1.3);
          ground(streaks,px,pz,1.2,5,.055,undefined,0xe8b578);
        }
      }
      walkers.push({x:center+side*26.63,z:z+6,dx:0,dz:side,range:14});
    }
  }
  // Inclined portal pylons carry a fan of illuminated stays.
  // Span the water in both directions with uninterrupted eye-level sight lines.
  for(const [z,colour] of [[-312,0xff8758],[-168,0x7ce3e6],[192,0x9adaff]]){
    for(const e of [-1,1]){
      const px=center+e*15;
      for(const s of [-1,1]){
        const pz=z+s*8.97;
        const top=29.6,tip=z+s*5.15;
        box(solid,px,.22,pz,1.75,2.1,1.32,0x8e969b);
        beam(solid,px,1.9,pz,px,top,tip,.55,0xaab9bd);
        beam(bright,px+e*.57,2.31,pz,px+e*.57,top,tip,.062,colour);
        for(let j=0;j<6;j++){
          const height=top-1.3-j*1.49,sz=tip+s*(top-height)*.138;
          beam(bright,px,height,sz,px-e*(14-j*2.24),.9,z+s*8.94,.039,colour);
          beam(solid,px,height,sz,px+e*(11-j*1.6),.9,z+s*8.94,.047,0xcac8be);
        }
        face(glows,px,tip,1,0,9,top-5,9,undefined,colour,1.28);
        ground(pools,px,z+s*6.7,11,9,.034,undefined,colour);
        ground(streaks,px,z+s*5.9,3.7,16,.036,undefined,colour);
      }
      for(const h of [10.34,28.3]){
        const w=h>15?11:15.8;
        box(solid,px,h,z,.98,.91,w,0x97a6ac);
        box(bright,px,h-.05,z,1,.12,w,colour,false);
      }
      box(solid,px,29.1,z,.19,.76,.18,0x7a808b);
      box(bright,px,29.74,z,.31,.39,.31,0xf75342,false);
    }
  }
  const mesh=river.finish(group);mesh.name='Harbour water';
  return {water,update(time,player){
    mesh.visible=!player||player.x>-42;
    map.offset.y=time*.031;
  }};
}

export function createWheel(tools){
  const {solid,bright,glows,pools,box,beam,ground,face,group,Batch,make,pavement,walkers}=tools;
  const x=-322,z=48,hub=38,rad=32,n=24;
  ground(pavement,x,z,52,118,.223,[0,0,9,21]);
  box(solid,x,.01,z,51,.2,118,0x474756);
  for(const sign of [-1,1]){
    for(const side of [-1,1]){
      const px=x+sign*6,pz=z+side*16;
      box(solid,px,.22,pz,4,2.6,4,0x656a72);
      beam(solid,px,1,pz,x+sign*3.4,hub,z,.71,0x9794a0);
      beam(bright,px+sign*.79,1,pz,x+sign*4.2,hub,z,.089,0xbca6e6);
    }
    face(glows,x+sign*4.45,z,sign,0,15,hub-7.5,15,undefined,0xb476e7,2.1);
    for(let k=0;k<7;k++){
      const pz=z+sign*(6+k*7);
      box(solid,-300,.22,pz,.28,4.48,.26,0x595461);
      box(bright,-300,1.26,pz,.32,3.4,.32,k%2===0?0xff7791:0xa69bea,false);
      ground(pools,-297,pz,11,8,.23,undefined,k%2===0?0xef587b:0x8656c6);
    }
    walkers.push({x:-298,z:z+sign*9,dx:0,dz:sign,range:6});
  }
  beam(solid,x-5,hub,z,x+5,hub,z,1.48,0x9b8a93);
  const ride=new THREE.Group();ride.name='West pier observation wheel';
  ride.position.set(x,hub,z);ride.rotation.y=Math.PI/2;group.add(ride);
  const rim=new Batch(make({toneMapped:false}));
  const pod=new Batch(make());
  box(pod,0,-2.25,0,2.16,.62,2.59,0x9e4257);
  box(pod,0,-1.65,0,2.04,1.18,2.51,0xf8c994);
  box(pod,0,-.47,0,2.23,.26,2.72,0x922c49);
  for(const s of [-1,1]){
    box(pod,0,-1.65,s*1.27,.09,1.24,.09,0x523e49);
    box(pod,0,-.25,s*1.21,.17,.34,.19,0x9a959c);
  }
  for(let j=0;j<n;j++){
    const a=j*Math.PI*2/n,b=(j+1)*Math.PI*2/n;
    const color=j%6<3?0xff658a:0xaa9afa;
    for(const s of [-1,1]){
      for(const r of [rad-1.9,rad]){
        beam(rim,Math.cos(a)*r,Math.sin(a)*r,s*1.55,Math.cos(b)*r,Math.sin(b)*r,s*1.55,.125,color);
      }
      beam(rim,Math.cos(a)*rad,Math.sin(a)*rad,s*1.55,Math.cos(b)*(rad-1.9),Math.sin(b)*(rad-1.9),s*1.55,.076,0xc59ea9);
      beam(rim,0,0,s*3,Math.cos(a)*rad,Math.sin(a)*rad,s*1.55,.047,0xe3b8cd);
    }
    beam(rim,Math.cos(a)*rad,Math.sin(a)*rad,-1.6,Math.cos(a)*rad,Math.sin(a)*rad,1.6,.102,0xc4b0c3);
  }
  const wheel=rim.finish(ride),unit=pod.finish(ride);
  ride.remove(unit);
  const cabins=new THREE.InstancedMesh(unit.geometry,unit.material,n);
  cabins.boundingSphere=new THREE.Sphere(new THREE.Vector3(),rad+4);
  ride.add(cabins);
  const matrix=new THREE.Matrix4();
  return (time,player)=>{
    ride.visible=!player||(player.x-x)**2+(player.z-z)**2<425**2;
    if(!ride.visible)return;
    wheel.rotation.z=time*.036;
    for(let j=0;j<n;j++){
      const a=j*Math.PI*2/n+wheel.rotation.z;
      cabins.setMatrixAt(j,matrix.makeTranslation(Math.cos(a)*rad,Math.sin(a)*rad,0));
    }
    cabins.instanceMatrix.needsUpdate=true;
  };
}

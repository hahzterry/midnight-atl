import * as THREE from 'three';
import { seededRandom, asphaltMaps, facadeMaps, signs, glowMap, stores } from './city-textures.js';
import { createCityLife } from './city-life.js';

const xs=[-144,-72,0,72,144], zs=[-240,-168,-96,-24,48,120];
const half=(x)=>x===0?12:8;
const bounds={minX:-152,maxX:152,minZ:-248,maxZ:128};
const rng=seededRandom(7685);
const between=(a,b)=>a+(b-a)*rng();
const pick=(a)=>a[Math.floor(rng()*a.length)];
const clamp=THREE.MathUtils.clamp;
const rgb=new THREE.Color();

class Batch {
  constructor(material) {
    this.mat=material; this.positions=[]; this.uvs=[]; this.indices=[]; this.colors=[];
  }
  quad(a,b,c,d,uv=[0,0,1,1],color=0xffffff,shade=1) {
    const n=this.positions.length/3;
    this.positions.push(...a,...b,...c,...d);
    this.uvs.push(uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]);
    this.indices.push(n,n+1,n+2,n,n+2,n+3);
    rgb.set(color);
    for(let i=0;i<4;i++) this.colors.push(rgb.r*shade,rgb.g*shade,rgb.b*shade);
  }
  finish(group) {
    if(!this.indices.length) return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uvs,2));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const mesh=new THREE.Mesh(g,this.mat);
    group.add(mesh);
    this.positions=this.indices=this.uvs=this.colors=null;
    return mesh;
  }
}

const face=(batch,x,z,nx,nz,w,y,h,uv,color,shade)=>{
  const dx=nz*w*.5,dz=-nx*w*.5;
  batch.quad([x-dx,y,z-dz],[x+dx,y,z+dz],[x+dx,y+h,z+dz],[x-dx,y+h,z-dz],uv,color,shade);
};
const ground=(batch,x,z,w,d,y=0,uv,color,shade)=>{
  batch.quad([x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2],uv,color,shade);
};
function box(batch,x,y,z,w,h,d,col,lit=true) {
  face(batch,x,z+d/2,0,1,w,y,h,undefined,col,lit?.88:1);
  face(batch,x,z-d/2,0,-1,w,y,h,undefined,col,lit?.7:1);
  face(batch,x+w/2,z,1,0,d,y,h,undefined,col,lit?.74:1);
  face(batch,x-w/2,z,-1,0,d,y,h,undefined,col,lit?.94:1);
  ground(batch,x,z,w,d,y+h,undefined,col);
}
function beam(batch,ax,ay,az,bx,by,bz,r,col) {
  const a=new THREE.Vector3(ax,ay,az), b=new THREE.Vector3(bx,by,bz);
  const n=b.clone().sub(a).normalize(),ref=Math.abs(n.y)>.85?new THREE.Vector3(1,0,0):new THREE.Vector3(0,1,0);
  const u=n.clone().cross(ref).normalize().multiplyScalar(r), v=n.clone().cross(u).normalize().multiplyScalar(r);
  const corners=[u.clone().add(v),v.clone().sub(u),u.clone().add(v).negate(),u.clone().sub(v)];
  for(let i=0;i<4;i++) {
    const j=(i+1)%4;
    batch.quad(a.clone().add(corners[i]).toArray(),a.clone().add(corners[j]).toArray(),b.clone().add(corners[j]).toArray(),b.clone().add(corners[i]).toArray(),undefined,col);
  }
}

export function createCity(scene) {
  const group=new THREE.Group(); group.name='Night city'; scene.add(group);
  const make=(p={})=>new THREE.MeshBasicMaterial({vertexColors:true,...p});
  const solid=new Batch(make()), bright=new Batch(make({toneMapped:false})), 
    facades=facadeMaps().map(map=>new Batch(make({map})));
  const atlases=signs(), panels={};
  for(const [key,a] of Object.entries(atlases)) panels[key]=new Batch(make({map:a.map,toneMapped:false,side:THREE.DoubleSide}));
  const roads=[],colliders=[], walkers=[], buildings=[];
  const roadMaps=asphaltMaps();
  const tarmac=new Batch(new THREE.MeshStandardMaterial({map:roadMaps.color,roughnessMap:roadMaps.roughness,roughness:.72,metalness:.20,vertexColors:true,envMapIntensity:.66,emissive:0x171c29,emissiveIntensity:.43}));
  const glowTexture=glowMap(),streamTexture=glowMap(true);
  const additive=(map,opacity)=>new THREE.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending,vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
  const glows=new Batch(additive(glowTexture,.29)), pools=new Batch(additive(glowTexture,.27)), streaks=new Batch(additive(streamTexture,.67));
  const wires=[];
  const wire=(x,y,z,x2,y2,z2,sag=.5)=>{
    let p=[x,y,z];
    for(let i=1;i<=8;i++) {
      const t=i/8;
      const q=[x+(x2-x)*t,y+(y2-y)*t-4*sag*t*(1-t),z+(z2-z)*t]; wires.push(...p,...q);p=q;
    }
  };
  for(const x of xs) for(let j=1;j<zs.length;j++) roads.push({x1:x,z1:zs[j-1],x2:x,z2:zs[j]});
  for(const z of zs) for(let j=1;j<xs.length;j++) roads.push({x1:xs[j-1],z1:z,x2:xs[j],z2:z});
  ground(tarmac,0,-60,810,850,0,[0,0,105,110]);
  const paint=0xa5a69e, yellow=0xc9a659;
  for(const x of xs) for(let i=1;i<zs.length;i++) {
    const mid=(zs[i-1]+zs[i])/2,len=zs[i]-zs[i-1]-20;
    for(const offset of [-.14,.14]) ground(solid,x+offset,mid,.10,len,.018,undefined,yellow);
    for(const side of [-1,1]) {
      ground(solid,x+side*(half(x)-.36),mid,.13,len,.019,undefined,paint);
      if(x===0) for(let i=-2;i<=2;i++) ground(solid,x+side*5.8,mid+i*9,.16,3.7,.022,undefined,paint);
      ground(solid,x+side*half(x)/2,mid+side*18,1*.14,2,.02,undefined,paint);
    }
    for(const z of [zs[i-1]+11,zs[i]-11]) {
      for(let p=-half(x)+1.15;p<half(x)-.4;p+=1.35) ground(solid,x+p,z,.67,3.1,.026,undefined,0xb3b1a8);
      ground(solid,x+(z<mid?-1:1)*half(x)*.5,z+(z<mid?2.8:-2.8),half(x)-.8,.30,.023,undefined,paint);
    }
  }
  for(const z of zs) for(let i=1;i<xs.length;i++) {
    const left=xs[i-1]+half(xs[i-1]),right=xs[i]-half(xs[i]);
    const m=(left+right)/2,len=right-left;
    ground(solid,m,z,len-3,.13,.018,undefined,yellow);
    for(const dz of [-7.65,7.65]) ground(solid,m,z+dz,len-3,.14,.019,undefined,paint);
    for(const x of [left+2.6,right-2.6]) for(let p=-6.9;p<7.5;p+=1.35) ground(solid,x,z+p,2.8,.65,.027,undefined,0xa4a49f);
  }
  const curb=0x787d84, metal=0x4b5865, darkMetal=0x323c4b, concrete=0x565861;
  function reflection(x,z,nx,nz,sideRoadX,sideRoadZ,front,colour) {
    const rx=nx?sideRoadX-nx*between(1.5,half(sideRoadX)-1):x;
    const rz=nz?sideRoadZ-nz*between(.7,6.7):z;
    ground(streaks,rx,rz,nx?between(1,4.2):front*.46,nx?between(7,20):between(5,11),.032,undefined,colour);
    ground(pools,nx?sideRoadX-nx*(half(sideRoadX)-1):x,nz?sideRoadZ-nz*7:z,
      nx?10:front*.9,nx?front*1.1:10,.031,undefined,colour);
  }
  function building(x,z,w,d,h,nx,nz,roadX,roadZ,downtown) {
    const front=nx?d:w,depth=nx?w:d,fx=x+nx*depth/2,fz=z+nz*depth/2;
    buildings.push({x,z,w,d,h,nx});
    const variant=Math.floor(rng()*facades.length);
    const facade=facades[variant], tint=pick([0xffffff,0xd6dfef,0xd1cde0,0xe0dcda,0xbfcbdc]);
    const u=between(0,.8),v=between(0,.7);
    const wall=(bx,bz,dx,dz,width,shade)=>{
      face(facade,bx,bz,dx,dz,width,.24,h,[u,v,u+width/15.5,v+h/35],tint,shade);
      // Differentiate the blue overhead fill and the mixed light spilling from the street.
      const at=facade.colors.length-12,warm=Math.sin(x*.09+z*.07);
      for(let k=0;k<4;k++){
        const p=at+k*3;
        facade.colors[p]*=k<2?.9+warm*.19:.75;
        facade.colors[p+1]*=k<2?.87:.81;
        facade.colors[p+2]*=k<2?.91-warm*.13:.91;
      }
    };
    wall(x,z+d/2,0,1,w,.85);wall(x,z-d/2,0,-1,w,.76);
    wall(x+w/2,z,1,0,d,.81);wall(x-w/2,z,-1,0,d,1);
    ground(solid,x,z,w,d,h+.24,undefined,0x52565f);
    box(solid,x,h+.24,z,w+.15,.34,d+.15,0x565c68);
    if(h>32) {
      const sh=between(2.8,6);
      box(solid,x,h+.55,z,w*.55,sh,d*.52,0x525964);
      if(rng()>.42) box(solid,x,h+sh+.55,z,.12,between(2,7),.12,0x75818b);
      if(h>56) {
        box(bright,x,h+sh+.54,z,.29,.28,.29,0xf24a45,false);
        ground(glows,x,z,6,6,h+sh+.86,undefined,0xff4834);
      }
      if(variant%3===1) {
        for(let k=-1;k<=1;k++) box(solid,x+k*w*.36,4.15,z,w*.025,h-4,d+.10,0x566270);
      }
    } else {
      box(solid,x+between(-.12,.12)*w,h+.58,z+between(-.15,.15)*d,2.4,.9,1.7,0x626b76);
    }
    if(x+w/2>bounds.minX-12 && x-w/2<bounds.maxX+12 && z+d/2>bounds.minZ-12 && z-d/2<bounds.maxZ+12)
      colliders.push({minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2});
    const store=Math.floor(rng()*stores.length);
    const id=Math.floor(Math.abs(Math.sin(x*.791+z*.13))*17091);
    let store2=(store+5+id%19)%stores.length;
    if(downtown&&x>0&&z>-30&&z<30)store2=z>17?0:z>1?13:5;
    if(downtown&&x<0&&z>-35&&z<16)store2=z<-2?14:6;
    const shopWidth=front*.91,off=.055;
    face(panels.shop,fx+nx*off,fz+nz*off,nx,nz,shopWidth,.40,2.75,atlases.shop.rect(store));
    face(panels.horizontal,fx+nx*.085,fz+nz*.085,nx,nz,shopWidth*.93,3.19,1.02,atlases.horizontal.rect(store));
    // Weather ledge, slim projecting light box and brushed steel pilasters.
    box(solid,fx+nx*.23,3.03,fz+nz*.23,nx?.66:shopWidth,.14,nx?shopWidth:.66,darkMetal);
    for(let side of [-1,1]) {
      const px=fx+nz*side*shopWidth*.49,pz=fz-nx*side*shopWidth*.49;
      box(solid,px+nx*.07,.32,pz+nz*.07,nx?.23:.34,3.86,nx?.34:.23,concrete);
    }
    if(id%4<2) {
      // Fabric shop awnings project over the footpath. Shutters and rails cast deeper bands.
      const aw=front*(id%2?.74:.48),ext=id%2?1.02:1.31;
      const wx=fx+nx*(ext*.5),wz=fz+nz*(ext*.5),ay=2.78;
      const fold=pick([0x7e3737,0x35565a,0xa3957b,0x5e424b]);
      box(solid,wx,ay,wz,nx?ext:aw,.12,nx?aw:ext,fold);
      face(solid,fx+nx*(ext+.01),fz+nz*(ext+.01),nx,nz,aw,ay-.16,.20,undefined,fold,.83);
      for(let k=-1;k<=1;k++){
        const dx=nz*k*aw*.35,dz=-nx*k*aw*.35;
        beam(solid,fx+dx+nx*.1,ay-.4,fz+dz+nz*.1,fx+dx+nx*ext,ay,fz+dz+nz*ext,.026,0x707477);
      }
    }
    if(id%5===2 || (id%5===3&&h<25)) {
      const bw=front*((id%3)*.13+.51),ox=nz*(id%2?-.14:.13)*front,oz=-nx*(id%2?-.14:.13)*front;
      for(let floor=6.65;floor<h-1;floor+=3.7){
        const bx=fx+ox+nx*.48,bz=fz+oz+nz*.48;
        box(solid,bx,floor,bz,nx?.98:bw,.20,nx?bw:.98,0x525362);
        face(solid,bx+nx*.50,bz+nz*.50,nx,nz,bw,floor+.2,.56,undefined,0x3e4858);
        face(solid,bx+nx*.51,bz+nz*.51,nx,nz,bw,floor+.86,.065,undefined,0x85888a);
        for(let k=-1;k<=1;k++)box(solid,bx+nz*k*bw*.4+nx*.48,floor+.65,bz-nx*k*bw*.4+nz*.48,.046,.24,.046,0x69727b);
      }
    }
    if(rng()<(downtown?.88:.42)) {
      const side=rng()>.5?1:-1,ox=nz*side*front*.34,oz=-nx*side*front*.34;
      const signW=between(1.25,2.25), sh=between(4.4,downtown?10.5:7.5);
      const y=between(3.9,6.6),sx=fx+ox+nx*(signW*.5+.38),sz=fz+oz+nz*(signW*.5+.38);
      box(solid,sx,y,sz,nx?signW:.28,sh,nx?.28:signW,0x666573);
      for(const s of [-1,1]) face(panels.vertical,sx+nz*s*.153,sz+nx*s*.153,nz*s,nx*s,signW,y,sh,atlases.vertical.rect(store2));
      box(solid,fx+ox+nx*.26,y+sh*.8,fz+oz+nz*.26,nx?.55:.1,.1,nx?.1:.55,darkMetal);
      const color=stores[store2][2];
      const neon=new THREE.Color(color).lerp(new THREE.Color(stores[store2][3]),.21).multiplyScalar(1.6);
      face(glows,sx+nz*.24,sz+nx*.24,nz,nx,signW*6.6,y-sh*.44,sh*1.9,undefined,neon);
      face(glows,sx+nz*.19,sz+nx*.19,nz,nx,signW*3.7,y-sh*.25,sh*1.5,undefined,color);
      reflection(sx,sz,nx,nz,roadX,roadZ,front,color);
    }
    if(downtown && h>26 && rng()>.48) {
      const sy=Math.min(h-7,between(12,32)),pw=front*.86;
      box(solid,fx+nx*.34,sy-.18,fz+nz*.34,nx?.68:pw+.35,3.6,nx?pw+.35:.68,metal);
      face(panels.horizontal,fx+nx*.69,fz+nz*.69,nx,nz,pw,sy,3.25,atlases.horizontal.rect(store2));
    }
    if(rng()>.45) {
      const px=fx+nx*.7+nz*front*.34, pz=fz+nz*.7-nx*front*.34;
      box(solid,px,.28,pz,nx?.76:1.01,1.93,nx?1.01:.76,pick([0x97413c,0xbac5cb,0x4f6479]));
      face(panels.vending,px+nx*.386,pz+nz*.386,nx,nz,.99,.31,1.86,atlases.vending.rect(id%2));
    }
    if(rng()<(downtown?.61:.25) && fx>-151 && fx<151 && fz>-247 && fz<127) {
      walkers.push({x:fx+nx*between(.85,1.7),z:fz+nz*between(.85,1.7),dx:nz,dz:-nx,range:front*.41});
    }
  }
  const lx=[-216,...xs,216],lz=[-312,...zs,192];
  for(let i=1;i<lx.length;i++) for(let j=1;j<lz.length;j++) {
    const l=lx[i-1]+half(lx[i-1]),r=lx[i]-half(lx[i]),n=lz[j-1]+8,s=lz[j]-8;
    const w=r-l,d=s-n,x=(r+l)/2,z=(n+s)/2;
    box(solid,x,.015,z,w,.19,d,curb);
    ground(solid,x,z,w-.38,d-.38,.22,undefined,0x535966);
    const downtown=lx[i-1]===0||lx[i]===0;
    const west=between(12,17),east=between(12,17),setback=between(2,3.3);
    const street=(nx,nz,start,end,depth,edge,roadX,roadZ,count)=>{
      let edgeA=start;
      for(let k=1;k<=count;k++) {
        const edgeB=k===count?end:(start+(end-start)*k/count+between(-1.5,1.5));
        const span=edgeB-edgeA-.4;
        const f=between(.87,1), bDepth=depth*f;
        const bx=nx?edge-nx*(setback+bDepth/2):(edgeA+edgeB)/2;
        const bz=nz?edge-nz*(setback+bDepth/2):(edgeA+edgeB)/2;
        const height=between(8.3,downtown?36:29)+(rng()>.79?between(10,downtown?43:32):0);
        building(bx,bz,nx?bDepth:span,nx?span:bDepth,height,nx,nz,roadX,roadZ,downtown);
        edgeA=edgeB;
      }
    };
    street(-1,0,n+setback,s-setback,west,l,lx[i-1],z,3);
    street(1,0,n+setback,s-setback,east,r,lx[i],z,3);
    if(w-west-east-setback*2>7) {
      street(0,-1,l+west+setback,r-east-setback,between(11,17),n,x,lz[j-1],1);
      street(0,1,l+west+setback,r-east-setback,between(11,17),s,x,lz[j],1);
    }
  }
  // Rooftop advertising is placed at the ends of varied sight lines.
  for(const [x,z,art] of [[-24,-38,0],[24,-57,1],[-23,-119,3],[27,-184,2],[83,42,1],[-86,-77,2],[28,97,3]]) {
    const candidates=buildings.filter(b=>b.nx && b.h<37);
    const b=candidates.reduce((best,c)=>Math.hypot(c.x-x,c.z-z)<Math.hypot(best.x-x,best.z-z)?c:best);
    const bw=Math.min(b.w*1.05,12.5),bh=bw*.71,by=b.h+1.0,pz=b.z+b.d*.5-.5;
    for(const k of [-1,1]){
      box(solid,b.x+k*bw*.32,b.h+.36,pz,.14,bh+.8,.16,0x59636f);
      beam(solid,b.x+k*bw*.32,b.h+.45,pz-1.4,b.x+k*bw*.32,by+bh*.75,pz,.085,0x66717b);
    }
    box(solid,b.x,by-.16,pz,bw+.26,bh+.32,.31,0x48515b);
    face(panels.bill,b.x,pz+.165,0,1,bw,by,bh,atlases.bill.rect(art));
    for(const k of [-1,0,1]) {
      beam(solid,b.x+k*bw*.32,by-.18,pz+.12,b.x+k*bw*.32,by-.15,pz+.74,.035,0x78828a);
      box(bright,b.x+k*bw*.32,by-.11,pz+.74,.34,.12,.20,0xf3e6c2,false);
    }
  }
  const trimRandom=seededRandom(764);
  function streetTree(x,z) {
    // Clipped street trees with individually clustered sprays of leathery leaves.
    colliders.push({minX:x-.72,maxX:x+.72,minZ:z-.58,maxZ:z+.58});
    box(solid,x,.19,z,1.6,.38,1.35,0x656b71);
    ground(solid,x,z,1.42,1.18,.58,undefined,0x443c35);
    beam(solid,x,.57,z,x+.08,2.75,z-.06,.115,0x5a554e);
    for(let k=0;k<6;k++) {
      const a=k/6*Math.PI*2+.15, cx=x+Math.sin(a)*.68,cz=z+Math.cos(a)*.64,cy=2.65+trimRandom()*.83;
      beam(solid,x+.04,1.55,z,cx,cy,cz,.058,0x585650);
      for(let j=0;j<5;j++){
        const u=j/5*Math.PI*2+trimRandom(),v=trimRandom()*.36;
        const px=cx+Math.sin(u)*v,pz=cz+Math.cos(u)*v,y=cy+trimRandom()*.36;
        const rad=.38+trimRandom()*.24,col=[0x435a51,0x374c47,0x42554a,0x506152,0x3c5149][j];
        for(let n=0;n<5;n++){
          const t=n/5*Math.PI*2,t2=(n+1)/5*Math.PI*2;
          const l=[px+Math.sin(t)*rad,y,pz+Math.cos(t)*rad],r=[px+Math.sin(t2)*rad,y,pz+Math.cos(t2)*rad];
          solid.quad(l,r,[px,y+rad*.66,pz],[px,y+rad*.66,pz],undefined,col);
          solid.quad(r,l,[px,y-rad*.56,pz],[px,y-rad*.56,pz],undefined,col,.75);
        }
      }
    }
  }
  for(const x of xs) for(let i=1;i<zs.length;i++) for(const side of [-1,1]) {
    const z=(zs[i-1]+zs[i])/2,edge=x+side*(half(x)+.7),sign=Math.sign(side);
    const pavement=x+side*(half(x)+1.5);
    for(let j=-8;j<=8;j++){
      ground(solid,pavement,z+j*3.2,2.5,.025,.223,undefined,0x424a54);
    }
    for(const offset of [-21,0,21]){
      const gx=x+side*(half(x)-.56),gz=z+offset;
      ground(solid,gx,gz,.34,1.43,.028,undefined,0x3a4049);
      for(let k=0;k<6;k++)ground(solid,gx,gz-.54+k*.211,.29,.041,.029,undefined,0x60666b);
    }
    if((i+(x+144)/72+(side+1)/2)%3===0)streetTree(pavement,z+15);
    // Street-facing delivery and restaurant placards beside the paving line.
    if(x===0||trimRandom()>.68){
      const mx=edge+sign*1.5,mz=z-5;
      box(solid,mx,.22,mz,.53,.84,.24,0x7d6a59);
      face(panels.vertical,mx,mz+.127,0,1,.47,.33,.66,atlases.vertical.rect((i*2+(side+1)*5)%24));
      if(i%2===0){
        const vx=edge+sign*1.46, vz=z+2;
        box(solid,vx,.23,vz,.76,1.33,.49,0x606c73);
        for(let k=0;k<7;k++)box(solid,vx,.53+k*.068,vz+.25,.51,.021,.012,0x424948);
      }
    }
  }
  function lamp(x,z,nx,nz,high=6.6) {
    const reach=2.0, lx=x+nx*reach,lz=z+nz*reach;
    colliders.push({minX:x-.10,maxX:x+.10,minZ:z-.10,maxZ:z+.10});
    box(solid,x,.19,z,.17,high,.17,0x5d697b);
    box(solid,x,.19,z,.29,.58,.29,metal);
    beam(solid,x,high-.24,z,lx,high+.42,lz,.065,0x718093);
    box(solid,lx,high+.35,lz,nx?.92:.40,.15,nx?.40:.92,0x89959e);
    box(bright,lx,high+.33,lz,nx?.80:.32,.11,nx?.32:.80,0xffe1b3,false);
    face(glows,lx,lz+.07,0,1,5.7,high-2.4,5.7,undefined,0xffd7ab);
    ground(pools,lx+nx*1.1,lz+nz*1.1,10.7,11,.031,undefined,0xffddac);
    ground(streaks,lx+nx*1.1,lz+nz*1.1,2.4,12,.032,undefined,0xffd6ab);
  }
  for(const x of xs) for(let j=1;j<zs.length;j++) for(const s of [-1,1]) {
    const edge=x+s*(half(x)+.64),mid=(zs[j]+zs[j-1])/2;
    lamp(edge,mid+s*9,-s,0);
    const pz=mid-s*14,px=edge+s*.43;
    box(solid,px,.20,pz,.27,9.3,.27,0x524e50);
    box(solid,px,8.8,pz,2.4,.13,.15,0x555e68);
    for(let p=-1;p<=1;p++) {
      box(solid,px+p*.78,8.91,pz,.18,.25,.18,0x82909a);
      if(j<zs.length-1) wire(px+p*.78,9.15,pz,px+p*.78,9.15,pz+72,1.1+Math.abs(p)*.19);
    }
    for(let q=-1;q<=1;q++) {
      const rz=mid+q*3;
      box(solid,edge,.20,rz,.09,.76,.09,0x79828a);
      if(q<1) beam(solid,edge,.85,rz,edge,.85,rz+3,.035,0x9aa1a1);
    }
    if(x===0) {
      ground(solid,edge+s*1.21,mid,.24,47,.228,undefined,0xba9b5d);
      const mx=x+s*5.7,mz=mid+14;
      ground(solid,mx,mz,.19,3,.026,undefined,0xa7aba7);
      solid.quad([mx-.55,.026,mz-1.45],[mx+.55,.026,mz-1.45],[mx,.026,mz-2.6],[mx,.026,mz-2.6],undefined,0xa7aba7);
    }
  }
  function signal(x,z,s) {
    const edge=x+s*(half(x)+.6),sz=z+s*9.9;
    box(solid,edge,.2,sz,.21,6.04,.21,metal);
    beam(solid,edge,6.20,sz,x+s*2.9,6.15,sz,.072,metal);
    const tx=x+s*3.4;
    box(solid,tx,5.57,sz,1.4,.51,.38,0x2b3540);
    for(let j=0;j<3;j++) {
      const c=(j===0?0x5edc9d:0x3c4243);
      box(bright,tx-.44+j*.44,5.67,sz+.20*s,.28,.26,.07,c,false);
    }
    face(glows,tx-.44,sz+.25*s,0,s,1.9,4.88,1.9,undefined,0x76ffbc);
  }
  for(const x of xs) for(const z of zs) {
    signal(x,z,1);signal(x,z,-1);
    if(x===0||x===-72) {
      // Cross-street signals show red while the avenue lamps show green.
      const edge=x+half(x)+.5;
      box(solid,edge,4.4,z+7.1,.35,.95,.43,darkMetal);
      box(bright,edge-.19,5.0,z+7.1,.05,.22,.22,0xff5542,false);
    }
  }
  for (const [idx,z] of [-6,-133,-215].entries()) {
    const edge=-13.1,sx=-4.4;
    box(solid,edge,.2,z,.34,8.05,.34,0x707c85);
    beam(solid,edge,8.19,z,sx+3.9,8.19,z,.11,metal);
    beam(solid,edge,7.3,z,sx+2.0,8.14,z,.068,metal);
    box(solid,sx,6.85,z,6.35,2.4,.26,0x566671);
    face(panels.road,sx,z+.141,0,1,6.18,6.96,2.19,atlases.road.rect(idx));
    face(panels.road,sx,z-.141,0,-1,6.18,6.96,2.19,atlases.road.rect(idx+1));
  }
  // Steel through-girders span the cross street. The piers stand beyond the kerbs.
  const railZ=-24,railY=8.25;
  box(solid,0,railY,railZ,385,.48,5.15,0x383f48);
  for(const side of [-1,1]) {
    const rz=railZ+side*2.47;
    box(solid,0,railY+.19,rz,385,.69,.16,0x465956);
    box(solid,0,railY+.10,rz+side*.12,385,.16,.22,0x546663);
    box(solid,0,railY+.84,rz+side*.10,385,.13,.21,0x6a7972);
    for(let x=-187.5;x<=188;x+=4.5)box(solid,x,railY+.23,rz+side*.12,.075,.59,.09,0x77817a);
    box(solid,0,railY+.48,railZ+side*.73,385,.09,.09,0x73777a);
  }
  for(let x=-179;x<182;x+=18) {
    if(xs.some(street=>Math.abs(x-street)<half(street)+1))continue;
    for(const side of [-1,1]){
      const rz=railZ+side*8.87;
      if(x>bounds.minX&&x<bounds.maxX)colliders.push({minX:x-.5,maxX:x+.5,minZ:rz-.55,maxZ:rz+.55});
      box(solid,x,.21,rz,.75,railY-.22,.84,0x656c70);
      box(solid,x,.21,rz,1.0,.7,1.1,0x7c7f7d);
      beam(solid,x,railY-2.15,rz,x,railY-.09,railZ+side*3.2,.19,0x596866);
    }
    box(solid,x,railY-.44,railZ,.66,.47,18.6,0x4d605c);
    if(Math.abs(x)<92) {
      for(const k of [-2.85,2.85]){box(bright,x,railY-.48,railZ+k,.34,.065,.71,0xffc988,false);
        face(glows,x,railZ+k+.4,0,1,4.1,railY-2.48,4.1,undefined,0xf2b275);}
    }
  }
  // North end landmark, a tapered steel radio mast with two public observation decks.
  const tx=1,tz=-299, stages=[[0,13],[19,8.2],[42,4.4],[66,3.35],[85,2.3],[104,.75]];
  for(let k=1;k<stages.length;k++) {
    const [ya,wa]=stages[k-1],[yb,wb]=stages[k];
    const colour=k%3===0?0xd0c6bb:0xd6633d;
    for(let i=0;i<4;i++) {
      const a=[[1,1],[-1,1],[-1,-1],[1,-1]][i],b=[[1,1],[-1,1],[-1,-1],[1,-1]][(i+1)%4];
      beam(bright,tx+a[0]*wa,ya,tz+a[1]*wa,tx+a[0]*wb,yb,tz+a[1]*wb,.26,colour);
      beam(bright,tx+a[0]*wa,ya,tz+a[1]*wa,tx+b[0]*wb,yb,tz+b[1]*wb,.13,colour);
      beam(bright,tx+b[0]*wa,ya,tz+b[1]*wa,tx+a[0]*wb,yb,tz+a[1]*wb,.13,colour);
      beam(bright,tx+a[0]*wb,yb,tz+a[1]*wb,tx+b[0]*wb,yb,tz+b[1]*wb,.18,colour);
    }
  }
  for(const [y,w] of [[42,13.6],[85,7.9]]) {
    box(solid,tx,y,tz,w,2.8,w,0x644b4c);box(bright,tx,y+1.3,tz,w+.2,.34,w+.2,0xf3b38b,false);
    box(bright,tx,y+2.75,tz,w+.5,.3,w+.5,0xd66744,false);
  }
  for(let i=0;i<7;i++) box(bright,tx,104+i*3.0,tz,.82-i*.085,3.04,.82-i*.085,i%2?0xd1c5b1:0xfa6d50,false);
  face(glows,tx,tz,0,1,7,121,7,undefined,0xff533d);
  // Beyond the playable ring, coarse towers keep a continuous metropolitan horizon.
  for(let i=0;i<76;i++) {
    const a=i/76*Math.PI*2,rad=between(300,438),x=Math.cos(a)*rad,z=-55+Math.sin(a)*rad;
    if(Math.abs(x-tx)<25 && z<tz) continue;
    const w=between(12,27),d=between(12,28),h=between(38,127),f=pick(facades),uv=[0,0,w/17,h/39];
    face(f,x,z+d/2,0,1,w,0,h,uv,0xb8bfd1);face(f,x,z-d/2,0,-1,w,0,h,uv,0xbdc7d5);
    face(f,x+w/2,z,1,0,d,0,h,uv,0xb2bfd3);face(f,x-w/2,z,-1,0,d,0,h,uv,0xaab4cd);
    ground(solid,x,z,w,d,h,undefined,0x505665);
  }
  for(const batch of [tarmac,solid,...facades,...Object.values(panels),bright,pools,streaks,glows]) batch.finish(group);
  const wireGeometry=new THREE.BufferGeometry();
  wireGeometry.setAttribute('position',new THREE.Float32BufferAttribute(wires,3));
  group.add(new THREE.LineSegments(wireGeometry,new THREE.LineBasicMaterial({color:0x303747})));
  const life=createCityLife(group,walkers);
  return {roads,bounds,colliders,traffic:life.traffic,update(dt,time,weather,player){
    const wet=clamp(Number(weather)||0,0,1);
    tarmac.mat.roughness=.88-wet*.44;
    streaks.mat.opacity=.34+wet*.49;pools.mat.opacity=.23+wet*.11;
    life.update(dt,time,player,wet);
  }};
}

import * as THREE from 'three';
import { seededRandom, asphaltMaps, facadeMaps, signs, glowMap, stores } from './city-textures.js';
import { createCityLife } from './city-life.js';
import { bladeAtlas, marqueeAtlas, paintMap, roadAtlas, canopyAtlas, skylineAtlas } from './city-details.js';
import { createWaterfront, createWheel, pavementMap } from './city-districts.js';

const xs=[-288,-216,-144,-72,0,72,144,216,288];
const zs=[-384,-312,-240,-168,-96,-24,48,120,192,264];
const half=(x)=>x===0?12:8;
const bounds={minX:xs[0]-8,maxX:xs.at(-1)+8,minZ:zs[0]-8,maxZ:zs.at(-1)+8};
let rng;
const between=(a,b)=>a+(b-a)*rng();
const pick=(a)=>a[Math.floor(rng()*a.length)];
const clamp=THREE.MathUtils.clamp;
const rgb=new THREE.Color();

class Batch {
  constructor(material,range=Infinity) {
    this.radiusSq=(range+17)**2;
    this.cells=new Map();
    this.spatial=Number.isFinite(range);
    this.mat=material; this.positions=[]; this.uvs=[]; this.indices=[]; this.colors=[];
  }
  quad(a,b,c,d,uv=[0,0,1,1],color=0xffffff,shade=1) {
    const n=this.positions.length/3;
    this.positions.push(...a,...b,...c,...d);
    this.uvs.push(uv[0],uv[1],uv[2],uv[1],uv[2],uv[3],uv[0],uv[3]);
    const list=this.indices;
    list.push(n,n+1,n+2,n,n+2,n+3);
    // Group individual faces into 24 m cells while the coordinates are still
    // available. Long spans and landmark silhouettes are appended last.
    if(this.spatial){
      const x=Math.floor((a[0]+c[0])/48),z=Math.floor((a[2]+c[2])/48);
      const key=x*128+z;
      let cell=this.cells.get(key);
      if(!cell){
        cell={x:x*24+12,z:z*24+12,offsets:[]};
        this.cells.set(key,cell);
      }
      cell.offsets.push(list.length-6);
    }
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
    if(this.cells.size){
      // Compact only indices on a cell boundary. Vertices stay GPU-resident and
      // each material stays a single draw across the entire city.
      const source=g.index.array,indices=new source.constructor(source.length);
      const cells=[...this.cells.values()];
      const radiusSq=this.radiusSq;
      let out=0;
      for(const c of cells){
        c.start=out;
        for(const offset of c.offsets){
          for(let i=0;i<6;i++)indices[out++]=source[offset+i];
        }
        c.end=out;c.offsets=null;
        c.indices=indices.subarray(c.start,c.end);
      }
      // Long spans and landmarks form a static suffix at construction.
      // Place them first in the draw buffer, before the changing district.
      const permanent=source.length-out;
      // Bound each upload by nearby streets. A 64 m tile centre is within
      // 32√2 m of every selection point in that tile, including on its edges.
      const paddedRadiusSq=(Math.sqrt(radiusSq)+32*Math.SQRT2)**2;
      let capacity=permanent;
      const lower=v=>Math.floor(v/64)*64,upper=v=>Math.ceil(v/64)*64;
      for(let x=lower(bounds.minX);x<=upper(bounds.maxX);x+=64)
      for(let z=lower(bounds.minZ);z<=upper(bounds.maxZ);z+=64){
        let count=permanent;
        for(const c of cells)if((x-c.x)**2+(z-c.z)**2<=paddedRadiusSq)count+=c.indices.length;
        capacity=Math.max(capacity,count);
      }
      const visible=new source.constructor(capacity);
      visible.set(source.subarray(out));
      g.setIndex(new THREE.BufferAttribute(visible,1));
      this.select=(x,z)=>{
        // The WebGPU backend promotes Uint16 index buffers to Uint32 at
        // upload. Always retrieve the live array after that first render.
        const target=g.index.array;
        let count=permanent;
        for(const c of cells)if((x-c.x)**2+(z-c.z)**2<radiusSq){
          target.set(c.indices,count);
          count+=c.indices.length;
        }
        mesh.visible=count>0;
        g.setDrawRange(0,count);
        // Three's bundled WebGPU backend passes byte lengths as element
        // counts for ranged writes. Use one full write per district change.
        g.index.needsUpdate=true;
      };
    }
    this.cells=this.positions=this.indices=this.uvs=this.colors=null;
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
  rng=seededRandom(7685);
  const group=new THREE.Group(); group.name='Night city'; scene.add(group);
  const make=(p={})=>new THREE.MeshBasicMaterial({vertexColors:true,...p});
  const solid=new Batch(make({color:0xbfc9d3}),143), bright=new Batch(make({toneMapped:false}),204);
  const pavement=new Batch(make({map:pavementMap()}),138);
  // Variants sharing elevation photography also share a draw call.
  const facadeBatches=new Map();
  const facades=facadeMaps().map(map=>{
    if(!facadeBatches.has(map))facadeBatches.set(map,new Batch(make({map})));
    return facadeBatches.get(map);
  });
  const atlases={...signs(),blade:bladeAtlas(),marquee:marqueeAtlas()}, panels={};
  const decals=roadAtlas();
  const paintBatch=new Batch(make({map:paintMap()}),196);
  const roadDetails=new Batch(make({map:decals.map,transparent:true,depthWrite:false,alphaTest:.18}),100);
  const foliage=canopyAtlas();
  const lanterns=new Batch(make({map:foliage.map,alphaTest:.44,toneMapped:false,side:THREE.DoubleSide}),118);
  function marking(x,z,w,d,y,color) {
    ground(paintBatch,x,z,w,d,y,[0,0,Math.max(.20,w/2.9),Math.max(.20,d/3.7)],color);
  }
  for(const [key,a] of Object.entries(atlases)) panels[key]=new Batch(make({map:a.map,toneMapped:false,side:THREE.DoubleSide}),key==='marquee'||key==='bill'?Infinity:218);
  const roads=[],colliders=[], walkers=[], buildings=[];
  const roadMaps=asphaltMaps();
  const tarmac=new Batch(new THREE.MeshStandardMaterial({map:roadMaps.color,roughnessMap:roadMaps.roughness,normalMap:roadMaps.normal,normalScale:new THREE.Vector2(.17,.17),roughness:.72,metalness:.14,vertexColors:true,envMapIntensity:.34,emissive:0x0f1318,emissiveIntensity:.32}));
  const glowTexture=glowMap(),streamTexture=glowMap(true);
  const additive=(map,opacity)=>new THREE.MeshBasicMaterial({map,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending,vertexColors:true,side:THREE.DoubleSide,toneMapped:false});
  const glows=new Batch(additive(glowTexture,.29),163), pools=new Batch(additive(glowTexture,.27),113), streaks=new Batch(additive(streamTexture,.67),119);
  const contact=new Batch(make({map:glowTexture,transparent:true,depthWrite:false,opacity:.84}),86);
  const shadow=(x,z,w,d,y=.229)=>ground(contact,x,z,w,d,y,undefined,0x000000);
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
  const paint=0xaaa9a0, yellow=0xc3954b;
  for(const x of xs) for(let i=1;i<zs.length;i++) {
    const mid=(zs[i-1]+zs[i])/2,len=zs[i]-zs[i-1]-20;
    const hotelRow=x===-72&&mid>-168&&mid<120;
    if(!hotelRow)for(const offset of [-.14,.14]) marking(x+offset,mid,.10,len,.018,yellow);
    for(const side of [-1,1]) {
      marking(x+side*(half(x)-(hotelRow?1.5:.36)),mid,.13,len,.019,hotelRow?0x646562:paint);
      if(x===0) for(let j=-2;j<=2;j++) marking(x+side*5.8,mid+j*9,.16,3.7,.022,paint);
      const lane=x+side*(x===0?3:3.7);
      const symbol=decals.rect(2);
      if(side<0)symbol.push(...symbol.splice(0,2));
      if(!hotelRow)ground(roadDetails,lane,mid+side*12,1.5,4.5,.025,symbol);
      const cover=x+side*(half(x)-2.2);
      ground(roadDetails,cover,mid-side*11,.95,.95,.021,decals.rect(0));
      if(x===0) {
        const bus=decals.rect(i%2===0?1:3);
        if(side>0)bus.push(...bus.splice(0,2));
        ground(roadDetails,x+side*8.6,mid,2.14,5.7,.026,bus);
        for(const edge of [-1,1])marking(x+side*9+edge*2.12,mid,.085,8.5,.023,0xbb8a55);
      }
    }
    for(const z of [zs[i-1]+11,zs[i]-11]) {
      for(let p=-half(x)+1.15;p<half(x)-.4;p+=1.35)marking(x+p,z,.67,3.1,.026,0xa6a49e);
      marking(x+(z<mid?-1:1)*half(x)*.5,z+(z<mid?2.8:-2.8),half(x)-.8,.30,.023,paint);
    }
  }
  for(const z of zs) for(let i=1;i<xs.length;i++) {
    const left=xs[i-1]+half(xs[i-1]),right=xs[i]-half(xs[i]);
    const m=(left+right)/2,len=right-left;
    marking(m,z,len-3,.13,.018,yellow);
    for(const dz of [-7.65,7.65])marking(m,z+dz,len-3,.14,.019,paint);
    for(const x of [left+2.6,right-2.6])for(let p=-6.9;p<7.5;p+=1.35)marking(x,z+p,2.8,.65,.027,0x959690);
    for(const side of [-1,1])ground(roadDetails,m+side*8,z+side*5.8,.95,.95,.022,decals.rect(0));
  }
  const curb=0x555861, metal=0x4b5865, darkMetal=0x323c4b, concrete=0x565861;
  function reflection(x,z,nx,nz,sideRoadX,sideRoadZ,front,colour) {
    const rx=nx?sideRoadX-nx*between(1.5,half(sideRoadX)-1):x;
    const rz=nz?sideRoadZ-nz*between(.7,6.7):z;
    ground(streaks,rx,rz,nx?between(1,4.2):front*.46,nx?between(7,20):between(5,11),.032,undefined,colour);
    ground(pools,nx?sideRoadX-nx*(half(sideRoadX)-1):x,nz?sideRoadZ-nz*7:z,
      nx?10:front*.9,nx?front*1.1:10,.031,undefined,colour);
  }
  function building(x,z,w,d,h,nx,nz,roadX,roadZ,downtown,streetZ) {
    const front=nx?d:w,depth=nx?w:d,fx=x+nx*depth/2,fz=z+nz*depth/2;
    buildings.push({x,z,w,d,h,nx});
    const variant=Math.floor(rng()*facades.length);
    const hotel=nx!==0&&roadX===-72&&z>-168&&z<120;
    const westShade=hotel&&nx>0;
    const hero=hotel&&!westShade&&z>5&&z<20;
    const facade=facades[hotel?(westShade?0:hero?3:1):variant];
    const paint=pick([0xffffff,0xd6dfef,0xd1cde0,0xe0dcda,0xbfcbdc]);
    const tint=hero?0xffdac1:paint;
    const u=between(0,.8),v=between(0,.7);
    const wall=(bx,bz,dx,dz,width,shade)=>{
      // Keep the first commercial storey above its fascia. Recessed side
      // walls receive considerably less light than the pavement-facing bays.
      const base=hotel?-.17:v;
      const light=westShade?.55:hero?1.34:hotel?.98:1;
      face(facade,bx,bz,dx,dz,width,.24,h,[u,base,u+width/15.5,base+h/35],tint,shade*light);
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
    if(hero){
      // Two occupied storeys over the pharmacy. Fit the lit office bays
      // between the slab edges rather than cutting a window at the fascia.
      const width=front-.5;
      for(const [floor,left,bottom,right,top] of [
        [4.72,.03,.136,.75,.198],[8.23,.14,.346,.83,.418]
      ]){
        if(floor+2.28>h)continue;
        face(facade,fx+nx*.016,fz,nx,0,width,floor,2.28,
          [left,bottom,right,top],0xffc399,1.83);
        for(const y of [floor-.048,floor+2.28]){
          box(solid,fx+nx*.076,y,fz,.16,.055,width,0x454247);
          face(bright,fx+nx*.162,fz,nx,0,width,y+.039,.031,undefined,0xb48f86,.41);
        }
        for(let k=-3;k<=3;k++){
          const along=k*width/6;
          face(solid,fx+nx*.066,fz+along,nx,0,.073,floor,2.28,undefined,0x24232a);
        }
      }
    }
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
    const randomStore=Math.floor(rng()*stores.length);
    // The downtown avenue is curated to avoid mirrored shops across the road.
    const centerFront=nx!==0&&roadX===0;
    const nightlife=roadX<=-72;
    const nearStation=centerFront&&z>-16&&z<40;
    const storefront=nearStation?(nx>0?[3,19,9]:[13,7,4]):null;
    const stationStore=storefront?storefront[z<5?0:z<20?1:2]:randomStore;
    const block=Math.floor((z+168)/72);
    const hotelBay=block*3+Math.min(2,Math.max(0,Math.floor(((z+168)%72-10)/17)));
    const store=hotel?(westShade?[6,9,3,8,13,18,6,3,8,21,6,18]:[4,9,13,3,4,7,6,4,1,9,13,4])[hotelBay]:stationStore;
    const id=Math.floor(Math.abs(Math.sin(x*.791+z*.13))*17091);
    let store2=hotel?[1,4,6,10,11,13,15,16,19,21,4,6][hotelBay]:(store+5+id%19)%stores.length;
    if(downtown&&x>0&&z>-30&&z<30)store2=z>17?0:z>1?13:5;
    if(downtown&&x<0&&z>-35&&z<16)store2=z<-2?14:6;
    const shopWidth=front*.965,off=.074;
    const closed=westShade&&(z>1&&z<41||id%3===0);
    const bayWidth=front>13?Math.min(5.2,shopWidth*.29):0;
    const glassWidth=shopWidth-bayWidth;
    const shift=(id%2?1:-1)*bayWidth*.5;
    const glassX=fx+nz*shift,glassZ=fz-nx*shift;
    const exterior=store===5||store===7||store===13||store===17;
    const signTint=hotel&&!westShade?0xb4ebee:exterior?0xff693f:stores[store][2];
    // Ambient occlusion beneath the rain ledges and along the base of the glass.
    for(const k of [-1,0,1]){
      const along=k*front*.32;
      shadow(fx+nx*.20+nz*along,fz+nz*.20-nx*along,nx?4.8:front*1.28,nx?front*1.28:4.8);
    }
    // Per-bay metal mullions restore a physical frame in front of the glass texture.
    if(!closed&&(centerFront||hotel||id%3===0)) {
      for(const k of [-1,0,1]) {
        const offset=k*glassWidth*.242+shift;
        const sx=fx+nx*.125+nz*offset,sz=fz+nz*.125-nx*offset;
        box(solid,sx,.29,sz,nx?.086:.068,2.78,nx?.068:.086,0x323237);
      }
      ground(pools,fx+nx*1.3,fz+nz*1.3,nx?5.6:front*.86,nx?front*.86:5.6,.239,undefined,signTint,1.7);
      face(glows,fx+nx*.135,fz+nz*.135,nx,nz,front*1.67,1.6,4.6,undefined,signTint,.6);
    }
    const addBlade=hotel||(nearStation?z<18:(centerFront&&id%3!==0)||(nx&&roadX!==0&&id%(roadX<=-216?2:7)===1));
    if(addBlade) {
      // Tall script tubes face the oncoming traffic, with the sign ends turned toward the shops.
      const district=centerFront?0:nightlife?4:8;
      const hotelPanel=(westShade?[3,9,5,1,2,6,0,4,7,3,0,5]:[1,4,0,2,0,9,1,0,2,4,1,2])[hotelBay];
      const panel=hotel?hotelPanel:nearStation?(nx>0?(z<5?5:3):(z<5?0:1)):district+(id%4);
      const pw=hero?1.49:1.03+(id%3)*.128,ph=hero?6.9:pw*(4.48+(id%4)*.27);
      const y=hero?3.74:nearStation?4.17:4.23+(id%2)*1.33;
      const offAlong=hero?-1.56:nx*front*.30;
      const reach=hotel?2.05:1.12;
      const sx=fx+nx*(pw*.5+reach),sz=fz+offAlong;
      const tint=panel<2?0xf40829:[2,4,7,9,10].includes(panel)?0xcdecec:nightlife?0xe45375:0x5cbadb;
      for(const height of [y+.42,y+ph-.42])box(solid,fx+nx*reach*.5,height,sz,reach+.14,.077,.097,0x373e46);
      box(solid,sx,y-.045,sz,pw+.085,ph+.09,.205,0x30353d);
      for(const side of [-1,1])face(panels.blade,sx,sz+side*.109,0,side,pw,y,ph,atlases.blade.rect(panel),0xffffff,closed?.28:panel<2?1.64:1.14);
      face(glows,sx,sz+.14,0,1,pw*4.2,y-ph*.23,ph*1.43,undefined,tint,closed?.27:1.24);
      // Spill from the suspended blades onto the wet window wall and bracing.
      if(hotel||centerFront){
        face(glows,fx+nx*.17,sz,nx,0,pw*7,y-ph*.45,ph*1.86,undefined,tint,closed?.34:hero?1.53:2.16);
        face(bright,fx+nx*.11,sz,nx,0,.044,y+.18,ph*.9,undefined,tint,.43);
      }
      const sourceX=roadX-nx*(half(roadX)-2.1);
      ground(streaks,sourceX,sz,2.65,15,.033,undefined,tint,1.65);
      ground(pools,sourceX,sz,9.1,12,.032,undefined,tint,1.12);
    }
    if(nx&&!closed&&(nightlife&&id%3===0&&exterior||centerFront&&exterior&&store!==13)) {
      const stringLength=front*.62;
      const y=2.82;
      const sx=fx+nx*1.42;
      beam(solid,sx,y+.08,fz-stringLength*.5,sx,y+.08,fz+stringLength*.5,.028,0x463b39);
      for(let k=-4;k<=4;k++){
        const sz=fz+k*stringLength/8,drop=.05+.055*Math.cos(k*.75);
        face(lanterns,sx,sz,nx,0,.39,y-.56-drop,.56,foliage.rect(0),0xffffff,1.46);
        face(lanterns,sx,sz,0,1,.32,y-.56-drop,.56,foliage.rect(0),0xffcfb9,1.03);
        face(glows,sx+nx*.20,sz,nx,0,1.6,y-1.12-drop,1.6,undefined,0xff512c,1.32);
      }
      ground(pools,sx,fz,5.4,stringLength*1.42,.24,undefined,0xe74822,2.3);
    }
    // A narrow service door or closed shutter sits beside the recessed
    // glazed display. Use the real door width instead of stretching the shop.
    const strength=westShade?.46:hotel?1.12:.83+(id%4)*.069;
    face(panels.shop,glassX+nx*off,glassZ+nz*off,nx,nz,glassWidth,.265,2.82,
      closed?atlases.shop.bay(id%3):atlases.shop.rect(store),0xffffff,strength);
    face(panels.horizontal,glassX+nx*.115,glassZ+nz*.115,nx,nz,glassWidth,3.19,.99,
      atlases.horizontal.rect(store),0xffffff,closed?.115:strength*.78);
    if(bayWidth){
      const sign=Math.sign(shift),dx=fx-sign*nz*glassWidth*.5,dz=fz+sign*nx*glassWidth*.5;
      const tile=closed?3:hotel?(id%2?4:6):id%8;
      face(panels.shop,dx+nx*.055,dz+nz*.055,nx,nz,bayWidth,.27,3.86,atlases.shop.bay(tile),0xffffff,strength);
      const u=dx+sign*nz*bayWidth*.5,v=dz-sign*nx*bayWidth*.5;
      face(solid,u+nx*.17,v+nz*.17,nx,nz,.16,.23,4.01,undefined,0x27272b);
      face(solid,u+nx*.18,v+nz*.18,nx,nz,.017,.26,3.95,undefined,0x8b9093);
    }
    if(!closed&&(hotel||centerFront||id%7===2)){
      const tone=exterior||[9,21,3].includes(store)?0xffda9e:0xd4ffff;
      const tubeCount=glassWidth<8?2:4;
      for(let k=0;k<tubeCount;k++){
        const along=glassWidth*((k+.5)/tubeCount-.5),u=glassX+nz*along,v=glassZ-nx*along;
        face(bright,u+nx*.52,v+nz*.52,nx,nz,glassWidth*.78/tubeCount,2.976,.055,undefined,tone,2.6);
        face(glows,u+nx*.54,v+nz*.54,nx,nz,glassWidth*2/tubeCount,2.16,1.65,undefined,tone,1.48);
      }
      ground(pools,glassX+nx*2.5,glassZ+nz*2.5,nx?7:glassWidth,nx?glassWidth:7,.234,undefined,tone,1.53);
    }
    // Weather ledge, slim projecting light box and brushed steel pilasters.
    box(solid,fx+nx*.23,3.03,fz+nz*.23,nx?.66:shopWidth,.14,nx?shopWidth:.66,darkMetal);
    for(let side of [-1,1]) {
      const px=fx+nz*side*shopWidth*.49,pz=fz-nx*side*shopWidth*.49;
      box(solid,px+nx*.07,.32,pz+nz*.07,nx?.23:.34,3.86,nx?.34:.23,concrete);
    }
    if(id%4<2) {
      // Fabric shop awnings project over the footpath. Shutters and rails cast deeper bands.
      const aw=front*(id%2?.74:.48),ext=hotel&&nx<0?.28:id%2?1.02:1.31;
      const wx=fx+nx*(ext*.5),wz=fz+nz*(ext*.5),ay=2.78;
      const canvasColor=pick([0x65302d,0x243f43,0x5f5b53,0x43303a]);
      const fold=hotel?0x1a2125:canvasColor;
      box(solid,wx,ay,wz,nx?ext:aw,.12,nx?aw:ext,fold);
      face(solid,fx+nx*(ext+.01),fz+nz*(ext+.01),nx,nz,aw,ay-.16,.20,undefined,fold,.83);
      for(let k=-1;k<=1;k++){
        const dx=nz*k*aw*.35,dz=-nx*k*aw*.35;
        beam(solid,fx+dx+nx*.1,ay-.4,fz+dz+nz*.1,fx+dx+nx*ext,ay,fz+dz+nz*ext,.026,0x707477);
      }
    }
    if(!hotel&&(id%5===2 || (id%5===3&&h<25))) {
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
      const randomSide=rng()>.5?1:-1;
      const side=addBlade?1:randomSide,ox=nz*side*front*.34,oz=-nx*side*front*.34;
      const signW=between(.92,1.47), sh=Math.min(signW*5.15,between(4.2,downtown?8.2:7.2));
      const y=between(3.9,6.6),sx=fx+ox+nx*(signW*.5+.38),sz=fz+oz+nz*(signW*.5+.38);
      box(solid,sx,y,sz,nx?signW:.28,sh,nx?.28:signW,0x383841);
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
    const drinks=rng();
    if(drinks>.45) {
      // Consume the same seeded choice across blocks, including empty bays.
      const version=pick([0,1]);
      if(drinks>(hotel?.78:.67)&&!closed&&store!==4){
        const along=bayWidth?-Math.sign(shift)*(glassWidth*.5-bayWidth*.27):front*.35;
        const px=fx+nx*.52+nz*along,pz=fz+nz*.52-nx*along;
        shadow(px,pz,3.8,3.8);
        box(solid,px,.24,pz,nx?.68:1.01,1.83,nx?1.01:.68,version?0x888f94:0x852931);
        face(panels.vending,px+nx*.347,pz+nz*.347,nx,nz,.99,.26,1.79,atlases.vending.rect(version));
        ground(pools,px+nx*.58,pz+nz*.58,2.7,2.7,.234,undefined,0xd2efec,.85);
      }
    }
    // A second shop wraps around each outside corner. The original building's side
    // elevation meets the cross street here, and otherwise has blank windows at ground level.
    if(nx&&zs.includes(streetZ)&&Math.abs(x)<314){
      const dir=Math.sign(streetZ-z),edge=z+dir*d/2,sz=edge+dir*.082;
      const shop=(store+7+(id%3))%stores.length;
      const span=w*.935;
      face(panels.shop,x,sz,0,dir,span,.31,2.81,atlases.shop.rect(shop),0xffffff,.82);
      face(panels.horizontal,x,sz+dir*.04,0,dir,span,3.19,.91,atlases.horizontal.rect(shop),0xffffff,.88);
      box(solid,x,3.05,sz+dir*.17,span,.13,.52,0x292f39);
      for(const off of [-.49,0,.49])box(solid,x+off*span,.25,sz+dir*.037,.14,3.87,.13,0x37383e);
      const sx=x+nx*w*.31,sideZ=sz+dir*1.2;
      if(id%2===0||streetZ===-96){
        const partner=(shop+8)%stores.length;
        box(solid,sx,4.3,sideZ,.24,5.17,1.46,0x41434c);
        for(const side of [-1,1])face(panels.vertical,sx+.13*side,sideZ,side,0,1.4,4.34,5.10,atlases.vertical.rect(partner));
        face(glows,sx+.19,sideZ,1,0,6,2.32,9.2,undefined,stores[partner][2],1.5);
      }
      ground(pools,x,sz+dir*1.42,w*.96,6,.24,undefined,stores[shop][2],1.8);
      ground(streaks,x,sz+dir*5.2,10,3.6,.031,undefined,stores[shop][2],.72);
      if(Math.abs(x)<bounds.maxX && id%3!==0)walkers.push({x,z:sz+dir*1.6,dx:dir,dz:0,range:span*.37});
    }
    if(rng()<(downtown?.61:.25) && fx>-151 && fx<151 && fz>-247 && fz<127) {
      walkers.push({x:fx+nx*between(.85,1.7),z:fz+nz*between(.85,1.7),dx:nz,dz:-nx,range:front*.41});
    }else if((Math.abs(fx)>=151||fz<=-247||fz>=127)&&id%3===0&&Math.abs(fx)<299&&fz>-397&&fz<277){
      walkers.push({x:fx+nx*1.4,z:fz+nz*1.4,dx:nz,dz:-nx,range:front*.38});
    }
  }
  const lx=[-360,...xs,360],lz=[-456,...zs,336];
  // Generate the existing central neighbourhood first, preserving its seeded
  // buildings and signs. The last row of blocks closes the distant skyline.
  for(const inner of [true,false])for(let i=1;i<lx.length;i++)for(let j=1;j<lz.length;j++) {
    if((lx[i-1]>=-216&&lx[i]<=216&&lz[j-1]>=-312&&lz[j]<=192)!==inner)continue;
    if(lx[i-1]===216 && lz[j-1]>=zs[0] && lz[j]<=zs.at(-1))continue;
    if(lx[i]===-288 && (lz[j]===48||lz[j-1]===48))continue;
    const l=lx[i-1]+half(lx[i-1]),r=lx[i]-half(lx[i]),n=lz[j-1]+8,s=lz[j]-8;
    const w=r-l,d=s-n,x=(r+l)/2,z=(n+s)/2;
    box(solid,x,.015,z,w,.19,d,curb);
    ground(solid,x,z,w-.38,d-.38,.22,undefined,0x3e434d);
    ground(pavement,x,z,w-.38,d-.38,.221,[0,0,w/5.8,d/5.8]);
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
        let height=between(8.3,downtown?36:29)+(rng()>.79?between(10,downtown?43:32):0);
        if(!inner){
          if(bx>280)height=height*.68+3; // lower-scale waterfront buildings
          if(bx<-200&&Math.abs(bz-48)<83)height=Math.min(height,14.5);
          if(bz<-320&&Math.abs(bx)>64)height*=1.57;
        }
        const crossStreet=k===1?lz[j-1]:k===count?lz[j]:null;
        building(bx,bz,nx?bDepth:span,nx?span:bDepth,height,nx,nz,roadX,roadZ,downtown,crossStreet);
        edgeA=edgeB;
      }
    };
    const bays=inner||downtown||x<-200?3:2;
    street(-1,0,n+setback,s-setback,west,l,lx[i-1],z,bays);
    street(1,0,n+setback,s-setback,east,r,lx[i],z,bays);
    if(w-west-east-setback*2>7) {
      street(0,-1,l+west+setback,r-east-setback,between(11,17),n,x,lz[j-1],1);
      street(0,1,l+west+setback,r-east-setback,between(11,17),s,x,lz[j],1);
    }
  }
  // Freestanding illuminated entrance trusses identify each neighbourhood from the street.
  function entrance(x,z,index,colour) {
    const edge=half(x)+.67,y=index===0?7.55:6.54,span=2*edge;
    for(const side of [-1,1]){
      const px=x+edge*side;
      colliders.push({minX:px-.21,maxX:px+.21,minZ:z-.22,maxZ:z+.22});
      box(solid,px,.20,z,.38,y+1,.48,0x373b41);
      box(solid,px,.20,z,.54,1.2,.61,0x54545a);
      for(const off of [-.105,.105])box(bright,px+off,1.42,z+.249,.034,y-1.26,.032,colour,false);
      beam(solid,px,y-1.53,z,px-side*1.7,y,z,.112,0x39383e);
    }
    const width=Math.min(span*.61,11.6),height=width*.188;
    for(const dy of [0,.53]){
      box(solid,x,y+dy,z,span,.17,.39,0x393e46);
      box(bright,x,y+dy+.018,z+.204,span,.037,.021,colour,false);
    }
    for(let k=-8;k<8;k++){
      const px=x+k*edge/8;
      beam(solid,px,y+.08,z,px+edge/8,y+.64,z,.038,0x505661);
    }
    box(solid,x,y-.36,z,width+.16,height+.14,.66,0x525456);
    for(const side of [-1,1]){
      face(panels.marquee,x,z+side*.339,0,side,width,y-.29,height,atlases.marquee.rect(index),0xffffff,2.3);
      face(glows,x,z+side*.37,0,side,width*1.68,y-1.9,5.5,undefined,colour,1.55);
    }
    ground(streaks,x,z,9.8,13,.034,undefined,colour,.67);
  }
  entrance(0,-62,0,0xff4a2d);
  entrance(-72,-139,1,0xe3485b);
  entrance(72,-115,2,0x4adce8);
  entrance(-144,-140,1,0xe75a73);
  entrance(144,72,2,0x69bfc1);
  entrance(-216,82,1,0xdf55a4);
  entrance(216,-137,2,0x5dddc4);
  // Each route ends at a visible works barrier instead of an invisible wall.
  function closure(x,z,nx,nz,width) {
    const along=(offset,depth=0)=>[x+offset*nz+depth*nx,z-offset*nx+depth*nz];
    box(solid,x,.07,z,nx?.38:width,.76,nx?width:.38,0x454952);
    for(let offset=-width*.5+.58;offset<width*.5;offset+=1.18){
      const [a,b]=along(offset,.20);
      face(bright,a,b,nx,nz,1.12,.45,.26,undefined,0xd6d0c0);
      face(bright,a+nx*.012,b+nz*.012,nx,nz,.59,.45,.26,undefined,0xbb4f34);
    }
    for(const sign of [-1,0,1]){
      const [a,b]=along(sign*width*.38);
      box(solid,a,.73,b,.115,.57,.115,0x45444a);
      box(bright,a,1.30,b,.19,.168,.19,0xff8a27,false);
      face(glows,a+nx*.12,b+nz*.12,nx,nz,2.4,.16,2.4,undefined,0xff6e26,2);
    }
  }
  for(const x of xs) {
    closure(x,bounds.minZ-.3,0,1,half(x)*2);
    closure(x,bounds.maxZ+.3,0,-1,half(x)*2);
  }
  for(const z of zs) {
    closure(bounds.minX-.3,z,1,0,16);
    closure(bounds.maxX+.3,z,-1,0,16);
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
  function streetTree(x,z,tall=false) {
    // Clipped street trees with individually clustered sprays of leathery leaves.
    colliders.push({minX:x-.72,maxX:x+.72,minZ:z-.58,maxZ:z+.58});
    shadow(x,z,7.2,7.4);
    box(solid,x,.19,z,1.6,.38,1.35,0x656b71);
    ground(solid,x,z,1.42,1.18,.58,undefined,0x443c35);
    const lift=tall?1.85:0,spread=tall?1.46:.91;
    beam(solid,x,.57,z,x+.08,2.75+lift,z-.06,.108,0x3b3532);
    for(let k=0;k<5;k++) {
      const a=k/5*Math.PI*2+.15;
      const cx=x+Math.sin(a)*spread,cz=z+Math.cos(a)*spread,cy=2.65+lift+trimRandom()*.92;
      beam(solid,x+.04,1.74+lift*.6,z,cx,cy,cz,.046,0x3b3432);
      for(let j=0;j<3;j++){
        const u=a+j*2.52+trimRandom(),v=trimRandom()*.6;
        const px=cx+Math.sin(u)*v,pz=cz+Math.cos(u)*v,y=cy+trimRandom()*.84;
        const r=spread*(.82+trimRandom()*.45);
        const tint=tall?0xc9d6d5:0xf1f5eb;
        for(const rot of [u,u+Math.PI/2]){
          face(lanterns,px,pz,Math.sin(rot),Math.cos(rot),r*2.28,y-r,r*2,
            foliage.rect(1+(j+k)%3),tint,tall?.77:1.08);
        }
      }
    }
  }
  for(const z of [-150,-68,-5,18,76])streetTree(-80.98,z,true);
  for(const x of xs) for(let i=1;i<zs.length;i++) for(const side of [-1,1]) {
    const z=(zs[i-1]+zs[i])/2,edge=x+side*(half(x)+.7),sign=Math.sign(side);
    const pavement=x+side*(half(x)+1.5);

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
    shadow(x,z,2.6,2.6);
    box(solid,x,.19,z,.17,high,.17,0x5d697b);
    box(solid,x,.19,z,.29,.58,.29,metal);
    beam(solid,x,high-.24,z,lx,high+.42,lz,.065,0x718093);
    box(solid,lx,high+.35,lz,nx?.92:.40,.15,nx?.40:.92,0x89959e);
    box(bright,lx,high+.33,lz,nx?.80:.32,.11,nx?.32:.80,0xffe1b3,false);
    face(glows,lx,lz+.07,0,1,5.7,high-2.4,5.7,undefined,0xffd7ab);
    ground(pools,lx+nx*1.1,lz+nz*1.1,10.7,11,.031,undefined,0xffddac);
    ground(streaks,lx+nx*1.1,lz+nz*1.1,2.4,12,.032,undefined,0xffd6ab);
  }
  // Repeating brushed guard rails down the hotel strip, with occasional
  // gaps for shop access and clear crosswalks at both ends of each block.
  for(const z of [-132,-60,12,84])for(const side of [-1,1]){
    const u=-72+side*8.23;
    for(const offset of [-21,-12,11,20]){
      const v=z+offset;
      for(const post of [-3.52,0,3.52])box(solid,u,.20,v+post,.075,1.03,.075,0x44474b);
      for(const height of [.53,1.18])box(solid,u,height,v,.084,.062,7.13,0x525255);
      box(bright,u,1.237,v,.074,.012,7.14,side===1?0x9ca8a7:0x665450,false);
    }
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
    if(x===0)ground(solid,edge+s*1.21,mid,.24,47,.228,undefined,0x957547);
  }
  function signal(x,z,s) {
    const edge=x+s*(half(x)+.6),sz=z+s*9.9;
    box(solid,edge,.2,sz,.21,6.04,.21,metal);
    beam(solid,edge,6.20,sz,x+s*2.9,6.15,sz,.072,metal);
    const tx=x+s*3.4;
    box(solid,tx,5.57,sz,1.4,.51,.38,0x2b3540);
    face(panels.road,tx,sz+.196*s,0,s,1.38,5.58,.50,atlases.road.rect(4),0xffffff,1.53);
    face(glows,tx-.46*s,sz+.25*s,0,s,2.1,4.79,2.1,undefined,0x76ffbc,1.36);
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
    const edge=-13.1,sx=-6.95;
    box(solid,edge,.2,z,.34,8.05,.34,0x707c85);
    beam(solid,edge,8.19,z,sx+3.9,8.19,z,.11,metal);
    beam(solid,edge,7.3,z,sx+2.0,8.14,z,.068,metal);
    box(solid,sx,6.85,z,6.35,2.4,.26,0x566671);
    face(panels.road,sx,z+.141,0,1,6.18,6.96,2.19,atlases.road.rect(idx));
    face(panels.road,sx,z-.141,0,-1,6.18,6.96,2.19,atlases.road.rect(idx+1));
  }
  // Steel through-girders span the cross street. The piers stand beyond the kerbs.
  const railZ=-24,railY=8.25;
  solid.spatial=false;
  box(solid,0,railY,railZ,710,.48,5.15,0x383f48);
  for(const side of [-1,1]) {
    const rz=railZ+side*2.47;
    box(solid,0,railY+.19,rz,710,.69,.16,0x465956);
    box(solid,0,railY+.10,rz+side*.12,710,.16,.22,0x546663);
    box(solid,0,railY+.84,rz+side*.10,710,.13,.21,0x6a7972);
    for(let x=-351;x<351;x+=4.5){
      face(panels.road,x+2.25,rz+side*.088,0,side,4.5,railY+.22,.62,atlases.road.rect(5));
    }
    box(solid,0,railY+.48,railZ+side*.73,710,.09,.09,0x73777a);
  }
  for(let x=-341;x<348;x+=18) {
    shadow(x,railZ,66,24,.030);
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
  // Lamps on the cantilevered maintenance walk break up the dark span.
  for(const side of [-1,1]){
    const rz=railZ+side*2.76;
    for(const x of [-84,-78,-72,-66,-60]){
      box(solid,x,railY-.14,rz,1.26,.18,.53,0x202630);
      face(bright,x,rz+side*.276,0,side,1.06,railY-.14,.083,undefined,0xffe5bf,2.36);
      face(glows,x,rz+side*.28,0,side,6.8,railY-3.48,6.8,undefined,0xffd799,1.04);
      ground(pools,x,rz,6.5,8.4,.031,undefined,0xffd5af,.88);
    }
  }
  // Station nameplate, deck lights and maintenance walkway above the central crossing.
  for(const side of [-1,1]){
    const rz=railZ+side*2.7;
    box(solid,0,railY-.66,rz,10.7,1.85,.2,0x354148);
    face(panels.marquee,0,rz+side*.105,0,side,10.56,railY-.60,1.72,atlases.marquee.rect(3),0xffffff,1.34);
    face(glows,0,rz+side*.12,0,side,16,railY-2.8,6.3,undefined,0x5ab597,.86);
    for(let i=-6;i<=6;i++){
      const x=i*5.8;
      box(bright,x,railY-.22,rz,.84,.092,.19,0xffeba8,false);
      face(glows,x,rz+side*.19,0,side,3.0,railY-1.68,3.02,undefined,0xffcf7c);
      ground(pools,x,rz,6.6,7.1,.032,undefined,0xffc782,.97);
    }
  }
  // North end landmark, a tapered steel radio mast with two public observation decks.
  bright.spatial=false;glows.spatial=false;
  const tx=1,tz=-441, stages=[[0,13],[19,8.2],[42,4.4],[66,3.35],[85,2.3],[104,.75]];
  for(let k=1;k<stages.length;k++) {
    const [ya,wa]=stages[k-1],[yb,wb]=stages[k];
    const colour=k%3===0?0xffd7b4:0xff6836;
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
  // Set lit offices immediately beyond each work zone so the long avenues
  // terminate in occupied windows even in heavy rain. One shared draw.
  const skyline=skylineAtlas();
  const horizon=new Batch(make({map:skyline.map,fog:false}));
  for(const [index,x] of xs.entries())for(const side of [-1,1]){
    if(x===0&&side===-1)continue; // Keep the radio mast visible.
    const z=side===1?bounds.maxZ+1.5:bounds.minZ-1.5;
    for(let k=-1;k<=1;k++){
      const style=(index+2*k+side+4)%4;
      const height=58+(index*13+side*9+k*23+80)%54;
      face(horizon,x+k*19+side*4,z,0,-side,19,0,height,skyline.rect(style),0xffffff,k?.74:.92);
    }
  }
  // Beyond the playable ring, coarse towers keep a continuous metropolitan horizon.
  for(let i=0;i<145;i++) {
    const a=i/145*Math.PI*2,rad=between(419,524)/Math.max(Math.abs(Math.cos(a)),Math.abs(Math.sin(a))),x=Math.cos(a)*rad,z=-55+Math.sin(a)*rad;
    if(Math.abs(x-tx)<25 && z<tz) continue;
    const w=between(12,27),d=between(12,28),h=between(38,127),f=pick(facades),uv=[0,0,w/17,h/39];
    face(f,x,z+d/2,0,1,w,0,h,uv,0xb8bfd1);face(f,x,z-d/2,0,-1,w,0,h,uv,0xbdc7d5);
    face(f,x+w/2,z,1,0,d,0,h,uv,0xb2bfd3);face(f,x-w/2,z,-1,0,d,0,h,uv,0xaab4cd);
    ground(solid,x,z,w,d,h,undefined,0x505665);
  }
  const tools={solid,bright,glows,pools,streaks,box,beam,ground,face,group,Batch,make,colliders,walkers,pavement};
  const wheel=createWheel(tools);
  const canal=createWaterfront(tools,zs);
  const selectors=[];
  for(const batch of [tarmac,pavement,paintBatch,roadDetails,contact,lanterns,solid,horizon,...facadeBatches.values(),...Object.values(panels),bright,pools,streaks,glows]){
    const mesh=batch.finish(group);
    if(batch===contact&&mesh)mesh.renderOrder=-1;
    if(mesh && (batch===tarmac || batch===paintBatch || batch===roadDetails ||
      batch===contact || batch===streaks || batch===pools))mesh.layers.set(1);
    if(batch.select)selectors.push(batch.select);
  }
  let activeX,activeZ;
  function selectDistrict(x,z){
    const cx=Math.round(x/16)*16,cz=Math.round(z/16)*16;
    if(cx===activeX&&cz===activeZ)return;
    activeX=cx;activeZ=cz;
    for(const select of selectors)select(cx,cz);
  }
  selectDistrict(3,22);
  const wireGeometry=new THREE.BufferGeometry();
  wireGeometry.setAttribute('position',new THREE.Float32BufferAttribute(wires,3));
  const cables=new THREE.LineSegments(wireGeometry,new THREE.LineBasicMaterial({color:0x303747}));
  cables.layers.set(2);
  group.add(cables);
  // Commuters cluster around the station and restaurant entrances in groups rather
  // than following a regular grid. Keep all walking paths inside the pavement.
  for(const side of [-1,1])for(const surface of [12.55,13.36]){
    for(const center of [27,11,-8,-43,-69])for(let j=0;j<2;j++){
      walkers.push({x:side*surface,z:center+j*3.3+(surface>13?1.4:-1.4),dx:0,dz:j%2===0?1:-1,range:1.3+trimRandom()*.8});
    }
  }
  for(const x of [-144,-72,72,144])for(const z of [-123,-56,14,86])for(const side of [-1,1]){
    walkers.push({x:x+side*9.1,z,dx:0,dz:side,range:4.5});
  }
  const life=createCityLife(group,walkers);
  return {roads,bounds,colliders,water:canal.water,traffic:life.traffic,update(dt,time,weather,player){
    if(player)selectDistrict(player.x,player.z);
    wheel(time,player);canal.update(time,player);
    const wet=clamp(Number(weather)||0,0,1);
    tarmac.mat.roughness=.88-wet*.44;
    streaks.mat.opacity=.34+wet*.49;pools.mat.opacity=.23+wet*.11;
    life.update(dt,time,player,wet);
  }};
}

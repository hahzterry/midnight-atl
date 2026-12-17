import * as T from 'three';

function randomField(seed) {
  const data = new Float32Array(32 ** 3);
  let state = seed;
  for (let i=0;i<data.length;i++) {
    state = (Math.imul(state,1664525)+1013904223)>>>0;
    data[i]=state/4294967296;
  }
  const at=(x,y,z)=>data[(x&31)+32*((y&31)+32*(z&31))];
  const mix=(a,b,t)=>a+(b-a)*t;
  const fade=t=>t*t*(3-2*t);
  return (x,y,z)=>{
    const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);
    const a=fade(x-ix),b=fade(y-iy),c=fade(z-iz);
    return mix(mix(mix(at(ix,iy,iz),at(ix+1,iy,iz),a),mix(at(ix,iy+1,iz),at(ix+1,iy+1,iz),a),b),
               mix(mix(at(ix,iy,iz+1),at(ix+1,iy,iz+1),a),mix(at(ix,iy+1,iz+1),at(ix+1,iy+1,iz+1),a),b),c);
  };
}

// Integrate transmittance through a noisy cloud slab once. The sky rotates with the wind.
function nightSky() {
  const canvas=document.createElement('canvas'); canvas.width=512; canvas.height=192;
  const ctx=canvas.getContext('2d'), img=ctx.createImageData(canvas.width,canvas.height), noise=randomField(27);
  for(let y=0;y<canvas.height;y++) {
    const lat=(.5-(y+.5)/canvas.height)*Math.PI, dy=Math.sin(lat), horiz=Math.cos(lat);
    for(let x=0;x<canvas.width;x++){
      const a=(x+.5)/canvas.width*Math.PI*2,dx=horiz*Math.cos(a),dz=horiz*Math.sin(a);
      const horizon=Math.exp(-Math.max(0,dy)*3.8), moon=Math.max(0,dx*.48+dy*.52-dz*.7);
      let transmit=1,light=0;
      if(dy>0) for(let j=0;j<12;j++){
        const t=(2.5+j*.23)/Math.max(.085,dy);
        const nx=dx*t*.81+7,ny=dy*t*.81,nz=dz*t*.81;
        const density=Math.max(0,noise(nx,ny,nz)*.76+noise(nx*2.7,ny*2.7,nz*2.7)*.24-.41);
        const extinction=Math.exp(-density*.7);
        light+=transmit*(1-extinction)*(.6+.35*moon);
        transmit*=extinction;
      }
      const i=4*(y*canvas.width+x),base=6+horizon*22, silver=moon**34*22;
      img.data[i]=base+light*19+silver; img.data[i+1]=base+5+light*21+silver;
      img.data[i+2]=base+13+light*24+silver; img.data[i+3]=255;
    }
  }
  ctx.putImageData(img,0,0);
  const tex=new T.CanvasTexture(canvas); tex.colorSpace=T.SRGBColorSpace;
  return {canvas,tex};
}

export function createEnvironment(scene) {
  const {canvas,tex}=nightSky();
  const sphere=new T.Mesh(new T.SphereGeometry(650,40,18),new T.MeshBasicMaterial({map:tex,side:T.BackSide,fog:false,depthWrite:false,toneMapped:false}));
  sphere.renderOrder=-20; scene.add(sphere);
  const probe=document.createElement('canvas'); probe.width=768;probe.height=256;
  const ctx=probe.getContext('2d');ctx.drawImage(canvas,0,0,768,256);
  let seed=7604;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let x=0;x<768;){
    const w=6+Math.floor(random()*21), h=14+random()*66;
    ctx.fillStyle='#18202a';ctx.fillRect(x,131-h,w,h);
    for(let yy=133-h;yy<130;yy+=4)for(let xx=x+1;xx<x+w-1;xx+=4)if(random()>.41){
      ctx.fillStyle=random()>.34?'#a1b4be':'#ffd69c';ctx.fillRect(xx,yy,2,1.5);
    }
    const sign=['#fc5144','#dee8fa','#f4b57d','#84bcba'][Math.floor(random()*4)];
    ctx.fillStyle=sign;ctx.fillRect(x,112,2+random()*3,17);ctx.globalAlpha=.37;ctx.fillRect(x,134,3,20+random()*25);ctx.globalAlpha=1;x+=w;
  }
  // Long shop fluorescents and their softer bounce below the horizon give
  // the curved fenders and carbon edges a broad highlight between sign glints.
  for(let i=0;i<14;i++){
    const x=i*55,w=24+random()*27,y=102+random()*16;
    const colour=i%4===0?'#ff4235':i%3===0?'#ffe6c3':'#f6ffff';
    ctx.fillStyle=colour;
    ctx.globalAlpha=.86;ctx.fillRect(x,y,w,3);
    ctx.globalAlpha=.38;ctx.fillRect(x,y+4,w,1);
    ctx.globalAlpha=.19;ctx.fillRect(x,248-y,w,7);ctx.globalAlpha=1;
  }
  const env=new T.CanvasTexture(probe);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;scene.environmentIntensity=.85;
  return {env,update(dt,player){sphere.position.set(player.x,0,player.z);sphere.rotation.y+=dt*.002;}};
}

export function createRain(scene) {
  const count=1340,positions=new Float32Array(count*6),drops=[];
  let state=13;
  function rand(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
  for(let i=0;i<count;i++)drops.push([rand()*36,rand()*16,rand()*36,12+rand()*7,.011+rand()*.016]);
  const geo=new T.BufferGeometry();
  const attr=new T.BufferAttribute(positions,3);
  attr.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',attr);
  const mat=new T.LineBasicMaterial({color:0xbfd1df,transparent:true,depthWrite:false});
  const lines=new T.LineSegments(geo,mat);
  lines.layers.set(1);lines.frustumCulled=false;lines.renderOrder=8;scene.add(lines);
  const wrap=v=>v-36*Math.floor(v/36+.5);
  return (time,wet,cam,p)=>{
    lines.visible=wet>.12;
    if(!lines.visible)return;
    const visible=Math.floor(count*wet);
    const cx=cam.position.x,cz=cam.position.z;
    const gust=1.7*time+Math.sin(time*.79);
    for(let i=0;i<visible;i++){
      const [x,y,z,speed,exposure]=drops[i],k=i*6;
      // World-space rain with wind and a short streak from relative velocity.
      const dx=wrap(x-gust-cx),dz=wrap(z-time*.8-cz);
      const yy=(y-time*speed)%16;
      const height=yy<0?yy+16:yy;
      const trail=exposure*Math.min(1,(dx*dx+dz*dz)*.1);
      positions[k]=cx+dx;positions[k+1]=height;positions[k+2]=cz+dz;
      positions[k+3]=positions[k]+(p.vx+1.7)*trail;
      positions[k+4]=height+speed*trail;
      positions[k+5]=positions[k+2]+(p.vz+.8)*trail;
    }
    geo.setDrawRange(0,visible*2);
    mat.opacity=.109+.123*wet;
    attr.needsUpdate=true;
  };
}

// The first two channels perturb reflection coordinates, blue stores pooling.
// All octaves wrap at 32 cells, so neither a normal nor a puddle has a seam.
function asphaltField(){
  const n=256,bytes=new Uint8Array(n*n*4),noise=randomField(397);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=32*i/n,z=32*j/n,k=(i+j*n)*4;
    bytes[k]=255*noise(4*x,4*z,0);
    bytes[k+1]=255*(.6*noise(2*x,5*z,11)+.4*noise(3*x,2*z,19));
    bytes[k+2]=255*(.72*noise(x,z,7)+.28*noise(x*3,z*3,16));
    bytes[k+3]=255;
  }
  const field=new T.DataTexture(bytes,n,n);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.minFilter=T.LinearMipmapLinearFilter;
  field.magFilter=T.LinearFilter;
  field.generateMipmaps=true;field.needsUpdate=true;
  return field;
}

export function createRoadMirror(scene,city,camera) {
  const target=new T.Object3D();target.rotation.x=-Math.PI/2;target.position.y=.012;scene.add(target);
  const mirror=T.reflector({target,resolution:.43,bounces:false});
  // Don't shade rain, road overlays, contact shadows and tyre spray twice.
  const layers=mirror.getVirtualCamera(camera).layers;
  layers.set(0);
  const amount=T.uniform(.6),clock=T.uniform(0),field=asphaltField();
  const world=T.positionWorld.xz;
  const base=T.texture(field,world.mul(T.vec2(.027,.012)));
  const ripple=T.texture(field,world.mul(.081).add(T.vec2(clock,clock.mul(.54))));
  const grain=base.rg.sub(.5).add(ripple.rg.sub(.5).mul(amount));
  const pooling=base.b.mul(1.73).sub(.34).clamp(.06,1);
  const grit=T.texture(field,world.mul(.38));
  const slope=grain.mul(T.vec2(.005,.019)).add(grit.rg.sub(.5).mul(T.vec2(.006,.029)))
    .mul(T.float(1.12).sub(pooling.mul(.82)));
  mirror.uvNode=T.screenUV.flipX().add(slope);
  const fresnel=T.float(1).sub(T.normalView.dot(T.positionViewDirection).abs()).pow(2.1);
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false});
  material.colorNode=mirror.rgb;
  material.opacityNode=pooling.mul(.79).add(.19).mul(grit.b.mul(.6).add(.7))
    .mul(fresnel.mul(.69).add(.125)).mul(amount).clamp(0,.91);
  const b=city.bounds,mesh=new T.Mesh(new T.PlaneGeometry(b.maxX-b.minX,b.maxZ-b.minZ),material);
  mesh.position.set((b.minX+b.maxX)/2,.012,(b.minZ+b.maxZ)/2);mesh.rotation.x=-Math.PI/2;mesh.renderOrder=0;scene.add(mesh);
  mesh.layers.set(1);
  return (wet,on,time=0,cinema=false)=>{
    if(cinema)layers.enable(2);else layers.disable(2);
    amount.value=wet;clock.value=time*.017;
    mesh.visible=on&&wet>.15;
  };
}

function lightTexture() {
  const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(48,48,0,48,48,48);g.addColorStop(0,'#ffffffff');g.addColorStop(.3,'#ffffffad');g.addColorStop(.7,'#ffffff39');g.addColorStop(1,'#ffffff00');ctx.fillStyle=g;ctx.fillRect(0,0,96,96);return new T.CanvasTexture(c);
}
// Low-angle headlamps spread into a broad beam with a soft cut-off. Light
// from the four rear lamps scatters in the water film on the tarmac. Use
// world UVs so the grain stays on the road when the vehicle steers or slides.
export function carLighting(scene) {
  const rig=new T.Group();scene.add(rig);
  const field=asphaltField(), world=T.positionWorld.xz;
  const grit=T.texture(field,world.mul(.93)).r;
  const rough=T.texture(field,world.mul(.175)).g;
  const wetness=T.uniform(0),brake=T.uniform(0),reverse=T.uniform(0);
  const strip=(distance,radius)=>T.float(1).sub(distance.abs().div(radius)).max(0).pow(2);
  function wash(z,width,depth,colour,intensity){
    const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending});
    material.colorNode=colour;
    material.opacityNode=intensity;
    const mesh=new T.Mesh(new T.PlaneGeometry(width,depth),material);
    mesh.rotation.x=-Math.PI/2;mesh.position.set(0,.046,z);mesh.renderOrder=3;
    mesh.layers.set(1);
    rig.add(mesh);
  }
  const u=T.uv().x.sub(.5).abs(),v=T.uv().y;
  const track=rough.sub(.5).mul(.14).add(grit.sub(.5).mul(.087));
  const x=u.mul(3.5).add(track);
  const distance=v.oneMinus();
  const spread=distance.mul(.26).add(.16);
  const optics=strip(x.sub(.47),spread).add(strip(x.sub(.69),spread));
  const scatter=grit.pow(4).mul(rough.mul(5).add(1)).add(.026);
  const envelope=distance.mul(8).min(1).mul(v.pow(1.7));
  const red=optics.mul(scatter).mul(wetness.mul(.64).add(.06)).add(strip(x.sub(.59),.85).mul(.033));
  wash(4.33,3.5,4.82,T.mix(T.vec3(1,.015,.009),T.vec3(.79,.7,.62),reverse.mul(.63)),
    red.mul(envelope).mul(brake.mul(2.4).add(1)));
  const beam=strip(u.mul(11).sub(.64),v.mul(4.2).add(.97));
  const throwLight=v.mul(6).min(1).mul(v.oneMinus().pow(1.25));
  wash(-12.5,11,21,T.vec3(.73,.86,1),beam.mul(throwLight).mul(rough.mul(.09).add(grit.mul(.065))).mul(.83));
  const head=new T.SpotLight(0xe6f2ff,87,45,.49,.6,1.4);
  head.position.set(0,.7,-1.8);head.target.position.set(0,0,-20);rig.add(head,head.target);
  return (p,wet)=>{
    rig.position.set(p.x,0,p.z);rig.rotation.y=p.heading;
    wetness.value=wet;brake.value=p.brake;reverse.value=p.gear===-1?1:0;
  };
}

// Ring buffers bound the cost of tyre spray and keep recent rubber on the road.
export function createTyreEffects(scene) {
  const capacity=96,tracks=320,particles=[],positions=new Float32Array(tracks*18);
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(positions,3);pos.setUsage(T.DynamicDrawUsage);geo.setAttribute('position',pos);
  const normals=new Float32Array(positions.length);
  for(let i=1;i<normals.length;i+=3)normals[i]=1;
  geo.setAttribute('normal',new T.BufferAttribute(normals,3));
  const rubber=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x06080c,side:T.DoubleSide,transparent:true,opacity:.43,depthWrite:false}));
  rubber.layers.set(1);rubber.frustumCulled=false;rubber.renderOrder=4;scene.add(rubber);
  const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:lightTexture(),color:0xa8b3bd,transparent:true,opacity:.13,depthWrite:false,
  }),capacity);
  mist.layers.set(1);mist.instanceMatrix.setUsage(T.DynamicDrawUsage);mist.frustumCulled=false;mist.renderOrder=6;scene.add(mist);
  const matrix=new T.Object3D();let previous=null,cursor=0,points=0,delay=0;
  const wheel=(p,side)=>[p.x+Math.sin(p.heading)*1.32+Math.cos(p.heading)*side*.84,
    p.z+Math.cos(p.heading)*1.32-Math.sin(p.heading)*side*.84];
  return (dt,p,wet,camera)=>{
    const spacing=previous?Math.hypot(p.x-previous.x,p.z-previous.z):0;
    const drifting=p.slip>.34&&Math.abs(p.speed)>4;
    if(previous&&spacing<4&&drifting&&previous.drifting){
      if(spacing>.25){
        for(const side of [-1,1]){
          const a=wheel(previous,side),b=wheel(p,side),length=Math.max(.001,Math.hypot(b[0]-a[0],b[1]-a[1]));
          const nx=(b[1]-a[1])*.11/length,nz=(a[0]-b[0])*.11/length;
          const v=[[a[0]-nx,a[1]-nz],[a[0]+nx,a[1]+nz],[b[0]+nx,b[1]+nz],[a[0]-nx,a[1]-nz],[b[0]+nx,b[1]+nz],[b[0]-nx,b[1]-nz]];
          for(let j=0;j<6;j++){const i=18*cursor+j*3;positions[i]=v[j][0];positions[i+1]=.043;positions[i+2]=v[j][1];}
          cursor=(cursor+1)%tracks;points=Math.min(tracks,points+1);
        }
        pos.needsUpdate=true;previous=null;
      }
    }else{previous=null;}
    if(!previous)previous={x:p.x,z:p.z,heading:p.heading,drifting};
    geo.setDrawRange(0,points*6);rubber.visible=points>0;
    const strength=Math.min(1,Math.abs(p.speed)/18)*(wet*.7+p.slip*.65);
    delay-=dt;
    if(strength>.16&&delay<=0){
      for(const side of [-1,1]){
        const [x,z]=wheel(p,side);
        particles.push({x,z,y:.12,age:0,life:.25+Math.random()*.38,size:(.15+Math.random()*.29)*strength,
          dx:Math.sin(p.heading)*2.5+Math.cos(p.heading)*side,dz:Math.cos(p.heading)*2.5-Math.sin(p.heading)*side});
      }
      delay=.035;
    }
    let live=0;
    for(const q of particles){
      q.age+=dt;if(q.age>=q.life||live>=capacity)continue;
      particles[live]=q;q.x+=dt*q.dx;q.z+=dt*q.dz;q.y+=dt*(.45+strength*.55);
      const k=q.age/q.life;matrix.position.set(q.x,q.y,q.z);matrix.quaternion.copy(camera.quaternion);
      matrix.scale.setScalar(q.size*(.6+2.8*k)*(1-k));matrix.updateMatrix();mist.setMatrixAt(live++,matrix.matrix);
    }
    particles.length=live;mist.count=live;mist.visible=live>0;if(live)mist.instanceMatrix.needsUpdate=true;
  };
}

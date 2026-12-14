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
  const env=new T.CanvasTexture(probe);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;scene.environmentIntensity=.85;
  return {env,update(dt,player){sphere.position.set(player.x,0,player.z);sphere.rotation.y+=dt*.002;}};
}

export function createRain(scene) {
  const count=720,positions=new Float32Array(count*6),drops=[];
  for(let i=0;i<count;i++)drops.push([Math.random()*34-17,Math.random()*22,Math.random()*40-20,.33+Math.random()*.35]);
  const geo=new T.BufferGeometry();const attr=new T.BufferAttribute(positions,3); attr.setUsage(T.DynamicDrawUsage);geo.setAttribute('position',attr);
  const mat=new T.LineBasicMaterial({color:0xbfd1df,transparent:true,opacity:.26,depthWrite:false});
  const lines=new T.LineSegments(geo,mat);lines.frustumCulled=false;lines.renderOrder=8;scene.add(lines);
  return (time,wet,cam)=>{
    lines.visible=wet>.12;if(!lines.visible)return;
    const visible=Math.floor(count*wet);geo.setDrawRange(0,visible*2);lines.position.copy(cam.position);
    for(let i=0;i<visible;i++){
      const [x,y,z,l]=drops[i],k=i*6,yy=((y-time*17)%22+22)%22-7;
      const xx=((x+yy*.13+17)%34+34)%34-17;
      positions[k]=xx;positions[k+1]=yy;positions[k+2]=z;positions[k+3]=xx+.13*l;positions[k+4]=yy+l;positions[k+5]=z+.04*l;
    }
    mat.opacity=.10+.12*wet;attr.needsUpdate=true;
  };
}

// One mirror camera serves the entire street grid. Noise breaks up the
// reflected radiance and a grazing-angle term keeps head-on asphalt dark.
export function createRoadMirror(scene,city) {
  const target=new T.Object3D();target.rotation.x=-Math.PI/2;target.position.y=.012;scene.add(target);
  const mirror=T.reflector({target,resolution:.38,bounces:false});
  const world=T.positionWorld.xz;
  const waves=T.sin(world.x.mul(3.4).add(world.y.mul(1.8))).mul(.0007);
  mirror.uvNode=T.screenUV.flipX().add(T.vec2(waves,waves.mul(.6)));
  const amount=T.uniform(.6);
  const fresnel=T.float(1).sub(T.normalView.dot(T.positionViewDirection).abs()).pow(2.1);
  const noise=T.mx_noise_float(world.mul(T.vec2(.86,.18))).mul(.45).add(.52).clamp(.03,1);
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false});
  material.colorNode=mirror.rgb;material.opacityNode=noise.mul(fresnel.mul(.47).add(.09)).mul(amount);
  const b=city.bounds,mesh=new T.Mesh(new T.PlaneGeometry(b.maxX-b.minX,b.maxZ-b.minZ),material);
  mesh.position.set((b.minX+b.maxX)/2,.012,(b.minZ+b.maxZ)/2);mesh.rotation.x=-Math.PI/2;mesh.renderOrder=0;scene.add(mesh);
  return (wet,on)=>{amount.value=wet;mesh.visible=on&&wet>.15;};
}

function lightTexture() {
  const c=document.createElement('canvas');c.width=c.height=96;const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(48,48,0,48,48,48);g.addColorStop(0,'#ffffffff');g.addColorStop(.3,'#ffffffad');g.addColorStop(.7,'#ffffff39');g.addColorStop(1,'#ffffff00');ctx.fillStyle=g;ctx.fillRect(0,0,96,96);return new T.CanvasTexture(c);
}
export function carLighting(scene) {
  const rig=new T.Group();scene.add(rig);const tex=lightTexture();
  const patch=(x,z,w,d,color,opacity,additive)=>{
    const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map:tex,color,transparent:true,opacity,depthWrite:false,blending:additive?T.AdditiveBlending:T.NormalBlending}));
    m.rotation.x=-Math.PI/2;m.position.set(x,.047,z);m.renderOrder=3;rig.add(m);return m;
  };
  patch(0,.05,2.8,5.7,0x000000,.9,false);
  const a=patch(-.72,3.25,1.1,4.7,0xff1c0e,.4,true), b=patch(.72,3.25,1.1,4.7,0xff1c0e,.4,true);
  patch(-.58,-6.5,2.8,11,0xc6ddef,.27,true);patch(.58,-6.5,2.8,11,0xc6ddef,.27,true);
  const head=new T.SpotLight(0xdceaff,105,45,.49,.6,1.4);head.position.set(0,.7,-1.8);head.target.position.set(0,0,-20);rig.add(head,head.target);
  return p=>{rig.position.set(p.x,0,p.z);rig.rotation.y=p.heading;a.material.opacity=b.material.opacity=.32+.48*p.brake;};
}

// Ring buffers bound the cost of tyre spray and keep recent rubber on the road.
export function createTyreEffects(scene) {
  const capacity=96,tracks=320,particles=[],positions=new Float32Array(tracks*18);
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(positions,3);pos.setUsage(T.DynamicDrawUsage);geo.setAttribute('position',pos);
  const rubber=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x06080c,side:T.DoubleSide,transparent:true,opacity:.43,depthWrite:false}));
  rubber.frustumCulled=false;rubber.renderOrder=4;scene.add(rubber);
  const mist=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:lightTexture(),color:0xa8b3bd,transparent:true,opacity:.13,depthWrite:false,
  }),capacity);
  mist.instanceMatrix.setUsage(T.DynamicDrawUsage);mist.frustumCulled=false;mist.renderOrder=6;scene.add(mist);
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

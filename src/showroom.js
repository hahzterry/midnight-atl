import * as T from 'three';

function softboxes() {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const ctx=canvas.getContext('2d');
  const fall=ctx.createLinearGradient(0,0,0,512);
  fall.addColorStop(0,'#818993');fall.addColorStop(.42,'#19222c');
  fall.addColorStop(.5,'#39404a');fall.addColorStop(1,'#0f131a');
  ctx.fillStyle=fall;ctx.fillRect(0,0,1024,512);
  for(const [x,y,w,h,tint] of [[30,148,286,16,'#fffbf6'],[340,172,155,13,'#bde0ff'],[51,76,300,45,'#dce2e9'],[655,82,204,47,'#fff1e5'],[810,219,162,9,'#f8f6f2'],[200,224,10,32,'#ff4627']]){
    ctx.fillStyle=tint;ctx.fillRect(x,y,w,h);
  }
  const tex=new T.CanvasTexture(canvas);
  tex.mapping=T.EquirectangularReflectionMapping;tex.colorSpace=T.SRGBColorSpace;
  return tex;
}

function softShadow(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  const g=ctx.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'#000');g.addColorStop(.56,'#000e');g.addColorStop(1,'#0000');
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);
  const plane=new T.Mesh(new T.PlaneGeometry(3.7,6.4),new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthWrite:false}));
  plane.rotation.x=-Math.PI/2;plane.position.y=.008;
  return plane;
}

export function createShowroom(renderer) {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.1,90);
  scene.background=new T.Color(0x080c11);
  scene.environment=softboxes();
  scene.environmentIntensity=1.3;
  scene.fog=new T.FogExp2(0x0e1721,.055);
  scene.add(new T.HemisphereLight(0xd5e7ff,0x77726d,1.65));
  for(const [x,y,z,color,intensity] of [[-5,6,3,0xffe7d8,4],[4,3,-4,0x96c1e1,3],[2,2,5,0xffb89b,1.6]]){
    const light=new T.DirectionalLight(color,intensity);light.position.set(x,y,z);scene.add(light);
  }
  const floor=new T.Mesh(new T.PlaneGeometry(90,90),new T.MeshStandardMaterial({color:0x232c35,roughness:.37,metalness:.44}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.08;scene.add(floor);
  const material=new T.MeshStandardMaterial({color:0x242b32,metalness:.48,roughness:.38});
  const deck=new T.Mesh(new T.CylinderGeometry(3.7,3.73,.1,100),material);
  deck.position.y=-.05;scene.add(deck,softShadow());
  const ring=new T.Mesh(new T.TorusGeometry(3.53,.009,5,136),new T.MeshBasicMaterial({color:0xe93529}));
  ring.rotation.x=Math.PI/2;ring.position.y=.006;scene.add(ring);
  // A curved light wall gives every angle a horizon and a distinct rim light.
  const wall=new T.Mesh(new T.CylinderGeometry(12,12,8,80,1,true),
    new T.MeshBasicMaterial({color:0x141c26,side:T.BackSide}));
  wall.position.y=3.92;scene.add(wall);
  const shape=new T.BoxGeometry(.075,3.6,.055);
  const glow=new T.MeshBasicMaterial({color:0xd7eee8});
  for(let i=0;i<36;i++){
    const a=i*Math.PI/18;
    const strip=new T.Mesh(shape,glow);
    strip.position.set(Math.sin(a)*11.7,2.8,Math.cos(a)*11.7);
    strip.rotation.y=a;scene.add(strip);
  }
  let azimuth=.84,target=.84,auto=true;
  return {
    scene,
    orbit(delta){auto=false;target+=delta;},
    render(dt,time){
      if(auto)target=.84+.21*Math.sin(time*.27);
      azimuth+=(target-azimuth)*(1-Math.exp(-14*dt));
      const w=innerWidth,h=innerHeight;
      const portrait=w<=720&&w<h;
      const aspect=w/h;
      // Keep the lens inside the light wall even on tall or square screens.
      const framing=Math.max(7.5,(portrait?11.15:16.8)/aspect);
      const distance=Math.min(9.7,framing);
      camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(16*Math.PI/180)*framing/distance));
      camera.position.set(Math.sin(azimuth)*distance,.68+distance*.174,Math.cos(azimuth)*distance);
      camera.lookAt(0,.65,0);
      camera.setViewOffset(w,h,portrait?0:-w*.209,portrait?h*.225:0,w,h);
      renderer.render(scene,camera);
    }
  };
}

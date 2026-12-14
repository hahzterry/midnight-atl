import * as T from 'three';
import {createCar} from './car.js';
import {createCity} from './city.js';
import {createDrive} from './drive.js';
import {createEnvironment,createRain,createRoadMirror,carLighting,createTyreEffects} from './atmosphere.js';

const ease=(rate,dt)=>1-Math.exp(-rate*dt);
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

function makeGate(scene) {
  const group=new T.Group(),hot=new T.MeshBasicMaterial({color:0xff4e3c,fog:false});
  const bar=(w,h,d,x,y)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),hot);m.position.set(x,y,0);group.add(m);};
  for(const x of [-5.6,5.6]){bar(.11,3.2,.12,x,1.6);bar(.8,.14,.14,x-Math.sign(x)*.35,3.16);}
  const c=document.createElement('canvas'); c.width=384;c.height=58;
  const ctx=c.getContext('2d');ctx.fillStyle='#111820';ctx.fillRect(0,0,384,58);
  ctx.fillStyle='#ff4535';ctx.fillRect(0,52,384,6);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 32px Arial';ctx.fillText('CHECKPOINT',192,38);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const tag=new T.Sprite(new T.SpriteMaterial({map,fog:false}));tag.position.y=4.1;tag.scale.set(5.2,.79,1);group.add(tag);scene.add(group);
  return race=>{
    group.visible=['racing','countdown'].includes(race.phase);if(!group.visible)return;
    const q=race.route[race.checkpoint],prev=race.route[(race.checkpoint+race.route.length-1)%race.route.length];
    group.position.set(q.x,0,q.z);group.rotation.y=Math.atan2(prev.x-q.x,prev.z-q.z);
  };
}

export async function createGame({onFrame,onFinish,getInput,audio}) {
  const renderer=new T.WebGPURenderer({antialias:false,alpha:false,powerPreference:'high-performance'});
  await renderer.init();renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.06;
  document.querySelector('#world').append(renderer.domElement);
  const camera=new T.PerspectiveCamera(58,1,.12,900),scene=new T.Scene();
  scene.background=new T.Color(0x29313c);scene.fog=new T.FogExp2(0x414a56,.0045);
  const env=createEnvironment(scene);
  scene.add(new T.HemisphereLight(0xc3cfe2,0x534b49,.93));
  const key=new T.DirectionalLight(0xc9d9ec,1.5);key.position.set(-28,47,18);scene.add(key);
  const rim=new T.DirectionalLight(0xff9985,.85);rim.position.set(20,7,-16);scene.add(rim);
  const city=createCity(scene),drive=createDrive(city),rain=createRain(scene),reflect=createRoadMirror(scene,city);
  const lamps=carLighting(scene),gate=makeGate(scene),tyreEffects=createTyreEffects(scene);
  const scenePass=T.pass(scene,camera);
  const frame=scenePass.getTextureNode();
  const bloom=T.bloom(frame,.34,.42,.68);
  const post=new T.PostProcessing(renderer,T.fxaa(frame).add(bloom));
  const cubeTarget=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType,generateMipmaps:false,minFilter:T.LinearFilter});
  const probe=new T.CubeCamera(.6,520,cubeTarget);
  let lastProbe=null,probeAge=10;
  function updateProbe(p,dt,enabled) {
    probeAge+=dt;
    if(!enabled || (lastProbe && (probeAge<2.2 || Math.hypot(p.x-lastProbe.x,p.z-lastProbe.z)<35)))return;
    car.group.visible=false;reflect(0,false);
    probe.position.set(p.x,1.45,p.z);probe.updateMatrixWorld();
    try{probe.update(renderer,scene);}finally{car.group.visible=true;}
    car.group.traverse(o=>{const m=o.material;if(m?.isMeshStandardMaterial && m.envMap!==cubeTarget.texture){
      m.envMap=cubeTarget.texture;m.envMapIntensity=m.isMeshPhysicalMaterial?1.18:.8;m.needsUpdate=true;
    }});
    lastProbe={x:p.x,z:p.z};probeAge=0;
  }
  const garage=new T.Scene(),garageCam=new T.PerspectiveCamera(34,1,.1,100);
  garage.background=new T.Color(0x101419);garage.fog=new T.FogExp2(0x101419,.07);garage.environment=env.env;garage.environmentIntensity=1.05;
  const studioCanvas=document.createElement('canvas');studioCanvas.width=512;studioCanvas.height=192;
  const studioCtx=studioCanvas.getContext('2d');const fall=studioCtx.createLinearGradient(0,0,0,192);
  fall.addColorStop(0,'#58616a');fall.addColorStop(.47,'#191d24');fall.addColorStop(.5,'#282c31');fall.addColorStop(1,'#0f1011');
  studioCtx.fillStyle=fall;studioCtx.fillRect(0,0,512,192);
  for(const [x,y,w,h,tint] of [[10,54,135,13,'#fbfaff'],[175,70,86,7,'#d4e7ff'],[36,23,142,17,'#d0dde5'],[323,32,104,21,'#fff3e9'],[405,85,78,4,'#f8f6f2']]){
    studioCtx.fillStyle=tint;studioCtx.fillRect(x,y,w,h);
  }
  garage.environment=new T.CanvasTexture(studioCanvas);garage.environment.mapping=T.EquirectangularReflectionMapping;garage.environment.colorSpace=T.SRGBColorSpace;
  garage.add(new T.HemisphereLight(0xd4e2ed,0x797270,2.1));
  for(const [x,y,z,color,intensity] of [[-5,6,3,0xffe7d8,4],[4,3,-4,0x96c1e1,3],[2,2,5,0xffb89b,1]]){
    const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);garage.add(l);
  }
  const floor=new T.Mesh(new T.PlaneGeometry(90,90),new T.MeshStandardMaterial({color:0x20252a,roughness:.45,metalness:.18}));floor.rotation.x=-Math.PI/2;floor.position.y=-.03;garage.add(floor);
  const grid=new T.GridHelper(38,38,0x3c4651,0x323941);grid.position.y=-.02;garage.add(grid);
  const base=new T.Mesh(new T.CylinderGeometry(3.65,3.7,.13,96),new T.MeshStandardMaterial({color:0x282c32,metalness:.32,roughness:.45}));base.position.y=-.065;garage.add(base);
  const ring=new T.Mesh(new T.TorusGeometry(3.5,.011,4,100),new T.MeshBasicMaterial({color:0xb5332a}));ring.rotation.x=Math.PI/2;ring.position.y=.005;garage.add(ring);

  let car,activeCarKey='',stage='idle',quality='auto',weather='auto',wet=.48,elapsed=0;
  let nowPrev=0,fps=60,frames=0,lastWindow=0,chaseHeading=0,first=true,view=0,stageTime=0;
  // Use the direct pass on adaptive WebGL 2 to keep the first interactive frame responsive.
  const autoReflections=renderer.backend.isWebGPUBackend===true;
  let fpsSlowWindows=0,fpsFastWindows=0,renderScale=1,mirrors=autoReflections,endShown=false,uiTimer=0;
  const eye=new T.Vector3(),aim=new T.Vector3(),look=new T.Vector3();
  const raceCars=[0xa84132,0x4774ac].map(color=>{const model=createCar({color,variant:'track',lod:'traffic'});scene.add(model.group);model.group.visible=false;return model;});
  function setCar(opts){
    const id=opts.trim+'/'+opts.color;
    if(id!==activeCarKey){
      if(car){car.group.removeFromParent();car.dispose?.();}
      car=createCar({variant:opts.trim,color:opts.color});activeCarKey=id;lastProbe=null;
    }
    drive.setTuning(opts.trim);
  }
  function size(){
    const w=innerWidth,h=innerHeight,cap=quality==='high'?1.55:quality==='performance'?.8:renderScale;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,cap));renderer.setSize(w,h);
    camera.aspect=garageCam.aspect=w/h;camera.updateProjectionMatrix();garageCam.updateProjectionMatrix();
  }
  addEventListener('resize',size);size();
  function configure(p){
    if(quality!==p.quality){quality=p.quality;renderScale=1;fpsSlowWindows=fpsFastWindows=0;mirrors=autoReflections;size();}
    weather=p.weather;
  }
  function chase(dt,p){
    const speed=Math.abs(p.speed),rel=angle(chaseHeading,p.heading);
    chaseHeading=first?p.heading:chaseHeading+rel*ease(7.8,dt);
    const s=Math.sin(chaseHeading),c=Math.cos(chaseHeading);
    const distance=view===1?5.1:view===2?9.6:6.55;
    const height=view===1?1.9:view===2?4.4:2.65;
    eye.set(p.x+s*(distance+Math.min(speed*.02,1.15)),height+p.y,p.z+c*(distance+Math.min(speed*.02,1.15)));
    aim.set(p.x-s*(3+Math.min(speed*.06,3)),.92+p.y,p.z-c*(3+Math.min(speed*.06,3)));
    if(first){camera.position.copy(eye);look.copy(aim);}else{
      camera.position.lerp(eye,ease(15,dt));look.lerp(aim,ease(13,dt));
    }
    // Shorten the camera boom beside corners and buildings.
    const dx=camera.position.x-p.x,dz=camera.position.z-p.z;
    let fraction=1;
    for(const box of city.colliders){
      let near=0,far=1;
      for(const [v,d,min,max] of [[p.x,dx,box.minX-.23,box.maxX+.23],[p.z,dz,box.minZ-.23,box.maxZ+.23]]){
        if(Math.abs(d)<.00001){if(v<min||v>max){far=-1;break;}continue;}
        const t0=(min-v)/d,t1=(max-v)/d;near=Math.max(near,Math.min(t0,t1));far=Math.min(far,Math.max(t0,t1));
      }
      if(near<=far&&near>0)fraction=Math.min(fraction,Math.max(.22,near-.035));
    }
    if(fraction<1){camera.position.x=p.x+dx*fraction;camera.position.z=p.z+dz*fraction;}
    camera.fov+=(56+Math.min(speed*.26,12)-camera.fov)*ease(3,dt);
    camera.updateProjectionMatrix();camera.lookAt(look);first=false;
  }
  function start(mode,opts){
    configure(opts);setCar(opts);scene.add(car.group);
    if(mode==='race')drive.startRace();else drive.freeRoam();
    first=true;lastProbe=null;endShown=false;setStage('play');
  }
  function showroom(opts){
    configure(opts);setCar(opts);garage.add(car.group);car.group.position.set(0,0,0);car.group.rotation.set(0,0,0);car.setWetness?.(0);
    car.group.traverse(o=>{if(o.material?.envMap===cubeTarget.texture){o.material.envMap=null;o.material.needsUpdate=true;}});

    car.update({steer:-.16,roll:0,pitch:0,wheelSpin:0,brake:0,suspension:.5,time:0});setStage('garage');
  }
  function setStage(s){
    stage=s;nowPrev=0;frames=0;lastWindow=0;uiTimer=1;stageTime=0;
    if(s==='play')renderer.domElement.focus({preventScroll:true});
  }
  function render(now){
    if(stage==='idle'||stage==='pause'||document.hidden){nowPrev=0;return;}
    const dt=nowPrev?Math.min((now-nowPrev)/1000,.10):1/60;nowPrev=now;stageTime+=dt;
    if(stage==='garage'){
      const theta=.79+Math.sin(stageTime*.13)*.34;
      const narrow=innerWidth<700;
      garageCam.position.set(Math.sin(theta)*(narrow?8:8.0),narrow?2.65:2.1,Math.cos(theta)*8);
      garageCam.lookAt(0,.62,0);
      const shift=narrow?0:.23;
      garageCam.setViewOffset(innerWidth,innerHeight,-innerWidth*shift,narrow?innerHeight*.20:0,innerWidth,innerHeight);
      renderer.render(garage,garageCam);return;
    }
    elapsed+=dt;const wetTarget=weather==='clear'?0:weather==='storm'?1:weather==='rain'?.5:.48+.39*Math.sin(elapsed*.020);
    wet+=(wetTarget-wet)*ease(.68,dt);
    const p=drive.player;
    city.update(dt,elapsed,wet,p);drive.update(dt,getInput(),wet);
    car.group.position.set(p.x,p.y,p.z);car.group.rotation.y=p.heading;car.update(p);car.setWetness?.(wet);
    raceCars.forEach((model,i)=>{const r=drive.rivals[i];model.group.visible=!!r;if(r){
      model.group.position.set(r.x,0,r.z);model.group.rotation.y=r.heading;model.update({wheelSpin:r.wheelSpin,brake:0,time:elapsed});}});
    chase(dt,p);tyreEffects(dt,p,wet,camera);env.update(dt,p);lamps(p);rain(elapsed,wet,camera);updateProbe(p,dt,quality==='high'||(quality==='auto'&&mirrors));reflect(wet,quality==='high'||(quality==='auto'&&mirrors));gate(drive.race);
    scene.fog.density=.0038+.0028*wet;audio.update(dt,p,wet);
    if(quality==='high'||(quality==='auto'&&mirrors))post.render();else renderer.render(scene,camera);
    if(!lastWindow)lastWindow=now;
    frames++;
    if(now-lastWindow>=1000){
      fps=frames*1000/(now-lastWindow);lastWindow=now;frames=0;
      if(quality==='auto'&&stageTime>3.5){
        fpsSlowWindows=fps<50?fpsSlowWindows+1:0;fpsFastWindows=fps>57?fpsFastWindows+1:0;
        if(fpsSlowWindows>=2){
          if(renderScale>.76)renderScale=Math.max(.75,renderScale-.14);
          else if(mirrors)mirrors=false;
          else renderScale=Math.max(.55,renderScale-.1);
          fpsSlowWindows=0;size();
        }
        else if(fpsFastWindows>=8&&renderScale<1){renderScale=Math.min(1,renderScale+.08);fpsFastWindows=0;size();}
      }
    }
    uiTimer+=dt;if(uiTimer>=.075){uiTimer=0;onFrame({drive,city,wet,fps,rendererName:renderer.backend.isWebGPUBackend?'WebGPU':'WebGL 2',scale:renderer.getPixelRatio()});}
    if(drive.race.phase==='finished'&&!endShown){endShown=true;onFinish(drive.race.result);}
  }
  renderer.domElement.tabIndex=-1;renderer.setAnimationLoop(render);
  return {start,showroom,configure,pause:()=>setStage('pause'),resume:()=>setStage('play'),idle:()=>setStage('idle'),
    reset(){drive.resetCar();first=true;},switchView(){view=(view+1)%3;first=true;},get drive(){return drive;}};
}

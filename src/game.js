import * as T from 'three';
import {createCar} from './car.js';
import {streetReflections} from './reflections.js';
import {film} from './film.js';
import {createCity} from './city.js';
import {createDrive} from './drive.js';
import {hotelRow} from './navigation.js';
import {createChase} from './camera.js';
import {createRacingLine} from './racing-line.js';
import {createDriftScore} from './drift.js';
import {createShowroom} from './showroom.js';
import {createEnvironment,createRain,createRoadMirror,carLighting,createTyreEffects} from './atmosphere.js';

export async function createGame({onFrame,onFinish,getInput,audio}) {
  const mobile=matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
  const renderer=new T.WebGPURenderer({antialias:false,alpha:false,powerPreference:mobile?'low-power':'high-performance'});
  await renderer.init();
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.08;
  renderer.domElement.tabIndex=-1;
  document.getElementById('world').append(renderer.domElement);
  const webgpu=renderer.backend.isWebGPUBackend===true;
  const camera=new T.PerspectiveCamera(55,1,.12,900);
  const scene=new T.Scene();
  scene.background=new T.Color(0x202934);
  scene.fog=new T.FogExp2(0x394147,.0045);
  const drift=createDriftScore();
  const ambient=new T.HemisphereLight(0xfffafd,0x938982,.92);
  const key=new T.DirectionalLight(0xe8f3ff,1.52);
  key.position.set(-29,28,38);
  const rim=new T.DirectionalLight(0xff9678,1.22);
  rim.position.set(20,7,-16);
  scene.add(ambient,key,rim);

  const post=film(renderer,scene,camera);
  let garage,car,city,drive,chase,env,rain,reflect,lamps,guide,tyreEffects,rivals;
  let carKey='',stage='idle',quality='auto',weather='auto',wet=.48,elapsed=0;
  let nowPrev=0,fps=0,frames=0,lastWindow=0,stageTime=0;
  let slow=0,fast=0,renderScale=1,mirrors=webgpu,uiTimer=0;
  let reflections;
  const warmed=new Set();

  // Entering the garage only loads the studio. Build the street geometry once,
  // at first ignition, and reuse its buffers for every race and reset.
  function buildCity(){
    if(city)return;
    env=createEnvironment(scene);
    city=createCity(scene);
    reflections=streetReflections(renderer,scene.getObjectByName('Night city'));
    drive=createDrive(city);
    chase=createChase(camera,city);
    rain=createRain(scene);
    reflect=createRoadMirror(scene,city,camera);
    // Layer 0 is shared with the wet-road mirror. Layer 1 is camera-only
    // (road overlays, spray, rain). Layer 2 is also mirrored in Cinematic.
    camera.layers.enable(1);
    camera.layers.enable(2);
    lamps=carLighting(scene);
    guide=createRacingLine(scene);
    tyreEffects=createTyreEffects(scene);
    rivals=[0xe8c174,0x4174a9].map((color,i)=>{
      const model=createCar({color,variant:i===0?'fastback':'track',lod:'traffic'});
      scene.add(model.group);model.group.visible=false;
      return model;
    });
  }
  function useCar(opts) {
    const id=opts.trim+'/'+opts.color;
    if(id===carKey)return;
    car?.dispose();
    car=createCar({variant:opts.trim,color:opts.color});
    carKey=id;
    reflections?.reset();
  }
  function size(){
    const w=innerWidth,h=Math.max(1,innerHeight);
    const cap=quality==='high'?1.55:quality==='performance'?(mobile ? .65:.75):renderScale;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,cap));
    renderer.setSize(w,h);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize',size);
  size();
  function configure(opts){
    if(quality!==opts.quality){
      quality=opts.quality;renderScale=1;slow=fast=0;mirrors=webgpu;
      if(car&&stage!=='garage')reflections?.bind(car,quality==='high'||(quality==='auto'&&webgpu));
      reflections?.reset();size();
    }
    weather=opts.weather;
  }
  function adapt(now) {
    if(!lastWindow){lastWindow=now;return;}
    frames++;
    if(now-lastWindow<1000)return;
    fps=frames*1000/(now-lastWindow);
    lastWindow=now;frames=0;
    if(quality!=='auto'||stageTime<3.5)return;
    slow=fps<51?slow+1:0;
    fast=fps>57?fast+1:0;
    if(slow>=2){
      if(renderScale>.76)renderScale=Math.max(.75,renderScale-.14);
      else if(mirrors){mirrors=false;reflections.bind(car,false);}
      else if(renderScale>.56)renderScale=Math.max(.55,renderScale-.10);
      else return;
      slow=0;size();
    }else if(fast>=8 && renderScale<1){
      renderScale=Math.min(1,renderScale+.08);fast=0;size();
    }
  }
  function setStage(next){
    stage=next;nowPrev=0;frames=0;lastWindow=0;uiTimer=1;stageTime=0;
  }
  function targetWetness(){
    if(weather==='auto')return .52+.45*Math.sin(elapsed*.028+.56);
    return {clear:0,storm:1,rain:.50}[weather]??.5;
  }
  async function start(mode,opts) {
    buildCity();configure(opts);useCar(opts);
    scene.add(car.group);
    reflections.bind(car,quality==='high'||(quality==='auto'&&mirrors));
    drive.setTuning(opts.trim);
    audio.setVehicle(opts.trim);
    if(mode==='race')drive.startRace(opts.circuit);
    else {
      drive.freeRoam();
      if(stage==='idle' && !drive.travelTo(hotelRow.x,hotelRow.z,hotelRow.heading))drive.resetCar();
    }
    drift.clear();chase.reset(stage==='idle' && mode==='roam');
    wet=targetWetness();
    reflections?.reset();
    setStage('loading');
    // Compile hidden effects before the countdown or the first throttle input.
    const needsWarmup=!warmed.has(quality);
    renderWorld(0,needsWarmup);
    if(needsWarmup){
      if(webgpu)await renderer.backend.device.queue.onSubmittedWorkDone();
      warmed.add(quality);
    }
    setStage('play');
    renderer.domElement.focus({preventScroll:true});
  }
  function showroom(opts){
    garage??=createShowroom(renderer);
    configure(opts);useCar(opts);
    garage.scene.add(car.group);
    car.group.position.set(0,0,0);
    car.group.rotation.set(0,0,0);
    car.setWetness(0);
    reflections?.bind(car,false);
    car.update({steer:-.16});
    if(stage!=='garage')setStage('garage');
  }
  function draw(detailed){
    if(detailed)post(quality==='high');else renderer.render(scene,camera);
  }

  // Render once into the actual pass chain so both the mirror and camera
  // variants of the pipelines are ready. Restore all culling and draw counts
  // and draw the real first frame in the same task, before the canvas presents.
  function primeEffects(detailed){
    const restore=[];
    scene.traverse(obj=>{
      if(obj.isLight || obj.isCamera)return;
      if(!obj.visible){obj.visible=true;restore.push(()=>obj.visible=false);}
      if(!obj.geometry)return;
      if(obj.frustumCulled){obj.frustumCulled=false;restore.push(()=>obj.frustumCulled=true);}
      if(obj.isInstancedMesh && obj.count===0 && obj.instanceMatrix.count>0){
        obj.count=1;restore.push(()=>obj.count=0);
      }
      const g=obj.geometry;
      if(g.drawRange.count===0&&g.attributes.position.count>=6){
        g.drawRange.count=6;restore.push(()=>g.drawRange.count=0);
      }
    });
    try{draw(detailed);}
    finally{for(const reset of restore)reset();}
  }
  function renderWorld(dt,warm=false){
    elapsed+=dt;
    wet+=(targetWetness()-wet)*(1-Math.exp(-.68*dt));
    const p=drive.player,input=getInput();
    city.update(dt,elapsed,wet,p);
    drive.update(dt,input,wet);
    drift.update(dt,p,drive.race.phase==='roam');
    car.group.position.set(p.x,p.y,p.z);
    car.group.rotation.y=p.heading;
    car.update(p);car.setWetness(wet);
    rivals.forEach((model,i)=>{
      const rival=drive.rivals[i];
      model.group.visible=!!rival;
      if(!rival)return;
      model.group.position.set(rival.x,0,rival.z);
      model.group.rotation.y=rival.heading;
      model.update(rival);
    });
    chase.update(dt,p,input.lookBack,elapsed);
    tyreEffects(dt,p,wet,camera);
    env.update(dt,p);
    // A moving highlight follows the car between the regular streetlight bays.
    const phase=(p.z+p.x)*Math.PI/18;
    rim.position.set(19*Math.sin(phase),11+6*Math.cos(phase),-13);
    rim.intensity=.93+.65*Math.cos(phase)+.22*Math.sin(p.x*.52+p.z*.17);
    lamps(p,wet);
    rain(elapsed,wet,camera,p);
    const detailed=quality==='high'||(quality==='auto'&&mirrors);
    guide(drive.race,p,wet);
    if(detailed)reflections.update(p,dt,wet,quality==='high');
    reflect(wet,detailed,elapsed,quality==='high');
    scene.fog.density=.0045+.0034*wet;
    audio.update(dt,p,wet,drive.race);
    if(warm)primeEffects(detailed);
    draw(detailed);
    uiTimer+=dt;
    if(uiTimer>=(mobile ? .10:.055)){
      uiTimer=0;
      onFrame({drive,city,wet,fps,introducing:chase.introducing,rendererName:webgpu?'WebGPU':'WebGL 2',scale:renderer.getPixelRatio(),drift:drift.current});
    }
    if(drive.race.phase==='finished')onFinish(drive.race.result);
  }
  function render(now){
    if((stage!=='play'&&stage!=='garage')||document.hidden){nowPrev=0;return;}
    const dt=nowPrev?Math.min((now-nowPrev)/1000,.1):1/60;
    nowPrev=now;stageTime+=dt;
    if(stage==='garage'){garage.render(dt,stageTime);return;}
    renderWorld(dt);
    adapt(now);
  }
  renderer.setAnimationLoop(render);
  return {
    start,showroom,configure,
    pause:()=>setStage('pause'),resume:()=>setStage('play'),idle:()=>setStage('idle'),
    reset(){drive.resetCar();drift.clear();chase.reset();},
    orbit(delta){garage?.orbit(delta);},switchView(){chase.cycle();},
    travelTo(place){
      if(!drive.travelTo(place.x,place.z,place.heading))return false;
      drift.clear();chase.reset();reflections?.reset();
      return true;
    },
    get city(){return city;},
    get drive(){return drive;},get driftBest(){return drift.best;}
  };
}

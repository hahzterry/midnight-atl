import * as T from 'three';

// Use the actual facade, lamp and window batches, sharing the original GPU
// buffers. No tyres, particles, road reflections or vehicles in the probe.
export function streetReflections(renderer,cityGroup) {
  const stage=new T.Scene();
  stage.background=new T.Color(0x1c2129);
  stage.fog=new T.FogExp2(0x484c55,.011);
  for(const mesh of cityGroup.children){
    if(!mesh.layers.isEnabled(0) || !mesh.isMesh || mesh.isInstancedMesh || !mesh.material.isMeshBasicMaterial)continue;
    if(mesh.material.transparent && mesh.material.blending!==T.AdditiveBlending)continue;
    const copy=new T.Mesh(mesh.geometry,mesh.material);
    copy.matrixAutoUpdate=false;
    copy.matrix.copy(mesh.matrix);
    stage.add(copy);
  }
  const maps=[0,1].map(()=>new T.WebGLCubeRenderTarget(192,{
    type:T.HalfFloatType,generateMipmaps:false,minFilter:T.LinearFilter
  }));
  const camera=new T.CubeCamera(.55,155,maps[0]);
  const centres=[T.uniform(new T.Vector3()),T.uniform(new T.Vector3())];
  const blend=T.uniform(0),rain=T.uniform(0);
  let front=0,nextFace=-1,transition=0,valid=false,age=0,skip=false;
  const place=(i,p)=>{
    centres[i].value.set(p.x,1.24,p.z);
    camera.position.copy(centres[i].value);
    camera.updateMatrixWorld();
  };
  function update(p,dt,wet,cinematic){
    rain.value=wet;
    if(!valid){
      place(0,p);
      camera.renderTarget=maps[0];
      camera.update(renderer,stage);
      // Allocate the second target before the paint shader first samples it.
      place(1,p);
      const prev=renderer.getRenderTarget();
      renderer.setRenderTarget(maps[1],0);
      renderer.render(stage,camera.children[0]);
      renderer.setRenderTarget(prev);
      blend.value=0;front=0;nextFace=-1;transition=0;valid=true;age=0;
      return;
    }
    age+=dt;
    if(transition>0){
      transition=Math.max(0,transition-dt*6);
      const k=transition*transition*(3-2*transition);
      blend.value=front?1-k:k;
      return;
    }
    const back=1-front,origin=centres[front].value;
    if(nextFace<0){
      if(age<.28 || Math.hypot(p.x-origin.x,p.z-origin.z)<(cinematic?3.5:6.5))return;
      place(back,p);nextFace=0;age=0;skip=false;
    }
    if(!cinematic && skip){skip=false;return;}
    const prev=renderer.getRenderTarget();
    renderer.setRenderTarget(maps[back],nextFace);
    renderer.render(stage,camera.children[nextFace]);
    renderer.setRenderTarget(prev);
    skip=true;
    if(++nextFace===6){
      front=back;transition=1;nextFace=-1;
    }
  }

  // The broad lighting term comes from the shared prefiltered sky. The
  // narrow clearcoat reflection uses a direct, parallax-corrected cube lookup
  // to retain legible signs and avoid regenerating an entire roughness pyramid.
  function highlight(glass){
    const eye=T.positionViewDirection;
    const normal=glass?T.transformedNormalView:T.transformedClearcoatNormalView;
    const reflected=eye.negate().reflect(normal).transformDirection(T.cameraViewMatrix);
    const ray=reflected.abs().mul(T.vec3(1/11,1/15,1/11));
    const depth=T.float(1).div(ray.x.max(ray.y).max(ray.z).max(.04));
    const rayHit=reflected.mul(depth);
    const sample=i=>{
      // Keep the lookup inside the projected box to prevent the reflected
      // scene from flipping as the car outruns the previous capture.
      const delta=T.positionWorld.sub(centres[i]);
      const offset=delta.mul(T.float(8).div(delta.length().max(8)));
      return T.cubeTexture(maps[i].texture,rayHit.add(offset)).rgb;
    };
    const light=T.mix(sample(0),sample(1),blend);
    const falloff=eye.dot(normal).abs().clamp(0,1).oneMinus().pow(3.6);
    const amount=falloff.mul(glass ? .68 : .86).add(glass ? .17 : .207).mul(rain.mul(.36).add(.86));
    const peak=light.max(0).min(2);
    return peak.mul(peak.mul(1.03).add(.92)).mul(amount);
  }
  const paint=highlight(false),glass=highlight(true);
  function bind(car,on){
    car.group.traverse(object=>{
      const m=object.material;
      if(!m?.userData.coachwork&&!m?.userData.glazing)return;
      const node=on?(m.userData.glazing?glass:paint):null;
      if(m.emissiveNode===node)return;
      m.emissiveNode=node;
      m.needsUpdate=true;
    });
  }
  return {update,bind,reset(){valid=false;}};
}

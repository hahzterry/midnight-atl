import * as T from 'three';
import {findCourse,FINISH_HALF_WIDTH} from './routes.js';

// These markers are in world space so they stay attached to the road
// through a turn, including the rounded apex the AI drivers follow.
export function createRacingLine(scene) {
  const group=new T.Group();
  scene.add(group);
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.beginPath();
  ctx.moveTo(4,92);ctx.lineTo(64,23);ctx.lineTo(124,92);
  ctx.lineTo(124,113);ctx.lineTo(64,66);ctx.lineTo(4,113);ctx.fill();
  const arrow=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),
    depthWrite:false,transparent:true,opacity:.77,side:T.DoubleSide,toneMapped:false});
  const markers=new T.InstancedMesh(new T.PlaneGeometry(1.06,1.55),arrow,21);
  // Reserve the colour buffer even when the city loads in free roam.
  markers.setColorAt(0,new T.Color(0x8aeef6));
  markers.layers.set(1);
  markers.instanceMatrix.setUsage(T.DynamicDrawUsage);markers.frustumCulled=false;
  markers.renderOrder=5;group.add(markers);
  const poleMaterial=new T.MeshBasicMaterial({color:0xff452e,toneMapped:false});
  const gate=new T.Group();
  group.add(gate);
  const post=new T.BoxGeometry(.105,2.6,.105);
  const cap=new T.BoxGeometry(.9,.10,.12);
  for(const s of [-1,1]){
    const bar=new T.Mesh(post,poleMaterial);
    bar.position.set(s*5.75,1.3,0);gate.add(bar);
    const flag=new T.Mesh(cap,poleMaterial);
    flag.position.set(s*5.35,2.55,0);gate.add(flag);
  }
  const finishLine=new T.Group();
  gate.add(finishLine);
  const square=new T.PlaneGeometry(.45,.45);
  const chess=[0x14171c,0xf4f5ec].map(color=>new T.MeshBasicMaterial({color,toneMapped:false}));
  // Flush chequered bands line up with the directional crossing used for timing.
  for(let t=0;t<2;t++){
    const band=new T.InstancedMesh(square,chess[t],40);
    for(let i=0;i<40;i++){
      const pose=new T.Matrix4().makeRotationX(-Math.PI/2);
      pose.setPosition(-FINISH_HALF_WIDTH+.225+i*.45,.07,(i%2===t?.225:-.225));
      band.setMatrixAt(i,pose);
    }
    finishLine.add(band);
  }
  const node=new T.Object3D(),color=new T.Color();
  let lastRoute,course,lastBucket=-1,lastBrake=false;
  return function update(race,p,wet) {
    group.visible=race.phase==='racing'||race.phase==='countdown';
    if(!group.visible)return;
    if(lastRoute!==race.id){
      lastRoute=race.id;course=findCourse(race.id);lastBucket=-1;
    }
    const {route,checkpoint}=race;
    const q=route[checkpoint],previous=route[(checkpoint+route.length-1)%route.length];
    const finish=checkpoint===route.length-1;
    gate.scale.x=finish?FINISH_HALF_WIDTH/5.75:1;
    finishLine.scale.x=1/gate.scale.x;
    finishLine.visible=finish;
    poleMaterial.color.setHex(finish?0xfff2d2:0xff452e);
    gate.position.set(q.x,0,q.z);
    gate.rotation.y=Math.atan2(previous.x-q.x,previous.z-q.z);
    const bucket=Math.floor(race.distance/4);
    const brake=p.speed>course.cornerSpeed(race.distance)*(.97-.11*wet);
    if(bucket===lastBucket && brake===lastBrake)return;
    lastBucket=bucket;lastBrake=brake;
    let count=0;
    const end=race.length*race.laps;
    for(let j=2;j<23;j++){
      const s=(bucket+j)*4;
      if(s>end)break;
      const v=course.linePoint(s);
      node.position.set(v.x,.064,v.z);
      node.rotation.set(-Math.PI/2,course.tangent(s),0,'YXZ');
      const scale=1-(j/25)**3;
      node.scale.setScalar(scale);
      node.updateMatrix();
      markers.setMatrixAt(count,node.matrix);
      const slowing=course.cornerSpeed(s)<13;
      color.set(brake&&j<=5?0xff382c:slowing?0xffb148:0x8aeef6);
      markers.setColorAt(count,color);
      count++;
    }
    markers.count=count;
    markers.instanceMatrix.needsUpdate=true;
    if(markers.instanceColor)markers.instanceColor.needsUpdate=true;
  };
}

import * as T from 'three';

const ease = (rate,dt) => 1-Math.exp(-rate*dt);
const wrap = value => Math.atan2(Math.sin(value),Math.cos(value));
const modes = [
  {distance:6.95, height:2.65, fov:54},
  {distance:5.65, height:1.90, fov:58},
  {distance:9.4, height:4.22, fov:52},
];

// Intersect a horizontal camera boom against the street furniture and walls.
function freeFraction(boxes,p,dx,dz) {
  const ix=1/(Math.abs(dx)<1e-6?1e-6:dx);
  const iz=1/(Math.abs(dz)<1e-6?1e-6:dz);
  let fraction=1;
  for (const b of boxes) {
    const left=(b.minX-.18-p.x)*ix, right=(b.maxX+.18-p.x)*ix;
    const top=(b.minZ-.18-p.z)*iz, bottom=(b.maxZ+.18-p.z)*iz;
    const near=Math.max(Math.min(left,right),Math.min(top,bottom));
    const far=Math.min(Math.max(left,right),Math.max(top,bottom));
    if(near>0 && near<fraction && near<=far) fraction=Math.max(.14,near-.035);
  }
  return fraction;
}

export function createChase(camera,city) {
  let current=0,heading=0,length=modes[0].distance,height=modes[0].height;
  let cut=true,behind=false,extension=1,bank=0;
  const look=new T.Vector3();
  function update(dt,p,lookBack,time) {
    const mode=modes[current];
    const speed=Math.min(1,Math.abs(p.speed)/43);
    // Blend towards the direction of travel during a slide, keeping the exit visible.
    const sideAngle=Math.atan2(p.lateral,Math.max(5,Math.abs(p.speed)));
    const targetHeading=p.heading-T.MathUtils.clamp(sideAngle*.42,-.38,.38);
    if (lookBack!==behind) { cut=true;behind=lookBack; }
    const response=cut?1:ease(8.4,dt);
    heading+=wrap(targetHeading-heading)*response;
    const side=behind?-1:1;
    const s=Math.sin(heading)*side,c=Math.cos(heading)*side;
    const portrait=Math.max(0,1-camera.aspect);
    length+=(mode.distance+speed*.75+portrait*3-length)*response;
    height+=(mode.height+speed*.22+p.y*.55+portrait*.85-height)*response;
    const limit=freeFraction(city.colliders,p,s*length,c*length);
    extension = cut ? limit : Math.min(limit,extension+dt*2.8);
    // Lift over nearby obstacles as the boom retracts, without entering the cabin.
    const shake=p.impact*p.impact;
    camera.position.set(p.x+s*length*extension+Math.sin(time*74)*shake*.065,
      height+(1-extension)*1.4+Math.sin(time*53)*shake*.09,p.z+c*length*extension);
    const forward=4.2+speed*2.2;
    const lead=behind?0:T.MathUtils.clamp(p.yawRate*.76,-1.55,1.55);
    look.set(p.x-s*forward+c*lead,1.02+p.y*.36+portrait*.42,p.z-c*forward-s*lead);
    camera.fov+=(mode.fov+speed*11+portrait*13-camera.fov)*(cut?1:ease(3.8,dt));
    camera.updateProjectionMatrix();
    camera.lookAt(look);
    bank+=(T.MathUtils.clamp(p.roll*.21,-.024,.024)-bank)*response;
    camera.rotateZ(bank*side);
    cut=false;
  }
  return {
    update,
    reset(){cut=true;bank=0;},
    cycle(){current=(current+1)%modes.length;},
  };
}

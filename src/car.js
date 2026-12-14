import * as THREE from 'three';
import { batches, finishes, packed } from './car-data.js';

// The Blender-authored geometry is interleaved, quantized in metres and stored locally.
const geometryCache = new Map();
let source;
function unpack() {
  if (!source) {
    const bytes = Uint8Array.from(atob(packed), (c) => c.charCodeAt(0));
    source = new DataView(bytes.buffer);
  }
  return source;
}

const colorCache = new Map();
function finishColor(name) {
  if (!colorCache.has(name)) colorCache.set(name, new THREE.Color('#' + finishes[name][0]));
  return colorCache.get(name);
}

function geometryFor(variant, low) {
  const key = variant + (low ? '-low' : '-full');
  if (geometryCache.has(key)) return geometryCache.get(key);
  const buffer = unpack();
  const groups = new Map();
  for (const [part, finish, minor, offset, count, indexCount] of batches) {
    if ((part === 'wheel' && low) || (part === 'wheelLow' && !low)) continue;
    if ((minor && low) || (part === 'streetKit' && variant === 'track') ||
        (part === 'trackKit' && variant !== 'track') || (part === 'caliper' && low)) continue;
    const mount = part === 'wheelLow' || part === 'wheel' ? 'wheel' : part === 'caliper' ? 'caliper' : 'body';
    let shader = 'trim';
    if (finish === 'paint') shader = 'paint';
    else if (finish === 'glass') shader = 'glass';
    else if (finish === 'rubber') shader = 'rubber';
    else if (finish === 'stop') shader = 'stop';
    else if (finishes[finish][3] > .5) shader = 'lamp';
    else if (low && mount === 'wheel') shader = 'trim';
    else if (finishes[finish][1] > .68) shader = 'metal';
    const id = mount + '/' + shader;
    if (!groups.has(id)) groups.set(id, {mount, shader, p: [], n: [], c: [], ids: []});
    const data = groups.get(id);
    const base = data.p.length / 3;
    const tint = finishColor(finish);
    let cursor = offset;
    for (let i = 0; i < count; i++, cursor += 9) {
      const x = buffer.getInt16(cursor, true) / 8192;
      const y = buffer.getInt16(cursor + 2, true) / 8192;
      const z = buffer.getInt16(cursor + 4, true) / 8192;
      data.p.push(x,y,z);
      data.n.push(buffer.getInt8(cursor + 6) / 127, buffer.getInt8(cursor + 7) / 127, buffer.getInt8(cursor + 8) / 127);
      if (shader === 'paint') {
        const v = .84 + THREE.MathUtils.clamp((y - .18) * .25, 0, .16);
        data.c.push(v,v,v);
      } else data.c.push(tint.r,tint.g,tint.b);
    }
    for (let j = 0; j < indexCount; j++) data.ids.push(base + buffer.getUint16(cursor + 2*j, true));
  }
  const parts = Array.from(groups.values(), ({mount,shader,p,n,c,ids}) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    geo.setIndex(ids);
    geo.computeBoundingSphere();
    return {mount,shader,geo};
  });
  geometryCache.set(key,parts);
  return parts;
}

function makeMaterials(color) {
  const finish = (properties) => new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, ...properties,
  });
  return {
    paint: new THREE.MeshPhysicalMaterial({ color, vertexColors: true, side: THREE.DoubleSide,
      metalness: .60, roughness: .266, clearcoat: 1, clearcoatRoughness: .16, envMapIntensity: 1.23 }),
    trim: finish({ roughness: .43, metalness: .29 }),
    rubber: finish({ roughness: .88, metalness: .015 }),
    metal: finish({ roughness: .27, metalness: .77, envMapIntensity: 1.2 }),
    glass: new THREE.MeshPhysicalMaterial({vertexColors: true, side: THREE.DoubleSide, metalness: .39,
      roughness: .125, clearcoat: 1, clearcoatRoughness: .09, envMapIntensity: 1.32}),
    stop: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.72,1.72,1.72), side: THREE.DoubleSide, toneMapped: false }),
    lamp: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5,1.5,1.5), side: THREE.DoubleSide, toneMapped: false }),
  };
}

// A local analytic falloff is shared by the contact occlusion, road wash and lamp halation.
let softDisc;
function falloffMap() {
  if (softDisc) return softDisc;
  const side = 64;
  const pixels = new Uint8Array(side*side*4);
  for (let y=0; y<side; y++) for (let x=0; x<side; x++) {
    const r = Math.hypot((x+.5)/side*2-1, (y+.5)/side*2-1);
    const i = (y*side+x)*4;
    pixels[i]=pixels[i+1]=pixels[i+2]=255;
    pixels[i+3]=Math.round(255*Math.pow(Math.max(0,1-r*r),3));
  }
  softDisc = new THREE.DataTexture(pixels,side,side);
  softDisc.magFilter=THREE.LinearFilter;
  softDisc.minFilter=THREE.LinearFilter;
  softDisc.needsUpdate=true;
  return softDisc;
}

function lightPatch(color,opacity,additive) {
  return new THREE.MeshBasicMaterial({ color, map:falloffMap(), transparent:true, opacity,
    depthWrite:false, toneMapped:false, blending:additive ? THREE.AdditiveBlending : THREE.NormalBlending });
}
const quad = new THREE.PlaneGeometry(1,1);
function patch(target,material,x,y,z,width,length,ground=false) {
  const mesh=new THREE.Mesh(quad,material);
  if (ground) mesh.rotation.x=-Math.PI/2;
  mesh.scale.set(width,length,1);
  mesh.position.set(x,y,z);
  target.add(mesh);
  return mesh;
}

const stations = [[-1,-1.34],[1,-1.34],[-1,1.34],[1,1.34]];
export function createCar(options = {}) {
  const variant = options.variant === 'track' ? 'track' : 'street';
  const low = options.lod === 'traffic';
  const group = new THREE.Group();
  group.name = variant === 'track' ? 'Akari GT-R' : 'Akari GT';
  const body = new THREE.Group();
  group.add(body);
  const mats = makeMaterials(options.color ?? (variant === 'track' ? 0x566579 : 0x8c9aaa));
  const wheels = [];
  const calipers = [];
  for (const {mount,shader,geo} of geometryFor(variant,low)) {
    if (mount==='body') body.add(new THREE.Mesh(geo,mats[shader]));
    else {
      const mesh=new THREE.InstancedMesh(geo,mats[shader],4);
      // Bounds cover the full car and the wheel's complete steering sweep.
      mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.346,0),2.15);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      (mount==='wheel' ? wheels : calipers).push(mesh);
    }
  }
  const effects=[];
  const effect=(color,opacity,additive=true) => {
    const material=lightPatch(color,opacity,additive); effects.push(material); return material;
  };
  const contact=effect(0x08090b,.68,false);
  patch(group,contact,0,.037,-.02,2.92,5.84,true);
  let halo, reflected;
  if (!low) {
    halo=effect(0xff2622,.105);
    reflected=effect(0xe51e20,.075);
    const headwash=effect(0xd2e5f8,.09);
    for (const s of [-1,1]) {
      for (const x of [.416,.655]) patch(body,halo,s*x,.654,2.29,.465,.465);
      patch(group,reflected,s*.54,.038,2.71,.88,2.15,true);
      const pool=patch(group,headwash,s*.69,.04,-5.65,2.36,8.13,true);
      pool.rotation.z=-s*.047;
    }
  }
  const transform=new THREE.Object3D();
  transform.rotation.order='YXZ';
  let lastBrake=-1;
  function update({steer=0,roll=0,pitch=0,wheelSpin=0,brake=0,suspension=.5,time=0} = {}) {
    // Roll and pitch are supplied by the spring-damper model and affect only the sprung mass.
    body.rotation.set(pitch,0,roll,'ZXY');
    body.position.set(Math.sin(roll)*.38,(.5-suspension)*.035,-Math.sin(pitch)*.43);
    for (let i=0; i<4; i++) {
      const [s,z] = stations[i];
      transform.position.set(s*.853,.346,z);
      transform.rotation.set(0,(s<0 ? Math.PI : 0) - (z<0 ? steer : 0),0,'YXZ');
      transform.updateMatrix();
      for (const mesh of calipers) mesh.setMatrixAt(i,transform.matrix);
      transform.rotation.x=-s*wheelSpin;
      transform.updateMatrix();
      for (const mesh of wheels) mesh.setMatrixAt(i,transform.matrix);
    }
    for (const mesh of wheels) mesh.instanceMatrix.needsUpdate=true;
    for (const mesh of calipers) mesh.instanceMatrix.needsUpdate=true;
    const braking=THREE.MathUtils.clamp(Number(brake)||0,0,1);
    if (braking!==lastBrake) {
      const level=1.66+braking*1.75;
      mats.stop.color.setRGB(level,level,level);
      if (halo) halo.opacity=.105+braking*.16;
      if (reflected) reflected.opacity=.075+braking*.115;
      lastBrake=braking;
    }
  }
  function dispose() {
    for (const mat of [...Object.values(mats),...effects]) mat.dispose();
    for (const mesh of [...wheels,...calipers]) mesh.dispose();
    group.removeFromParent();
  }
  update();
  return {group,update,dispose};
}

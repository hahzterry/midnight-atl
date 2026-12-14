import * as THREE from 'three';
import * as coupe from './car-data.js';
import * as fastback from './fastback-data.js';

// The Blender-authored geometry is interleaved, quantized in metres and stored locally.
const geometryCache = new Map();
const sources = new Map();
function unpack(model) {
  if (!sources.has(model)) {
    const bytes = Uint8Array.from(atob(model.packed), (c) => c.charCodeAt(0));
    sources.set(model, new DataView(bytes.buffer));
  }
  return sources.get(model);
}

const colorCache = new Map();
function finishColor(hex) {
  if (!colorCache.has(hex)) colorCache.set(hex, new THREE.Color('#' + hex));
  return colorCache.get(hex);
}

function geometryFor(variant, low) {
  const key = variant + (low ? '-low' : '-full');
  if (geometryCache.has(key)) return geometryCache.get(key);
  const model = variant === 'fastback' ? fastback : coupe;
  const {batches,finishes} = model;
  const buffer = unpack(model);
  const groups = new Map();
  for (const [part, finish, minor, offset, count, indexCount] of batches) {
    if ((part === 'wheel' && low) || (part === 'wheelLow' && !low)) continue;
    if ((minor && low) || (part === 'streetKit' && variant === 'track') ||
        (part === 'trackKit' && variant !== 'track') || (part === 'caliper' && low)) continue;
    const mount = part === 'wheelLow' || part === 'wheel' ? 'wheel' : part === 'caliper' ? 'caliper' : 'body';
    let shader = 'trim';
    if (finish === 'paint') shader = 'paint';
    else if (finish === 'glass' || finish === 'rearGlass') shader = low ? 'glass' : finish;
    else if (finish === 'rubber') shader = 'rubber';
    else if (finish === 'stop') shader = 'stop';
    else if (finishes[finish][3] > .5) shader = 'lamp';
    else if (low && mount === 'wheel') shader = 'trim';
    else if (finishes[finish][1] > .68) shader = 'metal';
    const id = mount + '/' + shader;
    if (!groups.has(id)) groups.set(id, {mount, shader, p: [], n: [], c: [], uv: [], traces: [], ids: []});
    const data = groups.get(id);
    const base = data.p.length / 3;
    const tint = finishColor(finishes[finish][0]);
    let cursor = offset;
    for (let i = 0; i < count; i++, cursor += 9) {
      const x = buffer.getInt16(cursor, true) / 8192;
      const y = buffer.getInt16(cursor + 2, true) / 8192;
      const z = buffer.getInt16(cursor + 4, true) / 8192;
      data.p.push(x,y,z);
      const nx = buffer.getInt8(cursor + 6) / 127, ny = buffer.getInt8(cursor + 7) / 127, nz = buffer.getInt8(cursor + 8) / 127;
      data.n.push(nx,ny,nz);
      if (!low && (shader === 'paint' || shader === 'glass' || shader === 'rearGlass')) {
        // A seamless planar projection per major surface keeps beads round at this scale.
        const ax=Math.abs(nx), ay=Math.abs(ny), az=Math.abs(nz);
        if (ay > ax && ay > az) data.uv.push(x/.50,z/.50);
        else if (ax > az) data.uv.push(z/.50,y/.50);
        else data.uv.push(x/.50,y/.50);
        if (shader === 'rearGlass') data.traces.push((x+0.725)/1.45,(z-.68)/.65);
      }
      if (shader === 'paint') {
        const v = .84 + THREE.MathUtils.clamp((y - .18) * .25, 0, .16);
        data.c.push(v,v,v);
      } else data.c.push(tint.r,tint.g,tint.b);
    }
    for (let j = 0; j < indexCount; j++) data.ids.push(base + buffer.getUint16(cursor + 2*j, true));
  }
  const parts = Array.from(groups.values(), ({mount,shader,p,n,c,uv,traces,ids}) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    if (uv.length) geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    if (traces.length) geo.setAttribute('uv1',new THREE.Float32BufferAttribute(traces,2));
    geo.setIndex(ids);
    geo.computeBoundingSphere();
    return {mount,shader,geo};
  });
  geometryCache.set(key,parts);
  return parts;
}

let wetNormals, heaterMap;
function finishTextures() {
  if (wetNormals) return;
  // Bake the surface normal of shallow spherical caps, including a few elongated beads.
  // Mipmaps integrate the subpixel droplets as the chase camera moves away.
  const width=256, heights=new Float32Array(width*width);
  let seed=89127;
  const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  for (let d=0; d<680; d++) {
    const x=rand()*width, y=rand()*width, radius=.53+rand()**2.5*2.65, elong=1+rand()**3*.68;
    const reach=Math.ceil(radius*elong);
    for (let j=-reach;j<=reach;j++) for (let i=-reach;i<=reach;i++) {
      const dx=(Math.floor(x)+i+.5-x)/radius, dy=(Math.floor(y)+j+.5-y)/(radius*elong);
      const k=dx*dx+dy*dy;
      if (k>=1) continue;
      const pixel=((Math.floor(y)+j+width)%width)*width+(Math.floor(x)+i+width)%width;
      heights[pixel]=Math.max(heights[pixel],Math.sqrt(1-k)*radius*.65);
    }
  }
  const pixels=new Uint8Array(width*width*4);
  for (let y=0;y<width;y++) for(let x=0;x<width;x++) {
    const n=(y*width+x)*4;
    const dx=heights[y*width+(x+1)%width]-heights[y*width+(x+width-1)%width];
    const dy=heights[((y+1)%width)*width+x]-heights[((y+width-1)%width)*width+x];
    const inv=1/Math.hypot(dx,dy,1);
    pixels[n]=Math.round((1-dx*inv)*127.5);pixels[n+1]=Math.round((1-dy*inv)*127.5);
    pixels[n+2]=Math.round((1+inv)*127.5);pixels[n+3]=255;
  }
  wetNormals=new THREE.DataTexture(pixels,width,width);
  wetNormals.wrapS=wetNormals.wrapT=THREE.RepeatWrapping;
  wetNormals.generateMipmaps=true;wetNormals.magFilter=THREE.LinearFilter;
  wetNormals.minFilter=THREE.LinearMipmapLinearFilter;wetNormals.needsUpdate=true;
  // Copper lines and the ceramic frit are painted on the same UV sheet as the
  // glass. They never cross the surface or flicker at the fine chase-view scale.
  const w=512,h=256,mask=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const u=x/(w-1),v=y/(h-1),i=(y*w+x)*4;
    const trace=(v+.006*(1-(u-.5)**2*4))*11.2;
    const bus=(u>.079&&u<.084)||(u>.916&&u<.921);
    const wire=u>.08&&u<.92&&v>.075&&v<.93&&(Math.abs(trace-Math.round(trace))<.020||bus);
    const edge=Math.min(v,1-v);
    let rgb=[255,255,255],alpha=174;
    if (wire) {rgb=[202,151,105];alpha=241;}
    else if (edge<.035) {rgb=[48,51,49];alpha=255;}
    mask[i]=rgb[0];mask[i+1]=rgb[1];mask[i+2]=rgb[2];mask[i+3]=alpha;
  }
  heaterMap=new THREE.DataTexture(mask,w,h);heaterMap.channel=1;
  heaterMap.generateMipmaps=true;heaterMap.minFilter=THREE.LinearMipmapLinearFilter;
  heaterMap.magFilter=THREE.LinearFilter;heaterMap.colorSpace=THREE.SRGBColorSpace;heaterMap.needsUpdate=true;
}

function makeMaterials(color,low) {
  if (!low) finishTextures();
  const finish = (properties) => new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, ...properties,
  });
  const clearGlass = new THREE.MeshPhysicalMaterial({vertexColors:true, side:THREE.FrontSide, transparent:true,
    depthWrite:false, opacity:.53, metalness:.08, roughness:.065, ior:1.52, clearcoat:1,
    clearcoatRoughness:.055, envMapIntensity:1.6, normalMap:low?null:wetNormals});
  const rearGlass=clearGlass.clone();
  if (!low) {rearGlass.map=heaterMap;rearGlass.opacity=.71;}
  return {
    paint: new THREE.MeshPhysicalMaterial({ color, vertexColors: true, side: THREE.DoubleSide,
      metalness:.73, roughness:.218, clearcoat:1, clearcoatRoughness:.095, envMapIntensity:1.35,
      clearcoatNormalMap:low?null:wetNormals }),
    rearGlass,
    trim: finish({ roughness: .43, metalness: .29 }),
    rubber: finish({ roughness: .88, metalness: .015 }),
    metal: finish({ roughness: .27, metalness: .77, envMapIntensity: 1.2 }),
    glass:clearGlass,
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
  const variant = ['track','fastback'].includes(options.variant) ? options.variant : 'street';
  const isHikari = variant === 'fastback';
  const low = options.lod === 'traffic';
  const group = new THREE.Group();
  group.name = {street:'Akari GT',track:'Akari GT-R',fastback:'Hikari RS'}[variant];
  const body = new THREE.Group();
  group.add(body);
  const paint = {street:0x8c9aaa,track:0x566579,fastback:0xc74926};
  const mats = makeMaterials(options.color ?? paint[variant],low);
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
      if (isHikari) {
        patch(body,halo,s*.397,.75,2.282,1.20,.24);
        patch(body,halo,s*.706,.737,2.286,.48,.32);
      } else {
        for (const x of [.416,.655]) patch(body,halo,s*x,.654,2.29,.465,.465);
      }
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
  function setWetness(value) {
    if (low) return;
    const wet=THREE.MathUtils.clamp(Number(value)||0,0,1);
    mats.paint.roughness=.225-.082*wet;
    mats.paint.clearcoatRoughness=.105-.058*wet;
    mats.paint.clearcoatNormalScale.setScalar(wet*.34);
    mats.glass.normalScale.setScalar(wet*.25);
    mats.rearGlass.normalScale.setScalar(wet*.25);
  }
  function dispose() {
    for (const mat of [...Object.values(mats),...effects]) mat.dispose();
    for (const mesh of [...wheels,...calipers]) mesh.dispose();
    group.removeFromParent();
  }
  setWetness(.42);
  update();
  return {group,update,setWetness,dispose};
}

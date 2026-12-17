import * as THREE from 'three';
import * as coupe from './car-data.js';
import * as fastback from './fastback-data.js';
import { clearcoatMap, contactMap, lampMap, opticMap } from './car-surfaces.js';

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
  const isHikari = variant === 'fastback';
  const model = isHikari ? fastback : coupe;
  const plate = lampMap(isHikari, low);
  const {batches,finishes} = model;
  const buffer = unpack(model);
  const groups = new Map();
  for (const [part, finish, minor, offset, count, indexCount] of batches) {
    if (plate && finish === 'ink') continue;
    if ((part === 'wheel' && low) || (part === 'wheelLow' && !low)) continue;
    if ((minor && low) || (part === 'streetKit' && variant === 'track') ||
        (part === 'trackKit' && variant !== 'track') || (part === 'caliper' && low)) continue;
    const mount = part === 'wheelLow' || part === 'wheel' ? 'wheel' : part === 'caliper' ? 'caliper' : 'body';
    let shader = 'trim';
    if (finish === 'paint') shader = 'paint';
    else if (finish === 'glass' || finish === 'rearGlass') shader = low ? 'glass' : finish;
    else if (finish === 'rubber') shader = 'rubber';
    else if (finish === 'stop' || (!isHikari && finish === 'redLens' && mount === 'body')) shader = 'stop';
    else if ((plate && finish === 'plate') || (!low && (finish === 'reverse' || finish === 'centreStop'))) shader = 'lamp';
    else if (finishes[finish][3] > .5) shader = 'lamp';
    else if (low && mount === 'wheel') shader = 'trim';
    else if (finishes[finish][1] > .68) shader = 'metal';
    const id = mount + '/' + shader;
    if (!groups.has(id)) groups.set(id, {mount, shader, p: [], n: [], c: [], uv: [], traces: [], ids: []});
    const data = groups.get(id);
    const base = data.p.length / 3;
    if (!low && finish === 'reverse') data.reverse = [base,base+count];
    if (!low && finish === 'centreStop') data.brake = [base,base+count];
    const tint = finishColor(finishes[finish][0]);
    let cursor = offset;
    for (let i = 0; i < count; i++, cursor += 9) {
      const x = buffer.getInt16(cursor, true) / 8192;
      const y = buffer.getInt16(cursor + 2, true) / 8192;
      const z = buffer.getInt16(cursor + 4, true) / 8192;
      data.p.push(x,y,z);
      const nx = buffer.getInt8(cursor + 6) / 127, ny = buffer.getInt8(cursor + 7) / 127, nz = buffer.getInt8(cursor + 8) / 127;
      data.n.push(nx,ny,nz);
      if (!low && mount==='body' && shader!=='stop' && shader!=='lamp') {
        // Keep body UVs even on trim. Their layout isolates the shader cache
        // from single-instance traffic batches in the r169 WebGPU renderer.
        // Project each major surface separately to keep water beads round.
        const ax=Math.abs(nx), ay=Math.abs(ny), az=Math.abs(nz);
        if (ay > ax && ay > az) data.uv.push(x/.50,z/.50);
        else if (ax > az) data.uv.push(z/.50,y/.50);
        else data.uv.push(x/.50,y/.50);
        if (shader === 'rearGlass') {
          const halfWidth=z<=1.16 ? .594+(z-.68)*.057/.48 : .651+(z-1.16)*.038/.17;
          data.traces.push(.5 + x/(2*halfWidth),(z-.68)/.65);
        }
      }
      if (shader === 'stop') {
        if (isHikari) {
          // The blade and return strips are exported in paired edge vertices.
          // Read their order per pair, as the two halves have opposite winding.
          const other = offset + (i ^ 1) * 9;
          const upper = y > buffer.getInt16(other + 2, true) / 8192;
          data.uv.push(Math.abs(x) / .857, upper ? 1 : 0);
        } else {
          // Map the moulded front and each separate lens ring in the same local space.
          const outer = Math.abs(x) > .568;
          const radius = outer ? .096 : .089;
          const distance = Math.abs(x) - (outer ? .681 : .458);
          data.uv.push(.5 + distance / (2 * radius), .5 + (y - .654) / (2 * radius));
        }
        data.c.push(1, 1, 1);
      } else if (plate && shader === 'lamp') {
        if (finish === 'plate') {
          const centre = isHikari ? .466 : .425;
          data.uv.push(.5 + x * (448 / 512) / .337, .515625 + (y - centre) * (200 / 256) / .151);
          data.c.push(.52, .5, .49);
        } else {
          data.uv.push(.024, .96);
          data.c.push(tint.r, tint.g, tint.b);
        }
      } else if (shader === 'paint') {
        // Bake broad ambient occlusion into vertex colours below the rocker,
        // along the plate pocket and inside the fender folds.
        const sill = THREE.MathUtils.smoothstep(y, .14, .50);
        const lip = Math.max(0, -ny);
        const pocket = !isHikari && z>2.22 && y<.51 && Math.abs(x)<.21;
        const value = (.57 + .43*sill)*(1 - lip*.46)*(pocket ? .46 : 1);
        data.c.push(value,value,value);
      } else if (finish === 'polished' || finish === 'titanium') {
        // The rolled lip and turned barrel catch light most strongly on their
        // outer shoulders. Keep the separate sooted bore in shadow.
        const exposed = finish === 'polished' ? 1.36 : .72+.61*Math.abs(nx);
        data.c.push(tint.r*exposed,tint.g*exposed,tint.b*exposed);
      } else if (finish === 'rubber' && mount === 'wheel') {
        const tread = Math.abs(x) < .114;
        const groove = tread && Math.hypot(y, z) < .344;
        const scale = groove ? .34 : tread ? .84 : 1.14;
        data.c.push(tint.r * scale, tint.g * scale, tint.b * scale);
      } else data.c.push(tint.r,tint.g,tint.b);
    }
    for (let j = 0; j < indexCount; j++) data.ids.push(base + buffer.getUint16(cursor + 2*j, true));
  }
  const parts = Array.from(groups.values(), ({mount,shader,p,n,c,uv,traces,ids,reverse,brake}) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    if (uv.length) geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    if (traces.length) geo.setAttribute('uv1',new THREE.Float32BufferAttribute(traces,2));
    geo.setIndex(ids);
    geo.computeBoundingSphere();
    return {mount,shader,geo,reverse,brake};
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
    const edge=Math.min(v,1-v,u*2,(1-u)*2);
    // The printed sun band tapers into a matrix of ceramic dots.
    const dot=Math.hypot((x%6)-2.5,(y%6)-2.5);
    let rgb=[255,255,255],alpha=214;
    if (wire) {rgb=[202,151,105];alpha=241;}
    else if (edge<.038 || dot<(.09-edge)*62) {rgb=[48,51,49];alpha=255;}
    mask[i]=rgb[0];mask[i+1]=rgb[1];mask[i+2]=rgb[2];mask[i+3]=alpha;
  }
  heaterMap=new THREE.DataTexture(mask,w,h);heaterMap.channel=1;
  heaterMap.generateMipmaps=true;heaterMap.minFilter=THREE.LinearMipmapLinearFilter;
  heaterMap.magFilter=THREE.LinearFilter;heaterMap.colorSpace=THREE.SRGBColorSpace;heaterMap.needsUpdate=true;
}

function makeMaterials(color,low,isHikari) {
  if (!low) finishTextures();
  const finish = (properties) => new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, ...properties,
  });
  const clearGlass = new THREE.MeshPhysicalMaterial({
    vertexColors:true, side:THREE.FrontSide, transparent:true, depthWrite:false,
    color:0x809699, opacity:.81, metalness:.075, roughness:.048, ior:1.52,
    clearcoat:1, clearcoatRoughness:.044, normalMap:low?null:wetNormals,
    envMapIntensity:1.8, userData:{glazing:!low},
  });
  const rearGlass=clearGlass.clone();
  if (!low) {rearGlass.map=heaterMap;rearGlass.opacity=.90;}
  const flake = low ? null : clearcoatMap();
  return {
    paint: new THREE.MeshPhysicalMaterial({
      color, vertexColors:true, side:THREE.DoubleSide,
      metalness:low ? .72 : .63, roughness:.246, clearcoat:1, clearcoatRoughness:.079,
      metalnessMap:flake, roughnessMap:flake, clearcoatNormalMap:low?null:wetNormals,
      envMapIntensity:1.87, userData:{coachwork:!low},
    }),
    rearGlass,
    trim: finish({roughness:.32,metalness:.36,envMapIntensity:1.67}),
    rubber: finish({roughness:.78,metalness:.015}),
    metal: finish({roughness:.215,metalness:.69,envMapIntensity:1.69}),
    glass: clearGlass,
    stop: new THREE.MeshBasicMaterial({
      vertexColors:true, map:opticMap(isHikari), side:THREE.DoubleSide, toneMapped:false,
    }),
    lamp: new THREE.MeshBasicMaterial({
      vertexColors:true, map:lampMap(isHikari,low),
      color:new THREE.Color(1.5,1.5,1.5), side:THREE.DoubleSide, toneMapped:false,
    }),
  };
}

// Local falloff for the rear lamps. The street light rig handles road illumination.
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
// Pack all quads sharing a light source into one static draw.
function lightGeometry(rects, ground=false) {
  const positions=[],uv=[],indices=[];
  for (const [x,y,z,width,height,angle=0] of rects) {
    const base=positions.length/3;
    const c=Math.cos(angle),s=Math.sin(angle);
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const dx=width*(u-.5),dy=height*(v-.5);
      const a=c*dx-s*dy,b=s*dx+c*dy;
      if (ground) positions.push(x+a,y,z-b);
      else positions.push(x+a,y+b,z);
      uv.push(u,v);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const shadowGeometry=lightGeometry([[0,.039,0,2.92,5.84]],true);
const ringGeometry=lightGeometry([-1,1].flatMap(s=>
  [.458,.681].map(x=>[s*x,.654,2.292,.424,.424])));
const bladeGeometry=lightGeometry([-1,1].flatMap(s=>[
  [s*.397,.75,2.282,1.20,.24],[s*.706,.737,2.286,.48,.32],
]));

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
  const mats = makeMaterials(options.color ?? paint[variant],low,isHikari);
  const wheels = [];
  const calipers = [];
  // Update the private lamp batch only on switching reverse and brake lights.
  let lamps, reverseRange, brakeRange, reversing=false, brakingLight=false;
  for (const {mount,shader,geo,reverse,brake} of geometryFor(variant,low)) {
    if (reverse || brake) {
      lamps=geo.clone();
      reverseRange=reverse;
      brakeRange=brake;
      body.add(new THREE.Mesh(lamps,mats[shader]));
    }
    else if (mount==='body') body.add(new THREE.Mesh(geo,mats[shader]));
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
  const contact=effect(0x030406,.94,false);
  contact.map=contactMap();
  const shadow=new THREE.Mesh(shadowGeometry,contact);
  shadow.renderOrder=2;
  group.add(shadow);
  let halo;
  if (!low) {
    halo=effect(0xff2622,.13);
    body.add(new THREE.Mesh(isHikari ? bladeGeometry : ringGeometry,halo));
  }
  const transform=new THREE.Object3D();
  transform.rotation.order='YXZ';
  let lastBrake=-1;
  function update({
    steer=0,roll=0,pitch=0,wheelSpin=0,brake=0,suspension=.5,
    wheelAngles,wheelSpins,wheelTravel,y=0,gear,
  } = {}) {
    // Roll and pitch are supplied by the spring-damper model and affect only the sprung mass.
    body.rotation.set(pitch,0,roll,'ZXY');
    body.position.set(Math.sin(roll)*.38,(.5-suspension)*.035,-Math.sin(pitch)*.43);
    for (let i=0; i<4; i++) {
      const [s,z] = stations[i];
      const steering = z<0 ? (wheelAngles?.[i] ?? steer) : 0;
      const compression = wheelTravel?.[i] ?? 0;
      // The body carries world heave. The wheels ride relative to the sprung
      // corners; the contact projection must stay attached to the road.
      const lever = i < 2 ? 1.2 : -1.47;
      const extension = wheelTravel ? s*.853*roll + lever*pitch + compression : -y;
      transform.position.set(s*.853,.346+extension,z);
      transform.rotation.set(0,(s<0 ? Math.PI : 0) - steering,0,'YXZ');
      transform.updateMatrix();
      for (const mesh of calipers) mesh.setMatrixAt(i,transform.matrix);
      transform.rotation.x=-s*(wheelSpins?.[i] ?? wheelSpin);
      transform.updateMatrix();
      for (const mesh of wheels) mesh.setMatrixAt(i,transform.matrix);
    }
    for (const mesh of wheels) mesh.instanceMatrix.needsUpdate=true;
    for (const mesh of calipers) mesh.instanceMatrix.needsUpdate=true;
    shadow.position.y=-y;
    if (reverseRange && reversing !== (gear === -1)) {
      reversing=gear===-1;
      const colors=lamps.getAttribute('color');
      const value=reversing ? 1.1 : .033;
      for (let j=reverseRange[0];j<reverseRange[1];j++) colors.setXYZ(j,value,value*1.04,value*1.1);
      colors.needsUpdate=true;
    }
    const braking=THREE.MathUtils.clamp(Number(brake)||0,0,1);
    if (brakeRange && brakingLight !== (braking>.03)) {
      brakingLight=braking>.03;
      const colors=lamps.getAttribute('color');
      const value=brakingLight ? 3.4 : .081;
      for (let j=brakeRange[0];j<brakeRange[1];j++) colors.setXYZ(j,value,value*.027,value*.015);
      colors.needsUpdate=true;
    }
    if (braking!==lastBrake) {
      const level=1.46+braking*2.7;
      mats.stop.color.setRGB(level,level,level);
      if (halo) halo.opacity=.10+braking*.21;
      lastBrake=braking;
    }
  }
  function setWetness(value) {
    if (low) return;
    const wet=THREE.MathUtils.clamp(Number(value)||0,0,1);
    mats.paint.roughness=.279-.092*wet;
    mats.paint.clearcoatRoughness=.096-.051*wet;
    mats.paint.clearcoatNormalScale.setScalar(wet*.37);
    mats.rubber.roughness=.79-.27*wet;
    mats.trim.roughness=.39-.16*wet;
    mats.glass.normalScale.setScalar(wet*.23);
    mats.rearGlass.normalScale.setScalar(wet*.23);
  }
  function dispose() {
    lamps?.dispose();
    for (const mat of [...Object.values(mats),...effects]) mat.dispose();
    for (const mesh of [...wheels,...calipers]) mesh.dispose();
    group.removeFromParent();
  }
  update();
  setWetness(.42);
  return {group,update,setWetness,dispose};
}

import {raceDriver} from './driver.mjs'
// Geometry and gameplay integration with the actual generated city. Canvas calls
// are inert in Node. The browser checks cover rendering and GPU buffer updates.
import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {createDrive, circuits} from '../src/drive.js'
import {findCourse} from '../src/routes.js'
import {destinations, district} from '../src/navigation.js'

const vendor = new URL('../vendor/three.webgpu.js',import.meta.url).href
const resolveThree = `export function resolve(name,context,next){
  if(name==='three')return {url:${JSON.stringify(vendor)},shortCircuit:true}
  return next(name,context)
}`
register('data:text/javascript,'+encodeURIComponent(resolveThree))
globalThis.self = globalThis.window = globalThis
globalThis.document = {
  createElement(){
    const canvas = {width:0,height:0}
    const ctx = new Proxy({
      canvas,createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      createLinearGradient:()=>({addColorStop(){}}),
      createRadialGradient:()=>({addColorStop(){}})
    },{get:(obj,key)=>key in obj?obj[key]:()=>{}})
    canvas.getContext=()=>ctx
    return canvas
  }
}

const THREE = await import('three')
const {createCity} = await import('../src/city.js')
const scene = new THREE.Scene()
const city = createCity(scene)
const game = createDrive(city)
const {createCar} = await import('../src/car.js')

test('Midtown Nightlife has a clear starting position and a free-roam approach to the bridge',()=>{
  const place=destinations.find(d=>d.name==='Midtown Nightlife')
  assert.equal(destinations.length,5)
  assert.equal(district(place),place.name)
  const drive=createDrive(city)
  assert.equal(drive.travelTo(place.x,place.z,place.heading),true)
  assert.equal(drive.player.x,place.x)
  assert.equal(drive.player.z,place.z)
  assert.equal(city.traffic.length,48)
  for(const vehicle of city.traffic){
    assert.ok(Math.hypot(vehicle.x-place.x,vehicle.z-place.z)>=45)
    assert.ok(vehicle.z>place.z || vehicle.z<place.z-100 || Math.abs(vehicle.x-place.x)>=10)
  }
})

test('all car variants have valid mesh attributes and independent running lights',()=>{
  for(const variant of ['street','track','fastback']){
    for(const lod of ['player','traffic']){
      const car=createCar({variant,lod})
      const meshes=[]
      car.group.traverse(m=>{if(m.isMesh)meshes.push(m)})
      assert.ok(meshes.some(m=>m.isInstancedMesh && m.count===4))
      for(const {geometry:g,material} of meshes){
        const n=g.getAttribute('position').count
        assert.ok(n>0)
        for(const attr of Object.values(g.attributes)){
          assert.equal(attr.count,n)
          assert.ok(attr.array.every(Number.isFinite))
        }
        if(material.map)assert.equal(g.getAttribute('uv').count,n)
        assert.ok(g.index.array.every(i=>i<n))
      }
      const paint=meshes.find(m=>m.material.userData.coachwork)
      assert.equal(Boolean(paint),lod==='player')
      if(paint){
        car.setWetness(0)
        const dry=paint.material.roughness
        car.setWetness(1)
        assert.ok(paint.material.roughness<dry)
        const glass=meshes.find(m=>m.material.userData.glazing)
        assert.ok(glass)
      }
      const lights=meshes.find(m=>m.material.map?.isCanvasTexture && m.geometry.hasAttribute('color'))
      assert.ok(lights)
      const colors=lights.geometry.getAttribute('color')
      const initial=colors.version
      car.update({gear:-1,brake:1})
      const braking=colors.version
      car.update({gear:-1,brake:1})
      assert.equal(colors.version,braking,'unchanged lamps require no uploads')
      if(lod==='player'){
        assert.ok(braking>initial)
        car.update({gear:1,brake:0})
        assert.ok(colors.version>braking)
      }
      car.dispose()
    }
  }
})

test('all streets connect, each route stays clear, district swaps preserve valid indices',()=>{
  const nodes = new Map()
  for(const r of city.roads){
    const a=r.x1+','+r.z1, b=r.x2+','+r.z2
    if(!nodes.has(a))nodes.set(a,new Set())
    if(!nodes.has(b))nodes.set(b,new Set())
    nodes.get(a).add(b)
    nodes.get(b).add(a)
  }
  const reached=new Set([nodes.keys().next().value])
  for(const k of reached)for(const edge of nodes.get(k))reached.add(edge)
  assert.equal(reached.size,nodes.size)
  assert.equal(nodes.size,90)
  assert.equal(city.roads.length,161)
  // WebGPU upgrades 16-bit indices at initial upload.
  scene.traverse(obj=>{
    const idx=obj.geometry?.index
    if(idx?.array instanceof Uint16Array)idx.array=Uint32Array.from(idx.array)
  })
  for(const r of circuits){
    const course=findCourse(r.id)
    for(let s=0;s<r.length;s+=2){
      const p=course.linePoint(s)
      if(s%72===0)city.update(0,0,.75,p)
      const blocked=city.colliders.some(b=>p.x>b.minX-2 && p.x<b.maxX+2 && p.z>b.minZ-2 && p.z<b.maxZ+2)
      assert.equal(blocked,false,r.name+' at '+s+' m')
    }
  }
  for(const p of destinations){
    assert.equal(game.travelTo(p.x,p.z,p.heading),true,p.name)
    city.update(0,0,.75,game.player)
    scene.traverseVisible(obj=>{
      const g=obj.geometry
      if(!g?.index || !Number.isFinite(g.drawRange.count))return
      assert.ok(g.drawRange.start+g.drawRange.count<=g.index.array.length)
      assert.equal(g.index.updateRanges.length,0)
    })
  }
})

test('the 37-gate Bayside race finishes in the live traffic simulation',()=>{
  game.setTuning('track')
  game.startRace('bayside')
  const seen=new Set()
  const {player:p,race:r}=game
  for(let frame=0;frame<60*300 && !r.result;frame++){
    city.update(1/60,frame/60,.78,p)
    seen.add(r.checkpoint)
    game.update(1/60,raceDriver(game),.78)
  }
  assert.equal(seen.size,37)
  assert.equal(r.phase,'finished')
  assert.ok(r.result.time>0)
})

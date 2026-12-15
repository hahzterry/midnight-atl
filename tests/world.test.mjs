import {raceDriver} from './driver.mjs'
// Geometry and gameplay integration with the actual generated city. Canvas calls
// are inert in Node. The browser checks cover rendering and GPU buffer updates.
import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {createDrive, circuits} from '../src/drive.js'
import {findCourse} from '../src/routes.js'
import {destinations} from '../src/navigation.js'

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

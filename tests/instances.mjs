// A traffic batch can first appear with a single vehicle, grow, then vanish.
// It must never borrow the transform of a standalone mesh with the same shader.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'

const require = createRequire(import.meta.url)
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({
  headless:true,
  ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})
})
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))})
  await page.goto(process.argv[2] || 'http://127.0.0.1:4173/')
  for(const fallback of [false,true]) {
    const {backend,patterns}=await page.evaluate(async forceWebGL=>{
      const T = await import('three')
      const renderer = new T.WebGPURenderer({forceWebGL})
      await renderer.init()
      renderer.setSize(160,32)
      const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
      const scene = new T.Scene(), camera = new T.OrthographicCamera(-2.5,2.5,.5,-.5,.1,10)
      scene.background=new T.Color(0x000000)
      camera.position.z=1
      const square = new T.PlaneGeometry(.72,.72)
      const plain = new T.Mesh(square,new T.MeshBasicMaterial())
      // The fallback also exercises a batch larger than a 16 KiB matrix block.
      const cars = new T.InstancedMesh(square,new T.MeshBasicMaterial(),forceWebGL?300:3)
      plain.position.x=2
      for(let i=0;i<3;i++)cars.setMatrixAt(i,new T.Matrix4().makeTranslation(i-2,0,0))
      scene.add(cars,plain)
      const c=document.createElement('canvas')
      c.width=160;c.height=32
      const ctx=c.getContext('2d',{willReadFrequently:true})
      const patterns=[1,3,0,2].map(n=>{
        cars.count=n
        renderer.render(scene,camera)
        ctx.clearRect(0,0,c.width,c.height)
        ctx.drawImage(renderer.domElement,0,0)
        return [16,48,80,112,144].map(x=>Number(ctx.getImageData(x,16,1,1).data[0]>128)).join('')
      })
      renderer.dispose()
      return {backend,patterns}
    },fallback)
    assert.deepEqual(patterns,['10001','11101','00001','11001'],backend+' instance transforms and visibility')
    if(fallback)assert.equal(backend,'WebGL 2')
    console.log(backend,'verified 1, 3, 0 and 2 visible vehicles')
  }
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
}

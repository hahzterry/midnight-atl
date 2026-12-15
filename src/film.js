import * as T from 'three';

// One HDR scene pass for the driving view. Adaptive uses a short four-tap
// highlight filter instead of the multi-resolution bloom pyramid in Cinematic.
export function film(renderer, scene, camera) {
  const pass=T.pass(scene,camera);
  const frame=pass.getTextureNode();
  const uv=T.uv();
  const radiance=T.fxaa(frame).rgb;
  const specular=offset=>{
    const tap=frame.uv(uv.add(T.vec2(...offset).div(T.screenSize))).rgb;
    return tap.sub(.76).max(0).min(3);
  };
  const halo=specular([3,1]).add(specular([-3,-1]))
    .add(specular([1,-3])).add(specular([-1,3])).mul(.055);
  const bloom=T.bloom(frame,.34,.49,.68);
  const edge=uv.sub(.5).dot(uv.sub(.5));
  const vignette=T.float(1).sub(edge.mul(.69));
  function grade(glare){
    const hdr=radiance.add(glare).mul(vignette).max(0);
    const luma=hdr.dot(T.vec3(.2126,.7152,.0722));
    // Suppress the blue pedestal of unlit concrete. Preserve the warmer
    // high values in lamps and trim without biasing neutral street paint.
    const colour=T.mix(T.vec3(luma),hdr,.94);
    const contrast=colour.mul(T.vec3(1.02,1,.95)).sub(.003).max(0).pow(1.115).mul(1.18);
    return T.vec4(contrast,1);
  }
  const adaptive=grade(halo),cinema=grade(bloom.rgb);
  const post=new T.PostProcessing(renderer,adaptive);
  return high=>{
    const node=high?cinema:adaptive;
    if(post.outputNode!==node) {post.outputNode=node;post.needsUpdate=true;}
    post.render();
  };
}

// Fractions along complete floor slabs in the original four-panel elevation study.
const panels = [
  [.002, .014, .240, .899],
  [.251, .023, .247, .877],
  [.509, .017, .237, .880],
  [.752, .025, .246, .890],
];

// Start decoding during the title, before building the first driving frame.
export function localPhoto(url){
  if(typeof Image==='undefined')return null;
  const img=new Image();
  img.decoding='async';
  img.src=url.href;
  img.decode?.().catch(()=>{});
  return img;
}
const sheet=localPhoto(new URL('../media/upper-facades.jpg',import.meta.url));

// Every batch can render its generated facade immediately. The existing texture
// object receives the photographic detail as soon as the local sheet decodes.
export function addFacadeDetail(maps) {
  return maps; // Use procedural Atlanta facades, avoiding legacy photographic signs.
  const detailMaps = maps.slice(0, panels.length);
  const contexts = detailMaps.map(map => {
    const tile = document.createElement('canvas');
    tile.width = 384;
    tile.height = 768;
    const ctx = tile.getContext('2d');
    ctx.drawImage(map.image, 0, 0, tile.width, tile.height);
    map.image = tile;
    map.needsUpdate = true;
    return ctx;
  });

  function install(){
    panels.forEach(([left, top, width, height], index) => {
      const ctx = contexts[index];
      ctx.drawImage(sheet, left * sheet.width, top * sheet.height,
        width * sheet.width, height * sheet.height, 0, 0, ctx.canvas.width, ctx.canvas.height);
      // Fit approximately ten storeys and five window bays per 15.5 x 35 m UV tile.
      detailMaps[index].repeat.set(1.2, 1.6);
      detailMaps[index].needsUpdate = true;
    });
  }
  if(sheet.complete&&sheet.naturalWidth)install();
  else sheet.addEventListener('load',install,{once:true});
  return maps;
}

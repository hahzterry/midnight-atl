// Original procedural atlases provide the first frame while the local shop photography decodes.
import * as THREE from 'three';
import { addFacadeDetail, localPhoto } from './facade-detail.js';
import { fascia,girder,lightbox,serviceBay,signalLenses,weatherGlass } from './city-glass.js';

const shopSheet=null; // Atlanta procedural storefronts only; no inherited signage.

export function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d');
}

function texture(ctx, repeat = false) {
  const tex = new THREE.CanvasTexture(ctx.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function fill(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x,y,w,h);
}

function gradient(c, colors, x,y,w,h) {
  const g = c.createLinearGradient(x, y, x + w, y + h);
  for (let i=0;i<colors.length;i++) g.addColorStop(i/(colors.length-1),colors[i]);
  return g;
}

export function asphaltMaps() {
  const c=canvas(512,512), rough=canvas(512,512);
  const im=c.createImageData(512,512), r=rough.createImageData(512,512), rng=seededRandom(2516);
  const gravel=new Float32Array(512*512);
  const normals=canvas(512,512), nm=normals.createImageData(512,512);
  // Periodic low-frequency puddle shapes underneath high-frequency aggregate.
  for(let y=0;y<512;y++) for(let x=0;x<512;x++) {
    const p=(y*512+x)*4;
    const a=x*Math.PI/256, b=y*Math.PI/256;
    const water=Math.sin(a*2+Math.sin(b)*1.7)*.23+Math.sin(b*3+Math.cos(a*3))*.22+Math.cos(a+b*2)*.15;
    const n=rng(), stone=(n-.5)*25 + (n>.988?24:0);
    const seam=Math.exp(-Math.abs(x-246-1.9*Math.sin(b*12)-Math.sin(44*b))*.84);
    const rut=Math.pow(Math.abs(Math.sin(a*2)),12);
    const v=36+water*13+stone-rut*4-seam*17;
    gravel[p>>2]=(n-.5)*(1+water*.6)+.2*rut-seam*.65;
    im.data[p]=v*.88; im.data[p+1]=v*.94; im.data[p+2]=v*1.12; im.data[p+3]=255;
    const g=THREE.MathUtils.clamp(116+water*172+n*69-rut*42,18,244);
    r.data[p]=r.data[p+1]=r.data[p+2]=g; r.data[p+3]=255;
  }
  // Wrapped height gradients keep the road continuous under the moving lights.
  const height=(x,y)=>gravel[(x&511)+((y&511)<<9)];
  for(let y=0;y<512;y++)for(let x=0;x<512;x++){
    const k=(y*512+x)*4;
    const dx=height(x-1,y)-height(x+1,y),dy=height(x,y+1)-height(x,y-1);
    const scale=127/Math.sqrt(1+dx*dx+dy*dy);
    nm.data[k]=128+dx*scale; nm.data[k+1]=128+dy*scale;
    nm.data[k+2]=128+scale;nm.data[k+3]=255;
  }
  normals.putImageData(nm,0,0);
  c.putImageData(im,0,0); rough.putImageData(r,0,0);
  const color=texture(c,true), roughness=texture(rough,true);
  roughness.colorSpace=THREE.NoColorSpace;
  const normal=texture(normals,true);
  normal.colorSpace=THREE.NoColorSpace;
  normal.anisotropy=roughness.anisotropy=2;
  return {color,roughness,normal};
}

export function facadeMaps() {
  const maps=[];
  for(let variant=0;variant<10;variant++) {
    // Four elevations share the same source and the same GPU draw.
    const duplicate={4:0,6:1,7:2,9:3}[variant];
    if(duplicate!==undefined){maps.push(maps[duplicate]);continue;}
    const c=canvas(256,512), rng=seededRandom(24+variant*7);
    const glass=variant%3!==0, palette=[
      ['#303640','#101a28','#586479'],['#202b3b','#112033','#4d5b72'],
      ['#454955','#1b2333','#687183'],['#34363d','#1b1f29','#665f65'],
      ['#222d40','#091725','#51667c']][variant%5];
    fill(c,palette[0],0,0,256,512);
    const cols=variant%3===1?6:8, rows=12, cw=256/cols,ch=512/rows;
    for(let row=0;row<rows;row++) {
      const floorLit=rng(), ceiling=3+rng()*5;
      fill(c,palette[2],0,row*ch,256,2);
      fill(c,'#0c1521',0,(row+1)*ch-4,256,4);
      for(let col=0;col<cols;col++) {
        const x=col*cw+(glass?2:5), y=row*ch+ceiling, w=cw-(glass?4:10),h=ch-ceiling-(glass?7:12);
        const warm=rng()>.46,lit=rng()<(floorLit*.47+.16);
        if(lit) {
          const hot=rng();
          const shades= warm ? (hot>.65?['#f2d9a1','#968575','#5c5c62']:['#aea49a','#716b72','#433e46']) :
            (hot>.62?['#bdced7','#8599a7','#495b6c']:['#738595','#53697b','#354659']);
          fill(c,gradient(c,shades,x,y,w/3,h),x,y,w,h);
          fill(c,warm?'#e3d3ad':'#c5d5d5',x+2,y+2,w*(.45+rng()*.4),1.4);
          for(let k=0;k<3;k++) fill(c,'rgba(16,24,33,.35)',x+rng()*w,y+h*(.5+rng()*.25),2+rng()*5,h*.25);
          if(rng()>.78) for(let i=4;i<h*.7;i+=3) fill(c,'rgba(30,42,50,.45)',x,y+i,w,1);
        } else {
          fill(c,gradient(c,[palette[1],rng()>.5?'#293b51':'#202c41',palette[1]],x,y,w,h*.45),x,y,w,h);
          fill(c,'rgba(167,191,209,.14)',x+1,y+1,w*.9,1.5);
        }
        fill(c,'rgba(8,16,27,.7)',x+w*.51,y,1.5,h);
        if(!glass && rng()>.55) {
          fill(c,'#38404b',x+w*.65,y+h+2,w*.45,5);
          fill(c,'#78818a',x+w*.65,y+h+2,w*.45,1);
        }
      }
    }
    for(let k=0;k<650;k++) fill(c,'rgba(5,11,22,.07)',rng()*256,rng()*512,1,2+rng()*20);
    maps.push(texture(c,true));
  }
  return addFacadeDetail(maps);
}

export const stores=[
  ["FOX THEATRE","MIDTOWN ATL",'#ef453d','#fff2de'],["T-MOBILE","MIDTOWN ATL",'#163e52','#97eeee'],
  ["THE VORTEX","MIDTOWN ATL",'#c33b57','#fff1e8'],["BIG PEACH RIDE + RUN","MIDTOWN ATL",'#efe3bf','#263646'],
  ["CVS PHARMACY","MIDTOWN ATL",'#227a7b','#efffdc'],["ANH’S KITCHEN","MIDTOWN ATL",'#ca3d26','#ffdb99'],
  ["SWEET HUT","MIDTOWN ATL",'#252945','#d8a7ff'],["SILVERLAKE RAMEN","MIDTOWN ATL",'#e6b347','#29242c'],
  ["FEDEX OFFICE","MIDTOWN ATL",'#163650','#a5cce7'],["CAFÉ INTERMEZZO","MIDTOWN ATL",'#9e3a2c','#ffe2aa'],
  ["GEORGIA’S OWN","MIDTOWN ATL",'#d2e3dd','#22434f'],["HIGH MUSEUM OF ART","MIDTOWN ATL",'#253b4b','#d8e7e4'],
  ["GEORGIAN TERRACE","MIDTOWN ATL",'#282737','#ffafa4'],["STK ATLANTA","MIDTOWN ATL",'#edede1','#9f2929'],
  ["SUGAR FACTORY","MIDTOWN ATL",'#4a467a','#dee0f7'],["COLONY SQUARE","MIDTOWN ATL",'#d4d7cd','#2c495d'],
  ["DGX","MIDTOWN ATL",'#2e697a','#d4fbf7'],["FIVE GUYS","MIDTOWN ATL",'#bd362b','#ffe494'],
  ["THE UPS STORE","MIDTOWN ATL",'#337080','#d1f2e9'],["SAVI PROVISIONS","MIDTOWN ATL",'#e2c3bd','#51464d'],
  ["IPIC ATLANTA","MIDTOWN ATL",'#313b63','#fcbf8a'],["STARBUCKS","MIDTOWN ATL",'#994738','#ffe7bf'],
  ["MARTA","MIDTOWN ATL",'#327783','#eff8f3'],["CHICK-FIL-A","MIDTOWN ATL",'#51465f','#f4d9bd']
];
const jp='"Arial","Arial","Arial",sans-serif';

function atlas(w,h,cols,rows,paint) {
  const ctx=canvas(w*cols,h*rows);
  for(let i=0;i<cols*rows;i++) {
    ctx.save(); ctx.translate((i%cols)*w,Math.floor(i/cols)*h);
    ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip(); paint(ctx,i,w,h); ctx.restore();
  }
  const map=texture(ctx);
  // Half-texel inset keeps neighbouring signs out of their frames.
  return {map, rect(i) {
    i=(i%(cols*rows)+cols*rows)%(cols*rows);
    return [(i%cols+.003)/cols,1-(Math.floor(i/cols)+.997)/rows,
      (i%cols+.997)/cols,1-(Math.floor(i/cols)+.003)/rows];
  }};
}

export function signs() {
  const vertical=atlas(128,512,6,4,(c,i,w,h)=>lightbox(c,w,h,i,stores[i],seededRandom(i+113)));
  const horizontal=atlas(576,76,4,6,(c,i,w,h)=>fascia(c,w,h,i,stores[i],seededRandom(i+212)));
  const W=768,H=208;
  const shop=atlas(W,H,4,3,(c,i)=>{
    if(i>=8){
      for(let k=0;k<2;k++){
        c.save();c.translate(k*W*.5,0);
        serviceBay(c,W/2,H,(i-8)*2+k,seededRandom(i*17+k));
        c.restore();
      }
      return;
    }
    if(shopSheet?.complete&&shopSheet.naturalWidth)return;
    const w=512,h=256;
    c.scale(W/w,H/h);
    const rng=seededRandom(124+i), mode=i%4;
    const warm=mode!==2&&mode!==3;
    const tint=warm?'#ffe0a4':'#d2e6e4';
    fill(c,'#232830',0,0,w,h);
    // Receding walls, a lighted suspended ceiling, and a floor fading into the glazing.
    fill(c,gradient(c,warm?['#5b403a','#ab7952','#7e583e']:['#3b4752','#89969c','#535c65'],0,0,180,h),0,0,w,h);
    c.fillStyle=warm?'#59463d':'#5c6773';
    c.beginPath();c.moveTo(0,0);c.lineTo(w,0);c.lineTo(w*.76,56);c.lineTo(w*.21,56);c.fill();
    c.strokeStyle=warm?'#9a805e':'#8997a3';c.lineWidth=1.2;
    for(let k=-1;k<=9;k++) {c.beginPath();c.moveTo(k*w/8,0);c.lineTo(w*.48+(k-4)*26,60);c.stroke();}
    for(let k=0;k<4;k++) fill(c,'rgba(25,30,33,.65)',0,8+k*13,w,1);
    for(let k=0;k<6;k++){const x=20+k*86;fill(c,tint,x,20,47,3);fill(c,'rgba(254,241,198,.29)',x-3,16,53,10);}
    fill(c,'#575253',0,185,w,46);
    for(let j=0;j<4;j++)fill(c,'rgba(205,196,166,.16)',0,190+j*j*2.6,w,1);
    if(mode===0||mode===1) {
      // Counter-service diners and coffeehouses have timber panelling, menu cards, pendant lamps and stools.
      fill(c,mode===0?'#5b3e33':'#4b4038',12,56,w-24,88);
      for(let k=0;k<55;k++) fill(c,'rgba(235,187,121,.16)',13+k*9,57,1,83);
      for(let k=0;k<8;k++){
        const x=19+k*59;
        fill(c,'#d2b993',x,73,23,44);
        c.textAlign='center';c.font='bold 9px '+jp;c.fillStyle='#574638';
        c.fillText(['N','F','R','T','BAR','S','R','B'][k],x+11,88);
        for(let j=0;j<2;j++)fill(c,'#8e735b',x+5,96+j*4,13,1);
      }
      for(let k=0;k<4;k++){
        const x=56+k*127; fill(c,'#493833',x,0,1.7,47);
        c.fillStyle='#b4865e';c.beginPath();c.moveTo(x-13,58);c.lineTo(x-4,46);c.lineTo(x+4,46);c.lineTo(x+13,58);c.fill();fill(c,tint,x-9,58,18,2);
      }
      fill(c,'#3d332e',0,144,w,6);fill(c,'#ba8a58',8,149,w-16,9);
      fill(c,'#6b4c39',8,158,w-16,21);fill(c,'#987955',10,159,w-20,2);
      for(let k=0;k<8;k++) {
        const x=30+k*66;fill(c,'#d1bda0',x,136,6,8);fill(c,'#544336',x+9,130,3,14);
        fill(c,'#382f2f',x-6,183,21,5);fill(c,'#9e7861',x-6,182,21,3);
        fill(c,'#444144',x-4,188,3,25);fill(c,'#444144',x+10,188,3,25);
      }
      if(mode===1) { // split curtains and stitched emblems
        const tone=['#354a5d','#823e3c','#425350','#51445f'][Math.floor(i/4)];
        for(let k=0;k<7;k++) {fill(c,tone,16+k*68,37,66,51+(k%3)*3);c.fillStyle='#d4c8a6';c.textAlign='center';c.font='bold 21px '+jp;c.fillText(stores[i][0][k%stores[i][0].length],48+k*68,72);}
        fill(c,'#413a32',9,33,w-17,3);
      }
    } else if(mode===2) {
      // Convenience shop: irregular bottles, sleeves, book spines and shelf-edge price tickets.
      for(let aisle=0;aisle<4;aisle++) {
        const x=aisle*128+7;fill(c,'#56606a',x,65,113,120);
        for(let r=0;r<5;r++) {
          for(let j=0;j<17;j++){
            const bx=x+3+j*6.35,bw=2+rng()*3.7,bh=5+rng()*9,by=81+r*22-bh;
            fill(c,pickInk(rng),bx,by,bw,bh); fill(c,'#c7bfa4',bx,by+bh*.45,bw,2);
            if(j%3===0)fill(c,'#b0ac9a',bx+.5,by-2,bw*.58,2);
          }
          fill(c,'#3d4146',x,81+r*22,112,3);fill(c,'#a9a693',x+2,82+r*22,106,1);
          for(let k=0;k<5;k++)fill(c,'#d3c18b',x+k*22+4,84+r*22,6,2);
        }
      }
    } else {
      // Gallery and music outlets: framed concert posters, spotlit vinyl and a service desk.
      for(let k=0;k<5;k++){
        const x=15+k*101;
        fill(c,'#3f454c',x-3,74,77,88);fill(c,pickInk(rng),x,77,71,82);
        const g=c.createRadialGradient(x+36,117,3,x+36,117,29);
        g.addColorStop(0,'#542e35');g.addColorStop(.15,'#cb9e86');g.addColorStop(.22,'#252833');g.addColorStop(.72,'#4f535c');g.addColorStop(1,'#292c32');
        c.fillStyle=g;c.beginPath();c.arc(x+35,118,26,0,Math.PI*2);c.fill();
        c.fillStyle='#e8dfc8';c.font='bold 8px sans-serif';c.textAlign='left';c.fillText(['SIDE A','NIGHT DRIVE','MONO','STEREO','VOLUME 4'][k],x+4,89);fill(c,'#d5c8b1',x+5,150,30,1);
      }
      fill(c,'#424c56',w*.39,155,w*.24,51);fill(c,'#9ba9a4',w*.38,155,w*.26,4);
    }
    // Street reflections, metal window frames, a freestanding menu and door handles.
    for(let bay=0;bay<4;bay++){
      const x=bay*128+4;
      fill(c,gradient(c,['rgba(43,66,85,.28)','rgba(198,218,222,.04)','rgba(34,50,67,.28)'],x,0,122,203),x,0,122,225);
      fill(c,'#313943',x-4,0,5,230);fill(c,'#909ca1',x+.5,0,1,230);
      if(bay===2){fill(c,'#7c8689',x+30,139,3,28);fill(c,'#d1d0bd',x+30,139,1,26);}
    }
    fill(c,'#49494a',0,227,w,29);fill(c,'#9a9690',0,228,w,2);
  });
  const shopTiles=[2,4,7,6,1,7,2,0,4,3,1,6,3,7,2,1,1,0,4,5,2,3,1,2];
  const tile=shop.rect;
  shop.rect=store=>tile(shopTiles[store]??4);
  shop.bay=i=>{
    const [l,b,r,t]=tile(8+Math.floor(i/2)),mid=(l+r)/2;
    return i%2?[mid+.001,b,r,t]:[l,b,mid-.001,t];
  };
  function install(){
    const c=shop.map.image.getContext('2d');
    const w=shopSheet.naturalWidth/2,h=shopSheet.naturalHeight/4;
    for(let i=0;i<8;i++){
      c.save();c.translate((i%4)*W,Math.floor(i/4)*H);
      c.drawImage(shopSheet,(i%2)*w+3,Math.floor(i/2)*h+2,w-6,h-4,0,0,W,H);
      // The underside of a projecting canopy and vertical streaks of sky in glass.
      const shade=c.createLinearGradient(0,0,0,H);
      shade.addColorStop(0,'#03040a92');shade.addColorStop(.15,'#020a1100');
      shade.addColorStop(.76,'#07101400');shade.addColorStop(1,'#04080880');
      fill(c,shade,0,0,W,H);
      const rng=seededRandom(641+i);
      for(let j=0;j<6;j++){
        const x=rng()*W;
        fill(c,gradient(c,['#c2dcec00','#a8d6f421','#c9e9ef00'],x,0,52,0),x,0,52,H);
      }
      weatherGlass(c,W,H,rng,113);
      c.restore();
    }
    shop.map.needsUpdate=true;
  }
  if(shopSheet?.complete&&shopSheet.naturalWidth)install();
  else shopSheet?.addEventListener('load',install,{once:true});
  function pickInk(rng){
    return ['#797367','#a9785a','#c3ad7e','#727a79','#708786','#9d5a56','#6f687a','#b69c83','#9ea082'][Math.floor(rng()*9)];
  }
  const bill=atlas(512,384,2,2,(c,i,w,h)=>{
    const backgrounds=[['#112a40','#24495e'],['#c34436','#a23229'],['#15283d','#385668'],['#d0c9b0','#ada084']];
    fill(c,gradient(c,backgrounds[i],0,0,w,h),0,0,w,h);
    c.save();
    if(i===0||i===2) {
      c.strokeStyle=i===0?'#91ccd0':'#e3c29b';
      for(let k=0;k<25;k++){
        c.lineWidth=k%4===0?2.1:.8;c.beginPath();
        for(let x=0;x<=w;x+=4){const y=223+Math.sin(x*.014+k*.087)*25+Math.sin(x*.007-k*.093)*43+k*3.0;x?c.lineTo(x,y):c.moveTo(x,y);}c.stroke();
      }
      c.fillStyle=i===0?'#e39a78':'#d9b791';c.beginPath();c.arc(w*.77,123,59,0,Math.PI*2);c.fill();
    } else {
      c.translate(332,203);c.rotate(-.36);
      for(let k=0;k<8;k++) {
        c.strokeStyle=i===1?'#f9d7b2':'#51494a';c.lineWidth=9-k*.65;
        c.beginPath();c.ellipse(0,0,46+k*14,84+k*13,0,0,Math.PI*2);c.stroke();
      }
    }
    c.restore();
    c.fillStyle=i===3?'#403e43':'#f2e9cc';c.textAlign='left';
    c.font='bold 16px sans-serif';c.fillText(['ATL SOUND LAB','PEACHTREE MOTORS','ATL ART WEEK','MIDTOWN OPTICAL'][i],23,34);
    c.font='900 62px '+jp;c.fillText(['ATL NIGHTS','DRIVE ATL','ATL ART','CITY LIGHTS'][i],19,107,w-38);
    c.font='bold 18px sans-serif';c.fillText(['MIDNIGHT FREQUENCIES','AKARI  /  SERIES 03','OPEN GALLERY  12.14','ATL / CITY LIGHTS'][i],25,143);
    fill(c,i===3?'#403e43':'#f4e6bf',24,157,122,2);
    c.font='bold 11px sans-serif';c.fillText('ATLANTA • GEORGIA',24,358);
  });
  const road=atlas(512,192,2,3,(c,i,w,h)=>{
    if(i===4)return signalLenses(c,w,h,seededRandom(55));
    if(i===5)return girder(c,w,h,seededRandom(84));
    fill(c,gradient(c,['#123d31','#28734e','#123d31'],0,0,w,0),0,0,w,h); c.strokeStyle='#c9e4e5';c.lineWidth=4;c.strokeRect(4,5,w-8,h-10);
    c.fillStyle='#eaf4e9';c.textAlign='left';c.font='600 38px '+jp;
    c.fillText(i%2?'MIDTOWN':'DOWNTOWN',35,71);
    c.font='22px sans-serif';c.fillText(i%2?'North Ave / 10th St':'Peachtree / Five Points',35,111);
    c.font='bold 22px sans-serif';c.fillText('GA   '+ (i+1)*300+' FT',35,161);
    c.lineWidth=13;c.lineCap='square';c.strokeStyle='#e1efe9';
    c.beginPath();c.moveTo(432,136);c.lineTo(432,50);c.moveTo(396,86);c.lineTo(432,49);c.lineTo(467,86);c.stroke();
    weatherGlass(c,w,h,seededRandom(2819+i),192);
  });
  const vending=atlas(192,320,2,1,(c,i,w,h)=>{
    const bg=i?'#d7d9d6':'#af3834',random=seededRandom(154+i);
    fill(c,bg,0,0,w,h);fill(c,'#4c5960',10,13,w-20,161);
    fill(c,gradient(c,['#b9dae0','#eee9ce','#9badaf'],12,16,153,143),13,16,w-26,153);
    for(let row=0;row<3;row++) {
      for(let j=0;j<8;j++){
        const x=18+j*20.1,y=22+row*48,clr=pickInk(random);
        fill(c,'#717e79',x+2,y+5,10,31);fill(c,clr,x,y+6,11,29);
        fill(c,'#dae3d7',x+1,y+15,9,11);fill(c,clr,x+2,y+19,7,3);
        fill(c,'#d6cdc0',x+1,y+2,9,3);fill(c,'#686e6b',x-1,y+39,15,2);
        fill(c,'#d7ba79',x+1,y+42,10,2);
      }
    }
    fill(c,'#e2e7df',13,177,w-26,8);fill(c,'#556669',12,178,w-24,1);
    fill(c,'#415057',w-55,196,41,42);fill(c,'#a9b8ad',w-49,201,26,11);
    fill(c,'#657668',w-46,204,17,5);fill(c,'#d7c29c',w-44,223,6,6);
    c.fillStyle=i?'#37505d':'#f6dacc';c.textAlign='left';c.font='italic bold 15px sans-serif';c.fillText(i?'AOI':'KŌYŌ',14,214);
    c.font='bold 8px sans-serif';c.fillText('COLD DRINKS',15,228);
    fill(c,'#44494b',17,265,w-34,30);fill(c,'#282f34',22,270,w-44,17);
    fill(c,'#777e7d',22,289,w-44,2);
    weatherGlass(c,w,h,random);
  });
  return {vertical,horizontal,shop,road,bill,vending};
}

export function glowMap(streak=false) {
  const c=canvas(128,128),rng=seededRandom(129);
  if(streak) {
    const im=c.createImageData(128,128);
    for(let y=0;y<128;y++) {
      const line=rng(),warp=(rng()-.5)*8+Math.sin(y*.37)*2.2;
      for(let x=0;x<128;x++) {
        const u=Math.abs((x-64-warp)/59), v=Math.abs((y-64)/64),p=(y*128+x)*4;
        const a=Math.max(0,1-u)*Math.max(0,1-v);
        im.data[p]=im.data[p+1]=im.data[p+2]=255;
        im.data[p+3]=255*a*a*(line>.73?.8:.15)*(.25+rng()*.75);
      }
    }
    c.putImageData(im,0,0);
  } else {
    const g=c.createRadialGradient(64,64,0,64,64,64);
    g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.10,'rgba(255,255,255,.47)');
    g.addColorStop(.28,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(255,255,255,0)');
    fill(c,g,0,0,128,128);
  }
  return texture(c);
}

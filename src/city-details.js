import * as THREE from 'three';
import { seededRandom } from './city-textures.js';
import { weatherGlass } from './city-glass.js';

const japanese='"Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP",sans-serif';
const signs=[
  ['ホテル新宿館','SHINJUKU','#d7092e'], ['ホテル歌舞伎町','KABUKICHŌ','#bb0d29'],
  ['中央珈琲館','KISSA','#ddebde'], ['新宿劇場','THEATRE','#a81424'],
  ['星空広場','STAR PLAZA','#e3ebeb'], ['銀河映画','CINEMA','#523454'],
  ['深夜音楽','ALL NIGHT','#962139'], ['月光座','GEKKŌ','#dfdac8'],
  ['東都百貨店','TŌTO','#284761'],['中央銀行','CHŪŌ','#c5dfe0'],
  ['新宿駅前','STATION','#ecebd8'],['電器市場','MARKET','#225260']
];

function makeAtlas(width,height,columns,rows,draw) {
  const canvas=document.createElement('canvas');
  canvas.width=width*columns;
  canvas.height=height*rows;
  const c=canvas.getContext('2d');
  for(let i=0;i<columns*rows;i++) {
    c.save();
    c.translate((i%columns)*width,Math.floor(i/columns)*height);
    c.beginPath();c.rect(0,0,width,height);c.clip();
    draw(c,i,width,height);
    c.restore();
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return {map,rect(i) {
    const x=(i%columns)/columns,y=1-Math.floor(i/columns)/rows;
    return [x+.003,y-1/rows+.002,x+1/columns-.003,y-.002];
  }};
}

function neon(c,text,x,y,size,colour,maxWidth) {
  c.font='900 '+size+'px '+japanese;
  c.textAlign='center';c.textBaseline='middle';
  c.shadowColor=colour;c.shadowBlur=size*.37;
  c.fillStyle=colour;c.fillText(text,x,y,maxWidth);
  c.shadowBlur=size*.14;
  c.fillStyle='#fff8ec';c.fillText(text,x,y,maxWidth);
  c.shadowBlur=0;
}

export function bladeAtlas() {
  return makeAtlas(128,640,6,2,(c,i,w,h)=>{
    const [name,en,tint]=signs[i];
    const hotel=i<2,light=[2,4,7,9,10].includes(i);
    const ink=light?'#161a1e':'#fff6e7',r=seededRandom(i+612);
    c.fillStyle='#12151b';c.fillRect(0,0,w,h);
    c.fillStyle=tint;c.fillRect(4,4,w-8,h-8);
    const g=c.createLinearGradient(0,0,w,0);
    g.addColorStop(0,'#26051086');g.addColorStop(.22,'#e9131c00');
    g.addColorStop(.59,'#fff9e91a');g.addColorStop(.86,'#12061100');g.addColorStop(1,'#0d05238b');
    c.fillStyle=g;c.fillRect(4,4,w-8,h-8);
    c.textAlign='center';c.textBaseline='middle';
    if(hotel){
      // Large katakana, then a more closely set Minchō name on red acrylic.
      c.font='600 96px '+japanese;c.fillStyle=ink;
      for(let j=0;j<3;j++)c.fillText(name[j],64,75+j*106,101);
      const size=i===0?85:69;
      c.font='600 '+size+'px "Hiragino Mincho ProN","Yu Mincho",serif';
      const letters=name.slice(3),start=482-size*(letters.length-1)/2;
      for(let j=0;j<letters.length;j++)c.fillText(letters[j],64,start+size*j,97);
    }else{
      c.fillStyle=ink;
      c.font='bold 14px sans-serif';c.fillText(en,64,51,105);
      c.fillRect(18,74,92,1.5);
      const chars=[...name],cell=442/chars.length;
      c.font='600 '+Math.min(86,cell*.89)+'px '+japanese;
      chars.forEach((ch,j)=>c.fillText(ch,64,87+cell*(j+.5),99));
      c.fillStyle=light?'#a40f29':'#fff4df';c.font='bold 29px sans-serif';
      c.fillText((i%7+2)+'F',64,577);
    }
    weatherGlass(c,w,h,r,188);
  });
}

export function marqueeAtlas() {
  return makeAtlas(768,144,2,2,(c,i,w,h)=>{
    const [name,en,tint]=[
      ['新宿中央通り','SHINJUKU     •     CHŪŌ AVENUE','#f04435'],
      ['西口音楽街','WEST END     •     MUSIC ROW','#cd70ef'],
      ['東都電気街','EAST SIDE     •     ELECTRIC TOWN','#49d4d9'],
      ['新宿中央駅','SHINJUKU CENTRAL STATION','#73dab1']
    ][i];
    c.fillStyle='#15191b';c.fillRect(0,0,w,h);
    c.strokeStyle=tint;c.lineWidth=3;c.strokeRect(3,4,w-6,h-8);
    for(let x=15;x<w;x+=12){
      c.fillStyle=tint;c.fillRect(x,12,5,3);c.fillRect(x,h-16,5,3);
    }
    neon(c,[...name].join(' '),w/2,57,64,tint,580);
    c.font='bold 15px sans-serif';c.fillStyle='#efe6d3';c.fillText(en,w/2,110);
    for(const side of [72,696]) {
      c.strokeStyle=tint;c.lineWidth=3;
      for(const r of [22,27]){c.beginPath();c.arc(side,71,r,0,Math.PI*2);c.stroke();}
      c.fillStyle=tint;
      for(let j=-1;j<=1;j++)c.fillRect(side-16,69+j*7,32,3);
    }
  });
}

// Distant blocks have their haze baked into the glass, including warm
// scattered street light at the foot of each tower.
export function skylineAtlas(){
  return makeAtlas(192,768,4,1,(c,i,w,h)=>{
    const random=seededRandom(8841+i);
    const haze=c.createLinearGradient(0,0,0,h);
    haze.addColorStop(0,'#283541');haze.addColorStop(.62,'#364452');
    haze.addColorStop(.86,'#495360');haze.addColorStop(1,'#877269');
    c.fillStyle=haze;c.fillRect(0,0,w,h);
    for(let j=0;j<27;j++){
      const y=23+j*27,occupied=random();
      c.fillStyle='#0e182247';c.fillRect(0,y,w,2);
      for(let k=0;k<8;k++){
        const x=5+k*23;
        c.fillStyle='#1118274a';c.fillRect(x,y+2,20,19);
        if(random()>occupied*.53+.09)continue;
        const warm=random()>.55;
        c.fillStyle=warm?'#f8b47565':'#92bdd555';c.fillRect(x,y+3,20,16);
        c.fillStyle=warm?'#ffdaaa':'#d4e5ea';c.fillRect(x+2,y+3,15,2+random()*4);
        c.fillStyle='#15233454';c.fillRect(x+10,y+3,1.5,16);
      }
    }
    c.fillStyle='#121d2485';c.fillRect(0,0,w,18);
    for(const x of [8,174]){
      c.fillStyle='#fd4a35';c.fillRect(x,6,8,7);
      c.fillStyle='#fff0d8';c.fillRect(x+2,6,4,3);
    }
    for(let k=0;k<7;k++){
      c.fillStyle=random()>.5?'#ffac80':'#d4e5ee';
      c.fillRect(5+k*27,h-19,17,8);
    }
    const fog=c.createLinearGradient(0,0,0,h);
    fog.addColorStop(0,'#2633424d');fog.addColorStop(.72,'#42506180');
    fog.addColorStop(.89,'#53606ba8');fog.addColorStop(.97,'#74676187');
    fog.addColorStop(1,'#3b414ae8');
    c.fillStyle=fog;c.fillRect(0,0,w,h);
  });
}

export function paintMap() {
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
  const c=canvas.getContext('2d'),r=seededRandom(5521);
  c.fillStyle='#d9d7cf';c.fillRect(0,0,512,512);
  for(let i=0;i<17000;i++){
    const x=r()*512,y=r()*512;
    c.fillStyle='rgba(27,29,34,'+(.06+r()*.68)+')';
    c.fillRect(x,y,.5+r()*1.8,1+Math.pow(r(),8)*17);
  }
  for(let i=0;i<28;i++){
    c.strokeStyle='rgba(41,43,49,.31)';c.lineWidth=.9+r()*1.4;
    let x=r()*512,y=r()*512;
    c.beginPath();c.moveTo(x,y);
    for(let j=0;j<6;j++){x+=r()*35-12;y+=r()*33-13;c.lineTo(x,y);}
    c.stroke();
  }
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.anisotropy=4;return map;
}

export function roadAtlas() {
  return makeAtlas(256,256,2,2,(c,i,w,h)=>{
    if(i===0){
      for(const [r,color]of [[124,'#13191e'],[116,'#535458'],[108,'#20232b'],[97,'#41444a'],[89,'#272b30']]){
        c.fillStyle=color;c.beginPath();c.arc(128,128,r,0,Math.PI*2);c.fill();
      }
      c.translate(128,128);
      for(let j=0;j<36;j++){
        c.rotate(Math.PI/18);c.fillStyle='#62676a';c.fillRect(-2,-78,4,32);
        c.fillRect(-3,-105,6,5);
      }
      c.font='bold 26px '+japanese;c.textAlign='center';c.fillText('東京',0,9);
    }else if(i===1){
      c.fillStyle='#a0804a';c.font='900 132px sans-serif';c.textAlign='center';
      c.fillText('40',128,171);
    }else if(i===2){
      c.fillStyle='#a7a59d';c.beginPath();c.moveTo(128,10);c.lineTo(213,94);c.lineTo(151,77);
      c.lineTo(151,244);c.lineTo(105,244);c.lineTo(105,77);c.lineTo(43,94);c.closePath();c.fill();
    }else{
      c.fillStyle='#e1ab66';c.font='900 71px '+japanese;c.textAlign='center';
      c.fillText('バス',128,85);c.fillText('専用',128,198);
    }
    c.globalCompositeOperation='destination-out';
    const r=seededRandom(586);
    for(let k=0;k<2500;k++) {
      c.fillStyle='rgba(0,0,0,'+r()*.72+')';
      c.fillRect(r()*w,r()*h,r()*3,r()*9);
    }
  });
}

// Ribbed paper lamps. The edge darkens toward the silhouette so the bulbs feel round from
// both directions without spawning an expensive light for each pendant.
function paperLantern(c) {
  c.scale(2,256/192);
  const g=c.createLinearGradient(0,0,128,0);
  for(const [t,col] of [[0,'#762016'],[.19,'#e84320'],[.45,'#ffbf75'],[.68,'#fe7936'],[1,'#982416']])g.addColorStop(t,col);
  c.fillStyle=g;c.beginPath();c.ellipse(64,95,60,87,0,0,Math.PI*2);c.fill();
  c.globalCompositeOperation='source-atop';
  for(let y=8;y<192;y+=7){c.fillStyle='rgba(74,15,9,.32)';c.fillRect(0,y,128,1.75);}
  c.fillStyle='#40241b';c.textAlign='center';c.font='900 56px '+japanese;
  c.fillText('酒',64,116);
  c.globalCompositeOperation='source-over';
  for(const y of [3,175]){c.fillStyle='#201c20';c.fillRect(35,y,58,14);}
}

// The cutouts share an alpha-tested draw with the paper lanterns. Each crown
// contains separate, intersecting clusters following the angles of its branches.
export function canopyAtlas(){
  return makeAtlas(256,256,2,2,(c,i)=>{
    if(i===0){paperLantern(c);return;}
    const random=seededRandom(851+i);
    const leafColors=['#13201e','#18241d','#162420','#213127','#253329','#334031','#384437'];
    for(let b=0;b<14;b++){
      const angle=b*2.4,radius=23+random()*67;
      const u=124+Math.cos(angle)*radius,v=123+Math.sin(angle)*radius*.94;
      c.strokeStyle='#211f1f';c.lineWidth=1.86;
      c.beginPath();c.moveTo(124,199);c.quadraticCurveTo(u+18,151,u,v);c.stroke();
      for(let k=0;k<63;k++){
        const a=random()*Math.PI*2,r=random()**.65*41;
        const x=u+Math.sin(a)*r,y=v+Math.cos(a)*r;
        if(x<9||x>245||y<10||y>244)continue;
        const shade=Math.max(0,Math.min(6,Math.floor((140-y)/61+random()*5)));
        c.fillStyle=leafColors[shade];
        const size=5+random()*8;
        c.beginPath();c.ellipse(x,y,size*.42,size,a,0,Math.PI*2);c.fill();
        if(random()>.87){
          c.fillStyle=i===2?'#815245':'#7c8b87';
          c.fillRect(x,y,1.3+random()*2.4,1.6);
        }
      }
    }
  });
}

import * as THREE from 'three';
import { seededRandom } from './city-textures.js';

const japanese='"Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP",sans-serif';
const signs=[
  ['新宿劇場','SHINJUKU','#ff473e'], ['食堂街','DINING','#ff974d'],
  ['珈琲館','KISSA','#ffe1a6'], ['劇場通り','THEATRE','#ff5549'],
  ['星空広場','STAR PLAZA','#7bcfff'], ['銀河映画','CINEMA','#c588ff'],
  ['深夜音楽','ALL NIGHT','#ff6b97'], ['月光座','GEKKŌ','#ffd68f'],
  ['東都百貨店','TŌTO','#8cd4ec'],['中央銀行','CHŪŌ','#7bebe0'],
  ['新宿駅前','STATION','#ffffe3'],['電器市場','MARKET','#7eb4ff']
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
    c.fillStyle='#11141e';c.fillRect(0,0,w,h);
    const g=c.createLinearGradient(0,0,w,0);
    g.addColorStop(0,'#000000');g.addColorStop(.48,tint+'42');g.addColorStop(1,'#000000');
    c.fillStyle=g;
    c.fillRect(3,4,w-6,h-8);
    c.strokeStyle=tint;c.lineWidth=3;c.strokeRect(7,8,w-14,h-16);
    c.fillStyle=tint;
    for(let row=0;row<4;row++)for(const k of [0,1])c.fillRect(16+k*90,16+row*8,6,3);
    c.font='bold 15px sans-serif';c.textAlign='center';
    c.fillText(en,64,63,105);
    c.fillRect(23,75,82,2);
    const chars=[...name],cell=432/chars.length;
    chars.forEach((ch,j)=>neon(c,ch,64,92+cell*(j+.5),Math.min(90,cell*.93),tint,99));
    c.fillStyle=tint;c.fillRect(24,541,80,2);
    c.font='bold 29px sans-serif';c.fillText((i%7+2)+'F',64,579);
    c.font='bold 13px sans-serif';c.fillText('23:00–05:00',64,610);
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
export function lanternMap() {
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=192;
  const c=canvas.getContext('2d');
  const g=c.createLinearGradient(0,0,128,0);
  for(const [t,col] of [[0,'#762016'],[.19,'#e84320'],[.45,'#ffbf75'],[.68,'#fe7936'],[1,'#982416']])g.addColorStop(t,col);
  c.fillStyle=g;c.beginPath();c.ellipse(64,95,60,87,0,0,Math.PI*2);c.fill();
  c.globalCompositeOperation='source-atop';
  for(let y=8;y<192;y+=7){c.fillStyle='rgba(74,15,9,.32)';c.fillRect(0,y,128,1.75);}
  c.fillStyle='#40241b';c.textAlign='center';c.font='900 56px '+japanese;
  c.fillText('酒',64,116);
  c.globalCompositeOperation='source-over';
  for(const y of [3,175]){c.fillStyle='#201c20';c.fillRect(35,y,58,14);}
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return map;
}

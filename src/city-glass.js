// Sign tubes, glazing and shutter details painted once into the shared atlases.
const gothic='"Hiragino Kaku Gothic ProN","Yu Gothic","Noto Sans CJK JP",sans-serif';
const mincho='"Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';

function bar(c,color,x,y,w,h){
  c.fillStyle=color;
  c.fillRect(x,y,w,h);
}

function ramp(c,w,h,...stops){
  const g=c.createLinearGradient(0,0,w,h);
  for(const [at,color] of stops)g.addColorStop(at,color);
  return g;
}

// Edge seals trap grime. Fine white glints pick out a few individual drops.
export function weatherGlass(c,w,h,random,density=84){
  bar(c,ramp(c,w,0,[0,'#000a'],[.041,'#0001'],[.42,'#e3f5ff08'],[.89,'#0001'],[1,'#0009']),0,0,w,h);
  bar(c,ramp(c,0,h,[0,'#080b13a6'],[.06,'#0000'],[.83,'#0000'],[1,'#0b080964']),0,0,w,h);
  for(let j=0;j<density;j++){
    const x=random()*w,y=random()*h;
    const len=1+random()**6*h*.13;
    bar(c,'#19181736',x,y,1.1,len+1);
    bar(c,'#edf8ff46',x+.87,y+.3,.76,len);
    if(j%4===0)bar(c,'#faffff7d',x+.3,y+len,1.9,1.25);
  }
  for(const x of [4,w-4])for(const y of [6,h-6]){
    bar(c,'#0e0e108a',x-1,y-1,3,3);
    bar(c,'#bcb8a4',x,y,1.6,1);
  }
}

// The hardware along the viaduct shares a texture with the road signs.
export function signalLenses(c,w,h,random){
  bar(c,ramp(c,0,h,[0,'#6b7979'],[.09,'#30373a'],[.67,'#15191a'],[1,'#060807']),0,0,w,h);
  function disk(x,y,r,color) {
    c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();
  }
  for(let i=0;i<3;i++){
    const x=w*(i+.5)/3,y=h*.51;
    disk(x,y,77,'#495052');disk(x,y-3,75,'#0a1014');
    disk(x,y,65,i===0?'#1abd83':'#273031');
    for(let col=-9;col<10;col++)for(let row=-9;row<10;row++){
      if(col*col+row*row>85)continue;
      disk(x+col*6.5,y+row*6.5,2.4,i===0?'#c9ffef':'#1b2121');
    }
    bar(c,ramp(c,0,h,[0,'#07090486'],[.31,'#0000'],[1,'#fff1']),x-74,12,148,h-22);
  }
  weatherGlass(c,w,h,random,60);
}

export function girder(c,w,h,random){
  bar(c,ramp(c,0,h,[0,'#101e23'],[.3,'#284045'],[.91,'#34403f'],[1,'#222928']),0,0,w,h);
  for(let j=0;j<170;j++){
    const x=random()*w;
    bar(c,random()>.55?'#09080a33':'#e8efe710',x,0,random()*8+1,h*(random()**2));
  }
  for(const x of [0,w/2-12,w-24]){
    bar(c,'#172020',x,0,24,h);bar(c,'#435153',x+2,0,16,h);
    bar(c,'#7e8a84',x+3,0,1,h);
    for(let y=18;y<h;y+=28){
      bar(c,'#191f23',x+7,y,6,6);bar(c,'#7c857e',x+7,y,6,2);
    }
  }
  bar(c,'#c4c6b4',w*.17,93,48,6);
  bar(c,'#8c8881',w*.17,105,32,3);
  weatherGlass(c,w,h,random);
}

function tenant(c,x,y,w,h,name,floor,fg,bg){
  bar(c,bg,x,y,w,h-3);
  bar(c,'#181a2290',x,y+h-4,w,3);
  bar(c,'#ffffff80',x,y+1,w,1);
  c.fillStyle=fg;c.textAlign='center';c.textBaseline='middle';
  c.font='800 '+Math.round(h*.45)+'px '+gothic;
  c.fillText(name,x+w*.5,y+h*.40,w*.89);
  c.font='bold '+Math.round(h*.21)+'px sans-serif';
  c.fillText(floor,x+w*.5,y+h*.80,w*.89);
}

export function lightbox(c,w,h,i,store,random){
  const [name,en,bg,fg]=store;
  bar(c,'#171c21',0,0,w,h);
  if(i%5===1){
    const names=['銀河','山城','夜桜','喫茶','夜光','花月'];
    for(let k=0;k<6;k++){
      const light=(k+i)%3!==1;
      tenant(c,5,6+k*(h-12)/6,w-10,(h-12)/6,names[(k+i)%6],k===5?'1F   OPEN':(6-k)+'F',
        light?'#282329':'#faefe2',light?k%2?'#b9ced1':'#f6ebd8':i%2?'#af1739':'#24545c');
    }
  }else{
    const chars=[...name],cell=Math.min(95,338/chars.length);
    bar(c,bg,3,3,w-6,h-6);
    bar(c,ramp(c,w,0,[0,'#120d0eb7'],[.15,'#15121b12'],[.45,'#f5efed1c'],[.8,'#ffffff05'],[1,'#090e1b99']),3,3,w-6,h-6);
    c.textAlign='center';c.textBaseline='middle';
    const y=246-(chars.length-1)*cell*.5;
    c.fillStyle=fg;c.font='600 '+Math.min(82,cell*.93)+'px '+(i%3?gothic:mincho);
    chars.forEach((ch,k)=>c.fillText(ch,w/2,y+cell*k,101));
    c.font='bold 13px sans-serif';c.fillText(en,w*.5,38,w-19);
    bar(c,fg,17,431,w-34,1);
    c.font='600 26px sans-serif';c.fillText((1+i%7)+'F',w/2,458);
    c.font='bold 11px sans-serif';c.fillText('新 宿  •  東 京',w*.5,486);
  }
  weatherGlass(c,w,h,random);
}

export function fascia(c,w,h,i,store,random){
  const [name,en,bg,fg]=store;
  const light=[1,4,10,15,16,22].includes(i),steel=light?'#c4dfdd':'#191b1f';
  bar(c,'#101316',0,0,w,h);
  bar(c,steel,3,3,w-6,h-6);
  bar(c,ramp(c,0,h,[0,'#050808bf'],[.11,'#06070742'],[.45,'#fffde213'],[1,'#0008']),3,3,w-6,h-6);
  if(light){
    bar(c,bg,4,9,w-8,6);bar(c,bg,4,h-14,w-8,4);
    bar(c,'#9a2434',4,16,w-8,2);
  }else{
    for(let k=5;k<w;k+=17)bar(c,'#b4a69529',k,5,1,h-10);
    bar(c,bg,16,12,42,h-24);
    c.font='700 31px '+mincho;c.textBaseline='middle';c.textAlign='center';c.fillStyle=fg;
    c.fillText(name[0],37,h*.53,33);
  }
  for(const x of [w*.25,w*.5,w*.75]){
    bar(c,'#10141a52',x,4,1,h-8);
    bar(c,'#edf9ff45',x+1,4,1,h-8);
  }
  c.textAlign='left';c.textBaseline='middle';
  c.font='600 36px '+(i%3===1?gothic:mincho);
  c.fillStyle=light?'#14212a':i%3===0?'#d5d6c2':'#fae7bd';
  c.fillText([...name].join(' '),light?22:81,h*.52,w*.50);
  c.font='600 14px sans-serif';c.textAlign='right';
  c.fillText(en,w-23,h*.44,w*.31);
  c.font='10px '+gothic;
  c.fillText(i%3===0?'新宿本店':'新宿中央通り',w-23,h*.7,w*.27);
  weatherGlass(c,w,h,random,48);
}

export function serviceBay(c,w,h,i,random){
  // Corrugated shutters, recessed doors and tiled service entries. These are
  // partial bays, so their aspect ratio is deliberately narrower than a shop.
  const tint=i%2?'#a61c33':'#7badaf';
  bar(c,'#10141a',0,0,w,h);
  if(i<3){
    bar(c,ramp(c,w,0,[0,'#0c0f13'],[.23,'#262a2b'],[.48,'#13181e'],[.78,'#313638'],[1,'#181b1e']),0,0,w,h);
    for(let y=0;y<h;y+=5){
      bar(c,'#060709e6',0,y,w,2);
      bar(c,'#90909278',0,y+2,w,.85);
      const x=w*(i===0?.21:.74)+(random()-.5)*w*.13;
      bar(c,tint+'77',x,y+2,w*(.05+random()*.13),.9);
      bar(c,'#edf6ff49',x+w*.15,y+2,w*.037,.81);
    }
    bar(c,'#202225',0,h-14,w,10);
    bar(c,'#0b090a',w*.46,h-21,w*.09,10);
    if(i===1){
      bar(c,'#c8bba7',w*.49,91,82,56);
      c.fillStyle='#863934';c.font='bold 14px '+gothic;
      c.fillText('本日休業',w*.5,109);bar(c,'#6e6560',w*.5,117,62,1.5);
      bar(c,'#6e6560',w*.5,122,44,1.5);
    }
  }else{
    const lit=i===4||i===6;
    bar(c,ramp(c,w,0,[0,'#0b1116'],[.12,'#333438'],[.15,'#0a0f11'],[.82,lit?'#51392d':'#16252f'],[.91,'#2b3032'],[1,'#101819']),0,0,w,h);
    for(const k of [0,.1,.48,.87,.985]){
      bar(c,'#0a0b0c',k*w,0,8,h);bar(c,'#909090',k*w+7,0,1,h);
    }
    for(const k of [0,.16,.9]){
      bar(c,'#101316',0,k*h,w,6);bar(c,'#66656b',0,k*h+6,w,1);
    }
    bar(c,'#b49d85',w*.44,115,4,52);bar(c,'#6e7978',w*.53,115,4,52);
    const a=w*.58;
    if(lit){
      for(let k=0;k<4;k++){
        tenant(c,a,53+k*35,w*.25,35,['音楽室','南風','喫茶','夜光'][k],(4-k)+'F',
          k===1?'#fff1ec':'#19242e',k===1?'#9d2130':'#9fb8b4');
      }
    }else if(i===7){
      for(let x=21;x<w-8;x+=14)bar(c,'#101010c9',x,4,7,h-9);
      bar(c,'#141312',0,46,w,9);bar(c,'#161313',0,194,w,9);
    }
    for(let j=0;j<23;j++)bar(c,tint+'41',random()*w,random()*h,random()*11,random()*92);
  }
  weatherGlass(c,w,h,random,150);
}

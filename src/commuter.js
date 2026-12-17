// Original painted interior of a suburban electric multiple unit, seen through its tinted glazing.
import * as THREE from 'three';

export function commuterGlazing() {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=256;
  const ctx=canvas.getContext('2d');
  const fill=(x,y,w,h,col)=>{ctx.fillStyle=col;ctx.fillRect(x,y,w,h);};
  fill(0,0,1024,256,'#192329');
  const ellipse=(x,y,rx,ry,color)=>{
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
  };
  for(let i=0;i<9;i++){
    // Each compartment has a different seat occupancy, ceiling reflection and strap spacing.
    const x=2+i*112,y=3,w=106,h=119;
    ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
    const cabin=ctx.createLinearGradient(0,y,0,y+h);
    cabin.addColorStop(0,'#657773');cabin.addColorStop(.185,'#cabca0');
    cabin.addColorStop(.50,i%3===0?'#92877a':'#8d968e');cabin.addColorStop(1,'#444e53');
    fill(x,y,w,h,cabin);
    fill(x+4,y+23,w-8,56,'#59696c');fill(x+7,y+26,w-14,49,'#364a51');
    fill(x+8,y+30,w-15,5,'#586e72');fill(x+10,y+46,w-19,4,'#495c63');
    fill(x+w*.48,y+23,3,56,'#a0a5a0');
    fill(x,y+86,w,17,i%3===0?'#615c53':'#56626b');fill(x,y+88,w,2,'#858880');
    fill(x+12,y+8,w-23,3,'#ece0bc');fill(x+15,y+12,w-28,3,'#bcb59d');
    fill(x,y+17,w,2,'#a7a795');
    for(let k=0;k<4;k++){
      const sx=x+13+k*25+(i%2)*3;
      fill(sx,y+19,1.5,6,'#bbb8a6');ctx.strokeStyle='#b8b7ab';ctx.lineWidth=1.4;
      ctx.beginPath();ctx.moveTo(sx,y+25);ctx.lineTo(sx-3.7,y+33);ctx.lineTo(sx+3.7,y+33);ctx.closePath();ctx.stroke();
    }
    for(let person=0;person<[2,1,0,1,2,0,1,2,1][i];person++){
      const px=x+20+(i*19+person*47)%74,py=y+58-((i+person)%3)*8;
      const coat=['#3a454d','#414047','#494e50','#5a5550'][(i+person)%4];
      ellipse(px,py,6.5,8.5,'#7f776b');
      ellipse(px-1,py-3,6.7,7,'#3b3d3c');
      ctx.fillStyle=coat;ctx.beginPath();ctx.moveTo(px-3,py+6);
      ctx.quadraticCurveTo(px-15,py+9,px-16,py+39);ctx.lineTo(px+13,py+39);
      ctx.quadraticCurveTo(px+12,py+14,px+4,py+7);ctx.fill();
    }
    fill(x+82,y+17,2,97,'#adb0a1');fill(x+80,y+17,1,97,'#666f6a');
    ctx.fillStyle='rgba(161,185,184,.13)';ctx.beginPath();ctx.moveTo(x+5,y+1);
    ctx.lineTo(x+25,y+1);ctx.lineTo(x+w-5,y+h);ctx.lineTo(x+w-25,y+h);ctx.fill();
    fill(x,y,w,4,'#29333a');fill(x,y+h-5,w,5,'#29333a');
    ctx.restore();
  }
  fill(0,150,390,51,'#101913');
  ctx.fillStyle='#e3aa58';ctx.font='bold 32px sans-serif';ctx.textBaseline='middle';ctx.fillText('MARTA • GOLD LINE',8,175);
  for(let y=153;y<199;y+=4)fill(0,y,390,1,'rgba(0,0,0,.27)');
  for(let x=1;x<388;x+=4)fill(x,150,1,51,'rgba(0,0,0,.18)');
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const positions=[],uv=[],indices=[];
  function panel(points,x,y,w,h){
    const off=positions.length/3;
    for(const point of points)positions.push(...point);
    uv.push(x/1024,1-(y+h)/256,(x+w)/1024,1-(y+h)/256,(x+w)/1024,1-y/256,x/1024,1-y/256);
    indices.push(off,off+1,off+2,off,off+2,off+3);
  }
  for(const side of [-1,1]){
    for(let i=0;i<9;i++){
      const z=(i-4)*1.15,lo=1.374,hi=2.219,x=side*1.166,d=.444*side;
      panel([[x,lo,z+d],[x,lo,z-d],[x,hi,z-d],[x,hi,z+d]],2+i*112,3,106,119);
    }
    const x=side*1.145,d=.88*side;
    panel([[x,2.35,-3.1+d],[x,2.35,-3.1-d],[x,2.57,-3.1-d],[x,2.57,-3.1+d]],1,151,387,49);
  }
  panel([[.56,2.25,-5.68],[-.56,2.25,-5.68],[-.56,2.47,-5.68],[.56,2.47,-5.68]],1,151,387,49);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  return {geo,map};
}

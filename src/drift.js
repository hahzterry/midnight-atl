// A slide scores only while moving sideways. Clean recovery banks the points.
// Collisions break the chain, and a manual reset clears it.
export function createDriftScore() {
  const key='midnight-shift/drift-best';
  let best=0, points=0, gap=0, banked=false;
  try { best = Number(globalThis.localStorage?.getItem(key))||0; } catch {}
  const current={points:0,title:'DRIFT'};
  function clear(){
    points=0;gap=0;banked=false;current.points=0;
  }
  function update(dt,player,roaming) {
    if (!roaming || player.impact>.22) { clear();return; }
    if (player.slip>.30 && player.speed>5 && Math.abs(player.lateral)>1.05) {
      if (banked) clear();
      gap=0;
      points += dt*player.slip*Math.min(player.kmh,180)*3;
      current.points=points;
      current.title='DRIFT';
      return;
    }
    if(!points)return;
    gap+=dt;
    if (!banked && gap>=.85) {
      banked=true;
      if (Math.floor(points)>best) {
        best=Math.floor(points);
        current.title='NEW DRIFT BEST';
        try { globalThis.localStorage?.setItem(key,String(best)); } catch {}
      } else current.title='DRIFT COMPLETE';
    }
    if(gap>2.6)clear();
  }
  return {current,update,clear,get best(){return best;}};
}

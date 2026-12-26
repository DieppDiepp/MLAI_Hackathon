'use strict';
// Keep labels upright. Use only names from this revision, including edits made in CRM.
function landmarks(f, projectPoint, width, height, priority, avoid, lang='vi') {
  const boxes = [...avoid];
  const out = [];
  const ranks = ['g-bo','bo','g-tiep','g-day18','g-troi','g-thuoc','g-a','g-cho-b','g-cot','g-nhi','g-day','g-kinh','g-quay',
    'cd','cho','sanh-b','cap','vao','kinh','truc','cho-kinh','goc','bl','san-cay','duong','mai','ngo','bon'];
  const rank = r => priority.has(r.id) ? -10 : ranks.includes(r.zoneId) ? ranks.indexOf(r.zoneId) : 100;
  for (const r of [...f.data.rooms].sort((a,b)=>rank(a)-rank(b))) {
    const [x,y] = projectPoint(r.center);
    const tone = priority.get(r.id) || (r.kind==='stair' ? 'stairs' : '');
    const title = roomTitle(r,lang);
    const label = title.replace(/^G2\.2\.\d+ /i,'').replace(/ bhyt/i,' BHYT').split(/, | · /)[0].replace(/^./,x=>x.toUpperCase());
    const w = Math.min(184,Math.max(68,label.length*7+22));
    const [a,b] = projectPoint(r.polygon[0]),[u,v] = projectPoint(r.polygon[2]);
    if (!tone && rank(r)===100 && (Math.abs(u-a)<w*1.25 || Math.abs(v-b)<64)) continue;
    for (const dy of (tone ? [-86,60,-117] : [-30,34])) {
      const cy=y+dy;
      if (x-w/2<6 || x+w/2>width-6 || cy<22 || cy>height-23) continue;
      if (boxes.some(([bx,by,bw,bh])=>Math.abs(x-bx)<(bw+w)/2+7 && Math.abs(cy-by)<bh/2+19)) continue;
      boxes.push([x,cy,w,28]);
      out.push({x,y:cy,label,tone,dy,id:r.id});
      break;
    }
  }
  return out;
}
function landmarkTag(p,escape) {
  return `<div class="poi ${p.tone} ${p.dy>0?'below':''}" style="left:${p.x}px;top:${p.y}px;--stem:${Math.abs(p.dy)-13}px" data-zone="${p.id}">${escape(p.label)}</div>`;
}

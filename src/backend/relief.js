// Low cutaway geometry in plan pixels. Geometry for display never creates a passage.
// Each box is [left, top, right, bottom, height, colour, source, frame].
function relief(level, bounds, px, rooms) {
  const boxes = [];
  const X = x => (x + level.offset[0] - bounds.x) * px;
  const Y = y => (y + level.offset[1] - bounds.y) * px;
  function box(x,y,w,d,h,color,source,frame) {
    if (w<=0 || d<=0) return;
    boxes.push([...[x,y,x+w,y+d,h].map(v=>Math.round(v*100)/100), color,source,frame]);
  }
  // Split the wall at every collinear door. Only draw a low sill at a threshold.
  for (const [x,y,u,v,frame] of level.walls) {
    const vertical = x===u;
    const pos = vertical ? x : y;
    let start = Math.min(vertical?y:x,vertical?v:u);
    const end = Math.max(vertical?y:x,vertical?v:u);
    const gaps = [];
    for (const [a,b,c,d] of level.doors) {
      if (vertical ? a!==pos || c!==pos : b!==pos || d!==pos) continue;
      const lo = Math.min(vertical?b:a,vertical?d:c), hi = Math.max(vertical?b:a,vertical?d:c);
      if (hi>start && lo<end) gaps.push([lo,hi]);
    }
    const wall = stop => {
      const length = (stop-start)*px;
      if (vertical) box(X(pos)-3,Y(start),6,length,23,'#fcf9e9','wall',frame);
      else box(X(start),Y(pos)-3,length,6,23,'#fcf9e9','wall',frame);
    };
    for (const [lo,hi] of gaps.sort((a,b)=>a[0]-b[0])) {
      wall(lo);
      start=Math.max(start,hi);
    }
    wall(end);
  }
  const paint = {plant:'#499279',bench:'#577c9d',counter:'#fbf7dc',bin:'#74949b',cabinet:'#9eafbd',
    column:'#eee9d8',glass:'#89d4e0',tv:'#325771',window:'#82b8c9',table:'#daaf80',kiosk:'#6999b3',sign:'#277da4'};
  for (const [kind,x,y,w,d,h,frame] of level.items) {
    const left=X(x),top=Y(y), width=w*px,depth=d*px;
    const height=Math.min(32,h*px);
    if (kind==='bench') {
      const horiz=w>d, seats=Math.max(1,Math.round(Math.max(w,d)/0.62));
      const dx=horiz?width/seats:width,dy=horiz?depth:depth/seats;
      for (let i=0;i<seats;i++) {
        const a=left+(horiz?dx*i:0), b=top+(horiz?0:dy*i);
        box(a,b,dx-1.5,dy-1.5,height*0.58,paint.bench,kind,frame);
        box(a,b,horiz?dx-1.5:3,horiz?3:dy-1.5,height,'#385a77',kind,frame);
      }
    } else {
      box(left,top,width,depth,height,paint[kind] || '#869eae',kind,frame);
      if (kind==='counter') box(left+3,top+2,width-6,depth-4,height+1,'#b5d8e3',kind,frame);
    }
  }
  for (const r of rooms.filter(r=>r.kind==='stair')) {
    const [[x,y],,[u,v]] = r.polygon;
    for (let i=0;i<9;i++) box(x+5,y+i*(v-y)/9,u-x-10,(v-y)/9-1,2+i*2,'#fff1cf','stair-symbol',r.frame);
  }
  return boxes;
}

function paintZone(id,label) {
  if (/^g-r[0-9]+$/.test(id)) return '#85cfb6';
  if (/^g-day[0-9]+$/.test(id)) return '#8fc9e0';
  if (/thang bộ|thang cuốn|phát thuốc|tiếp nhận|quầy|sảnh chờ/i.test(label)) return '#ffd486';
  if (/giếng trời|cây|vườn|sân/i.test(label)) return '#9fc7a5';
  if (/siêu âm|x-quang|điện cơ|chẩn đoán|CT scanner/i.test(label)) return '#97d8cb';
  if (/khoa|khám|nhà thuốc|vệ sinh|phòng|thuốc|chủng/i.test(label)) return '#8ac8df';
  return '#e1eae7';
}
module.exports={relief,paintZone};

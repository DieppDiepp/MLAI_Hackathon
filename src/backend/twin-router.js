// Field Twin zones tile the walkable space. Cross only a recorded portal.
function createRouter(floors) {
  const data = id => floors.find(f=>f.id===id)?.data;
  function locate(target) {
    const {floor,id,x,y} = target;
    const rooms = data(floor)?.rooms;
    const room = id != null ? rooms?.[id] : rooms?.find(({polygon:p})=>
      p[0][0]<=x && x<=p[2][0] && p[0][1]<=y && y<=p[2][1]);
    return room && {floor,id:room.id,point:id!=null ? room.center : [x,y]};
  }

  function segment(a,b,gaps) {
    const {rooms,next} = data(a.floor);
    const pts = [a.point];
    const append = p => {
      const last = pts[pts.length-1];
      if (p[0]!==last[0] || p[1]!==last[1]) pts.push(p);
    };
    let i = a.id;
    const seen = new Set();
    while (i!==b.id) {
      if (seen.has(i)) return null;
      seen.add(i);
      const edge = rooms[i].edges.find(e=>e.to===next[i][b.id]);
      if (!edge) return null;
      if (edge.inferred) gaps.push({floor:a.floor,from:rooms[i].zoneId,to:rooms[edge.to].zoneId,
        via:edge.via,origin:edge.origin});
      append(edge.via);
      i = edge.to;
    }
    append(b.point);
    if (pts.length===1) pts.push(b.point);
    return {floor:a.floor,pts};
  }

  function route(from,to,pref='any') {
    const start = locate(from), end = locate(to);
    if (!start || !end) return {error:'no-route'};
    const gaps = [];
    let transfer = null, segments;
    if (from.floor===to.floor) {
      segments = [segment(start,end,gaps)];
    } else {
      const stair = data(from.floor).rooms.find(r=>r.kind==='stair' && r.link);
      const other = stair && data(to.floor).rooms.find(r=>r.kind==='stair' && r.link===stair.link);
      if (!other || !['any','stair'].includes(pref)) return {error:'no-shaft'};
      const a = {floor:from.floor,id:stair.id}, b = {floor:to.floor,id:other.id};
      transfer = {kind:'stair',link:stair.link,a,b,inferred:stair.transferInferred};
      const first = segment(start,locate(a),gaps);
      if (transfer.inferred) gaps.push({link:stair.link,origin:'unverified-shaft'});
      segments = [first,segment(locate(b),end,gaps)];
    }
    return segments.every(Boolean) ? {segments,transfer,gaps} : {error:'no-route'};
  }
  return {route};
}
module.exports = {createRouter};

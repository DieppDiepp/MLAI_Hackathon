'use strict';
// Field Twin uses +Y north. Keep API coordinates unchanged, including tap and CRM positions.
// Orthographic solid faces are projected on Canvas 2D, even with hardware acceleration disabled.
const TowerScene = (() => {
  const colors = {
    'g-tiep':'#79c1dc','g-cho-a':'#ffdb96','g-bo':'#ffba60','g-may':'#e3edeb',
    'g-cross':'#e4edeb','g-truc':'#7fbde1','g-cho-b':'#ffda8a','g-a':'#88bce3',
    'g-kinh':'#e2ebe9','g-day':'#e3edeb','g-ngoai':'#e3edeb','g-yc':'#e3edeb',
    'g-cot':'#8cbade','g-cua':'#80b9dc','g-sanh':'#ffdf9e','g-ghe':'#b2cf92',
    'g-vuon':'#92bf8d','g-spine':'#e4edeb','g-nhi':'#89bddf',
    cd:'#ffe2ae',re:'#ffe2ae',truc:'#e3edeb',cho:'#ffda92','sanh-b':'#e4edeb',
    bl:'#9ed9c7',nga:'#e5edea',ghe:'#a5dccc',doi:'#ccadde',goc:'#82d7c2'
  };
  function paint(r) {
    if (/^g-r\d/.test(r.zoneId)) return '#70d1b6';
    if (/^g-day\d/.test(r.zoneId)) return '#e8f0ed';
    return colors[r.zoneId] || r.color;
  }
  function multiply(color,scale) {
    const n=parseInt(color.slice(1),16);
    return 'rgb('+[16,8,0].map(k=>Math.round(((n>>k)&255)*scale)).join(',')+')';
  }
  const rect=(x,y,u,v)=>[[x,y],[u,y],[u,v],[x,v]];
  function geometry(f) {
    const d=f.data, boxes=[], caps=[];
    const add=(x,y,u,v,h,color,kind,room=-1)=>{
      if (x<u && y<v) boxes.push({ring:rect(x,y,u,v),x:(x+u)/2,y:(y+v)/2,h,color,kind,room});
    };
    const unique = new Set();
    for(const [x,y,u,v,h,c,kind] of d.relief||[]) {
      const key=[x,y,u,v,h].join('/');
      if(unique.has(key)) continue;
      unique.add(key);
      if(kind==='wall'){
        // A portal already used by routing must be open in the cutaway too.
        const vertical=u-x<v-y, k=vertical?1:0, pos=vertical?(x+u)/2:(y+v)/2;
        let start=vertical?y:x;
        const end=vertical?v:u;
        const gaps=d.rooms.flatMap(r=>r.edges.filter(e=>r.id<e.to && Math.abs(e.via[1-k]-pos)<1 &&
          e.via[k]>start && e.via[k]<end).map(e=>e.via[k])).sort((a,b)=>a-b);
        const piece=stop=>vertical?add(x,start,u,stop,22,'#e1e6de',kind):add(start,y,stop,v,22,'#e1e6de',kind);
        for(const p of gaps){piece(p-10); start=Math.max(start,p+10);}
        piece(end);
      } else {
        const tint=kind==='bench'?'#fff1c4':kind==='counter'?'#fff2cd':kind==='stair-symbol'?'#ffe6b7':c;
        add(x,y,u,v,h,tint,kind);
      }
    }
    // Schematic silhouettes behind the recorded openings. They are NOT new rooms or destinations.
    const wing=d.rooms.find(r=>r.zoneId==='cd');
    if(wing){
      const [[x,y],,[u,v]]=wing.polygon;
      const wall=(d.relief||[]).filter(b=>b[6]==='wall'&&Math.abs((b[1]+b[3])/2-y)<.1&&b[0]>=x&&b[2]<=u)
        .sort((a,b)=>a[0]-b[0]);
      const entries=wall.slice(1).map((b,i)=>(wall[i][2]+b[0])/2);
      entries.forEach((door,i)=>{
        const left=i?(entries[i-1]+door)/2:x, right=i+1<entries.length?(entries[i+1]+door)/2:u;
        if(!d.rooms.some(r=>r!==wing && r.polygon[0][0]<right && r.polygon[2][0]>left &&
          r.polygon[2][1]>y-98 && r.polygon[0][1]<y)){
          add(left+1,y-98,right-1,y-4,29,i===0?'#c8a6de':'#76d7c1','suite',wing.id);
        }
      });
      // Mark the facing bays only within their existing footprint, leaving the access aisle visible.
      for(const r of d.rooms) {
        const [[l,t],,[b,a]]=r.polygon;
        if(t>=v && t-v<30 && l>=x && b<=u && a-t>=60 && r.zoneId!=='nga'){
          add(l+2,t+2,b-2,Math.min(a,t+78),16,'#7bd8c1','suite',r.id);
        }
      }
    }
    for(const r of d.rooms) caps.push({ring:r.polygon,color:paint(r),room:r.id});
    return {caps,boxes};
  }

  // Enter/leave a zone perpendicular to the doorway. A bend is always inside the same
  // convex zone. Do not add a passage across an unknown boundary.
  function corridor(pts,rooms,relief=[]){
    const out=[pts[0]];
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i];
      const r=rooms.find(room=>[a,b].every(p=>p.every((v,k)=>v>=room.polygon[0][k]-.06 && v<=room.polygon[2][k]+.06)));
      if(r && Math.abs(a[0]-b[0])>.1 && Math.abs(a[1]-b[1])>.1) {
        const side=p=>[0,1].find(k=>[0,2].some(j=>Math.abs(r.polygon[j][k]-p[k])<.06));
        const ka=side(a),kb=side(b);
        if(ka!=null && ka===kb){
          // Prefer a clear cross aisle over a turn at a reception counter.
          const midpoint=r.center[ka], gap=b[ka]-a[ka];
          const blocked=(u,v)=>relief.some(box=>box[6]==='counter' &&
            [0,1].every(k=>Math.min(u[k],v[k])<=box[k+2]+4 && Math.max(u[k],v[k])>=box[k]-4));
          const m=[midpoint,a[ka]+gap*.15,b[ka]-gap*.15].find(value=>{
            const u=[...a],v=[...b];u[ka]=v[ka]=value;
            return !(blocked(a,u)||blocked(u,v)||blocked(v,b));
          })??midpoint;
          for(const p of [a,b]) {const q=[...p];q[ka]=m;out.push(q);}
        } else if(ka===0 || kb===1) out.push([b[0],a[1]]);
        else out.push([a[0],b[1]]);
      }
      out.push(b);
    }
    return out;
  }

  // Measure the same path the position tracker and the map use. Keep portal coordinates intact.
  function displayPlan(plan,lookup){
    if(plan.error)return plan;
    let total=0;
    const {pxPerM,walkSpeedMps,floorChangeSec}=plan.assumptions;
    const segments=plan.segments.map(seg=>{
      const data=lookup(seg.floor).data;
      const pts=corridor(seg.pts,data.rooms,data.relief);
      const [sx,sy]=pxPerM[seg.floor];
      let len=0;
      for(let i=1;i<pts.length;i++)len+=Math.hypot((pts[i][0]-pts[i-1][0])/sx,(pts[i][1]-pts[i-1][1])/sy);
      total+=len;
      return {...seg,pts,meters:Math.round(len)};
    });
    const seconds=total/walkSpeedMps+(plan.transfer?floorChangeSec:0);
    return {...plan,segments,meters:Math.round(total),minutes:Math.max(1,Math.ceil(seconds/60))};
  }

  function create(canvas) {
    const ctx=canvas.getContext('2d');
    let floors=[], width, height, route;
    function render(cam,view,{w,h}){
      const dpr=Math.min(2,window.devicePixelRatio||1);
      if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
        canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
      }
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h);
      const a=cam.spin*Math.PI/180,t=cam.tilt*Math.PI/180;
      const c=Math.cos(a),s=Math.sin(a),scale=cam.s, ct=Math.cos(t), st=Math.sin(t);
      const at=([x,y],z=0)=>{
        const dx=x-width/2,dy=height/2-y;
        return [w/2+cam.tx+scale*(c*dx-s*dy), h/2+cam.ty+scale*((s*dx+c*dy)*ct-z*st)];
      };
      function path(points){
        ctx.beginPath();
        points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
      }
      function fill(p,color,stroke){
        path(p);ctx.closePath();ctx.fillStyle=color;ctx.fill();
        if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=.65;ctx.stroke();}
      }
      function sides(p,drop,color){
        for(let i=0;i<p.length;i++){
          const [x,y]=p[i], [u,v]=p[(i+1)%p.length];
          if(u<=x)continue;
          fill([[x,y],[u,v],[u,v+drop],[x,y+drop]],multiply(color,i%2?.64:.78));
        }
      }
      ctx.lineJoin='round';ctx.lineCap='round';
      floors.forEach(({id,caps,boxes},i)=>{
        const {alpha,z,hl}=view[i];
        if(alpha<.01)return;
        ctx.save();ctx.globalAlpha=alpha;
        const slabs=caps.map(b=>({...b,p:b.ring.map(p=>at(p,z))}));
        for(const b of slabs)sides(b.p,scale*st*22,b.color);
        for(const b of slabs){
          const base=b.room===hl[0]?'#9fcef8':b.color;
          fill(b.p,base,'#58797730');
        }
        const solids=boxes.map(b=>({...b,depth:s*b.x-c*b.y,p:b.ring.map(p=>at(p,z))}))
          .filter(b=>!b.p.every(p=>p[0]<-50) && !b.p.every(p=>p[0]>w+50) && !b.p.every(p=>p[1]<-60) && !b.p.every(p=>p[1]>h+b.h*scale+50))
          .sort((a,b)=>a.depth-b.depth);
        for(const b of solids){
          const dx=b.h*scale*.24,dy=b.h*scale*.34;
          fill(b.p.map(([x,y])=>[x+dx,y+dy]),'#2438401e');
        }
        for(const b of solids){
          const rise=b.h*scale*st;
          const p=b.p.map(([x,y])=>[x,y-rise]);
          const color=b.room>=0 && b.room===hl[1] && b.kind==='suite' && Math.abs(b.x-((caps[b.room].ring[0][0]+caps[b.room].ring[2][0])/2))<45?'#ff797c':b.color;
          sides(p,rise,color);
          fill(p,color,'#45595232');
          if(b.kind==='suite'){
            for(let j=-1;j<=1;j++){
              const u=b.x+j*7, v=j===0?14:9;
              fill(rect(u-2,b.y-v,u+2,b.y+v).map(q=>at(q,z+b.h)), '#fff9ec');
            }
          }
        }
        const segment=route?.segments.find(r=>r.floor===id);
        if(segment){
          const p=segment.pts.map(q=>at(q,z));
          const size=view.filter(v=>v.alpha>.5).length>1?5:9;
          path(p);ctx.shadowColor='#23406366';ctx.shadowBlur=6;ctx.shadowOffsetY=2;
          ctx.strokeStyle='#fff';ctx.lineWidth=size+5;ctx.stroke();
          ctx.shadowColor='transparent';ctx.strokeStyle='#106de8';ctx.lineWidth=size;ctx.stroke();
          for(let k=1;k<p.length;k++){
            const [x,y]=p[k-1],dx=p[k][0]-x,dy=p[k][1]-y,dist=Math.hypot(dx,dy);
            if(dist<62 || size<6)continue;
            ctx.save();ctx.translate(x+dx/2,y+dy/2);ctx.rotate(Math.atan2(dy,dx));
            path([[-2,-2.6],[1.4,0],[-2,2.6]]);ctx.strokeStyle='white';ctx.lineWidth=1.7;ctx.stroke();ctx.restore();
          }
        }
        ctx.restore();
      });
    }
    return {ROOM_H:0,render,setRoute(r){route=r;},setFloors(list,w,h){
      width=w;height=h;floors=list.map(f=>({id:f.id,...geometry(f)}));
    }};
  }
  return {create,geometry,corridor,displayPlan};
})();
if(typeof module!=='undefined')module.exports=TowerScene;

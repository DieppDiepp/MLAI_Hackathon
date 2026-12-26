'use strict';
// A separate synthetic queue scenario. No patient locations, floor IDs or routes leave this view.
const Traffic = (() => {
  const halls=['Sảnh A','Sảnh B','Sảnh C'], limit=30;
  const colors=['#ed2b46','#007b5f','#bf6a0a'];
  const loads=[[26,12,16],[8,5,6],[10,3,5],[8,4,5]];
  const arrivals=[[8,4,4],[4,2,1],[2,1,2],[2,1,1]];
  function scenario(level) {
    const current=loads[level],coming=arrivals[level];
    const before=current.map((v,i)=>v+coming[i]);
    const moved=Math.max(0,Math.min(coming[0],before[0]-limit,limit-before[1]));
    return {current,coming,before,moved,after:[before[0]-moved,before[1]+moved,before[2]]};
  }
  function render(level,compare){
    const {current,coming,before,moved,after}=scenario(level);
    $('tabs').innerHTML=`<div><strong>Dự báo lúc 08:40</strong><small>Giả sử chưa ai rời sảnh</small></div>`+
      ['Toàn viện','Tầng 1','Tầng 2','Tầng 3'].map((name,i)=>`<button data-level="${i}" class="${level===i?'on':''}">${name}</button>`).join('');
    $('traffic').innerHTML=`<h2>Tải theo khu vực</h2><p>Ngưỡng ${limit} người mỗi sảnh</p>`+
      halls.map((name,i)=>`<div class="load" style="--tone:${colors[i]}">
        <b>${name}</b><strong>${current[i]} / ${limit}</strong><div><i style="width:${100*current[i]/limit}%"></i></div>${coming[i]} người đang đến</div>`).join('')+
      '<div class="note"><b>Điều kiện đổi lối</b><p>Cùng điểm đến và giữ nguyên thứ tự khám.</p></div>';
    $('legend').innerHTML=`<h3>${moved?'Đề xuất chuyển '+moved+' lượt từ sảnh A sang sảnh B':'Các sảnh đều trong ngưỡng tiếp nhận'}</h3><div class="comparison">
      ${halls.map((name,i)=>`<b>${name} <span style="color:${before[i]>limit?colors[0]:'inherit'}">${before[i]}</span> → <span>${after[i]}</span></b>`).join('')}</div>
      <div class="compare-foot"><small>Chưa gửi hướng dẫn cho người bệnh</small>
      <button class="btn btn-primary" id="compare" aria-pressed="${compare}">${compare?'Xem trước điều phối':'So sánh hai kịch bản'}</button></div>`;
  }

  // A three-bay reception model, measured in local illustration units.
  function model(){
    const rooms=[],relief=[];
    function area(x,y,u,v,color){
      rooms.push({id:rooms.length,polygon:[[x,y],[u,y],[u,v],[x,v]],color,edges:[]});
    }
    function block(x,y,u,v,h,c='#e1ece8'){relief.push([x,y,u,v,h,c,'prop']);}
    area(0,0,990,158,'#e9f0ec');
    area(310,-72,680,0,'#e9f0ec');
    for(let i=0;i<3;i++){
      const x=i*330;
      area(x,158,x+330,318,['#ffbabe','#91ead0','#ffe08a'][i]);
      for (const side of [16,216]) for(let j=0;j<3;j++)for(let k=0;k<3;k++){
        const l=x+side+33*j,y=168+k*43;
        block(l,y,l+29,y+32,16,'#5a8293');
        block(l,y+26,l+29,y+32,27,'#a2c2c5');
      }
      if(i)block(x-6,158,x+6,320,36);
      for(const d of [0,220])block(x+d,151,x+d+110,162,32);
    }
    block(0,309,990,322,40);
    for(const x of [0,977])block(x,0,x+13,318,40);
    for(const x of [0,680])block(x,0,x+310,12,33);
    for(const x of [310,668])block(x,-72,x+12,12,33);
    block(310,-72,680,-60,33);
    for(const x of [86,780])block(x,14,x+120,39,19,'#80c9d8');
    block(378,-46,616,-14,30,'#81c2d3');
    return [{id:'simulation',data:{rooms,relief}}];
  }
  function draw(renderer,w,h,level,compare){
    const {before,after,moved}=scenario(level);
    const scale=Math.min((w-40)/1020,(h-112)/360),s=Math.max(.12,scale);
    const cam={s,tilt:42,spin:-4,tx:0,ty:12};
    const a=cam.spin*Math.PI/180,c=Math.cos(a),b=Math.sin(a),t=Math.cos(cam.tilt*Math.PI/180);
    const at=([x,y])=>[w/2+s*(c*(x-495)-b*(120-y)),h/2+12+s*t*(b*(x-495)+c*(120-y))];
    renderer.render(cam,[{alpha:1,z:0,hl:[]}],{w,h});
    const line=(points,color,dash)=>{
      const xy=points.map(at),[x,y]=xy.at(-1),d=w<550?6:12;
      const shape=`M${x-d} ${y+d} L${x} ${y} L${x+d} ${y+d}`;
      return ['white',color].map((stroke,i)=>`<g fill="none" stroke="${stroke}" stroke-width="${(i?1:1.85)*d/2}" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="${xy.join(' ')}" ${dash?'stroke-dasharray="9 9"':''}/><path d="${shape}"/></g>`).join('');
    };
    $('zones').innerHTML=(compare?'':line([[470,5],[470,85],[165,85],[165,177]],colors[0],true))+
      (moved?line([[504,5],[504,182]],'#086df6',false):line([[470,5],[470,85],[165,85],[165,177]],'#086df6',false));
    const badge=(pt,cls,body)=>{
      const [x,y]=at(pt);
      return `<div class="${cls}" style="left:${x}px;top:${y}px">${body}</div>`;
    };
    $('labels').innerHTML=halls.map((name,i)=>badge([165+i*330,237],'hall',
      `<b style="--tone:${colors[i]}">${name}</b><strong style="color:${compare?'#096cec':colors[i]}">${compare?before[i]+' → '+after[i]:before[i]+' người'}</strong>`)).join('')+
      badge([495,-28],'desk','Quầy tiếp nhận');
  }
  return {render,draw,model,scenario};
})();
if(typeof module!=='undefined')module.exports=Traffic;

/* Logical CCTV network design only. Real cable paths are drawn separately in As-Fit. */
(()=>{
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const sv=(tag,attrs)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
const role=t=>isCameraType(t)||t==='cctvFisheye'?'cam':['cctvPoe','cctvSwitch'].includes(t)?'sw':['cctvNvr','cctvDvr','cctvHybrid','cctvVms'].includes(t)?'rec':'';
const compatible=(a,b)=>!!a&&!!b&&!(a===b&&a!=='sw');
let dialog,plan,svg,preview,from,to,submit,list,summary,status,next,origin,chosen='',gesture=null,openedFloor;
const candidates=()=>connectionCandidates().filter(o=>role(o.item.type)&&recordState(o.item)!=='removed'&&[o.item.x,o.item.y].every(Number.isFinite));
const links=()=>(state.connections||[]).filter(l=>!l.systemType||l.systemType==='cctv');
const activeLink=l=>l.connectionType!=='Local power'&&recordState(l)!=='removed';
const name=r=>r?systemItemName(r):'Missing equipment';
const announce=s=>{status.textContent=s};
const svgPoints=ps=>ps.map(p=>`${p.x*1000},${p.y*1000}`).join(' ');
const setSelected=id=>{chosen=id;from.value=id;to.value='';syncSelection()};
function syncSelection(){for(const n of plan.querySelectorAll('.zsNetNode'))n.setAttribute('aria-pressed',String(n.dataset.id===chosen));submit.disabled=!from.value||!to.value||from.value===to.value}
function addLink(a,b){
 if(!dialog.open||state.systemType!=='cctv'||state.activeFloor!==openedFloor)return;
 if(a===b){setSelected('');announce('Selection cleared.');return}
 const nodes=candidates(),u=nodes.find(n=>n.id===a),v=nodes.find(n=>n.id===b),r1=role(u?.item.type),r2=role(v?.item.type);
 if(!compatible(r1,r2)){announce('Connect a camera to a switch or recorder, or a switch to another switch or recorder.');return}
 if(links().some(l=>activeLink(l)&&((l.sourceId===a&&l.targetId===b)||(l.sourceId===b&&l.targetId===a)))){setSelected('');announce('That network link is already on the plan.');return}
 const poe=(r1==='cam'&&v.item.type==='cctvPoe')||(r2==='cam'&&u.item.type==='cctvPoe');
 const first=r2==='cam'||r1==='rec'?b:a,second=first===a?b:a;
 push();state.connections.push({id:uid(),systemType:'cctv',connectionType:poe?'PoE':'Network / data',sourceId:first,targetId:second,route:[],recordState:{state:'proposed',updatedAt:new Date().toISOString(),updatedBy:''},metadata:{name:'',port:'',elbow:'horizontal',notes:''}});
 state.asFit=null;chosen='';changed();render();announce('Planned link added: '+name(u)+' ↔ '+name(v)+'.');
}
function tap(id){if(!chosen){setSelected(id);announce(name(candidates().find(n=>n.id===id))+' selected. Choose its destination.')}else addLink(chosen,id)}
function dragStart(e,id){if(e.button!==0||!e.isPrimary)return;gesture={id,x:e.clientX,y:e.clientY,pid:e.pointerId,moved:false};e.currentTarget.setPointerCapture(e.pointerId)}
function dragMove(e){
 if(gesture?.pid!==e.pointerId)return;
 if(!gesture.moved&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<7)return;
 gesture.moved=true;
 const start=candidates().find(n=>n.id===gesture.id)?.item,r=plan.getBoundingClientRect();
 if(start&&r.width&&r.height)preview.setAttribute('points',svgPoints([start,{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}]));
}
function dragEnd(e,cancel=false){
 const g=gesture;if(g?.pid!==e.pointerId)return;
 gesture=null;preview.removeAttribute('points');
 if(cancel)return;
 if(!g.moved){tap(g.id);return}
 const at=document.elementFromPoint(e.clientX,e.clientY)?.closest('.zsNetNode'),dest=at&&plan.contains(at)?at.dataset.id:'';
 if(dest&&dest!==g.id)addLink(g.id,dest);else announce('Drop onto a device grip to connect.');
}
function render(){
 const nodes=candidates(),byId=new Map(nodes.map(n=>[n.id,n])),all=links(),adj=new Map(),net=all.filter(l=>activeLink(l)&&byId.has(l.sourceId)&&byId.has(l.targetId));
 for(const l of net){
  if(!compatible(role(byId.get(l.sourceId).item.type),role(byId.get(l.targetId).item.type)))continue;
  for(const [a,b] of [[l.sourceId,l.targetId],[l.targetId,l.sourceId]]){if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b)}
 }
 const recorders=id=>{
  const visited=new Set([id]),todo=[...(adj.get(id)||[])],result=[];
  while(todo.length){const p=todo.pop();if(visited.has(p))continue;visited.add(p);const n=byId.get(p),r=role(n?.item.type);if(r==='rec')result.push(name(n));if(r==='sw')todo.push(...(adj.get(p)||[]))}
  return [...new Set(result)].sort();
 };
 const cameras=nodes.filter(n=>role(n.item.type)==='cam'),assigned=new Map(cameras.map(c=>[c.id,recorders(c.id)]));
 const recCount=[...assigned.values()].filter(a=>a.length).length;
 summary.textContent=activeFloor().name+' · '+(cameras.length?recCount+' of '+cameras.length+' cameras planned to a recorder · '+net.length+' network '+(net.length===1?'link':'links'):nodes.length?'No cameras on this floor yet.':'Place cameras, switches and recorders in Site Survey first.');
 plan.style.aspectRatio=img?`${img.width} / ${img.height}`:'16 / 10';svg.replaceChildren();
 if(img&&!state.isBlank&&state.pictureVisible!==false&&state.layers?.background!==false){
  const im=sv('image',{href:img.currentSrc||img.src,x:0,y:0,width:1000,height:1000,preserveAspectRatio:'none',opacity:Math.min(.65,state.pictureOpacity??1)});im.style.filter=pictureFilter(state);svg.append(im);
 }
 for(const w of state.walls||[])if((!w.kind||w.kind==='wall')&&w.points?.length>1)svg.append(sv('polyline',{points:svgPoints(w.points),fill:'none',stroke:'#7b8ea3','stroke-width':2,'vector-effect':'non-scaling-stroke'}));
 for(const l of all){
  const a=byId.get(l.sourceId)?.item,b=byId.get(l.targetId)?.item;if(!a||!b)continue;
  const line=sv('polyline',{points:svgPoints([a,b]),stroke:l.connectionType==='PoE'?'#086b97':'#65788b','stroke-width':2.5,'vector-effect':'non-scaling-stroke',opacity:activeLink(l)?1:.35});
  if(l.connectionType!=='PoE')line.setAttribute('stroke-dasharray','5 3');svg.append(line);
 }
 preview=sv('polyline',{fill:'none',stroke:'#007fae','stroke-width':3,'stroke-dasharray':'7 4','vector-effect':'non-scaling-stroke'});svg.append(preview);
 plan.querySelectorAll('.zsNetNode').forEach(n=>n.remove());
 for(const n of nodes){
  const r=role(n.item.type),b=el('button',null,'zsNetNode'),label=name(n),rs=assigned.get(n.id)||[];
  const condition=rs.length?'recorded':adj.has(n.id)?'linked':'unlinked',statusText=rs.length?'planned to '+rs.join(', '):condition==='linked'?'linked':'not linked';
  b.type='button';b.dataset.id=n.id;b.dataset.status=condition;b.style.left=(n.item.x*100)+'%';b.style.top=(n.item.y*100)+'%';
  b.append(el('span',r==='cam'?'CAM':r==='rec'?'REC':n.item.type==='cctvPoe'?'PoE':'SW'),el('span',label,'zsNetNodeName'));b.title=label+' · '+statusText;
  b.setAttribute('aria-label',label+', '+statusText);
  b.onclick=e=>{if(e.detail===0)tap(n.id)};b.onpointerdown=e=>dragStart(e,n.id);b.onpointermove=dragMove;b.onpointerup=e=>dragEnd(e);b.onpointercancel=e=>dragEnd(e,true);plan.append(b);
 }
 for(const select of [from,to]){
  select.replaceChildren(el('option','Choose equipment'));select.firstChild.value='';
  for(const n of nodes){const o=el('option',name(n));o.value=n.id;select.append(o)}
 }
 from.value=chosen;syncSelection();
 list.replaceChildren();
 for(const n of cameras){const rs=assigned.get(n.id);if(rs.length){const row=el('li',name(n)+' → '+rs.join(', '),'zsNetAssignment');list.append(row)}}
 for(const l of all){
  const row=el('li'),title=l.metadata?.name||name(byId.get(l.sourceId)||connectionCandidates().find(n=>n.id===l.sourceId))+' ↔ '+name(byId.get(l.targetId)||connectionCandidates().find(n=>n.id===l.targetId));
  row.append(el('span',title+' · '+l.connectionType));
  if(['proposed','notRecorded'].includes(recordState(l))){
   const del=el('button','Remove');del.type='button';del.setAttribute('aria-label','Remove '+title);
   del.onclick=()=>{if(!confirm('Remove this connection? Devices stay on the plan. Any traced route for this link will no longer be shown.'))return;push();state.connections=state.connections.filter(x=>x.id!==l.id);state.asFit=null;changed();render();announce('Link removed. Use Undo in the editor to restore it.')};
   row.append(del);
  }
  list.append(row);
 }
 next.disabled=!net.length;
}
function init(){
 dialog=el('dialog');dialog.id='zsNetDialog';dialog.setAttribute('aria-labelledby','zsNetTitle');
 const h=el('header',null,'zsNetHead'),title=el('h2','Network Builder'),actions=el('div');title.id='zsNetTitle';
 next=el('button','Next: As-Fit');next.type='button';next.className='primary';next.onclick=()=>{origin=null;dialog.close();openCircuitBuilder()};
 const close=el('button','Close');close.type='button';close.onclick=()=>dialog.close();actions.append(next,close);h.append(title,actions);
 const intro=el('p','Drag between grips or tap two devices. These are planned links, not cable routes.','zsNetIntro');
 summary=el('p',null,'zsNetLegend');status=el('p',null,'zsNetStatus');status.setAttribute('role','status');
 const view=el('div',null,'zsNetViewport');plan=el('div',null,'zsNetPlan');svg=sv('svg',{viewBox:'0 0 1000 1000',preserveAspectRatio:'none','aria-hidden':'true'});
 plan.append(svg);view.append(plan);
 const picks=el('div',null,'zsNetPick'),a=el('label','From'),b=el('label','To');
 from=el('select');to=el('select');submit=el('button','Connect');submit.className='primary';submit.type='button';submit.onclick=()=>addLink(from.value,to.value);
 from.onchange=()=>{chosen=from.value;syncSelection()};to.onchange=syncSelection;a.append(from);b.append(to);picks.append(a,b,submit);
 list=el('ul',null,'zsNetLinks');list.setAttribute('aria-label','Recorder assignments and planned links');
 dialog.append(h,intro,summary,view,picks,status,list);document.body.append(dialog);
 dialog.addEventListener('close',()=>{gesture=null;chosen='';if(origin?.isConnected)origin.focus()});
}
globalThis.openCctvNetworkBuilder=()=>{
 if(state.systemType!=='cctv')return;
 if(!img){uiNotice('Start a floor first','Import a plan or create a blank floor, then place your CCTV equipment in Site Survey.');return}
 if(!dialog)init();if(dialog.open)return;
 origin=document.activeElement;openedFloor=state.activeFloor;chosen='';
 render();announce('Tap or drag from a grip to start.');dialog.showModal();
};
})();

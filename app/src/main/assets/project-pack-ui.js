// Zone Sketch Project Pack. Embedded into the standalone editors by scripts/embed_project_pack.py.
(()=>{
'use strict';
const Pack=globalThis.ZoneSketchPack,Coverage=globalThis.ZoneSketchCoverage;
const p=$('zsPackDialog'), body=$('zsPackBody'), status=$('zsPackStatus'), bar=$('zsPackDrawBar');
const profile={edition:'BS 5839-1:2025',smoke:{maxDistanceM:7.5,maxHeightM:10.5},heat:{maxDistanceM:5.3,maxHeightM:7.5}};
const detectorGuides=[
 {type:'smoke',name:'Smoke'},
 {type:'heat',name:'Heat'},
];
let coverageReview=null,handoverChoice=null,targetWidths=null,targetTap=null;
const statusLabels={'potential-gap':'Potential gap','needs-review':'Needs review','not-assessed':'Not assessed','geometry-only':'No gaps found in this geometry check'};
let tab='spec',draft=null,focusArea=null,overlay=false,returnFocus=null,coverageCache=null,draftChanged=null;
const node=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e};
const add=(container,tag,value,cls)=>{const e=node(tag,value,cls);container.append(e);return e};
const action=(container,label,fn)=>{const b=add(container,'button',label);b.type='button';b.onclick=async()=>{b.disabled=true;status.textContent='';try{await fn()}catch(e){status.textContent=e?.message||'Could not finish this action.'}finally{b.disabled=false}};return b};
const group=(container)=>add(container,'div',undefined,'zsPackActions');
const field=(container,label,value,opt={})=>{
 const box=add(container,'label',label);
 const el=add(box,opt.choices?'select':opt.multi?'textarea':'input');
 if(opt.choices)for(const [v,name] of opt.choices){const o=add(el,'option',name);o.value=v}
 if(opt.check){el.type='checkbox';el.checked=!!value;box.classList.add('zsPackCheck')}
 else{if(el.tagName==='INPUT')el.type=opt.type||'text';el.value=value??'';if(opt.max)el.maxLength=opt.max;if(opt.type==='number'){el.min=opt.min??'0';el.step=opt.step??'any'}}
 return el;
};
const note=(s)=>add(body,'p',s,'zsPackNote');
const pack=()=>Pack.normalise(state.projectPack);
const money=(pence)=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(pence/100);
const revision=()=>state.meta?.revision?.trim()||'Working drawing';
const escFile=(s)=>String(s).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,48);
const cleanText=(v,n=160)=>String(v??'').trim().slice(0,n);
function savePack(next){state.projectPack=next;persist();return saveNow()}
async function savedPack(next){if(!await savePack(next))throw Error('Project Pack could not be saved locally. Export an editable site backup before leaving.')}
function list(parent,lines){const ul=add(parent,'ul');for(const s of lines)add(ul,'li',s);return ul}
function rows(parent,items,make){for(const item of items)make(add(parent,'div',undefined,'zsPackCard'),item)}
function drawSize(f){return loadDataImage(f.data.image).then(i=>[i.width,i.height]).catch(()=>null)}
async function takeSnapshot(project=state){
 if(project===state)syncFloor();
 const dims=new Map(await Promise.all(project.floors.map(async f=>[f.id,await drawSize(f)])));
 const snapshot=Pack.snapshot(project,{
  deviceLabel:o=>symbolNames[o.type]||SYSTEM_SYMBOLS[o.type]?.name||o.type,
  isSurvey:o=>symbolScope(o)==='survey',
  physicalRoute:(item,data)=>cbCctvPath(item,data),
  routeLength:(item,kind,f)=>{
   const dimsForFloor=dims.get(f.id);if(!dimsForFloor)return null;
   const [w,h]=dimsForFloor,d=f.data;const cal=planScaleCalibration(d,w,h);
   if(!cal)return null;
   const distance=points=>points?.length>1?points.slice(1).reduce((sum,b,i)=>sum+Math.hypot((b.x-points[i].x)*w,(b.y-points[i].y)*h)*cal.metresPerPixel,0):null;
   if(kind==='circuits'&&item.complete&&!item.editDraft&&!item.routeDraft){
    const values=(item.legs||[]).map(leg=>distance(cbPlanPathForLeg(item,leg,d)));
    return values.length&&values.every(Number.isFinite)?values.reduce((a,b)=>a+b,0):null;
   }
   // A default connection diagram is not a measured cable run.
   if(kind==='connections'){const traced=item.systemType==='cctv'?cbCctvPath(item,d):null;return traced?distance(traced):item.route?.length?distance(connectionPath(item,d)):null;}
   return null;
  }
 });
 return snapshot;
}
async function exportPdf(title,lines,name,issue=null){
 const pdf=new PlanPdf(), width=1400,height=1780;
 let c,x,y;
 const page=()=>{c=document.createElement('canvas');c.width=width;c.height=height;x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,width,height);x.fillStyle='#12312b';x.fillRect(0,0,width,150);x.fillStyle='#fff';x.font='bold 38px system-ui';x.fillText(title,70,92,width-140);x.fillStyle='#1e293b';x.font='25px system-ui';y=215;};
 const done=async()=>{await pdf.page(c);c.width=c.height=1;};
 page();
 for(const text of lines){
  let line='';
  const chunks=String(text).split(/\s+/).flatMap(w=>w.length>70?w.match(/.{1,70}/gu):[w]);
  for(const word of chunks){
   if(line&&x.measureText(line+' '+word).width>width-140){if(y>height-70){await done();page()}x.fillText(line,70,y);y+=37;line=''}
   line+=(line?' ':'')+word;
  }
  if(y>height-70){await done();page()}x.fillText(line,70,y);y+=47;
 }
 await done();
 if(issue)for(const f of issue.project.floors){const drawing=await renderModeFloorCanvas(f,1800,'asfit',1,issue.project,issue);if(drawing.height>14000)throw Error('Drawing page exceeds export size.');await pdf.page(drawing);drawing.width=drawing.height=1;}
 await shareBlob(pdf.finish(),filenameBase()+'-'+name+'.pdf');
}
const docHeader=(s)=>[s.site||'Untitled site',systemFor(s.systemType).name+' · Drawing '+(s.drawingRef||'not recorded')+' · Revision '+(s.revision||'working')];
const deviceLine=d=>[d.floor||d.floorName,d.reference||d.label||d.type,d.label&&d.reference?d.label:'',d.status||d.state].filter(Boolean).join(' · ');
function watchDraft(read){
 let saved=JSON.stringify(read());
 draftChanged=()=>JSON.stringify(read())!==saved;
 return values=>{saved=JSON.stringify(values)};
}
const canLeaveDraft=()=>!draftChanged?.()||confirm('Discard unsaved '+(tab==='spec'?'specification':'quote')+' changes?');
function specView(){
 const specs=pack().spec; note('Draft from the current survey. Device quantities and floor names come from the plan.');
 const scope=field(body,'Scope',specs.scope,{multi:true,max:2000}), exclusions=field(body,'Exclusions',specs.exclusions,{multi:true,max:2000}), extra=field(body,'Engineer notes',specs.notes,{multi:true,max:2000});
 const read=()=>({scope:scope.value,exclusions:exclusions.value,notes:extra.value});
 const markSaved=watchDraft(read);
 const save=async()=>{const next=pack();next.spec=read();await savedPack(Pack.normalise(next));markSaved(next.spec);return next.spec};
 const ctrls=group(body);
 action(ctrls,'Save draft',async()=>{await save();status.textContent='Specification saved on this device.'});
 action(ctrls,'Export specification PDF',async()=>{
  const spec=await save(),s=await takeSnapshot();
  await exportPdf('Draft specification',[...docHeader(s),'Scope: '+(spec.scope||'Not entered'),'Exclusions: '+(spec.exclusions||'Not entered'),'Engineer notes: '+(spec.notes||'Not entered'),'Areas and zones',...s.floors.flatMap(f=>[f.name,...(f.zones||[]).map(z=>'Zone '+z.number+' · '+z.name)]),'Device schedule',...s.devices.map(deviceLine)],'draft-specification');
 });
}
function quoteView(){
 const data=pack();
 note('Set customer rates in GBP. Add labour as a separate line; cable lengths are drawing estimates.');
 const root=add(body,'div'),summary=add(body,'p',undefined,'zsPackNote'),ctrls=group(body);
 summary.dataset.quoteSummary='true';summary.setAttribute('aria-live','polite');summary.setAttribute('aria-atomic','true');
 const editor=[];
 const readRows=()=>editor.map(({id,d,u,q,r})=>[id,d.value,u.value,q.value,r.value]);
 let markSaved;
 const addLine=(line)=>{
  const card=add(root,'div',undefined,'zsPackQuoteLine');
  const d=field(card,'Description',line.description,{max:160}), u=field(card,'Unit',line.unit,{max:20}), q=field(card,'Quantity',line.quantity,{type:'number',step:'0.001'});
  const r=field(card,'Customer rate (£)',line.ratePence===null?'':(line.ratePence/100).toFixed(2),{type:'number',step:'0.01'});
  const record={card,id:line.id,d,u,q,r};editor.push(record);
  action(card,'Remove line',()=>{editor.splice(editor.indexOf(record),1);card.remove();refreshTotal()});
 };
 const readLine=({id,d,u,q,r})=>{
  if(!d.value.trim()||!q.value.trim()||!r.value.trim())throw Error('Fill in a description, quantity and customer rate for each quote line (zero is allowed).');
  const quantity=Number(q.value),ratePence=Pack.pence(r.value);
  if(!Number.isFinite(quantity)||quantity<0||quantity>1000000||!q.validity.valid)throw Error('Enter a quantity from 0 to 1,000,000 with up to three decimal places.');
  return{id,description:d.value.trim(),unit:u.value.trim()||'each',quantity,ratePence};
 };
 function refreshTotal(){
  let message='No quote lines yet.';
  if(editor.length){
   const ready=[];
   for(const entry of editor){try{ready.push(readLine(entry))}catch{}}
   const missing=editor.length-ready.length;
   try{
    const total=money(Pack.quoteTotal(ready));
    message=missing?(ready.length?'Priced subtotal: '+total+' excl. VAT · ':'')+missing+(missing===1?' line needs details or a valid price.':' lines need details or valid prices.'):
     'Quote total: '+total+' excl. VAT.';
   }catch(e){message=e.message}
  }
  if(summary.textContent!==message)summary.textContent=message;
 }
 root.addEventListener('input',refreshTotal);
 const saved=async()=>{const next=pack(),values=readRows();next.quote.lines=editor.map(readLine);Pack.quoteTotal(next.quote.lines);await savedPack(next);markSaved([values,'']);return next};
 const quotePdf=async(lines,s,title,rev)=>exportPdf(title,[...docHeader(s),'Quote revision: '+rev,'GBP · VAT not included',...lines.map(l=>l.description+' · '+l.quantity+' '+l.unit+' at '+money(l.ratePence)),'Total excluding VAT: '+money(Pack.quoteTotal(lines))],'quote-'+escFile(rev));
 data.quote.lines.forEach(addLine);refreshTotal();
 action(ctrls,'Add survey quantities',async()=>{const s=await takeSnapshot();for(const l of Pack.quoteSeeds(s))if(!editor.some(e=>e.d.value.toLowerCase()===l.description.toLowerCase()&&e.u.value===l.unit))addLine({...l,ratePence:null});refreshTotal();status.textContent='Review your quantities and fill in the rates.'});
 action(ctrls,'Add line',()=>{addLine({id:uid(),description:'',unit:'each',quantity:1,ratePence:null});refreshTotal()});
 action(ctrls,'Save quote draft',async()=>{const next=await saved();status.textContent='Draft saved · '+money(Pack.quoteTotal(next.quote.lines))});
 action(ctrls,'Export draft PDF',async()=>{const next=await saved();await quotePdf(next.quote.lines,await takeSnapshot(),'Draft quote','draft')});
 const rev=field(body,'Accepted quote revision','',{max:40});
 markSaved=watchDraft(()=>[readRows(),rev.value]);
 action(body,'Save accepted quote snapshot',async()=>{if(!rev.value.trim())throw Error('Enter the accepted quote revision.');const next=await saved();const s=await takeSnapshot();await savedPack(Pack.acceptQuote(next,s,{revision:rev.value.trim(),at:new Date().toISOString()}));render();status.textContent='Accepted quote saved as a fixed revision.'});
 rows(body,data.acceptedQuotes,(card,q)=>{
  add(card,'strong','Accepted · '+q.revision);const lines=q.lines||q.quote?.lines||[];add(card,'p',money(Pack.quoteTotal(lines)));
  action(card,'Export accepted PDF',()=>quotePdf(lines,q.drawing,'Accepted quote',q.revision));
 });
}
function issuedChooser(issues,renderIssue){
 const project=currentProject;
 const pick=()=>issues.find(i=>handoverChoice?.project===project&&i.id===handoverChoice.id)||issues[0];
 const label=i=>i.revision+(i===issues[0]?' · Latest issue':'');
 let select;
 if(issues.length>1){
  select=field(body,'Issued revision',pick().id,{choices:issues.map(i=>[i.id,label(i)])});
  select.setAttribute('aria-label','Issued revision');
 }
 const slot=add(body,'section',undefined,'zsPackCard');
 const show=()=>{
  const issue=pick(),date=new Date(issue.at);
  slot.replaceChildren();
  add(slot,'h3','Issued As-Fit · '+label(issue)+(issue===issues[0]?'':' · Earlier issue'));
  const issuedAt=Number.isFinite(date.getTime())?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short'}).format(date):'Date not recorded';
  add(slot,'p','Issued by '+issue.by+' · '+issuedAt,'zsPackNote');
  if(issue.note)add(slot,'p',issue.note);
  renderIssue(slot,issue);
 };
 if(select)select.onchange=()=>{handoverChoice={project,id:select.value};show()};
 show();
}
function fitView(){
 const data=pack();note('Keep the approved design separate from the editable plan. Use existing As-Fit records to record installed, removed and onsite-verified items. Proposed or unrecorded items are not assumed to be installed.');
 add(body,'p',data.approvedDesign?'Approved design: '+data.approvedDesign.revision:'No approved design captured yet.');
 if(!data.approvedDesign){
 const rev=field(body,'Approved design revision','',{max:32});
 action(body,'Capture approved design',async()=>{
  if(!rev.value.trim())throw Error('Enter a design revision.');
  const s=await takeSnapshot();
  // Freeze the design geometry with the baseline. Do not copy photos, full background images or prior packs.
  s.plan=state.floors.map(f=>({
   id:f.id,name:f.name,scaleCalibration:recordCopy(f.data.scaleCalibration||null),
   ...Object.fromEntries(['walls','shapes','doors','windows','shutters','stairs','labels'].map(k=>[k,recordCopy((f.data[k]||[]).map(({photos,image,...o})=>o))]))
  }));
  const next=Pack.approveDesign(pack(),s,{revision:rev.value.trim(),at:new Date().toISOString()});
  await savedPack(next);render();status.textContent='Approved design captured. Your working drawing is unchanged.';
 });
 }
 action(body,'Open As-Fit records',()=>{p.close();recordOpen()});
 if(data.approvedDesign)action(body,'Show changes from design',async()=>{
  const result=Pack.compare(data.approvedDesign,await takeSnapshot());
  body.querySelector('#zsPackComparison')?.remove();const out=add(body,'section',undefined,'zsPackCard');out.id='zsPackComparison';add(out,'h3','Design vs working log');list(out,comparisonLines(result));
 });
 const issues=(state.issuedAsFits||[]).slice().reverse();
 if(!issues.length){note('Issue an As-Fit revision in As-Fit records to export an issued handover or prepare a Jobs handoff.');return}
 issuedChooser(issues,(card,issue)=>{
  action(card,'Export handover pack PDF',async()=>{
   const s=await takeSnapshot(issue.project), baseline=(issue.project.projectPack&&Pack.normalise(issue.project.projectPack).approvedDesign)||null;
   const coverage=[];
   if(['fire','cctv'].includes(issue.project.systemType))for(const f of issue.project.floors){
    if(!areas(f.data).length)continue;
    const image=await loadDataImage(f.data.image).catch(()=>null);
    coverage.push(f.name,...checkCoverage(f.data,image,issue.project.systemType,true).map(({area,result:r})=>area.label+' · '+statusLabels[r.status]+' · '+r.reason+(r.edition?' '+r.edition+'.':'')));
   }
   await exportPdf('As-Fit handover',[...docHeader(s),'Issued by '+issue.by+' · '+issue.at,issue.note,'Device schedule · record states',...s.devices.map(deviceLine),...(baseline?['Changes from approved design '+baseline.revision,...comparisonLines(Pack.compare(baseline,s))]:['No approved comparison baseline recorded.']),...(coverage.length?['Coverage screening from this issued drawing · recorded devices only',...coverage]:[]),'Site verification and certification are separate.'],'handover-'+escFile(issue.revision),issue);
  });
 });
}
function comparisonLines(result){
 const xs=Array.isArray(result)?result:result?.changed||[];
 const changes={'moved-on-drawing':'Moved on drawing','type-changed':'Device type changed','route-changed':'Route changed','state-changed':'Record state changed','added-to-drawing':'Added to drawing','removed-record':'Marked removed','missing-from-drawing':'Missing from working drawing'};
 return xs.length?xs.map(x=>[x.floor,x.reference,x.label,changes[x.change]||x.change].filter(Boolean).join(' · ')):['No differences recorded.'];
}
const usable=o=>!['removed'].includes(recordState(o));
const installed=o=>['existing','installed','verified'].includes(recordState(o));
function geometryKey(d){
 const s=JSON.stringify([d.scaleCalibration,d.image?.length,d.image?.slice(0,128),d.image?.slice(-128),(d.walls||[]).map(w=>w.points),(d.doors||[]).map(o=>[o.a,o.b]),(d.windows||[]).map(o=>[o.a,o.b]),(d.shutters||[]).map(o=>[o.a,o.b])]);
 let hash=2166136261;for(let i=0;i<s.length;i++){hash^=s.charCodeAt(i);hash=Math.imul(hash,16777619)}return (hash>>>0).toString(36);
}
function areas(data=state){return Array.isArray(data.coverageAreas)?data.coverageAreas.filter(a=>a&&typeof a.id==='string'&&typeof a.label==='string'&&[a.x,a.y,a.width,a.height].every(Number.isFinite)).slice(0,40):[]}
function checkCoverage(data=state, image=img, system=state.systemType, forceInstalled=false){
 const list=areas(data), key=geometryKey(data), cal=image?planScaleCalibration(data,image.width,image.height):null;
 const floor=image&&{width:image.width,height:image.height,metresPerPixel:cal?.metresPerPixel};
 const settings=data.coverageSettings||{},isFire=system==='fire',isCctv=system==='cctv';
 const survey=symbolsForMode(data.symbols,'survey').filter(o=>forceInstalled||settings.installed?installed(o):usable(o));
 const applicable=list.filter(a=>a.key===key);
 const results=new Map();
 if(isFire&&settings.fire)for(const r of Coverage.checkFire({areas:applicable,detectors:survey.filter(o=>['smoke','heat'].includes(o.type)),floor,profile}))results.set(r.id,r);
 if(isCctv)for(const r of Coverage.checkCctv({areas:applicable,cameras:survey.filter(o=>isCameraType(o.type)).map(o=>({...o,coverage:cctvCoverage(o)})),walls:data.walls,floor}))results.set(r.id,r);
 return list.map(a=>({area:a,result:results.get(a.id)||{status:a.key===key?'not-assessed':'needs-review',reason:a.key===key?'Detector layout checking is off.':'The plan or scale changed. Re-mark the area before relying on a check.',point:{x:a.x+a.width/2,y:a.y+a.height/2},markers:[]}}));
}
const radiusDrawer=$('zsRadiusDrawer'),radiusControls=$('zsRadiusControls'),radiusStatus=$('zsRadiusStatus'),radiusOpen=$('zsRadiusOpen');
let radiusContext=null;
// Portal above the canvas so a short phone drawing area cannot crop the controls.
document.body.append(radiusDrawer);
const radiusActive=type=>state.coverageSettings?.radiusGuides?.[type]===true;
// Eligibility deliberately ignores the viewport: panning can hide a ring, not its detector.
function radiusDevices(){
 const visible=[],eligible=[];
 for(const o of symbolsForMode(state.symbols,'survey')){
  if(!radiusActive(o.type)||!usable(o)||!recordVisible(o)||!Number.isFinite(o.x)||!Number.isFinite(o.y))continue;
  visible.push(o);
  if(!state.coverageSettings?.installed||installed(o))eligible.push(o);
 }
 return {visible,eligible};
}
function radiusHint(container,getDevices=radiusDevices){
 const hint=container.querySelector('[data-radius-hint]');
 if(!hint)return;
 const active=detectorGuides.filter(g=>radiusActive(g.type));
 let text='Shown in Site Survey only. Guides stop at traced walls and drawn doors, windows and shutters. Not a compliance check.';
 if(active.length){
  if(state.layers?.symbols===false)text='Symbols are hidden. Turn on Symbols to see coverage.';
  else{
   const {visible,eligible}=getDevices();
   const missing=active.filter(g=>!eligible.some(o=>o.type===g.type));
   if(missing.length){
    const names=missing.map(g=>g.name.toLowerCase()).join(' or ');
    const filtered=missing.every(g=>visible.some(o=>o.type===g.type));
    text=filtered?'No '+names+' detectors match the installed-only filter.':'No visible '+names+' detectors on this floor.';
   }
  }
 }
 if(hint.textContent!==text)hint.textContent=text;
}
function reflectRadius(container){
 for(const b of container.querySelectorAll('[data-zs-radius]'))b.setAttribute('aria-pressed',String(radiusActive(b.dataset.zsRadius)));
 const preview=container.querySelector('[data-radius-preview]');
 if(preview)preview.hidden=!img||!planScaleCalibration()||!detectorGuides.some(g=>radiusActive(g.type));
 radiusHint(container);
}
function radiusCalibrate(){
 if(p.open){p.close();returnFocus=null}
 shutRadius(false);beginScalePick('calibrate');
}
function mountRadius(container,quick=false){
 const cal=img&&planScaleCalibration();
 const controls=group(container);controls.classList.add('zsRadiusButtons');
 for(const g of detectorGuides){
  const b=add(controls,'button',g.name+' '+profile[g.type].maxDistanceM+' m');
  b.type='button';b.setAttribute('aria-label',b.textContent);b.dataset.zsRadius=g.type;b.disabled=!cal;
  b.onclick=async()=>{
   if(!img||!planScaleCalibration()||state.systemType!=='fire')return;
   const settings=state.coverageSettings||{},id=currentProject,floor=state.activeFloor;
   state.coverageSettings={...settings,radiusGuides:{...settings.radiusGuides,[g.type]:!radiusActive(g.type)}};
   reflectRadius(container);draw();persist();
   if(!await saveNow()&&id===currentProject&&floor===state.activeFloor){
    const msg='The guides changed but could not be saved on this device.';
    if(quick){radiusStatus.textContent=msg;radiusStatus.hidden=false}else if(p.open)status.textContent=msg;
   }
  };
 }
 if(!cal){
  add(container,'p',img?'Set the floor scale to use these guides.':'Open a floor plan to use these guides.','zsRadiusHint');
  if(img)action(container,'Calibrate floor',radiusCalibrate);
 }else{
  const hint=add(container,'p','','zsRadiusHint');hint.dataset.radiusHint='true';hint.setAttribute('aria-live','polite');
  if(!quick&&surveyMode){const jump=action(container,'View radius guides on plan',()=>{p.close();returnFocus=null;draw()});jump.dataset.radiusPreview='true'}
 }
 reflectRadius(container);
}
function positionRadius(){
 if(radiusDrawer.hidden)return;
 const box=wrap.getBoundingClientRect(),dock=$('canvasOptionsBtn').closest('.zoomDock').getBoundingClientRect();
 const {width,height}=radiusDrawer.getBoundingClientRect(),vw=document.documentElement.clientWidth,vh=window.innerHeight,pad=8;
 const left=Math.max(pad,Math.min(vw-width-pad,box.right-width-pad));
 const above=dock.top-height-pad,below=dock.bottom+pad;
 const preferred=above>=box.top+pad?above:below+height<=vh-pad?below:above;
 const top=Math.max(pad,Math.min(vh-height-pad,preferred));
 const x=Math.round(left)+'px',y=Math.round(top)+'px';
 if(radiusDrawer.style.left!==x)radiusDrawer.style.left=x;
 if(radiusDrawer.style.top!==y)radiusDrawer.style.top=y;
}
function showRadius(){
 if(!surveyMode||!currentProject||state.systemType!=='fire'||draft)return;
 closeToolMenus();
 radiusContext={project:currentProject,floor:state.activeFloor,survey:surveyMode,scaled:!!(img&&planScaleCalibration()),hasPlan:!!img};
 radiusControls.replaceChildren();radiusStatus.hidden=true;
 mountRadius(radiusControls,true);
 radiusDrawer.hidden=false;radiusOpen.setAttribute('aria-expanded','true');positionRadius();
 (radiusControls.querySelector('button:not(:disabled)')||$('zsRadiusClose')).focus({preventScroll:true});
}
function shutRadius(restore=false){
 if(radiusDrawer.hidden)return;
 radiusDrawer.hidden=true;radiusOpen.setAttribute('aria-expanded','false');radiusContext=null;
 if(restore)$('canvasOptionsBtn').focus({preventScroll:true});
}
function syncRadiusMenu(getDevices){
 const hide=!surveyMode||!currentProject||state.systemType!=='fire';if(radiusOpen.hidden!==hide)radiusOpen.hidden=hide;
 if(radiusContext&&(currentProject!==radiusContext.project||state.activeFloor!==radiusContext.floor||surveyMode!==radiusContext.survey||state.systemType!=='fire'||!$('projectsHome').hidden||!$('circuitBuilder').hidden))shutRadius();
 if(radiusContext&&(radiusContext.scaled!==!!(img&&planScaleCalibration())||radiusContext.hasPlan!==!!img)){
  radiusContext.scaled=!!(img&&planScaleCalibration());radiusContext.hasPlan=!!img;
  radiusControls.replaceChildren();mountRadius(radiusControls,true);
 }
 if(radiusContext)radiusHint(radiusControls,getDevices);
 positionRadius();
}
radiusOpen.onclick=showRadius;
window.addEventListener('resize',positionRadius);
window.addEventListener('scroll',positionRadius,{passive:true});
$('canvasOptionsBtn').addEventListener('click',()=>syncRadiusMenu());
$('zsRadiusClose').onclick=()=>shutRadius(true);
radiusDrawer.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation()});
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!radiusDrawer.hidden&&!p.open){e.preventDefault();e.stopImmediatePropagation();shutRadius(true)}
},{capture:true});
document.addEventListener('pointerdown',e=>{
 if(!radiusDrawer.hidden&&!e.target.closest('#wrap')&&!e.target.closest('#canvasOptions')&&!e.target.closest('#zsRadiusDrawer'))shutRadius();
},{capture:true});
function detectorGuideControls(){
 const panel=add(body,'section',undefined,'zsPackRadius');
 add(panel,'h3','Detector radius guides');mountRadius(panel);
}
let detectorFillCanvas=null;
function drawDetectorGuides(ctx,map,getDevices){
 if(!surveyMode||!img||state.systemType!=='fire'||state.layers?.symbols===false)return;
 const guides=state.coverageSettings?.radiusGuides;
 if(!detectorGuides.some(g=>guides?.[g.type]===true))return;
 const cal=planScaleCalibration(),v=transform();
 if(!cal||!Number.isFinite(v.s)||v.s<=0)return;
 const plotted=getDevices().eligible;
 if(!plotted.length)return;
 const circles=[];
 for(const d of plotted){
  const radius=profile[d.type].maxDistanceM*cal.pixelsPerMetre*v.s;
  if(!Number.isFinite(radius)||radius<=0)continue;
  const center=map(d);
  if(center.x+radius<0||center.y+radius<0||center.x-radius>canvas.clientWidth||center.y-radius>canvas.clientHeight)continue;
  circles.push({center,radius});
 }
 if(!circles.length)return;
 // Union all guides at full opacity offscreen, then tint the plan once. Overlap adds no shading or outline.
 const fill=detectorFillCanvas??=document.createElement('canvas');
 const {width,height}=ctx.canvas;
 if(fill.width!==width)fill.width=width;
 if(fill.height!==height)fill.height=height;
 const mask=fill.getContext('2d');
 if(!mask)return;
 mask.setTransform(1,0,0,1,0,0);mask.clearRect(0,0,width,height);
 mask.setTransform(ctx.getTransform());
 mask.save();
 const top=map({x:0,y:0}),bottom=map({x:1,y:1}),walls=coverageOverlayWalls(state,map,true);
 mask.beginPath();mask.rect(top.x,top.y,bottom.x-top.x,bottom.y-top.y);mask.clip();
 mask.fillStyle='#13aa4c';
 if(walls.length){
  for(const {center,radius} of circles){
   mask.save();clipCoverageAtWalls(mask,center,radius,walls);
   mask.beginPath();mask.arc(center.x,center.y,radius,0,Math.PI*2);mask.fill();mask.restore();
  }
 }else{
  mask.beginPath();
  for(const {center,radius} of circles){
   mask.moveTo(center.x+radius,center.y);mask.arc(center.x,center.y,radius,0,Math.PI*2);
  }
  mask.fill();
 }
 mask.restore();
 ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=.26;
 ctx.drawImage(fill,0,0);ctx.restore();
}
function imageDetailControls(){
 const panel=add(body,'details',undefined,'zsPackCard');
 add(panel,'summary','Image detail estimate');
 add(panel,'p','Use the recording stream’s width and the horizontal angle at the planned zoom. Measure straight ahead from the camera to the target plane.','zsPackNote');
 const cameras=symbolsForMode(state.symbols,'survey').filter(o=>isCameraType(o.type)&&usable(o));
 const choices=cameras.length?[['','Enter angle manually'],...cameras.map((o,i)=>[String(i),(o.reference||o.systemData?.name||symbolNames[o.type]||'Camera')+' · '+(i+1)])]:null;
 const select=choices?field(panel,'Use angle from drawing camera','',{choices}):null;
 if(select)select.setAttribute('aria-label','Use angle from drawing camera');
 const pixels=field(panel,'Stream width (pixels)','',{type:'number',min:'1',step:'1'});
 pixels.max='32768';
 const angle=field(panel,'Horizontal view angle (°)','',{type:'number',min:'1'});angle.max='170';
 const depth=field(panel,'Distance straight ahead (m)','',{type:'number',min:'0.1'});depth.max='10000';
 const result=add(panel,'p','', 'zsPackNote');result.dataset.imageDetail='true';result.setAttribute('aria-live','polite');
 const fmt=n=>new Intl.NumberFormat('en-GB',{maximumSignificantDigits:4}).format(n);
 const refresh=()=>{
  const value=Coverage.estimateImageDetail({horizontalPixels:Number(pixels.value),angle:Number(angle.value),distanceM:Number(depth.value)});
  const message=value?'Approx. '+fmt(value.pixelsPerMetre)+' px/m · '+fmt(value.sceneWidthM)+' m wide at this distance.':
   [pixels,angle,depth].every(e=>e.value)&&!value?'Check the stream width, viewing angle and distance.':'Enter the stream width, viewing angle and distance to get an estimate.';
  if(result.textContent!==message)result.textContent=message;
 };
 if(select)select.onchange=()=>{
  const camera=select.value===''?null:cameras[Number(select.value)];
  angle.value=camera?String(Math.round(cctvCoverage(camera).angle*100)/100):'';
  refresh();
 };
 for(const input of [pixels,angle,depth])input.addEventListener('input',refresh);
 refresh();
 add(panel,'p','Ideal 2D lens estimate only. It does not check obstructions, lighting, motion, compression or compliance.','zsPackNote');
}
function blindSampleSummary(r){
 return r.sampleCount&&Number.isFinite(r.wallBlockedCount)&&Number.isFinite(r.outsideViewCount)?
  r.wallBlockedCount+' wall-blocked · '+r.outsideViewCount+' outside modelled views':null;
}
function focusCoverageArea(a,r){
 if(!img)return;
 overlay=true;focusArea=a.id;p.close();
 const q=r.point||a,v=transform();
 pan.x=-(q.x-.5)*img.width*v.s;pan.y=-(q.y-.5)*img.height*v.s;draw();
}
function blindSpotControls(checks){
 const card=add(body,'section',undefined,'zsPackCard');
 add(card,'h3','Blind spots');
 const evaluated=checks.filter(({result:r})=>!!r.sampleCount);
 const flagged=evaluated.filter(({result:r})=>r.markers?.length);
 const pending=checks.filter(({result:r})=>r.status==='needs-review'||r.status==='not-assessed').length;
 const lead=flagged.find(({result:r})=>r.status==='potential-gap')||flagged[0];
 add(card,'p',!checks.length?'Mark the area you want to check, such as a doorway or loading bay.':
  flagged.length?flagged.length+' of '+checks.length+' marked areas have sampled points with no unblocked modelled view.':
  evaluated.length?'No blind spots found at the sampled points. This does not guarantee coverage.':'No marked areas could be checked yet.','zsPackNote');
 if(pending)add(card,'p',pending+' marked area'+(pending===1?' still needs':'s still need')+' setup or review.','zsPackNote');
 if(flagged.length)add(card,'p','◆ Amber diamond: traced wall blocks a view.  ✕ Red cross: outside modelled views.','zsPackNote');
 const launch=action(group(card),'Check blind spots',()=>{
  if(!img)throw Error('Import a plan or start a blank floor first.');
  if(!planScaleCalibration())throw Error('Calibrate this floor from the Canvas menu first.');
  if(!checks.length)return startArea();
  if(lead)return focusCoverageArea(lead.area,lead.result);
  if(evaluated.length)return focusCoverageArea(evaluated[0].area,evaluated[0].result);
  throw Error('Check that a camera has its coverage on, a measured range, and a valid aim. Review any marked areas where the drawing or scale changed.');
 });
 launch.dataset.zsBlindSpots='';
}
function coverageView(){
 const fire=state.systemType==='fire';
 if(!fire&&state.systemType!=='cctv'){note('Geometry screening is available for Fire and CCTV projects.');return}
 add(body,'h3','Current floor · '+activeFloor().name);
 const checks=checkCoverage();
 if(fire){
  detectorGuideControls();
  const enabled=field(body,'Enable optional BS 5839-1:2025 point-detector layout screening',state.coverageSettings?.fire,{check:true});
  enabled.onchange=()=>{state.coverageSettings={...state.coverageSettings,fire:enabled.checked};persist();render();draw()};
  note('Non-domestic, enclosed rectangular rooms with plain flat ceilings only. The horizontal screen does not check wall clearance, obstructions, mounting, ventilation, device suitability or compliance. Exclude corridors, voids and special layouts.');
  const l=add(body,'a','Apollo BS 5839-1:2025 detector guidance');l.href='https://www.apollo-fire.co.uk/globalassets/downloadable-content/apollo-pocket-guide_BS_5839-1_2025.pdf#page=9';l.target='_blank';l.rel='noopener noreferrer';
 }else{
  blindSpotControls(checks);
  note('Uses the measured range, angle and heading of enabled cameras and traced walls on this floor. This is an estimate, not proof of image detail, lighting or onsite visibility.');
  imageDetailControls();
 }
 const installedOnly=field(body,'Use recorded existing / installed / verified devices only',state.coverageSettings?.installed,{check:true});
 installedOnly.onchange=()=>{state.coverageSettings={...state.coverageSettings,installed:installedOnly.checked};persist();render();draw()};
 if(!img||!planScaleCalibration())note('Calibrate this floor from the Canvas menu before checking coverage.');
 const buttons=group(body);
 if(!fire)action(buttons,'Check a target on the plan',startTarget);
 action(buttons,'Mark assessment area',()=>startArea());
 action(buttons,overlay?'Hide overlay':'Show overlay',()=>{overlay=!overlay;render();draw()});
 if(coverageReview?.project!==currentProject||coverageReview?.floor!==state.activeFloor||coverageReview?.system!==state.systemType){
  coverageReview={project:currentProject,floor:state.activeFloor,system:state.systemType,only:false};
 }
 const counts={};for(const {result:r} of checks)counts[r.status]=(counts[r.status]||0)+1;
 if(checks.length)note(Object.entries(counts).map(([k,n])=>statusLabels[k]+': '+n).join(' · '));
 else note('No marked areas. Pick two opposite corners of a room or CCTV area to start.');
 const flagged=checks.filter(({result:r})=>r.status!=='geometry-only').length;
 const filter=checks.length?add(buttons,'button','Needs attention · '+flagged):null;
 const filterNote=filter?note(''):null;
 const cards=[];
 rows(body,checks,(card,{area:a,result:r})=>{
  cards.push({card,flag:r.status!=='geometry-only'});
  add(card,'strong',a.label+' · '+statusLabels[r.status]);add(card,'p',r.reason);
  if(r.sampleCount)add(card,'p',r.coveredCount+' of '+r.sampleCount+' sampled points within unblocked modelled views.');
  const breakdown=!fire&&blindSampleSummary(r);
  if(breakdown)add(card,'p',breakdown);
  if(r.edition)add(card,'p',r.edition+' · '+r.maxDistanceM+' m horizontal screening limit');
  const menu=group(card);
  action(menu,'Show on plan',()=>focusCoverageArea(a,r));
  action(menu,'Edit area details',()=>areaDetails(a));
  action(menu,'Remove area',async()=>{if(!confirm('Remove this coverage area? Drawing and devices are unchanged.'))return;state.coverageAreas=areas().filter(o=>o.id!==a.id);persist();await saveNow();render();draw()});
 });
 if(filter){
  filter.type='button';filterNote.setAttribute('aria-live','polite');
  const refresh=()=>{
   const only=coverageReview.only;
   filter.setAttribute('aria-pressed',String(only));
   filterNote.hidden=!only;
   filterNote.textContent=only?(flagged?'Showing '+flagged+' of '+checks.length+' marked areas. PDF includes all marked areas.':'No potential gaps or unchecked results among these marked areas. This is not a compliance check.'):'';
   for(const {card,flag} of cards)card.hidden=only&&!flag;
  };
  filter.onclick=()=>{coverageReview.only=!coverageReview.only;refresh()};
  refresh();
 }
 action(buttons,'Export floor coverage PDF',async()=>{
  if(!checks.length)throw Error('Mark an area before exporting.');
  const now=new Date().toISOString();
  await exportPdf(fire?'Fire detector layout screening':'CCTV coverage estimate',[
   state.site+' · '+activeFloor().name,'Drawing reference '+(state.meta?.drawingRef||'not recorded')+' · Revision '+revision(),'Generated '+now,
   fire?profile.edition+' · Horizontal spacing only; not a compliance certificate.':'2D geometry only; verify actual visibility, lighting and image detail onsite.',
   state.coverageSettings?.installed?'Recorded existing/installed/verified devices only.':'Working plan (not an installed-only survey).',
   ...checks.map(({area,result:r})=>area.label+' · '+statusLabels[r.status]+' · '+r.reason+(r.sampleCount?' '+r.coveredCount+'/'+r.sampleCount+' sample points within unblocked modelled views.':'')+(blindSampleSummary(r)?' '+blindSampleSummary(r)+'.':''))
  ],'coverage-'+escFile(activeFloor().name));
 });
}
function startTarget(){
 if(!img||!planScaleCalibration())throw Error('Calibrate this floor before checking a target.');
 if(state.systemType!=='cctv')return;
 draft={project:currentProject,floor:state.activeFloor,start:null,target:true,pointer:null};
 p.close();document.body.classList.add('zsTargetPick');bar.hidden=false;
 $('zsPackDrawHint').textContent='Tap the doorway, gate or other target on the plan.';
 $('zsPackCancelArea').focus({preventScroll:true});draw();
}
function mountTiltControls(details,depthM,fmt){
 if(!Number.isFinite(depthM)||depthM<=1e-9)return;
 add(details,'h3','Mounting height & tilt');
 const fields=add(details,'div',undefined,'zsPackTiltFields');
 const numberField=(label,min,max)=>{
  const input=field(fields,label,'',{type:'number',min:String(min)});
  input.max=String(max);return input;
 };
 const mount=numberField('Camera height (m)',.01,100);
 const target=numberField('Target height (m)',0,100);
 const tilt=numberField('Downward tilt (°)',-90,90);
 const fov=numberField('Vertical view angle (°)',1,170);
 add(details,'p','Measure both heights from the same level. Use a negative tilt for an upward aim.','zsPackNote');
 const out=add(details,'p','','zsPackNote');
 out.setAttribute('aria-live','polite');out.dataset.targetFraming='';
 const sketch=add(details,'div',undefined,'zsPackTiltSketch');
 const diagram=(riseM,framed)=>{
  const length=1.08*Math.hypot(depthM,riseM), radians=Math.PI/180;
  const edge=angle=>[length*Math.cos(angle*radians),length*Math.sin(angle*radians)];
  const edges=framed?[edge(tilt.valueAsNumber-fov.valueAsNumber/2),edge(tilt.valueAsNumber+fov.valueAsNumber/2)]:[];
  const points=[[0,0],[depthM,-riseM],...edges];
  const minX=Math.min(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1]));
  const w=Math.max(...points.map(p=>p[0]))-minX,h=Math.max(...points.map(p=>p[1]))-minY;
  const scale=Math.min(216/w,h>0?52/h:Infinity);
  const xy=([x,y])=>[(120+(x-minX-w/2)*scale).toFixed(2),(36+(y-minY-h/2)*scale).toFixed(2)];
  const [x1,y1]=xy(points[0]),[x2,y2]=xy(points[1]);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 240 72');svg.setAttribute('aria-hidden','true');
  const shape=(tag,attrs)=>{
   const e=document.createElementNS(svg.namespaceURI,tag);
   for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);svg.append(e);
  };
  for(const edge of edges){
   const [x2,y2]=xy(edge);shape('line',{x1,y1,x2,y2,stroke:'#79d7a4'});
  }
  shape('line',{x1,y1,x2,y2,stroke:'#fae4a8','stroke-dasharray':'3 3'});
  shape('circle',{cx:x1,cy:y1,r:3,fill:'#e7f5ee'});shape('circle',{cx:x2,cy:y2,r:4,fill:'#fae4a8'});
  return svg;
 };
 const refresh=()=>{
  const result=Coverage.checkCctvFraming({depthM,mountHeightM:mount.valueAsNumber,targetHeightM:target.valueAsNumber,
   tiltDownDeg:tilt.valueAsNumber,verticalFovDeg:fov.valueAsNumber});
  let message='Enter the camera and target heights for an aiming estimate.';
  if((mount.value&& !mount.validity.valid)||(target.value&&!target.validity.valid))message='Check both heights. Camera height must be above zero; target height can be zero.';
  if(result){
   const aim=Math.abs(result.aimDownDeg)<.05?'Level aim to target.':
    'Aim to target: '+fmt(Math.abs(result.aimDownDeg))+'° '+(result.aimDownDeg>0?'down.':'up.');
   const outcome={within:'Inside the vertical view.','above':'Target is above the vertical view.','below':'Target is below the vertical view.','behind lens':'Target is not in front of the tilted lens.'};
   message=aim+' '+(outcome[result.status]||'Enter a valid tilt and vertical view angle to check framing.');
  }
  if(out.textContent!==message)out.textContent=message;
  sketch.replaceChildren();
  if(result){
   sketch.append(diagram(result.riseM,result.status!=='aim-only'));
   add(sketch,'small','Side view along the camera direction. Vertical estimate only.');
  }
 };
 for(const input of [mount,target,tilt,fov])input.addEventListener('input',refresh);
 refresh();
}
const targetStatus={
 'in-view':'In planned view','wall-blocked':'Blocked by a traced wall','out-of-angle':'Outside the viewing angle',
 'out-of-range':'Beyond the drawn range','outside-outline':'Outside the trimmed outline','at-camera':'Point is at the camera','off':'Coverage is off',
 'needs-setup':'Set the measured range and camera direction'
};
function showTarget(q){
 const cal=planScaleCalibration();
 const cameras=symbolsForMode(state.symbols,'survey').filter(o=>isCameraType(o.type)&&(state.coverageSettings?.installed?installed(o):usable(o)));
 const result=Coverage.checkCctvTarget({target:q,cameras:cameras.map(c=>({...c,coverage:cctvCoverage(c)})),walls:state.walls,
  floor:{width:img.width,height:img.height,metresPerPixel:cal?.metresPerPixel}});
 if(targetWidths?.project!==currentProject)targetWidths={project:currentProject,byCamera:new Map()};
 const widths=targetWidths.byCamera;
 body.replaceChildren();
 add(body,'h3','CCTV target check · '+activeFloor().name);
 note((state.coverageSettings?.installed?'Recorded devices only. ':'Working plan. ')+'This is a 2D estimate. Confirm height, lighting and real footage onsite. PTZ uses its drawn direction, not its full sweep.');
 if(result.issue)note(result.issue);
 const controls=group(body);
 action(controls,'Check another point',startTarget);
 action(controls,'Back to coverage',render);
 if(!cameras.length){note('No matching cameras on this floor. Place a camera or check the installed-only filter.');return}
 if(!result.cameras.length)return;
 const hits=result.cameras.filter(r=>r.status==='in-view').length;
 note(hits+' of '+result.cameras.length+' cameras have this point in their planned view.');
 const fmt=n=>new Intl.NumberFormat('en-GB',{maximumSignificantDigits:4}).format(n);
 const sorted=result.cameras.map((r,i)=>({r,i})).sort((a,b)=>Number(b.r.status==='in-view')-Number(a.r.status==='in-view'));
 rows(body,sorted,(card,{r,i})=>{
  const c=cameras[i],heading=c.reference||c.systemData?.name||((symbolNames[c.type]||'Camera')+' '+(i+1));
  add(card,'strong',heading);
  add(card,'p',targetStatus[r.status]+(Number.isFinite(r.distanceM)?' · '+fmt(r.distanceM)+' m from camera':''));
  if(r.status!=='in-view')return;
  const cacheKey=JSON.stringify([state.activeFloor,c.id]);
  const details=add(card,'details');
  const summary=add(details,'summary','Camera details');
  const input=field(details,'Recording width (pixels)',widths.get(cacheKey)||'',{type:'number',min:'1',step:'1'});input.max='32768';
  const out=add(details,'p','', 'zsPackNote');out.setAttribute('aria-live','polite');
  const update=()=>{
   const estimate=Coverage.estimateImageDetail({horizontalPixels:Number(input.value),angle:r.angle,distanceM:r.depthM});
   out.textContent=estimate?'Approx. '+fmt(estimate.pixelsPerMetre)+' px/m at the target depth.':
    input.value?'Enter a valid recording width. The target must be at least 0.1 m ahead.':'Enter the horizontal pixel width of the recording stream.';
   summary.textContent=estimate?'Approx. '+fmt(estimate.pixelsPerMetre)+' px/m · Camera details':'Camera details';
   if(input.value)widths.set(cacheKey,input.value);else widths.delete(cacheKey);
  };
  input.oninput=update;update();
  mountTiltControls(details,r.depthM,fmt);
 });
}
function startArea(){
 if(!img)throw Error('Import a plan or start a blank floor first.');
 if(areas().length>=40)throw Error('This floor already has 40 assessment areas.');
 draft={project:currentProject,floor:state.activeFloor,start:null};p.close();bar.hidden=false;
 $('zsPackDrawHint').textContent='Tap the first inside corner of the assessment area.';draw();
}
function stopArea(reopen=false){
 draft=null;document.body.classList.remove('zsTargetPick');bar.hidden=true;draw();
 if(reopen)open('coverage',false);
}
$('zsPackCancelArea').onclick=()=>stopArea(true);
// Quick Place is a reversible proposal, not a certification or installed record.
let quickPlace=null;
const qpOpen=document.createElement('button');
qpOpen.type='button';qpOpen.id='zsFireQuickPlace';qpOpen.textContent='Quick Place detectors';qpOpen.hidden=true;
$('symbolMenu').append(qpOpen);
const qpBar=add(document.body,'section',undefined,'zsQuickPlaceBar');
qpBar.id='zsFireQuickPlaceBar';qpBar.setAttribute('aria-label','Quick Place detectors');qpBar.hidden=true;
const qpTop=add(qpBar,'div',undefined,'zsQuickPlaceRow');
const qpLabel=add(qpTop,'label','Detector');
const qpPick=add(qpLabel,'select');qpPick.setAttribute('aria-label','Quick Place detector');
for(const g of detectorGuides){const o=add(qpPick,'option',g.name+' · '+profile[g.type].maxDistanceM+' m radius');o.value=g.type}
const qpCancel=add(qpTop,'button','Cancel');qpCancel.type='button';
const qpHint=add(qpBar,'p');qpHint.setAttribute('role','status');
const qpNote=add(qpBar,'p','Draft layout for one clear, flat-ceiling room. Review detector suitability, obstructions and installation clearances separately.','zsQuickPlaceNote');
const qpActions=add(qpBar,'div',undefined,'zsQuickPlaceRow');
const qpAgain=add(qpActions,'button','Redraw'),qpConfirm=add(qpActions,'button','Add detectors','primary');
qpAgain.type=qpConfirm.type='button';qpActions.hidden=true;
const quickIsCurrent=()=>!!(quickPlace&&img&&surveyMode&&state.systemType==='fire'&&quickPlace.project===currentProject&&quickPlace.floor===state.activeFloor);
function closeQuickPlace(redraw=true){
 if(!quickPlace)return;
 quickPlace=null;qpBar.hidden=true;qpActions.hidden=true;
 if(redraw)draw();
}
function resetQuickPlace(){
 if(!quickIsCurrent())return closeQuickPlace();
 Object.assign(quickPlace,{pointer:null,start:null,end:null,proposal:null});qpActions.hidden=true;
 qpHint.textContent='Drag from one inside corner of the room to the opposite corner.';draw();
}
qpOpen.onclick=()=>{
 if(!surveyMode||state.systemType!=='fire'||!img)return;
 closeToolMenus();
 if(!planScaleCalibration()){uiNotice('Set the floor scale first','Tap ⋯ next to Fit, then Calibrate · 2 points. Quick Place needs a real scale.');return}
 if(state.layers?.symbols===false||state.locks?.symbols){uiNotice('Show and unlock devices','Turn on the Symbols layer and unlock it before placing detectors.');return}
 if(draft)stopArea();
 shutRadius(false);
 quickPlace={project:currentProject,floor:state.activeFloor,type:['smoke','heat'].includes(symbolStamp)?symbolStamp:'smoke',scale:symbolStampScale,color:symbolColor};
 qpPick.value=quickPlace.type;qpBar.hidden=false;resetQuickPlace();
};
qpCancel.onclick=()=>closeQuickPlace();
qpAgain.onclick=resetQuickPlace;
qpPick.onchange=()=>{if(quickIsCurrent()){quickPlace.type=qpPick.value;if(quickPlace.proposal)reviewQuickPlace();else resetQuickPlace()}};
function quickBox(d){
 if(!d.start||!d.end)return null;
 return {x:Math.min(d.start.x,d.end.x),y:Math.min(d.start.y,d.end.y),width:Math.abs(d.start.x-d.end.x),height:Math.abs(d.start.y-d.end.y)};
}
const qpErrors={scale:'Set the floor scale before using Quick Place.',area:'Drag a larger rectangle inside the plan (at least 1 m wide and long).',walls:'Some traced boundaries need review. Check the walls before using Quick Place.',partition:'A traced boundary crosses the selection. Draw one clear room at a time.',detectors:'This area already has a detector. Use the radius guides to check the existing layout.',limit:'That area needs more than 100 detectors. Select a smaller area.'};
function quickProposal(d){
 const cal=planScaleCalibration(),radiusM=profile[d.type]?.maxDistanceM;
 const walls=[...(state.walls||[]),...['doors','windows','shutters'].flatMap(k=>(state[k]||[]).map(o=>({a:o.a,b:o.b})))];
 const detectorType=t=>['smoke','heat','beam','fireMulti','fireOptical','fireHeat','fireFixedHeat','fireRateHeat','fireIon','fireFlame','fireDuct','fireCo','fireAspirating'].includes(t)||/detector|multi.sensor|aspirat/i.test(symbolNames[t]||'');
 const detectors=symbolsForMode(state.symbols,'survey').filter(o=>usable(o)&&detectorType(o.type));
 return Coverage.layoutFireDetectors({area:quickBox(d),floor:{width:img.width,height:img.height,metresPerPixel:cal?.metresPerPixel},radiusM,walls,detectors});
}
function reviewQuickPlace(){
 if(!quickIsCurrent())return closeQuickPlace();const d=quickPlace;
 d.proposal=quickProposal(d);qpActions.hidden=false;
 const r=d.proposal,label=d.type==='heat'?'heat':'smoke';
 qpConfirm.disabled=!r.ok;
 qpHint.textContent=r.ok?r.points.length+' '+label+' detector'+(r.points.length===1?'':'s')+' · '+r.cols+' × '+r.rows+' · '+profile[d.type].maxDistanceM+' m radius.':qpErrors[r.reason];
 draw();
}
qpConfirm.onclick=()=>{
 if(!quickIsCurrent())return closeQuickPlace();
 const d=quickPlace;if(!d.proposal?.ok)return;
 if(state.layers?.symbols===false||state.locks?.symbols){qpHint.textContent='Show and unlock the Symbols layer before adding.';return}
 const r=quickProposal(d);if(!r.ok){reviewQuickPlace();return}
 push();
 const now=new Date().toISOString();
 state.symbols.push(...r.points.map(p=>({...p,id:uid(),type:d.type,scope:'survey',color:d.color,scale:d.scale,rotation:0,quickPlaceExact:true,group:null,recordState:{state:'proposed',updatedAt:now,updatedBy:''}})));
 const settings=state.coverageSettings||{};
 state.coverageSettings={...settings,radiusGuides:{...settings.radiusGuides,[d.type]:true}};
 closeQuickPlace(false);changed();setHint(r.points.length+' proposed detectors added. '+(settings.installed?'Turn off Installed only in Coverage to show their radius guides.':'Radius guides are on for review.'));
};
function quickPointer(e){
 e.preventDefault();e.stopImmediatePropagation();
 if(!quickIsCurrent())return closeQuickPlace();
 const d=quickPlace;
 if(e.type==='pointerdown'){
  if(!e.isPrimary||e.button!==0||d.pointer!==null)return;
  const bounds=canvas.getBoundingClientRect(),v=transform(),x=(e.clientX-bounds.left-v.ox)/(img.width*v.s),y=(e.clientY-bounds.top-v.oy)/(img.height*v.s);
  if(x<0||x>1||y<0||y>1){qpHint.textContent='Start the drag inside the floor plan.';return}
  d.pointer=e.pointerId;d.start={x,y};d.end={x,y};d.proposal=null;qpActions.hidden=true;
  canvas.setPointerCapture(e.pointerId);draw();return;
 }
 if(d.pointer!==e.pointerId)return;
 if(e.type==='pointercancel'){resetQuickPlace();return}
 if(e.type==='pointermove'){d.end=point(e.clientX,e.clientY);draw();return}
 if(e.type==='pointerup'){
  d.pointer=null;d.end=point(e.clientX,e.clientY);
  targetTap={x:e.clientX,y:e.clientY,until:performance.now()+450};reviewQuickPlace();
 }
}
function paintQuickPlace(ctx,map){
 qpOpen.hidden=!surveyMode||state.systemType!=='fire';
 if(!quickPlace)return;
 if(!quickIsCurrent()){closeQuickPlace(false);return}
 const d=quickPlace,box=quickBox(d);if(!box)return;
 const a=map(box),b=map({x:box.x+box.width,y:box.y+box.height}),w=b.x-a.x,h=b.y-a.y;
 const r=d.proposal,colour=r&&!r.ok?'#a44d15':'#087844';
 ctx.save();ctx.fillStyle=r&&!r.ok?'#e2782529':'#0cb75845';ctx.strokeStyle=colour;ctx.lineWidth=2;
 ctx.fillRect(a.x,a.y,w,h);ctx.strokeRect(a.x,a.y,w,h);
 if(r?.ok){
  ctx.beginPath();ctx.rect(a.x,a.y,w,h);ctx.clip();
  const radius=planScaleCalibration()?.pixelsPerMetre*transform().s*profile[d.type].maxDistanceM;
  for(const dot of r.points){
   const p=map(dot);ctx.setLineDash([5,4]);ctx.strokeStyle='#067846a8';ctx.lineWidth=1.25;ctx.beginPath();if(Number.isFinite(radius)&&radius>0)ctx.arc(p.x,p.y,radius,0,Math.PI*2);ctx.stroke();
   ctx.setLineDash([]);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.fillStyle='#087844';ctx.beginPath();ctx.arc(p.x,p.y,5,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
 }
 ctx.restore();
}

function pickAreaPoint(e){
 if(quickPlace)return quickPointer(e);
 if(!draft)return;
 e.preventDefault();e.stopImmediatePropagation();
 if(draft.target){
  if(!img||draft.project!==currentProject||draft.floor!==state.activeFloor||state.systemType!=='cctv'){stopArea();return}
  if(e.type==='pointerdown'){
   draft.pointer=e.isPrimary&&e.button===0?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
   return;
  }
  if(e.type==='pointercancel'){draft.pointer=null;return}
  if(e.type!=='pointerup')return;
  const tap=draft.pointer;draft.pointer=null;
  if(!tap||e.pointerId!==tap.id||!e.isPrimary||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>12)return;
  const bounds=canvas.getBoundingClientRect(),v=transform(),x=(e.clientX-bounds.left-v.ox)/(img.width*v.s),y=(e.clientY-bounds.top-v.oy)/(img.height*v.s);
  if(x<0||y<0||x>1||y>1){$('zsPackDrawHint').textContent='Tap a point inside the floor plan.';return}
  targetTap={x:e.clientX,y:e.clientY,until:performance.now()+500};
  stopArea();open('coverage',false);showTarget({x,y});return;
 }
 // Require a deliberate single pointer. Ignore an extra touch during a draw.
 if(e.type!=='pointerup'||!e.isPrimary||e.button!==0)return;
 if(!img||draft.project!==currentProject||draft.floor!==state.activeFloor){stopArea();return}
 const q=point(e.clientX,e.clientY);
 if(!draft.start){draft.start=q;$('zsPackDrawHint').textContent='Tap the opposite inside corner.';draw();return}
 const a=draft.start;
 const width=Math.abs(a.x-q.x),height=Math.abs(a.y-q.y);
 if(width<.003||height<.003){$('zsPackDrawHint').textContent='Choose a corner farther away.';return}
 const box={id:uid(),label:'',key:geometryKey(state),x:Math.min(a.x,q.x),y:Math.min(a.y,q.y),width,height};
 stopArea();open('coverage',false);areaDetails(box);
}
for(const event of ['pointerdown','pointermove','pointerup','pointercancel','dblclick'])canvas.addEventListener(event,pickAreaPoint,{capture:true});
// A touch-up may also emit a click after the results dialog opens. Don't activate a control under that same tap.
window.addEventListener('pointerdown',()=>{targetTap=null},{capture:true});
window.addEventListener('click',e=>{
 if(!targetTap||performance.now()>targetTap.until||(e.detail===0&&e.clientX===0&&e.clientY===0)||Math.hypot(e.clientX-targetTap.x,e.clientY-targetTap.y)>18)return;
 targetTap=null;e.preventDefault();e.stopImmediatePropagation();
},{capture:true});

window.addEventListener('keydown',e=>{if(quickPlace&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeQuickPlace();return}if(draft&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stopArea(true)}},{capture:true});
function areaDetails(a){
 body.replaceChildren();const fire=state.systemType==='fire';
 add(body,'h3','Assessment area details');
 const label=field(body,'Area name',a.label,{max:70});
 let required,clear,height,kind;
 if(fire){
  required=field(body,'Detection is required here under the design brief',a.required,{check:true});
  clear=field(body,'Enclosed rectangular room with a plain, unobstructed flat ceiling; not a corridor, void or special layout',a.flat&&a.unobstructed,{check:true});
  height=field(body,'Ceiling height (m)',a.ceilingHeightM,{type:'number',min:0.1});
  kind=field(body,'Required detector type',a.detectorType||'',{choices:[['','Select a type'],['smoke','Point smoke'],['heat','Point heat']]});
 }
 const btns=group(body);
 action(btns,'Save area',async()=>{
   if(!label.value.trim())throw Error('Name this area.');
   const n={...a,label:label.value.trim(),required:!!required?.checked,flat:!!clear?.checked,unobstructed:!!clear?.checked,ceilingHeightM:Number(height?.value)||null,detectorType:kind?.value||null};
   state.coverageAreas=[...areas().filter(o=>o.id!==n.id),n];overlay=true;focusArea=n.id;persist();
   if(!await saveNow())throw Error('This coverage area is in memory but was not saved.');
   render();draw();
 });
 action(btns,'Cancel',render);
}
function blindMarker(ctx,p,kind){
 const blocked=kind==='wall-blocked',r=5.5;
 ctx.save();ctx.translate(p.x,p.y);ctx.lineJoin='round';ctx.lineCap='round';
 ctx.beginPath();
 if(blocked){ctx.moveTo(0,-r);ctx.lineTo(r,0);ctx.lineTo(0,r);ctx.lineTo(-r,0);ctx.closePath()}
 else{ctx.moveTo(-r,-r);ctx.lineTo(r,r);ctx.moveTo(r,-r);ctx.lineTo(-r,r)}
 ctx.strokeStyle='#ffffff';ctx.lineWidth=5;ctx.stroke();
 if(blocked){ctx.fillStyle='#ffbf47';ctx.fill();ctx.strokeStyle='#62410c';ctx.lineWidth=1.5}
 else{ctx.strokeStyle='#b71c2d';ctx.lineWidth=2.5}
 ctx.stroke();ctx.restore();
}
globalThis.zsPackPaint=(ctx,map)=>{
 if(draft?.target&&(draft.project!==currentProject||draft.floor!==state.activeFloor||state.systemType!=='cctv')){draft=null;document.body.classList.remove('zsTargetPick');bar.hidden=true}
 let devices;const getDevices=()=>devices??=radiusDevices();
 syncRadiusMenu(getDevices);
 if(!draft)drawDetectorGuides(ctx,map,getDevices);
 if(overlay&&!draft&&['fire','cctv'].includes(state.systemType)){
  // Recompute once per edit/area/settings signature, not on every pan or zoom frame.
  const sig=JSON.stringify([currentProject,state.activeFloor,editRevision,img?.src?.length,state.coverageSettings,areas()]);
  if(sig!==coverageCache?.key)coverageCache={key:sig,checks:checkCoverage(),geometry:geometryKey(state)};
  ctx.save();
  for(const {area:a,result:r} of coverageCache.checks){
   if(a.key!==coverageCache.geometry)continue; // Do not paint stale coordinates.
   const c=map(a),d=map({x:a.x+a.width,y:a.y+a.height});
   const colour=r.status==='potential-gap'?'#a63737':r.status==='geometry-only'?'#227b76':'#98600a';
   ctx.strokeStyle=colour;ctx.fillStyle=colour+'29';ctx.lineWidth=focusArea===a.id?3:1.7;
   ctx.setLineDash(r.status==='geometry-only'?[]:[5,3]);ctx.fillRect(c.x,c.y,d.x-c.x,d.y-c.y);ctx.strokeRect(c.x,c.y,d.x-c.x,d.y-c.y);
   ctx.setLineDash([]);ctx.fillStyle=colour;
   for(const m of r.markers||[]){
    const at=map(m);
    if(state.systemType==='cctv'&&m.kind)blindMarker(ctx,at,m.kind);
    else{ctx.beginPath();ctx.arc(at.x,at.y,3,0,Math.PI*2);ctx.fill()}
   }
  }
  ctx.restore();
 }
 paintQuickPlace(ctx,map);
 if(draft?.start){const q=map(draft.start);ctx.save();ctx.fillStyle='#125947';ctx.beginPath();ctx.arc(q.x,q.y,5,0,Math.PI*2);ctx.fill();ctx.restore()}
};
function jobsView(){
 note('Export an issued As-Fit drawing to Jobs. Import it in Sites → Import Zone Sketch, or in the job’s Plan import, then choose the job type. Jobs uses that choice for supported forms. Test results and sign-off remain the engineer’s responsibility.');
 note('The drawing keeps all devices. Jobs can import recognised symbols regardless of status, so check which devices belong in this visit before completing a certificate.');
 const issues=(state.issuedAsFits||[]).slice().reverse();
 if(!issues.length){note('Issue an As-Fit revision first.');action(body,'Open As-Fit records',()=>{p.close();recordOpen()});return}
 issuedChooser(issues,(card,issue)=>{
  // Read the issued device records only; don't decode floor images or measure routes for review.
  const s=Pack.snapshot({...issue.project,floors:issue.project.floors.map(f=>({id:f.id,name:f.name,data:{symbols:f.data.symbols}}))},{
   isSurvey:o=>symbolScope(o)==='survey',
   deviceLabel:o=>symbolNames[o.type]||SYSTEM_SYMBOLS[o.type]?.name||o.type
  });
  const recorded=[],review=[];
  for(const d of s.devices)(['existing','installed','verified'].includes(d.state)?recorded:review).push(d);
  if(s.devices.length){
   const details=add(card,'details');
   add(details,'summary',recorded.length+' recorded · '+review.length+' to review');
   add(details,'p','Recorded means marked existing, installed or verified on this issue. Confirm the visit’s devices in Jobs before use.');
   if(review.length)list(details,review.map(d=>deviceLine({...d,status:Pack.stateLabel(d.state)})));
  }else add(card,'p','No survey devices on this issue. Check the drawing in Jobs before relying on the device list.','zsPackNote');
  action(card,'Export drawing for Jobs',async()=>{
   // Exact issued v1 envelope supported by the existing Jobs importer.
   const {id,revision,note,by,at}=issue, project=recordCopy(issue.project);
   delete project.projectPack; // Do not transfer internal rates, specifications or feedback.
   for(const f of project.floors){delete f.data.coverageAreas;delete f.data.coverageSettings}
   delete project.coverageAreas;delete project.coverageSettings;
   const file=new Blob([JSON.stringify({format:'ZoneSketchByWill',version:1,project,issuedAsFit:{id,revision,note,by,at}})],{type:'application/json'});
   if(file.size>32*1024*1024)throw Error('This drawing exceeds the 32 MB Jobs import limit. Export a handover PDF instead.');
   await shareBlob(file,filenameBase()+'-jobs-'+escFile(revision)+'.zonesketch.json');
  });
  action(card,'Export recorded-device schedule PDF',async()=>{
   await exportPdf('Recorded-device schedule',[...docHeader(s),'Existing, installed or verified records only. Confirm before issuing any certificate.',
    review.length+' other survey records are not included in this schedule. Review the full drawing in Jobs.',
    ...recorded.map(d=>deviceLine({...d,status:Pack.stateLabel(d.state)}))],'recorded-devices-'+escFile(issue.revision));
  });
 });
}
function helpView(){
 const skills=[
  ['Specification','Read your drawing and device schedule before filling in scope and exclusions.'],
  ['Quote','Start with survey quantities, then edit the quantities, rates and labour before exporting.'],
  ['Coverage','Calibrate the current floor and mark an area to flag potential geometry gaps.'],
  ['As-Fit','Confirm the planned baseline first. Record onsite states and issue a separate revision.'],
  ['Jobs','Import the issued drawing as a file, choose the job type in Jobs, then complete the forms.']
 ];
 for(const [t,help] of skills){add(body,'h3',t);note(help)}
 note('Feedback files are prepared and shared by you. No customer name, floor plan, photo or screenshot is included automatically.');
 const kind=field(body,'Feedback type','bug',{choices:[['bug','Report a problem'],['feature','Suggest a feature']]});
 const task=field(body,'What were you trying to do?',undefined,{multi:true,max:1000}), details=field(body,'What happened or would help?',undefined,{multi:true,max:2000});
 action(body,'Share feedback draft',async()=>{
  if(!task.value.trim()||!details.value.trim())throw Error('Fill in both feedback fields first.');
  const version=document.body.dataset.version||document.querySelector('meta[name="app-version"]')?.content||'0.64 + Project Pack test build';
  const mode=surveyMode?'Survey':'Drawing',system=systemFor(state.systemType).name;
  const content=[kind.value==='feature'?'Feature request':'Problem report','Zone Sketch '+version,mode+' · '+system,'Trying to do: '+task.value.trim(),'Notes: '+details.value.trim()].join('\n');
  await shareBlob(new Blob([content],{type:'text/plain'}),'zone-sketch-'+kind.value+'.txt');
 });
}
const views={spec:specView,quote:quoteView,coverage:coverageView,fit:fitView,jobs:jobsView,help:helpView};
function render(){draftChanged=null;status.textContent='';body.replaceChildren();p.querySelectorAll('[data-zs-pack-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.zsPackTab===tab)));views[tab]();}
function open(next='spec',remember=true){
 if(!currentProject||(p.open&&!canLeaveDraft()))return;
 if(!p.open)handoverChoice=null;
 if(remember)returnFocus=document.activeElement;
 shutRadius(false);closeToolMenus();tab=next;render();
 if(!p.open)p.showModal();
}
$('zsPackOpen').onclick=()=>open();
$('zsPackCoverage').onclick=()=>open('coverage');
$('zsPackHelpOpen').onclick=()=>open('help');
$('zsPackClose').onclick=()=>{if(canLeaveDraft())p.close()};
p.addEventListener('cancel',e=>{if(!canLeaveDraft())e.preventDefault()});
p.addEventListener('close',()=>{if(!p.open&&!draft&&returnFocus?.isConnected&&returnFocus.getClientRects().length)returnFocus.focus()});
p.querySelectorAll('[data-zs-pack-tab]').forEach(b=>b.onclick=()=>{
 const next=b.dataset.zsPackTab;
 if((next===tab&&draftChanged?.())||!canLeaveDraft())return;
 tab=next;render();
});
})();

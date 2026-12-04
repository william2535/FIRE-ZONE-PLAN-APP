const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.securityFitTest={
 async seed(){
  const p=fresh();p.site='Security crossings';p.systemType='security';p.image=blankImage(1000,800);p.isBlank=true;
  p.symbols=[
   {id:'panel',type:'secPanel',scope:'survey',reference:'Panel',x:.15,y:.45},
   {id:'exp',type:'secExpander',scope:'survey',reference:'Expander',x:.5,y:.17},
   {id:'pir',type:'secPir',scope:'survey',reference:'Lobby PIR',x:.83,y:.45},
   {id:'contact',type:'secDoorContact',scope:'survey',reference:'Workshop door',x:.5,y:.77}
  ];
  p.systemConfig={zones:[{id:'z-a',number:'1',deviceId:'pir',controllerId:'panel'},{id:'z-b',number:'2',deviceId:'contact',controllerId:'exp'}]};
  await activateProject('security-fit',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  openCircuitBuilder()
 },
 screen(id){const r=$('cbCanvas').getBoundingClientRect(),p=cbNodePx(id,r.width,r.height);return {x:r.left+p.x,y:r.top+p.y}},
 ui:()=>({cbScreen,range:cbCircuits().map(c=>c.name),labels:[...$('cbConventionalZones').children].map(e=>e.textContent),hidden:$('cbLanding').hidden}),
 read:()=>JSON.parse(JSON.stringify(cbCircuits())),
 selected:()=>cbCircuit?.id,
 previewStyle(){return cbAsFitSegments(state,cbSecurityFocusedRun).map(s=>({alpha:s.alpha,focus:s.focused}))},
 exportStyle(){return cbAsFitSegments(state).map(s=>s.alpha)},
 async underlayPixels(){
  const tile=document.createElement('canvas');tile.width=1000;tile.height=800;
  const x=tile.getContext('2d');x.fillStyle='#2060a0';x.fillRect(0,0,tile.width,tile.height);
  img=await loadDataImage(tile.toDataURL());state.isBlank=false;
  state.layers={...state.layers,background:true};state.pictureVisible=true;state.pictureOpacity=1;
  const c=$('cbAsFitCanvas');
  const pixel=(canvas,x,y)=>Array.from(canvas.getContext('2d').getImageData(x,y,1,1).data);
  // Upper part of the plan lies above both routes. Sample an interior pixel.
  const sample=()=>{
   cbDrawAsFitPreview();
   const h=Math.min((c.width-50)*.8,c.height-32);
   return pixel(c,Math.floor(c.width/2-h*.25),Math.floor(c.height/2-h*.35));
  };
  const full=sample();
  state.pictureOpacity=.5;const half=sample();
  state.pictureOpacity=1;state.pictureGrayscale=1;const filtered=sample();
  state.pictureGrayscale=0;state.pictureVisible=false;const hidden=sample();
  state.pictureVisible=true;state.layers.background=false;const layerOff=sample();
  state.layers.background=true;state.isBlank=true;const blank=sample();
  state.isBlank=false;cbDrawAsFitPreview();
  const exported=document.createElement('canvas');exported.width=750;exported.height=700;
  cbDrawAsFitOn(exported,750,700,true,state,state,activeFloor(),img);
  return {full,half,filtered,hidden,layerOff,blank,exported:pixel(exported,375,135)};
 },
 previewPixels(id){
  const run=cbCircuits().find(c=>c.id===id),pts=cbPlanPathForLeg(run,run.legs[0]);
  const [a,b]=pts.slice(1).map((p,i)=>[pts[i],p]).sort((u,v)=>Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y)-Math.hypot(u[0].x-u[1].x,u[0].y-u[1].y))[0];
  const point={x:a.x+.3*(b.x-a.x),y:a.y+.3*(b.y-a.y)};
  const c=$('cbAsFitCanvas'),W=c.width,H=c.height,ar=img.width/img.height;
  let w=W-50,h=w/ar;if(h>H-32){h=H-32;w=h*ar}
  const q={x:Math.round((W-w)/2+point.x*w),y:Math.round((H-h)/2+point.y*h)},x=c.getContext('2d');
  const pixels=x.getImageData(q.x-1,q.y-1,3,3).data;
  return Math.max(...Array.from({length:9},(_,i)=>765-pixels[i*4]-pixels[i*4+1]-pixels[i*4+2]));
 },
 previewTargets(id){
  const c=$('cbAsFitCanvas'),r=c.getBoundingClientRect(),sx=r.width/c.width,sy=r.height/c.height;
  const midpoint=(a,b,f=.5)=>({x:r.left+(a.x+f*(b.x-a.x))*sx,y:r.top+(a.y+f*(b.y-a.y))*sy});
  const seg=cbPreviewHits.filter(h=>h.id===id).sort((a,b)=>Math.hypot(b.a.x-b.b.x,b.a.y-b.b.y)-Math.hypot(a.a.x-a.b.x,a.a.y-a.b.y))[0];
  const run=cbCircuits().find(c=>c.bridges?.length),q=cbBoardToPlan(run.bridges[0].point,run.bounds);
  let w=c.width-50,h=w/(img.width/img.height);if(h>c.height-32){h=c.height-32;w=h*img.width/img.height}
  return {line:midpoint(seg.a,seg.b,.30),cross:{x:r.left+((c.width-w)/2+q.x*w)*sx,y:r.top+((c.height-h)/2+q.y*h)*sy},blank:{x:r.left+5,y:r.top+5}};
 },
 paintAlpha(){
  const x=$('cbCanvas').getContext('2d'),stroke=x.stroke,record=[];
  x.stroke=function(){record.push([this.strokeStyle,this.globalAlpha]);return stroke.call(this)};
  try{cbPaintBoard()}finally{x.stroke=stroke}
  return record;
 },
 editState:()=>({bridge:cbEdit?.bridge,hidden:$('cbEditBridge').hidden})
};`;
const server=http.createServer((req,res)=>{
 try{const f=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(f==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(f))}
 catch{res.statusCode=404;res.end()}
}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const cdp=await page.context().newCDPSession(page);
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#zsSplash').waitFor({state:'detached'});
  await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  await page.evaluate(()=>securityFitTest.seed());
  assert.equal(await page.locator('#cbConventionalZones button').count(),2,'Only devices, not controllers, form individual zones');
  assert(!(await page.locator('#cbAddressableStart').isVisible()),'Security must not require a loop');
  const touch=async(from,to)=>{
   const [a,b]=await page.evaluate(ids=>ids.map(securityFitTest.screen),[from,to]);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
   for(let i=1;i<=35;i++){
    const t=i/35;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}]});
   }
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   await page.locator('#cbCelebrateKeep').click();
   await page.locator('#cbLanding').waitFor({state:'visible'});
  };
  await page.locator('#cbConventionalZones').getByRole('button',{name:/Zone 1.*Lobby PIR/}).click();
  assert(!(await page.locator('#cbBridgeToggle').isVisible()),'Bridge is automatic in Security');
  await touch('panel','pir');
  await page.locator('#cbConventionalZones').getByRole('button',{name:/Zone 2.*Workshop door/}).click().catch(async e=>{console.error(await page.evaluate(()=>securityFitTest.ui()));throw e});
  await touch('exp','contact');
  const [first,second]=await page.evaluate(()=>securityFitTest.read());
  assert(first.complete&&second.complete);
  assert.deepEqual(first.legs.map(l=>[l.from,l.to]),[['panel','pir']]);
  assert.deepEqual(second.legs.map(l=>[l.from,l.to]),[['exp','contact']]);
  assert(second.bridges?.length>0,'A real crossing should receive bridge metadata');
  await page.locator('#cbConventionalZones').getByRole('button',{name:/Zone 1.*Lobby PIR/}).click();
  await page.waitForFunction(id=>securityFitTest.selected()===id,first.id);
  const a=await page.evaluate(()=>securityFitTest.paintAlpha());
  assert(a.some(([color,alpha])=>color===first.color&&alpha===1));
  assert(a.some(([color,alpha])=>color===second.color&&alpha<.4));
  await page.locator('#cbEditToggle').click();
  assert.deepEqual(await page.evaluate(()=>securityFitTest.editState()),{bridge:true,hidden:true},'Editing also allows crossing by default');
  // No edits are made; return, then include both complete runs in the preview.
  await page.locator('#cbEditDone').click();
  await page.locator('#cbGameHome').click();
  await page.locator('#cbFinishAsFitMain').click();
  await page.locator('#cbSecurityFocus').selectOption(first.id);
  const style=await page.evaluate(()=>securityFitTest.previewStyle());
  assert(style.some(s=>s.focus&&s.alpha===1)&&style.some(s=>!s.focus&&s.alpha<.4));
  assert((await page.evaluate(()=>securityFitTest.exportStyle())).every(a=>a===1),'Exports must show all runs at full opacity');
  await page.locator('#cbSecurityFocus').selectOption(second.id);
  const dimmed=await page.evaluate(id=>securityFitTest.previewPixels(id),first.id);
  await page.locator('#cbSecurityFocus').selectOption(first.id);
  const focused=await page.evaluate(id=>securityFitTest.previewPixels(id),first.id);
  assert(focused>dimmed*1.8,'Selected route must become more prominent on the drawing: '+JSON.stringify({focused,dimmed}));
  await page.locator('#cbSecurityFocus').selectOption('');
  assert((await page.evaluate(()=>securityFitTest.previewStyle())).every(s=>s.alpha===1),'All runs restores the full drawing');
  const target=await page.evaluate(id=>securityFitTest.previewTargets(id),first.id);
  const tapPoint=async p=>page.touchscreen.tap(Math.round(p.x),Math.round(p.y));
  const select=page.locator('#cbSecurityFocus');
  await tapPoint(target.line);
  assert.equal(await select.inputValue(),first.id,'Touch a drawn cable to select it');
  const firstBefore=await page.evaluate(id=>securityFitTest.previewTargets(id).line,first.id);
  await tapPoint(target.cross);
  assert.equal(await select.inputValue(),second.id,'Tap a crossing to pick the other run');
  assert.deepEqual(await page.evaluate(id=>securityFitTest.previewTargets(id).line,first.id),firstBefore,'Focusing cannot move rendered cables');
  await tapPoint(target.cross);
  assert.equal(await select.inputValue(),first.id,'Tapping the crossing again returns to the first run');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[target.line]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:target.line.x+35,y:target.line.y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await select.inputValue(),first.id,'A drag is not a tap');
  await tapPoint(target.blank);
  assert.equal(await select.inputValue(),'','Tap blank space to show all runs again');
  const underlay=await page.evaluate(()=>securityFitTest.underlayPixels());
  assert.deepEqual(underlay.full,[32,96,160,255],'Imported image appears behind the runs in the Security preview');
  assert(underlay.half.slice(0,3).every((v,i)=>Math.abs(v-Math.round((255+underlay.full[i])/2))<=1),'The preview respects background opacity');
  assert(underlay.filtered[0]===underlay.filtered[1]&&underlay.filtered[1]===underlay.filtered[2]&&underlay.filtered[0]<230,'The preview respects image adjustments');
  for(const key of ['hidden','layerOff','blank','exported'])assert.deepEqual(underlay[key],[255,255,255,255],key+' should have no imported image');
  await tapPoint(target.line);
  assert.equal(await select.inputValue(),first.id,"The imported plan does not interfere with tapping cables");
  assert.deepEqual(errors,[]);
  console.log('PASS phone Security As-Fit: two touch-drawn crossing home runs, automatic bridges, independent endpoints, focus, and full exports');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

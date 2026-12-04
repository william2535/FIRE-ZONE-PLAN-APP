const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openHeader}=require('./header-navigation.cjs');
const entry=process.env.ZONE_ENTRY||'index.html';
const source=fs.readFileSync(entry,'utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
const hook=`window.packProbe={get:clone,screen:screenPoint,changed,ready:()=>projectsReady,recordIssue,restore,validateProject,
 measureRings(){
  const arcs=[],old=ctx.arc,factor=planScaleCalibration()?.pixelsPerMetre*transform().s;
  ctx.arc=function(x,y,r,...rest){if(['#1769aa','#a6510c'].includes(this.strokeStyle))arcs.push({x,y,m:r/factor,color:this.strokeStyle,dash:this.getLineDash()});return old.call(this,x,y,r,...rest)};
  try{paint()}finally{delete ctx.arc}
  return arcs;
 },
 async otherFloor(){
  syncFloor();const id=state.activeFloor;state.floors.push({id:'radius-upper',name:'Upper floor',data:{...fresh(),image:blankImage(1200,800),isBlank:true}});
  await showFloor('radius-upper');return id;
 },
 showFloor,setSurveyMode,
 panAway(on){pan.x+=on?10000:-10000;paint()},
 async start(systemType='fire'){
  const p=fresh();p.site='Test depot';p.systemType=systemType;p.meta={...p.meta,drawingRef:'D-04',revision:'P01'};
  p.image=blankImage(1200,800);p.isBlank=true;
  p.scaleCalibration={a:{x:.1,y:.1},b:{x:.6,y:.1},metres:12};
  p.symbols=systemType==='fire'?
   [{id:'smoke-1',x:.33,y:.31,type:'smoke',scope:'survey',reference:'SD-01',recordState:{state:'installed'}},
   {id:'smoke-2',x:.85,y:.31,type:'smoke',scope:'survey',reference:'SD-02',recordState:{state:'proposed'}},
   {id:'heat-1',x:.44,y:.47,type:'heat',scope:'survey',reference:'HD-01',recordState:{state:'existing'}},
   {id:'heat-removed',x:.7,y:.5,type:'heat',scope:'survey',reference:'HD-02',recordState:{state:'removed'}}]:
   [{id:'camera-1',x:.18,y:.25,type:'cctvFixed',scope:'survey',rotation:0,coverage:{enabled:true,angle:70,reachM:6,rounded:true}}];
  await activateProject('project-'+systemType,p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  changed();await saveNow();
 },
 change(f){f(state);changed()}
};`;
assert(source.includes(marker));
const html=source.replace(marker,hook+marker);
const server=http.createServer((req,res)=>{
 const file=(req.url||'/').split('?')[0].slice(1)||'index.html';
 try{const ext=file.split('.').pop();res.setHeader('Content-Type',({js:'text/javascript',html:'text/html',webp:'image/webp',png:'image/png',svg:'image/svg+xml'})[ext]||'application/octet-stream');
 res.end(file==='index.html'?html:fs.readFileSync(file));
 }catch(e){res.statusCode=404;res.end()}
}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
  page.setDefaultTimeout(12000);
  await page.addInitScript(()=>{window.AndroidBridge={shareFile:(data,name,mime)=>window.shared={data,name,mime}}});
  console.log("Opening test app");
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.waitForFunction(()=>window.packProbe?.ready());
  await page.evaluate(()=>packProbe.start());
  const pack=page.locator('#zsPackDialog'), body=pack.locator('#zsPackBody'), out=pack.getByRole('status');
  const b=(title)=>body.getByRole('button',{name:title,exact:true});
  const open=async()=>{await openHeader(page);await page.locator('#projectMenuBtn').click();await page.locator('#zsPackOpen').click();await pack.waitFor({state:'visible'})};
  const tab=async name=>pack.locator('nav').getByRole('button',{name,exact:true}).click();
  const waitStatus=async pattern=>{await page.waitForFunction(p=>new RegExp(p).test(document.querySelector('#zsPackStatus').textContent),pattern);};
  const shared=()=>page.evaluate(()=>window.shared);
  const clear=()=>page.evaluate(()=>window.shared=null);
  const tap=async(point)=>{
   const s=await page.evaluate(q=>packProbe.screen(q),point);
   await page.locator('#canvas').tap({position:s});
  };
  await open();
  await body.getByLabel('Scope',{exact:true}).fill('Inspect the marked rooms.');
  await body.getByLabel('Exclusions',{exact:true}).fill('No external works.');
  await b('Save draft').click();await waitStatus('Specification saved');
  await b('Export specification PDF').click();
  await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/draft-specification\.pdf$/);
  console.log("Specification tested");
  await tab('Quote');await b('Add survey quantities').click();
  await body.getByLabel('Customer rate (£)',{exact:true}).fill('42.15');
  await b('Save quote draft').click();await waitStatus('42.15');
  await body.getByLabel('Accepted quote revision').fill('Q1');
  await b('Save accepted quote snapshot').click();await waitStatus('fixed revision');
  let saved=await page.evaluate(()=>packProbe.get().projectPack);
  assert.equal(saved.acceptedQuotes[0].totalPence,4215);
  await body.getByLabel('Customer rate (£)',{exact:true}).fill('54.30');
  await b('Save quote draft').click();await waitStatus('54.30');
  assert.equal((await page.evaluate(()=>packProbe.get().projectPack)).acceptedQuotes[0].totalPence,4215);
  await clear();await b('Export accepted PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/quote-Q1\.pdf$/);
  await tab('Coverage');
  const waitPressed=async (selector,on)=>page.waitForFunction(([selector,on])=>document.querySelector(selector)?.getAttribute('aria-pressed')===on,[selector,on]);
  const rings=()=>page.evaluate(()=>packProbe.measureRings());
  assert.equal(await b('Smoke 7.5 m').getAttribute('aria-pressed'),'false');
  assert.equal(await b('Heat 5.3 m').getAttribute('aria-pressed'),'false');
  assert.deepEqual(await rings(),[]);
  await b('Smoke 7.5 m').click();await waitPressed('[data-zs-radius=smoke]','true');
  let measured=await rings();assert.equal(measured.length,2);
  assert(measured.every(a=>Math.abs(a.m-7.5)<1e-8&&a.color==='#1769aa'&&!a.dash.length));
  await b('Heat 5.3 m').click();await waitPressed('[data-zs-radius=heat]','true');
  measured=await rings();assert.equal(measured.length,3);
  assert(measured.some(a=>Math.abs(a.m-5.3)<1e-8&&a.color==='#a6510c'&&a.dash.length===2));
  await b('Smoke 7.5 m').click();await waitPressed('[data-zs-radius=smoke]','false');
  assert.deepEqual((await rings()).map(a=>a.color),['#a6510c']);
  await b('View radius guides on plan').click();await pack.waitFor({state:'hidden'});
  const drawer=page.locator('#zsRadiusDrawer');
  const canvasMenu=page.getByRole('button',{name:'Canvas options',exact:true});
  const openGuides=async()=>{await canvasMenu.click();await page.locator('#zsRadiusOpen').click();await drawer.waitFor({state:'visible'})};
  const exactGuide=name=>drawer.getByRole('button',{name,exact:true});
  await page.setViewportSize({width:320,height:580});
  await openGuides();
  const mobile=await drawer.boundingBox();
  if(process.env.ZONE_RADIUS_SCREENSHOT)await page.screenshot({path:process.env.ZONE_RADIUS_SCREENSHOT});
  assert(mobile.x>=0&&mobile.x+mobile.width<=321&&mobile.height<190&&mobile.y>=0&&mobile.y+mobile.height<=580,JSON.stringify(mobile));
  const inner=await drawer.evaluate(e=>[e.scrollHeight,e.clientHeight]);assert(inner[0]<=inner[1]+1,'Radius panel is cropped: '+inner.join('/'));
  assert((await exactGuide('Smoke 7.5 m').boundingBox()).height>=44);
  assert.equal(await exactGuide('Heat 5.3 m').getAttribute('aria-pressed'),'true');
  await exactGuide('Smoke 7.5 m').click();
  assert.equal(await exactGuide('Smoke 7.5 m').getAttribute('aria-pressed'),'true');
  assert.equal((await rings()).length,3);
  assert.equal(await pack.isVisible(),false);
  await page.getByRole('button',{name:'Zoom in',exact:true}).first().click();
  assert((await rings()).every(x=>[7.5,5.3].some(m=>Math.abs(x.m-m)<1e-8)),'Zoom changed the real-world ring size');
  await exactGuide('Smoke 7.5 m').click();
  await page.keyboard.press('Escape');await drawer.waitFor({state:'hidden'});
  assert.equal(await canvasMenu.evaluate(e=>e===document.activeElement),true);
  assert.equal((await rings()).length,1);
  await open();await tab('Coverage');
  await page.evaluate(()=>packProbe.change(s=>{delete s.symbols.find(o=>o.id==='smoke-1').recordState}));
  await body.getByRole('checkbox',{name:/Use recorded existing/}).check();
  await b('Smoke 7.5 m').click();
  const filtered='No smoke detectors match the installed-only filter.';
  assert.equal(await body.locator('[data-radius-hint]').textContent(),filtered);
  await b('View radius guides on plan').click();
  await openGuides();
  const hint=drawer.locator('[data-radius-hint]');
  const waitHint=async text=>page.waitForFunction(t=>document.querySelector('#zsRadiusDrawer [data-radius-hint]')?.textContent===t,text);
  assert.equal(await hint.textContent(),filtered);
  assert.equal(await exactGuide('Smoke 7.5 m').getAttribute('aria-pressed'),'true');
  assert((await rings()).every(a=>a.color==='#a6510c'));
  await page.evaluate(()=>packProbe.change(s=>{s.layers.symbols=false}));
  await waitHint('Symbols are hidden. Turn on Symbols to see rings.');
  assert.deepEqual(await rings(),[]);
  await page.evaluate(()=>packProbe.change(s=>{s.layers.symbols=true;s.symbols.find(o=>o.id==='smoke-1').recordState={state:'installed'}}));
  await waitHint('Spacing guides only. Rings ignore walls.');
  assert.deepEqual((await rings()).map(a=>a.color),['#1769aa','#a6510c']);
  await page.evaluate(()=>packProbe.panAway(true));
  assert.equal(await hint.textContent(),'Spacing guides only. Rings ignore walls.');
  assert.deepEqual(await rings(),[]);
  await page.evaluate(()=>packProbe.panAway(false));
  await page.evaluate(()=>packProbe.change(s=>{s.symbols.find(o=>o.id==='smoke-1').recordState={state:'removed'};s.symbols.find(o=>o.id==='smoke-2').recordState={state:'removed'}}));
  await waitHint('No visible smoke detectors on this floor.');
  await page.evaluate(()=>packProbe.change(s=>{s.symbols.find(o=>o.id==='smoke-1').recordState={state:'installed'};s.symbols.find(o=>o.id==='smoke-2').recordState={state:'proposed'}}));
  await waitHint('Spacing guides only. Rings ignore walls.');
  await exactGuide('Smoke 7.5 m').click();
  await drawer.getByRole('button',{name:'Close radius guides'}).click();
  await open();await tab('Coverage');
  await body.getByRole('checkbox',{name:/Use recorded existing/}).uncheck();
  await b('View radius guides on plan').click();
  await openGuides();await page.evaluate(()=>packProbe.setSurveyMode(true));await drawer.waitFor({state:'hidden'});
  await openGuides();assert.equal(await exactGuide('Heat 5.3 m').getAttribute('aria-pressed'),'true');
  await drawer.getByRole('button',{name:'Close radius guides'}).click();
  await page.evaluate(()=>packProbe.setSurveyMode(false));
  await page.setViewportSize({width:390,height:844});
  await page.locator('#viewFit').click();
  const previous=await page.evaluate(()=>packProbe.otherFloor());
  await openGuides();
  assert.equal(await exactGuide('Smoke 7.5 m').isDisabled(),true);
  await exactGuide('Calibrate floor').click();await drawer.waitFor({state:'hidden'});
  await tap({x:.2,y:.45});await tap({x:.42,y:.45});
  await page.locator('#scaleModal').waitFor({state:'visible'});
  await page.locator('#scaleCancel').click();

  await open();await tab('Coverage');
  assert.equal(await b('Smoke 7.5 m').isDisabled(),true);assert.equal(await b('Heat 5.3 m').isDisabled(),true);
  assert.deepEqual(await rings(),[]);
  await page.evaluate(id=>packProbe.showFloor(id),previous);await tab('Coverage');
  assert.equal(await b('Heat 5.3 m').getAttribute('aria-pressed'),'true');
  await body.getByRole('checkbox',{name:/Enable optional/}).check();
  await b('Mark assessment area').click();await page.locator('#zsPackDrawBar').waitFor({state:'visible'});
  await tap({x:.14,y:.15});await tap({x:.53,y:.52});
  await body.getByLabel('Area name').fill('Main office');
  await body.getByRole('checkbox',{name:/Detection is required/}).check();
  await body.getByRole('checkbox',{name:/Enclosed rectangular room/}).check();
  await body.getByLabel('Ceiling height (m)').fill('2.8');
  await body.getByLabel('Required detector type').selectOption('smoke');
  await b('Save area').click();await body.getByText(/Main office · No gaps found/).waitFor();
  await b('Show on plan').click();await pack.waitFor({state:'hidden'});
  await open();await tab('Coverage');
  await page.evaluate(()=>packProbe.change(s=>s.symbols[0].x=.8));
  await tab('Coverage');await body.getByText(/Main office · Potential gap/).waitFor();
  await page.evaluate(()=>packProbe.change(s=>s.walls.push({id:'w',kind:'wall',points:[{x:.1,y:.2},{x:.2,y:.2}]})));
  await tab('Coverage');await body.getByText(/plan or scale changed/).waitFor();
  await tab('As-Fit');await body.getByLabel('Approved design revision').fill('A01');
  await b('Capture approved design').click();await waitStatus('Approved design captured');
  await page.evaluate(()=>packProbe.change(s=>s.symbols[0].x=.33));
  await b('Show changes from design').click();await body.getByText(/SD-01 · Smoke · Moved on drawing/).waitFor();
  await page.evaluate(()=>packProbe.recordIssue('I01','Site check recorded','Test engineer'));
  await page.evaluate(()=>packProbe.change(s=>{s.scaleCalibration.metres=20;s.symbols[0].x=.45}));
  const state=await page.evaluate(()=>packProbe.get());
  assert.equal(state.issuedAsFits[0].project.floors[0].data.scaleCalibration.metres,12);
  assert.equal(state.issuedAsFits[0].project.floors[0].data.symbols[0].x,.33);
  await tab('Jobs / certificates');await b('Export drawing for Jobs').click();await page.waitForFunction(()=>window.shared?.mime==='application/json');
  const job=JSON.parse(Buffer.from((await shared()).data.split(',')[1],'base64'));
  assert.equal(job.issuedAsFit.revision,'I01');assert.equal(job.project.meta.revision,'I01');assert(!job.project.projectPack);assert(!job.project.floors[0].data.coverageAreas);assert.equal(job.project.floors[0].data.symbols[0].id,'smoke-1');
  await tab('As-Fit');await b('Export handover pack PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  await tab('Help & feedback');await body.getByLabel('Feedback type').selectOption('feature');await body.getByLabel('What were you trying to do?').fill('Test layout');await body.getByLabel('What happened or would help?').fill('Test the draft');await b('Share feedback draft').click();await page.waitForFunction(()=>window.shared?.mime==='text/plain');
  const txt=Buffer.from((await shared()).data.split(',')[1],'base64').toString();assert(txt.includes('Feature request')&&!txt.includes('Test depot'));
  await page.locator('#zsPackClose').click();
  await page.reload();await page.waitForFunction(()=>window.packProbe?.ready());
  await page.getByRole('button',{name:'Open',exact:true}).click();
  await page.locator('#projectsHome').waitFor({state:'hidden'});
  saved=await page.evaluate(()=>packProbe.get().projectPack);
  assert.equal(saved.acceptedQuotes[0].totalPence,4215);assert.equal(saved.approvedDesign.revision,'A01');assert.equal((await page.evaluate(()=>packProbe.get())).coverageSettings.radiusGuides.heat,true);
  await page.evaluate(()=>packProbe.start('cctv'));
  await canvasMenu.click();assert.equal(await page.locator('#zsRadiusOpen').isVisible(),false);await canvasMenu.click();
  assert.equal(await page.evaluate(()=>packProbe.get().systemType),'cctv');
  await page.setViewportSize({width:1320,height:900});
  await open();await tab('Coverage');
  await b('Mark assessment area').click();
  await tap({x:.25,y:.20});await tap({x:.35,y:.30});
  await body.getByLabel('Area name').fill('Entrance');await b('Save area').click();
  await body.getByText(/Entrance · No gaps found/).waitFor().catch(async e=>{console.error(await body.innerText());console.error(await page.evaluate(()=>({floor:packProbe.get().scaleCalibration,areas:packProbe.get().coverageAreas,cam:packProbe.get().symbols})));throw e});
  await clear();await b('Export floor coverage PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  await page.setViewportSize({width:320,height:580});
  const dims=await pack.evaluate(e=>[e.scrollWidth,e.clientWidth]);assert(dims[0]<=dims[1]+1,JSON.stringify(dims));
  assert.deepEqual(errors,[]);
  console.log('PASS Project Pack: mobile/desktop UI, spec and quote PDFs, frozen quote and design, coverage markers/exports, as-fit, Jobs envelope, offline feedback and reload');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

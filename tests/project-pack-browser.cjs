const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openHeader,revealSurveyTool}=require('./header-navigation.cjs');
const entry=process.env.ZONE_ENTRY||'index.html';
const source=fs.readFileSync(entry,'utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
const hook=`window.packProbe={get:clone,screen:screenPoint,coverageGrips:cctvCoverageHandles,changed,ready:()=>projectsReady,recordIssue,restore,validateProject,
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
 verifySynthetic(id){syncFloor();recordSet(recordEntries().find(e=>e.item.id===id),'verified','Test engineer','Synthetic test record',true)},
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
  let discard=false;
  const prompts=[];
  page.on('dialog',async dialog=>{
   prompts.push(dialog.message());
   if(discard)await dialog.accept();else await dialog.dismiss();
  });
  const closePack=pack.getByRole('button',{name:'Close',exact:true});
  const scope=body.getByLabel('Scope',{exact:true});
  await open();
  await scope.fill('Unsaved draft');
  await tab('Quote');
  assert.equal(prompts.at(-1),'Discard unsaved specification changes?');
  assert.equal(await scope.inputValue(),'Unsaved draft');
  await closePack.click();
  assert.equal(await pack.isVisible(),true);
  await page.keyboard.press('Escape');
  assert.equal(await scope.inputValue(),'Unsaved draft');
  assert.equal(prompts.length,3);
  discard=true;
  await tab('Quote');await tab('Specification');
  assert.equal(await scope.inputValue(),'');
  discard=false;
  await scope.fill('Inspect the marked rooms.');
  await body.getByLabel('Exclusions',{exact:true}).fill('No external works.');
  await b('Save draft').click();await waitStatus('Specification saved');
  await b('Export specification PDF').click();
  await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/draft-specification\.pdf$/);
  console.log("Specification tested");
  await tab('Quote');assert.equal(prompts.length,4);
  const quoteSummary=body.locator('[data-quote-summary]');
  assert.equal(await quoteSummary.textContent(),'No quote lines yet.');
  await b('Add line').click();
  await body.getByLabel('Description',{exact:true}).fill('Unpriced labour');
  assert.match(await quoteSummary.textContent(),/^1 line needs/);
  await tab('Specification');
  assert.equal(prompts.at(-1),'Discard unsaved quote changes?');
  assert.equal(await body.getByLabel('Description',{exact:true}).inputValue(),'Unpriced labour');
  assert.equal(await body.getByLabel('Customer rate (£)',{exact:true}).inputValue(),'');
  await b('Remove line').click();
  assert.equal(await quoteSummary.textContent(),'No quote lines yet.');
  await tab('Specification');
  assert.equal(prompts.length,5,'Adding then removing an unsaved line should leave the draft clean');
  await tab('Quote');await b('Add survey quantities').click();
  const quantity=body.getByLabel('Quantity',{exact:true});
  const firstRate=body.getByLabel('Customer rate (£)',{exact:true}).first();
  await firstRate.fill('42.15');
  await quantity.fill('1.005');
  assert.equal(await quoteSummary.textContent(),'Quote total: £42.36 excl. VAT.');
  await quantity.fill('1.0001');
  assert.match(await quoteSummary.textContent(),/^1 line needs/);
  await quantity.fill('1');
  await b('Add line').click();
  assert.equal(await quoteSummary.textContent(),'Priced subtotal: £42.15 excl. VAT · 1 line needs details or a valid price.');
  await b('Remove line').last().click();
  assert.equal(await quoteSummary.textContent(),'Quote total: £42.15 excl. VAT.');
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
  await b('Remove line').click();
  await closePack.click();
  assert.equal(prompts.at(-1),'Discard unsaved quote changes?');
  assert.equal(await body.getByLabel('Customer rate (£)',{exact:true}).count(),0);
  discard=true;
  await page.keyboard.press('Escape');await pack.waitFor({state:'hidden'});
  discard=false;
  await open();await tab('Quote');
  assert.equal(await body.getByLabel('Customer rate (£)',{exact:true}).inputValue(),'54.30');
  await tab('Coverage');assert.equal(prompts.length,7,'Saved drafts should not ask to discard');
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
  await b('Save area').click();
  const mainOffice=body.getByText(/Main office · No gaps found/);
  await mainOffice.waitFor();
  await b('Needs attention · 0').click();
  assert.equal(await b('Needs attention · 0').getAttribute('aria-pressed'),'true');
  assert.equal(await mainOffice.isVisible(),false);
  await body.getByText(/No potential gaps or unchecked results/).waitFor();
  await b('Needs attention · 0').click();
  assert.equal(await mainOffice.isVisible(),true);
  await page.evaluate(()=>packProbe.change(s=>{
   const room=s.coverageAreas[0];
   s.coverageAreas.push(
    {...room,id:'gap-fixture',label:'Rear store',x:.45,y:.88,width:.2,height:.08},
    {...room,id:'unchecked-fixture',label:'Unmarked for assessment',required:false},
    {...room,id:'stale-fixture',label:'Old plan room',key:'previous geometry'}
   );
  }));
  await tab('Coverage');
  const needs=b('Needs attention · 3');
  await needs.click();
  await body.getByText('Showing 3 of 4 marked areas. PDF includes all marked areas.',{exact:true}).waitFor();
  for(const label of [/Rear store · Potential gap/,/Unmarked for assessment · Not assessed/,/Old plan room · Needs review/]){
   assert.equal(await body.getByText(label).isVisible(),true);
  }
  assert.equal(await mainOffice.isVisible(),false);
  await page.evaluate(()=>{
   window.coveragePdfText=[];
   const original=CanvasRenderingContext2D.prototype.fillText;
   CanvasRenderingContext2D.prototype.fillText=function(text,...args){window.coveragePdfText.push(String(text));return original.call(this,text,...args)};
   window.restorePdfText=()=>{CanvasRenderingContext2D.prototype.fillText=original};
  });
  await clear();await b('Export floor coverage PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  const pdfText=await page.evaluate(()=>{window.restorePdfText();return window.coveragePdfText});
  assert(pdfText.some(line=>line.includes('Main office'))&&pdfText.some(line=>line.includes('Rear store'))&&pdfText.some(line=>line.includes('Old plan room')));
  await page.evaluate(id=>packProbe.showFloor(id),'radius-upper');await tab('Coverage');
  await body.getByText(/No marked areas/).waitFor();
  await page.evaluate(id=>packProbe.showFloor(id),previous);await tab('Coverage');
  assert.equal(await needs.getAttribute('aria-pressed'),'false');
  assert.equal(await mainOffice.isVisible(),true);
  await page.evaluate(()=>packProbe.change(s=>{s.coverageAreas=s.coverageAreas.filter(a=>!a.id.endsWith('-fixture'))}));
  await tab('Coverage');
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
  await page.evaluate(()=>packProbe.change(s=>s.symbols.push(
   {id:'verified',reference:'SD-05',type:'smoke',scope:'survey',x:.4,y:.6,recordState:{state:'installed'}},
   {id:'unstated',reference:'SD-06',type:'smoke',scope:'survey',x:.7,y:.6}
  )));
  await page.evaluate(()=>{packProbe.verifySynthetic('verified');packProbe.recordIssue('I01','Site check recorded','Test engineer')});
  await page.evaluate(()=>{packProbe.change(s=>{s.scaleCalibration.metres=20;s.symbols[0].x=.45;s.symbols.find(o=>o.id==='unstated').recordState={state:'installed'}});packProbe.recordIssue('I02','Follow-up visit','Second engineer')});
  const state=await page.evaluate(()=>packProbe.get());
  assert.equal(state.issuedAsFits[0].project.floors[0].data.scaleCalibration.metres,12);
  assert.equal(state.issuedAsFits[0].project.floors[0].data.symbols[0].x,.33);
  const revisionPicker=body.getByLabel('Issued revision',{exact:true});
  await tab('As-Fit');
  assert.equal(await revisionPicker.inputValue(),state.issuedAsFits[1].id);
  await body.getByRole('heading',{name:'Issued As-Fit · I02 · Latest issue'}).waitFor();
  await body.getByText(/Issued by Second engineer/).waitFor();
  await clear();await b('Export handover pack PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/handover-I02[.]pdf$/);
  await revisionPicker.selectOption(state.issuedAsFits[0].id);
  await body.getByRole('heading',{name:'Issued As-Fit · I01 · Earlier issue'}).waitFor();
  await tab('Jobs / certificates');
  assert.equal(await revisionPicker.inputValue(),state.issuedAsFits[0].id);
  const review=body.locator('details');
  await review.locator('summary').getByText('3 recorded · 3 to review',{exact:true}).click();
  const records=await review.locator('li').allTextContents();
  assert.equal(records.length,3);
  assert(records.some(x=>x.includes('SD-02')&&/proposed/i.test(x)));
  assert(records.some(x=>x.includes('HD-02')&&/removed/i.test(x)));
  assert(records.some(x=>x.includes('SD-06')&&/not recorded/i.test(x)));
  await clear();await b('Export recorded-device schedule PDF').click();
  await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/recorded-devices-I01\.pdf$/);
  await b('Export drawing for Jobs').click();await page.waitForFunction(()=>window.shared?.mime==='application/json');
  const job=JSON.parse(Buffer.from((await shared()).data.split(',')[1],'base64'));
  assert.equal(job.issuedAsFit.revision,'I01');assert.equal(job.project.meta.revision,'I01');assert(!job.project.projectPack);assert(!job.project.floors[0].data.coverageAreas);assert.equal(job.project.floors[0].data.symbols[0].id,'smoke-1');
  assert.deepEqual(job.project.floors[0].data.symbols.map(o=>[o.id,o.recordState?.state??'notRecorded']),[['smoke-1','installed'],['smoke-2','proposed'],['heat-1','existing'],['heat-removed','removed'],['verified','verified'],['unstated','notRecorded']]);
  await tab('As-Fit');await clear();await b('Export handover pack PDF').click();await page.waitForFunction(()=>window.shared?.mime==='application/pdf');
  assert.match((await shared()).name,/handover-I01[.]pdf$/);
  await pack.getByRole('button',{name:'Close',exact:true}).click();
  await open();await tab('Jobs / certificates');
  assert.equal(await revisionPicker.inputValue(),state.issuedAsFits[1].id);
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
  const detail=body.locator('details').filter({hasText:'Image detail estimate'});
  await detail.locator('summary').click();
  await detail.getByLabel('Use angle from drawing camera',{exact:true}).selectOption('0');
  const detailAngle=detail.getByLabel('Horizontal view angle (°)',{exact:true});
  assert.equal(await detailAngle.inputValue(),'70');
  await detailAngle.fill('90');
  await detail.getByLabel('Stream width (pixels)',{exact:true}).fill('1920');
  const detailDistance=detail.getByLabel('Distance straight ahead (m)',{exact:true});
  await detailDistance.fill('10');
  const metric=detail.locator('[data-image-detail]');
  assert.equal(await metric.textContent(),'Approx. 96 px/m · 20 m wide at this distance.');
  await detailDistance.fill('20');
  assert.equal(await metric.textContent(),'Approx. 48 px/m · 40 m wide at this distance.');
  await detailAngle.fill('180');
  assert.match(await metric.textContent(),/^Check the stream width/);
  assert.equal((await page.evaluate(()=>packProbe.get())).symbols[0].coverage.angle,70);
  await detail.locator('summary').click();
  await page.evaluate(()=>packProbe.change(s=>{
   const c=s.symbols[0];c.reference='Gate camera';
   s.symbols.push({...c,id:'camera-2',reference:'Side camera',y:.32},
    {...c,id:'camera-3',reference:'Wrong way',rotation:180},
    {...c,id:'camera-4',reference:'Short view',coverage:{...c.coverage,reachM:1}});
   s.walls.push({id:'target-wall',kind:'wall',points:[{x:.27,y:.27},{x:.27,y:.34}]});
  }));
  const beforeTarget=await page.evaluate(()=>JSON.stringify(packProbe.get().coverageAreas));
  await b('Check a target on the plan').click();
  await page.locator('#zsPackDrawBar').waitFor({state:'visible'});
  await tap({x:.38,y:.25});
  await body.getByRole('heading',{name:/CCTV target check/}).waitFor();
  const targetCard=name=>body.locator('.zsPackCard').filter({hasText:name});
  assert.match(await targetCard('Gate camera').innerText(),/In planned view/);
  assert.match(await targetCard('Side camera').innerText(),/Blocked by a traced wall/);
  assert.match(await targetCard('Wrong way').innerText(),/Outside the viewing angle/);
  assert.match(await targetCard('Short view').innerText(),/Beyond the drawn range/);
  const gate=targetCard('Gate camera');
  const height=gate.getByLabel('Camera height (m)',{exact:true});
  assert.equal(await gate.locator('summary').count(),1);
  assert.equal(await height.isVisible(),false);
  assert.equal(await targetCard('Side camera').locator('summary').count(),0);
  await gate.locator('summary').click();
  assert.equal(await height.inputValue(),'');
  await height.fill('4');
  await gate.getByLabel('Target height (m)',{exact:true}).fill('1.6');
  const framing=gate.locator('[data-target-framing]');
  assert.match(await framing.textContent(),/Aim to target: .+° down/);
  const tilt=gate.getByLabel('Downward tilt (°)',{exact:true});
  await tilt.fill('0');
  await gate.getByLabel('Vertical view angle (°)',{exact:true}).fill('20');
  assert.match(await framing.textContent(),/Target is below the vertical view/);
  await tilt.fill('27');
  assert.match(await framing.textContent(),/Inside the vertical view/);
  assert.equal(await gate.locator('svg').isVisible(),true);
  const tiltDims=await pack.evaluate(e=>[e.scrollWidth,e.clientWidth]);
  assert(tiltDims[0]<=tiltDims[1]+1,JSON.stringify(tiltDims));
  const recording=targetCard('Gate camera').getByLabel('Recording width (pixels)',{exact:true});
  await recording.fill('1920');
  const report=await targetCard('Gate camera').innerText();
  const ppm=Number(report.match(/Approx. ([0-9.]+) px[/]m/)?.[1]);
  assert(ppm>280&&ppm<291,report);
  await b('Check another point').click();await tap({x:.36,y:.25});
  await body.getByRole('heading',{name:/CCTV target check/}).waitFor();
  assert.equal(await recording.inputValue(),'1920');
  assert.equal(await height.isVisible(),false);
  assert.equal(await page.evaluate(()=>JSON.stringify(packProbe.get().coverageAreas)),beforeTarget);
  assert.equal((await page.evaluate(()=>packProbe.get())).symbols[0].coverage.angle,70);
  await b('Back to coverage').click();
  await b('Check a target on the plan').click();await page.keyboard.press('Escape');
  await b('Check a target on the plan').waitFor({state:'visible'});
  await page.locator('#zsPackDrawBar').waitFor({state:'hidden'});
  const dims=await pack.evaluate(e=>[e.scrollWidth,e.clientWidth]);assert(dims[0]<=dims[1]+1,JSON.stringify(dims));
  await closePack.click();
  await page.setViewportSize({width:390,height:844});
  // Real touch drag events through the mobile canvas, including off-centre grip starts.
  await page.evaluate(async ()=>{
   await packProbe.start('cctv');packProbe.setSurveyMode(true);
   packProbe.change(s=>{
    const o=s.symbols[0];o.x=.30;o.y=.39;o.rotation=0;o.coverage={...o.coverage,angle:40,reachM:3,rounded:false};
   });
  });
  const grip=()=>page.evaluate(()=>packProbe.coverageGrips());
  const camera=()=>page.evaluate(()=>packProbe.get().symbols[0]);
  const inputSession=await page.context().newCDPSession(page);
  const swipeGrip=async(p,q,{cancel=false}={})=>{
   const bounds=await page.locator('#canvas').boundingBox();
   const point=r=>[{x:bounds.x+r.x,y:bounds.y+r.y}];
   await inputSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:point(p)});
   await inputSession.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:point(q)});
   await inputSession.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]});
  };
  assert.equal(await grip(),null);
  await page.locator('#surveySelect').click();
  await tap({x:.30,y:.39});
  assert.match(await page.locator('#selectionText').textContent(),/Gold: aim \+ range/);
  const origin=await camera();
  const h=await grip(),centre=h.handles.find(p=>p.kind==='centre');
  const from={x:centre.x-4,y:centre.y+3};
  await swipeGrip(from,{x:from.x+.5,y:from.y+1});assert.deepEqual(await camera(),origin);
  await swipeGrip(from,{x:from.x+16,y:from.y+25},{cancel:true});assert.deepEqual(await camera(),origin);
  await swipeGrip(from,{x:from.x+16,y:from.y+25});
  let aimed=await camera();
  assert(aimed.rotation>10&&aimed.rotation<35,JSON.stringify(aimed));
  assert(aimed.coverage.reachM>origin.coverage.reachM);
  assert.equal(aimed.coverage.angle,origin.coverage.angle);
  assert.deepEqual([aimed.x,aimed.y],[origin.x,origin.y]);
  const h2=await grip(),edge=h2.handles.find(p=>p.index===0),opposite=h2.handles.find(p=>p.index===1);
  const originalDrawn=edge.truePoint,dx=h2.center.x-originalDrawn.x,dy=h2.center.y-originalDrawn.y;
  await swipeGrip(edge,{x:edge.x+dx*.4,y:edge.y+dy*.4});
  const trimmed=await camera(),h3=await grip();
  assert.deepEqual(trimmed.coverage.corners[1],{angle:20,fraction:1});
  assert(trimmed.coverage.corners[0].fraction>.57&&trimmed.coverage.corners[0].fraction<.63,JSON.stringify(trimmed));
  assert.deepEqual(h3.handles.find(p=>p.index===1),opposite);
  assert.equal(trimmed.coverage.angle,aimed.coverage.angle);
  assert.equal(trimmed.rotation,aimed.rotation);
  assert.equal(trimmed.coverage.reachM,aimed.coverage.reachM);
  await page.locator('#propertiesSelected').click();
  assert(await page.locator('#propFovReset').isVisible());
  await page.locator('#propFovReset').check();
  await page.locator('#propSave').click();
  assert.equal((await camera()).coverage.corners,undefined);
  await page.locator('#surveyUndo').click();
  assert.deepEqual((await camera()).coverage,trimmed.coverage);
  await page.locator('#surveyUndo').click();
  const undone=await camera();assert.deepEqual(undone.coverage,aimed.coverage);assert.equal(undone.rotation,aimed.rotation);
  await inputSession.detach();
  // Architecture features use one floor model across every discipline and both drawing views.
  const floorWindow=()=>page.evaluate(()=>packProbe.get().windows);
  const surveyWindow=page.getByRole('button',{name:'Add window',exact:true});
  const wall={id:'window-wall',kind:'wall',points:[{x:.15,y:.36},{x:.85,y:.36}]};
  for(const system of ['fire','security','cctv','access']){
   await page.evaluate(async ({system,wall})=>{
    await packProbe.start(system);packProbe.setSurveyMode(true);
    packProbe.change(s=>{s.walls=[wall];s.locks.building=system==='fire'});
   },{system,wall});
   await canvasMenu.click();await surveyWindow.click();
   await tap({x:.5,y:.38});
   if(system==='fire'){
    assert.equal((await floorWindow()).length,0);
    await page.evaluate(()=>packProbe.change(s=>s.locks.building=false));
    await tap({x:.5,y:.38});
   }
   const windows=await floorWindow();
   assert.equal(windows.length,1,system);
   const w=windows[0];
   assert(Math.abs((w.b.x-w.a.x)*24-1.2)<.002,system);
   assert.equal(w.a.y,.36);assert.equal(w.b.y,.36);
   assert.equal((await page.evaluate(()=>packProbe.get().walls)).length,2);
   await tap({x:.5,y:.10});assert.equal((await floorWindow()).length,1);
   await page.locator('#surveyUndo').click();assert.equal((await floorWindow()).length,0);
   assert.deepEqual(await page.evaluate(()=>packProbe.get().walls.map(w=>w.points)),[wall.points]);
   await (await revealSurveyTool(page,'#surveyRedo')).click();assert.deepEqual(await floorWindow(),windows);
  }
  await page.setViewportSize({width:1100,height:800});
  await page.evaluate(()=>{
   packProbe.setSurveyMode(false);
   packProbe.change(s=>{s.windows=[];s.scaleCalibration=null;s.walls=[{id:'diagonal',kind:'wall',points:[{x:.15,y:.25},{x:.85,y:.65}]}]});
  });
  const objects=page.locator('#objectMenuBtn');
  const chooseObject=async name=>{await objects.click();await page.locator('#objectMenu').getByRole('button',{name,exact:true}).click()};
  const drag=async(a,b)=>{
   const [A,B]=await page.evaluate(([a,b])=>[packProbe.screen(a),packProbe.screen(b)],[a,b]);
   const rect=await page.locator('#canvas').boundingBox();
   await page.mouse.move(rect.x+A.x,rect.y+A.y);await page.mouse.down();
   await page.mouse.move(rect.x+B.x,rect.y+B.y,{steps:5});await page.mouse.up();
  };
  await chooseObject('Window');
  await drag({x:.29,y:.37},{x:.60,y:.55});
  const [diagonal]=await floorWindow();
  assert(diagonal);
  for(const p of [diagonal.a,diagonal.b])assert(Math.abs(p.y-(.25+(p.x-.15)*.4/.7))<1e-8);
  // Restore the diagonal, then verify the adjacent Door tool still cuts an opening.
  await page.locator('#undo').click();
  await chooseObject('Door');
  await drag({x:.29,y:.37},{x:.60,y:.55});
  assert.equal((await page.evaluate(()=>packProbe.get().doors)).length,1);
  assert.equal((await floorWindow()).length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS Project Pack: mobile/desktop UI, spec and quote PDFs, frozen quote and design, coverage markers/exports, as-fit, Jobs envelope, offline feedback and reload');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.quickPlaceTest={
 async start(){
  const p=fresh();p.site='Quick Place test';p.systemType='fire';p.image=blankImage(1000,800);p.isBlank=true;
  p.scaleCalibration={a:{x:.05,y:.5},b:{x:.95,y:.5},metres:36};
  await activateProject('fire-quick-place',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(true);setTool('select');symbolStamp='heat';draw();
 },
 read:()=>({symbols:JSON.parse(JSON.stringify(state.symbols)),guides:{...state.coverageSettings?.radiusGuides},surveyMode}),
 map(q){const r=canvas.getBoundingClientRect(),p=screenPoint(q);return {x:r.left+p.x,y:r.top+p.y}},
 wall(){state.walls=[{id:'inside',kind:'wall',points:[{x:.52,y:.3},{x:.52,y:.52}]}];draw()},
 clearWall(){state.walls=[];draw()},
 switch(){setSurveyMode(false);setSurveyMode(true)}
};`;
const server=http.createServer((req,res)=>{try{const f=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(f==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(f))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(14000);
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  await page.evaluate(()=>quickPlaceTest.start());
  const open=async()=>{await page.locator('#surveyDevice').click();await page.locator('#zsFireQuickPlace').click()};
  await open();
  const cdp=await page.context().newCDPSession(page),box=page.locator('#zsFireQuickPlaceBar'),picker=box.getByRole('combobox');
  assert.equal(await picker.inputValue(),'heat','Use the detector already selected');
  const drag=async()=>{
   const [a,b]=await page.evaluate(()=>[{x:.32,y:.27},{x:.77,y:.66}].map(quickPlaceTest.map));
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
   for(let i=1;i<=18;i++){const t=i/18;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}]});}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await drag();
  assert.match(await box.getByRole('status').textContent(),/6 heat detectors · 3 × 2 · 5.3 m/);
  assert.equal((await page.evaluate(()=>quickPlaceTest.read())).symbols.length,0,'Drag only previews');
  await picker.selectOption('smoke');
  assert.match(await box.getByRole('status').textContent(),/4 smoke detectors · 2 × 2 · 7.5 m/);
  await page.evaluate(()=>quickPlaceTest.wall());
  await box.getByRole('button',{name:'Add detectors'}).tap();
  assert.match(await box.getByRole('status').textContent(),/traced boundary crosses/);
  assert.equal((await page.evaluate(()=>quickPlaceTest.read())).symbols.length,0);
  await page.evaluate(()=>quickPlaceTest.clearWall());
  await box.getByRole('button',{name:'Redraw'}).tap();await drag();
  await box.getByRole('button',{name:'Cancel'}).tap();
  assert.equal((await page.evaluate(()=>quickPlaceTest.read())).symbols.length,0);
  await open();await picker.selectOption('smoke');await drag();
  await box.getByRole('button',{name:'Add detectors'}).tap();
  await box.waitFor({state:'hidden'});
  const saved=await page.evaluate(()=>quickPlaceTest.read());
  assert.equal(saved.symbols.length,4);assert(saved.guides.smoke);
  assert(saved.symbols.every(d=>d.type==='smoke'&&d.recordState.state==='proposed'));
  await page.evaluate(()=>quickPlaceTest.switch());
  const again=await page.evaluate(()=>quickPlaceTest.read());
  const xy=rows=>rows.map(s=>[s.x,s.y]);
  assert.deepEqual(xy(again.symbols),xy(saved.symbols),'Exact designed spacing is not snapped on mode change');
  await page.locator('#surveyUndo').click();
  assert.equal((await page.evaluate(()=>quickPlaceTest.read())).symbols.length,0,'One undo removes the whole batch');
  assert.deepEqual(errors,[]);
  console.log('PASS phone Fire Quick Place: preselect heat, touch drag, smoke reflow, partition guard, cancel, proposed batch, guides and one-step undo');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.fireBadgesProbe={
 async seed(){
  const p=fresh();p.site='Badge test';p.systemType='fire';p.isBlank=true;p.image=blankImage(1000,800);
  p.symbols=[
   {id:'old-p',type:'smoke',scope:'survey',x:.4,y:.375,quickPlaceExact:true,recordState:{state:'proposed'}},
   {id:'old-e',type:'heat',scope:'survey',x:.6,y:.5,recordState:{state:'existing'}}
  ];
  p.scaleCalibration={a:{x:.1,y:.5},b:{x:.9,y:.5},metres:16};p.coverageSettings={radiusGuides:{smoke:true}};
  await activateProject('fire-badge-test',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(true);setTool('select');draw();
 },
 async labels(exported=false){
  const marks=[],old=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(v,...args){if(['E','P'].includes(v))marks.push(v);return old.call(this,v,...args)};
  try{if(exported){const p=clone(),f=p.floors.find(f=>f.id===p.activeFloor);await renderModeFloorCanvas(f,900,'survey',1,p)}else paint();return marks.sort()}
  finally{CanvasRenderingContext2D.prototype.fillText=old}
 },
 state:()=>({records:state.symbols.map(s=>[s.id,s.recordState.state]),guides:state.coverageSettings.radiusGuides})
};`;
const server=http.createServer((req,res)=>{try{const f=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(f==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(f))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(14000);
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  await page.evaluate(()=>fireBadgesProbe.seed());
  const labels=exported=>page.evaluate(v=>fireBadgesProbe.labels(v),exported);
  const legend=page.locator('#recordPlanLegend'),before=await page.evaluate(()=>fireBadgesProbe.state());
  assert.deepEqual(await labels(false),[]);
  assert(await legend.isHidden());
  assert.deepEqual(await labels(true),['E','P'],'Working-view preference does not affect exported badges');
  const open=async()=>{if(await page.locator('#topCollapseBtn').getAttribute('aria-expanded')==='false')await page.locator('#topCollapseBtn').click();await page.locator('#projectMenuBtn').click();await page.locator('#mapsAsFit').click()};
  await open();
  const toggle=page.getByRole('checkbox',{name:'Show status badges on Fire survey drawing'});
  assert(!await toggle.isChecked());
  await toggle.check();await page.locator('#recordClose').click();
  assert.deepEqual(await labels(false),['E','P']);assert(await legend.isVisible());
  await open();await toggle.uncheck();await page.locator('#recordClose').click();
  assert.deepEqual(await labels(false),[]);assert(await legend.isHidden());
  assert.deepEqual(await page.evaluate(()=>fireBadgesProbe.state()),before,'No record states or coverage settings changed');
  assert.deepEqual(errors,[]);
  console.log('PASS Fire survey default hides P/E and legend, explicit opt-in, exports and saved states unaffected');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

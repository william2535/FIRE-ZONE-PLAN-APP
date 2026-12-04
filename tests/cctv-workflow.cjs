const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openHeader}=require('./header-navigation.cjs');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.cctvWorkflow={
 async seed(){
  const p=fresh();p.site='CCTV workflow test';p.systemType='cctv';p.image=blankImage(1000,800);p.isBlank=true;
  p.walls=[{id:'wall-a',kind:'wall',points:[{x:.75,y:.12},{x:.75,y:.86}]}];
  p.symbols=[
   {id:'camera',type:'cctvFixed',scope:'survey',reference:'Car park camera',x:.22,y:.27,coverage:{enabled:true,angle:70,reach:17}},
   {id:'camera2',type:'cctvDome',scope:'survey',reference:'Lobby camera',x:.25,y:.7},
   {id:'switch',type:'cctvPoe',scope:'plan',reference:'Rack PoE',x:.52,y:.27},
   {id:'recorder',type:'cctvNvr',scope:'plan',reference:'Recorder A',x:.52,y:.7},
   {id:'post',type:'cctvPost',scope:'survey',reference:'Car park post',x:.8,y:.35}
  ];
  await activateProject('cctv-workflow',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(false);
 },
 scope:()=>({tool,visible:state.symbols.filter(s=>refVisible({type:'symbols',id:s.id})).map(s=>s.id),positions:state.symbols.filter(s=>s.scope==='plan').map(({id,x,y})=>({id,x,y}))}),
 tryPlanStamp(){setTool('symbol');return tool},
 read:()=>({surveyMode,links:JSON.parse(JSON.stringify(state.connections)),circuits:JSON.parse(JSON.stringify(state.circuits)),scopes:state.symbols.map(s=>s.scope),fov:state.symbols[0].coverage}),
 routePoint(id){const c=$('cbCanvas'),r=c.getBoundingClientRect(),p=cbNodePx(id,r.width,r.height);return {x:r.left+p.x,y:r.top+p.y}},
 routingSelection(){return cbAsFitSegments(state,cbSecurityFocusedRun).map(s=>({alpha:s.alpha,focus:s.focused}))},
 clearView(){return cbScreen}
};`;
const server=http.createServer((req,res)=>{try{const f=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(f==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(f))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  await page.evaluate(()=>cctvWorkflow.seed());await openHeader(page);
  assert.equal(await page.locator('.draftBadge').textContent(),'BUILDING PLAN');
  assert(!(await page.locator('#symbolMenuBtn').isVisible()),'No equipment placement in Building Plan');
  const legacy=await page.evaluate(()=>cctvWorkflow.scope());
  assert.deepEqual(legacy.visible,[],'Even legacy recorders and switches are hidden in Building Plan');
  assert.notEqual(await page.evaluate(()=>cctvWorkflow.tryPlanStamp()),'symbol');
  const cdp=await page.context().newCDPSession(page);
  const drag=async(a,b)=>{
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
   for(let i=1;i<=26;i++){const t=i/26;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}]});}
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  const mode=page.locator('#surveyModeBtn');
  assert.equal(await mode.textContent(),'Survey mode');
  await mode.click();
  assert.equal(await mode.textContent(),'Building Plan');
  assert(await page.locator('#surveyDevice').isVisible(),'Site Survey retains Add device');
  const legacySurvey=await page.evaluate(()=>cctvWorkflow.scope());
  assert.deepEqual(legacySurvey.positions,legacy.positions,'Existing plan-scope equipment keeps its exact positions');
  assert(legacySurvey.visible.includes('switch')&&legacySurvey.visible.includes('recorder'),'Legacy equipment appears in Survey');
  const before=await page.evaluate(()=>cctvWorkflow.read());
  assert(before.surveyMode);
  await openHeader(page);
  await page.getByRole('button',{name:'Network Builder',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Network Builder'}),status=dialog.getByRole('status');
  await dialog.waitFor({state:'visible'});
  const device=id=>dialog.locator('.zsNetNode[data-id="'+id+'"]');
  const centre=async el=>{const r=await el.boundingBox();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}};
  assert.equal(await device('post').count(),0,'Passive posts are not cable endpoints');
  assert(await dialog.getByText(/0 of 2 cameras planned to a recorder/).isVisible());
  await drag(await centre(device('camera')),await centre(device('switch')));
  await page.waitForFunction(()=>document.querySelector('.zsNetStatus').textContent.includes('Planned link added'));
  await device('switch').tap();await device('recorder').tap();
  assert(await dialog.getByText(/1 of 2 cameras planned to a recorder/).isVisible());
  assert.equal(await device('camera').getAttribute('aria-label'),'Car park camera, planned to Recorder A');
  await device('switch').tap();await device('camera').tap();
  assert.match(await status.innerText(),/already on the plan/);
  await device('camera2').tap();await device('recorder').tap();
  assert(await dialog.getByText(/2 of 2 cameras planned to a recorder/).isVisible());
  const planned=await page.evaluate(()=>cctvWorkflow.read());
  assert.equal(planned.links.length,3);
  assert.deepEqual(planned.links.map(l=>[l.sourceId,l.targetId,l.connectionType]),[['camera','switch','PoE'],['switch','recorder','Network / data'],['camera2','recorder','Network / data']]);
  assert(planned.links.every(l=>!l.route.length),'Logical links do not claim an installed cable path');
  assert.deepEqual(planned.scopes,before.scopes);
  assert.deepEqual(planned.fov,before.fov);
  await dialog.getByRole('button',{name:'Next: As-Fit',exact:true}).click();
  await page.locator('#cbLanding').waitFor({state:'visible'});
  assert.equal(await page.locator('#cbAddressableStart').isVisible(),false,'CCTV does not offer a fire loop');
  for(const link of planned.links){
   await page.locator('#cbConventionalZones [data-cctv-link="'+link.id+'"]').click();
   const a=await page.evaluate(id=>cctvWorkflow.routePoint(id),link.sourceId),b=await page.evaluate(id=>cctvWorkflow.routePoint(id),link.targetId);
   await drag(a,b);
   await page.locator('#cbCelebrateKeep').click();
   await page.locator('#cbLanding').waitFor({state:'visible'});
  }
  await page.locator('#cbFinishAsFitMain').click();
  await page.locator('#cbAsFit').waitFor({state:'visible'});
  const select=page.locator('#cbSecurityFocus');
  const options=await select.locator('option').count();
  assert.equal(options,4,'All three traced links are separately selectable');
  await select.selectOption({index:1});
  const paths=await page.evaluate(()=>cctvWorkflow.routingSelection());
  assert(paths.some(p=>p.focus&&p.alpha===1)&&paths.some(p=>!p.focus&&p.alpha<.4),'Trace focus dims the other runs');
  const complete=await page.evaluate(()=>cctvWorkflow.read());
  const identity=({recordState,...l})=>({...l,state:recordState?.state});
  assert.deepEqual(complete.links.map(identity),planned.links.map(identity),'Tracing does not rewrite logical assignments');
  assert.deepEqual(errors,[]);
  console.log('PASS phone CCTV: unchanged survey, drag/tap network, recorder assignments, independent traced As-Fit and focus');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

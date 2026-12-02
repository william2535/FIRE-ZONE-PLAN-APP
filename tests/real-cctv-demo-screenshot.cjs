const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
const hook=`window.zoneAdDemo={
 start:async()=>{
  const project=fresh();project.systemType='cctv';project.site='Westbrook Offices · CCTV survey';project.image=blankImage(1600,1000);project.isBlank=true;
  await activateProject('zone-promo-cctv',project);
  document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  const w=(id,a,b)=>({id,kind:'wall',points:[{x:a[0],y:a[1]},{x:b[0],y:b[1]}]});
  state.walls=[
   w('outer-t',[.08,.13],[.91,.13]),w('outer-r',[.91,.13],[.91,.86]),w('outer-b',[.91,.86],[.08,.86]),w('outer-l',[.08,.86],[.08,.13]),
   w('reception-top',[.08,.39],[.42,.39]),w('reception-right',[.42,.13],[.42,.39]),
   w('meeting-top',[.59,.13],[.59,.39]),w('meeting-side',[.59,.39],[.91,.39]),
   w('corridor-side',[.08,.59],[.31,.59]),w('corridor-divider',[.31,.59],[.31,.86]),
   w('office-south',[.57,.65],[.91,.65]),w('office-wall',[.57,.65],[.57,.86]),
   w('store-room',[.77,.65],[.77,.86])
  ];
  state.labels=[
   {id:'r1',text:'RECEPTION',x:.235,y:.275,scale:.66},
   {id:'r2',text:'MEETING ROOM',x:.76,y:.27,scale:.66},
   {id:'r3',text:'OPEN OFFICE',x:.48,y:.52,scale:.68},
   {id:'r4',text:'LOBBY',x:.19,y:.73,scale:.65},
   {id:'r5',text:'COMMS',x:.67,y:.79,scale:.62},
   {id:'r6',text:'STORE',x:.84,y:.78,scale:.62}
  ];
  state.scaleCalibration={a:{x:.15,y:.19},b:{x:.40,y:.19},metres:5};
  const cam=(id,x,y,rotation,type,reference,coverage)=>({id,x,y,rotation,type,scope:'survey',scale:1,color:'#133a5d',reference,coverage});
  state.symbols=[
   cam('CAM-01',.48,.38,50,'cctvFixed','CAM-01',{enabled:true,angle:78,reach:20,reachM:4.3,rounded:true,ptz:false,color:'#08aeb7',lensMode:'lens',sensorWidthMm:5.6,focalLengthMm:3.4}),
   cam('CAM-02',.70,.57,150,'cctvPtz','CAM-02',{enabled:true,angle:75,reach:14,reachM:2.5,rounded:true,ptz:true,color:'#3b82f6',lensMode:'manual',sensorWidthMm:5.6,focalLengthMm:2.8}),
   {id:'NVR-01',type:'cctvNvr',x:.68,y:.78,scope:'survey',scale:1,reference:'NVR-01'}
  ];
  changed();setSurveyMode(true);setTool('select');selection=[{type:'symbols',id:'CAM-01'}];syncSelectionBar();
  scaleMeasureResult={points:[{x:.15,y:.19},{x:.40,y:.19}],metres:planDistanceMetres({x:.15,y:.19},{x:.40,y:.19})};draw();
  return{site:state.site,metres:scaleMeasureResult.metres,coverage:cctvCoverage(state.symbols[0])};
 },
 properties:()=>{scaleMeasureResult=null;openProperties()},
 close:()=>closeProperties()
};`;
assert(source.includes(marker),'Expected source bootstrap marker');
const html=source.replace(marker,hook+marker);
const server=http.createServer((req,res)=>{try{const file=decodeURIComponent((req.url||'/').split('?')[0]).slice(1)||'index.html';res.end(file==='index.html'?html:fs.readFileSync(file));}catch{res.statusCode=404;res.end('not found')}}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(resolve=>server.once('listening',resolve));const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:820},deviceScaleFactor:2,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#zsSplash').waitFor({state:'detached'});
  await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  const setup=await page.evaluate(()=>zoneAdDemo.start());
  assert(Math.abs(setup.metres-5)<.001,'Scale must show 5 metres');
  assert(setup.coverage.enabled&&setup.coverage.lensMode==='lens','Real camera setup must be active');
  await page.waitForTimeout(350);
  fs.mkdirSync('test-results',{recursive:true});
  await page.screenshot({path:'test-results/zone-sketch-real-cctv-editor.png',animations:'disabled'});
  await page.evaluate(()=>zoneAdDemo.properties());
  await page.locator('#propFovOptics summary').click();
  await page.locator('#propFovAngleMode').selectOption('lens');
  await page.waitForTimeout(250);
  await page.screenshot({path:'test-results/zone-sketch-real-cctv-properties.png',animations:'disabled'});
  await page.evaluate(()=>zoneAdDemo.close());
  await page.setViewportSize({width:430,height:932});
  await page.waitForTimeout(300);
  await page.screenshot({path:'test-results/zone-sketch-real-cctv-phone.png',animations:'disabled'});
  assert.deepEqual(errors,[],'Zone Sketch UI should have no browser errors');
  console.log('PASS authentic Zone Sketch camera and calibrated-scale demo screenshots',JSON.stringify(setup));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

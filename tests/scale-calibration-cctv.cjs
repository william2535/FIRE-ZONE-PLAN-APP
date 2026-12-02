const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const source=fs.readFileSync('index.html','utf8'),marker="document.querySelector('.app').inert=true;\\nensureUiState();".replace('\\n','\n');
const hook=`window.scaleProbe={
 read:()=>clone(),screen:screenPoint,cal:()=>planScaleCalibration(),distance:planDistanceMetres,angle:cctvHorizontalFov,coverage:id=>cctvCoverage(state.symbols.find(o=>o.id===id)),range:id=>cctvReachPixels(cctvCoverage(state.symbols.find(o=>o.id===id)),img.width,img.height),begin:beginScalePick,result:()=>scaleMeasureResult,
 start:async()=>{const p=fresh();p.site='Scale test';p.systemType='fire';p.image=blankImage();p.isBlank=true;await activateProject('scale-test',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false},
 addCamera:()=>{state.systemType='cctv';state.symbols.push({id:'cam1',type:'cctvFixed',scope:'survey',x:.35,y:.46,rotation:30,scale:1,coverage:{enabled:true,angle:75,reach:20,reachM:4,rounded:false,ptz:false,color:'#426be9',lensMode:'manual',sensorWidthMm:5.6,focalLengthMm:2.8}});changed();setSurveyMode(true)},
 select:id=>{setTool('select');selection=[{type:'symbols',id}];syncSelectionBar();draw()},properties:openProperties,
 exportCanvas:async()=>{const p=clone(),c=await renderModeFloorCanvas(p.floors.find(f=>f.id===p.activeFloor),900,'survey',1,p);const result={w:c.width,h:c.height};c.width=c.height=1;return result},
 rotate:async()=>{setSurveyMode(false);await changeCanvas(true)},
 addFloor:async()=>{syncFloor();const f={id:'test-floor-2',name:'First floor',data:{...fresh(),image:blankImage(),isBlank:true}};state.floors.push(f);await showFloor(f.id)},
 switchFloor:showFloor
};`;
assert(source.includes(marker),'Could not locate Zone Sketch test bootstrap');
const html=source.replace(marker,hook+marker);
const server=http.createServer((req,res)=>{try{const file=decodeURIComponent((req.url||'/').split('?')[0]).slice(1)||'index.html';res.end(file==='index.html'?html:fs.readFileSync(file))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{await new Promise(resolve=>server.once('listening',resolve));const browser=await(process.env.BROWSER==='webkit'?webkit:chromium).launch();try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);await page.evaluate(()=>scaleProbe.start());
 const read=()=>page.evaluate(()=>scaleProbe.read());const canvas=page.locator('#canvas');
 assert.equal(await page.evaluate(()=>scaleProbe.cal()),null,'Scale must be optional by default');
 await page.evaluate(()=>scaleProbe.begin('calibrate'));
 const tap=async(p)=>{const x=await page.evaluate(p=>scaleProbe.screen(p),p);await canvas.click({position:{x:x.x,y:x.y}})};
 await tap({x:.2,y:.45});await tap({x:.4,y:.45});
 assert.equal(await page.locator('#scaleModal').isVisible(),true,'Two taps must open a calibration entry');
 await page.locator('#scaleKnownDistance').fill('8');await page.locator('#scaleSave').click();
 let state=await read();assert.equal(state.scaleCalibration.metres,8);const floorId=state.activeFloor;
 assert(Math.abs((await page.evaluate(()=>scaleProbe.distance({x:.2,y:.45},{x:.3,y:.45})))-4)<.00001,'Known plan span should measure 4m');
 await page.evaluate(()=>scaleProbe.begin('measure'));await tap({x:.2,y:.45});await tap({x:.3,y:.45});
 const measurement=await page.evaluate(()=>scaleProbe.result());assert(Math.abs(measurement.metres-4)<.05,'Measuring should work in Fire mode');
 assert.equal(await page.evaluate(()=>scaleProbe.angle(5.6,2.8)),90,'Rectilinear 5.6mm / 2.8mm should produce 90°');
 await page.evaluate(()=>scaleProbe.addCamera());await page.evaluate(()=>scaleProbe.select('cam1'));await page.evaluate(()=>scaleProbe.properties());
 assert.equal(await page.locator('#propFovMetricWrap').isVisible(),true,'Calibrated CCTV must show metric reach');
 assert.equal(await page.locator('#propFovPercentWrap').isVisible(),false);
 assert.equal(Number(await page.locator('#propFovReachMetres').inputValue()),4);
 await page.locator('#propFovOptics summary').click();await page.locator('#propFovAngleMode').selectOption('lens');await page.locator('#propFovSensor').fill('5.6');await page.locator('#propFovFocal').fill('2.8');
 assert.equal(await page.locator('#propFovAngleValue').innerText(),'90°');
 await page.locator('#propFovReachMetres').fill('6');await page.locator('#propSave').click();
 state=await read();assert.equal(state.symbols.find(x=>x.id==='cam1').coverage.reachM,6);assert.equal(state.symbols.find(x=>x.id==='cam1').coverage.lensMode,'lens');
 assert(Math.abs((await page.evaluate(()=>scaleProbe.range('cam1')))-480)<.5,'6m reach should span 480 source pixels');
 const ex=await page.evaluate(()=>scaleProbe.exportCanvas());assert(ex.w>0&&ex.h>0,'CCTV export must render with scaled coverage');
 await page.evaluate(()=>scaleProbe.rotate());state=await read();
 assert.equal(state.scaleCalibration.metres,8,'Rotation must retain real-world reference');
 assert(Math.abs((await page.evaluate(()=>scaleProbe.cal())).pixelsPerMetre-80)<.01,'Physical length must survive 90-degree rotation');
 await page.evaluate(()=>scaleProbe.addFloor());state=await read();assert.equal(state.scaleCalibration,null,'New floors should not inherit calibration');
 await page.evaluate(id=>scaleProbe.switchFloor(id),floorId);state=await read();assert.equal(state.scaleCalibration.metres,8,'Returning to old floor must restore its calibration');
 assert.deepEqual(errors,[]);console.log('PASS optional per-floor scale, fire measurements, lens geometry, metre-based CCTV FOV, exports and rotation');
 }finally{await browser.close();server.close()}})().catch(error=>{console.error(error);server.close();process.exitCode=1});

const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8'),marker="document.querySelector('.app').inert=true;\\nensureUiState();".replace('\\n','\n');
const hook=`window.scaleProbe={
 read:()=>clone(),screen:screenPoint,cal:()=>planScaleCalibration(),distance:planDistanceMetres,begin:beginScalePick,result:()=>scaleMeasureResult,
 start:async()=>{const p=fresh();p.site='Scale test';p.systemType='fire';p.image=blankImage();p.isBlank=true;await activateProject('scale-test',p);document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false},
 rotate:async()=>{setSurveyMode(false);await changeCanvas(true)},
 addFloor:async()=>{syncFloor();const f={id:'test-floor-2',name:'First floor',data:{...fresh(),image:blankImage(),isBlank:true}};state.floors.push(f);await showFloor(f.id)},
 switchFloor:showFloor,save:saveNow
};`;
assert(source.includes(marker),'Could not locate Zone Sketch test bootstrap');
const html=source.replace(marker,hook+marker);
const server=http.createServer((req,res)=>{try{const file=decodeURIComponent((req.url||'/').split('?')[0]).slice(1)||'index.html';res.end(file==='index.html'?html:fs.readFileSync(file))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{await new Promise(resolve=>server.once('listening',resolve));const browser=await(process.env.BROWSER==='webkit'?webkit:chromium).launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);await page.evaluate(()=>scaleProbe.start());
 page.setDefaultTimeout(10000);const read=()=>page.evaluate(()=>scaleProbe.read());const canvas=page.locator('#canvas');
 assert.equal(await page.evaluate(()=>scaleProbe.cal()),null,'Scale must be optional by default');
 const enter=(id,value)=>page.locator(id).evaluate((field,text)=>{field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}))},value);
 const calibrate=async()=>{await page.locator('#canvasOptionsBtn').tap();await page.locator('#scaleCalibrate').tap()};
 await calibrate();
 const tap=async(p)=>{const x=await page.evaluate(p=>scaleProbe.screen(p),p);await canvas.tap({position:{x:x.x,y:x.y}})};
 await tap({x:.2,y:.45});await tap({x:.4,y:.45});
 await page.locator('#scaleModal').waitFor({state:'visible'});
 await enter('#scaleKnownDistance','8');await page.locator('#scaleSave').click();
 let state=await read();assert.equal(state.scaleCalibration.metres,8);const floorId=state.activeFloor;
 assert(Math.abs((await page.evaluate(()=>scaleProbe.distance({x:.2,y:.45},{x:.3,y:.45})))-4)<.05,'Known plan span should measure 4m');
 await page.evaluate(()=>scaleProbe.begin('measure'));await tap({x:.2,y:.45});await tap({x:.3,y:.45});
 const measurement=await page.evaluate(()=>scaleProbe.result());assert(Math.abs(measurement.metres-4)<.05,'Measuring should work in Fire mode');
 const input=page.locator('#scaleKnownDistance');
 const newReference=async()=>{await calibrate();await tap({x:.2,y:.4});await tap({x:.5,y:.4});await input.waitFor({state:'visible'});assert.equal(await input.inputValue(),'','A different reference must not reuse the old length')};
 const original=state.scaleCalibration;
 await newReference();
 await page.locator('#scaleSave').tap();
 assert.equal(await page.locator('#scaleModal').isVisible(),true,'A blank distance must not save');
 await enter('#scaleKnownDistance','12');
 await page.locator('#scaleCancel').tap();
 assert.deepEqual((await read()).scaleCalibration,original,'Cancel must retain the original calibration');
 await newReference();
 await enter('#scaleKnownDistance','12');await page.locator('#scaleSave').tap();
 assert.equal((await read()).scaleCalibration.metres,12,'Save must use the new distance');
 await page.locator('#canvasOptionsBtn').tap();await page.locator('#scaleMeasure').tap();
 await tap({x:.2,y:.6});await tap({x:.35,y:.6});
 assert(Math.abs((await page.evaluate(()=>scaleProbe.result())).metres-6)<.05,'An independent span should read 6 m');
 await page.evaluate(()=>scaleProbe.rotate());state=await read();
 assert.equal(state.scaleCalibration.metres,12,'Rotation must retain real-world reference');
 assert(Math.abs((await page.evaluate(()=>scaleProbe.cal())).pixelsPerMetre-80)<.01,'Physical length must survive 90-degree rotation');
 await page.evaluate(()=>scaleProbe.addFloor());state=await read();assert.equal(state.scaleCalibration,null,'New floors should not inherit calibration');
 await page.evaluate(id=>scaleProbe.switchFloor(id),floorId);state=await read();assert.equal(state.scaleCalibration.metres,12,'Returning to old floor must restore its calibration');
 await page.evaluate(()=>scaleProbe.save());await page.reload();
 await page.locator('#zsSplash').waitFor({state:'detached'});
 await page.getByRole('button',{name:'Open',exact:true}).click();
 assert.equal((await read()).scaleCalibration.metres,12,'Reload must preserve the new calibration');
 assert.deepEqual(errors,[]);console.log('PASS touch calibration, blank guard, cancel, second measurement, floor changes and reload');
 }finally{await browser.close();server.close()}})().catch(error=>{console.error(error);server.close();process.exitCode=1});

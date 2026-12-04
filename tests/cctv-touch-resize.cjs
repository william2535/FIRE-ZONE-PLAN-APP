const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.cctvResizeProbe={
 async start(){
  const p=fresh();p.site='Camera touch';p.systemType='cctv';
  p.image=blankImage(1000,600);p.isBlank=true;
  p.symbols=[
   {id:'cam',type:'cctvFixed',scope:'survey',x:.2,y:.43,rotation:0,coverage:{enabled:true,angle:60,reach:12,rounded:false}},
   {id:'post',type:'cctvPost',scope:'survey',x:.12,y:.2},
   {id:'poe',type:'cctvPoe',scope:'survey',x:.13,y:.75}
  ];
  await activateProject('camera-resize',p);
  document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(true);this.reset(false);
 },
 reset(metric){
  state.scaleCalibration=metric?{a:{x:.1,y:.1},b:{x:.6,y:.1},metres:20}:null;
  const o=state.symbols[0];o.rotation=0;o.coverage={enabled:true,angle:60,reach:12,reachM:metric?2.88:null,rounded:false};
  setTool('select');selection=[{type:'symbols',id:'cam'}];syncSelectionBar();draw();
 },
 points(){
  const h=cctvCoverageHandles(),r=canvas.getBoundingClientRect(),absolute=p=>({x:r.left+p.x,y:r.top+p.y});
  return {radius:h.radius,center:absolute(h.center),handles:h.handles.map(p=>({grip:absolute(p),point:absolute(p.truePoint)}))};
 },
 read:()=>state.symbols[0].coverage,
 deviceList:()=>({types:allowedSymbolTypes('survey').has('cctvPost')&&allowedSymbolTypes('survey').has('cctvPoe'),
  network:connectionCandidates().map(x=>x.id),schedule:systemDevices('cctv').map(x=>x.id),
  post:SYMBOL_NAMES_FOR_TEST(),poe:SYSTEM_DEVICE_LIBRARIES.cctv.groups.Network[0][0]}),
};
function SYMBOL_NAMES_FOR_TEST(){return SYSTEM_SYMBOLS.cctvPost?.shape;}
`;
const server=http.createServer((req,res)=>{try{const path=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(path==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(path))}catch{res.statusCode=404;res.end()}}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('#zsSplash').waitFor({state:'detached'});await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  await page.evaluate(()=>cctvResizeProbe.start());
  const cdp=await page.context().newCDPSession(page);
  const measure=()=>page.evaluate(()=>cctvResizeProbe.points());
  const raw=()=>page.evaluate(()=>cctvResizeProbe.read());
  const drag=async(p,x,y)=>{
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});
   for(let i=1;i<=12;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+x*i/12,y:p.y+y*i/12}]});
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  for(const metric of [false,true]){
   await page.evaluate(v=>cctvResizeProbe.reset(v),metric);
   const before=await measure(),left=before.handles[1],right=before.handles[2];
   await drag(left.grip,5*(left.point.x-before.center.x),5*(left.point.y-before.center.y));
   const after=await measure(),d=await raw();
   assert(after.radius>before.radius*5.8,'Corner expands well beyond the original range');
   assert(Math.hypot(after.handles[2].point.x-right.point.x,after.handles[2].point.y-right.point.y)<.35,'Other corner stays in place');
   assert.equal(d.angle,60,'Optical angle is unchanged');
   assert(d.reach>65,'Uncalibrated plan reference can pass old 50% cap');
   if(metric)assert(d.reachM>16,'Calibrated extension is saved in metres');
  }
  for(const metric of [false,true]){
   await page.evaluate(v=>cctvResizeProbe.reset(v),metric);
   const start=await measure(),wide=start.handles[1],fixed=start.handles[2];
   const expect={x:start.center.x+15,y:start.center.y-98};
   await drag(wide.grip,expect.x-wide.point.x,expect.y-wide.point.y);
   const moved=await measure(),d=await raw();
   assert(Math.abs(d.corners[0].angle)>75,'Blue grip breaks past the old 30-degree half-angle');
   assert(Math.hypot(moved.handles[1].point.x-expect.x,moved.handles[1].point.y-expect.y)<.6,'Dragged endpoint follows touch');
   assert(Math.hypot(moved.handles[2].point.x-fixed.point.x,moved.handles[2].point.y-fixed.point.y)<.35,'Other endpoint does not wander on width drag');
   assert.equal(d.angle,60);
   const cross={x:start.center.x+45,y:start.center.y+52};
   await drag(moved.handles[1].grip,cross.x-moved.handles[1].point.x,cross.y-moved.handles[1].point.y);
   const crossed=await measure();
   assert((await raw()).corners[0].angle>40,'Either grip can cross the aim line');
   assert(Math.hypot(crossed.handles[1].point.x-cross.x,crossed.handles[1].point.y-cross.y)<.6);
   assert(Math.hypot(crossed.handles[2].point.x-fixed.point.x,crossed.handles[2].point.y-fixed.point.y)<.35);
  }
  await page.evaluate(()=>cctvResizeProbe.reset(false));
  const mid=await measure();await drag(mid.handles[0].grip,mid.radius*5,0);
  assert((await raw()).reach>65,'Centre grip can scale the whole uncalibrated field');
  const items=await page.evaluate(()=>cctvResizeProbe.deviceList());
  assert(items.types&&items.schedule.includes('post')&&!items.network.includes('post')&&items.network.includes('poe')&&items.post==='post'&&items.poe==='cctvPoe');
  assert.deepEqual(errors,[]);
  console.log('PASS phone CCTV: touch enlarges centre and individual corners, opposite corner fixed, metres, catalogue and passive post');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

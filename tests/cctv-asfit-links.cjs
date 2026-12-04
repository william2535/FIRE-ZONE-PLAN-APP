const {chromium}=require('playwright');
const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const file=process.env.ZONE_ENTRY||'index.html';
const source=fs.readFileSync(file,'utf8');
const h=`window.fitProbe={
 ready:()=>projectsReady,
 setup:async()=>{
  const p=fresh();p.site='CCTV testing';p.systemType='cctv';p.image=blankImage(1200,800);p.isBlank=true;
  p.symbols=[
   {id:'relay',reference:'PoE relay',type:'cctvPoe',x:.18,y:.20,scope:'plan'},
   {id:'camera',reference:'Camera 1',type:'cctvFixed',x:.82,y:.80,scope:'survey'},
   {id:'switch',reference:'CCTV switch',type:'cctvSwitch',x:.18,y:.80,scope:'survey'},
   {id:'nvr',reference:'NVR',type:'cctvNvr',x:.82,y:.20,scope:'survey'}
  ];
  p.connections=[
   {id:'first',systemType:'cctv',sourceId:'relay',targetId:'camera',connectionType:'PoE',route:[],metadata:{}},
   {id:'second',systemType:'cctv',sourceId:'switch',targetId:'nvr',connectionType:'Network / data',route:[],metadata:{}},
   {id:'missing',systemType:'cctv',sourceId:'relay',targetId:'some-other-floor',connectionType:'PoE',route:[],metadata:{}}
  ];
  await activateProject('cctv-asfit-test',p);
  document.querySelector('#projectsHome').hidden=true;
  document.querySelector('.app').inert=false;
  changed();openCircuitBuilder();
 },
 point(id){const el=$('cbCanvas');return cbNodePx(id,el.clientWidth,el.clientHeight)},
 state:clone,
 bridges:()=>cbCircuit.bridges,
 trace:id=>cbCctvPath(state.connections.find(o=>o.id===id)),
 entries:()=>recordEntries().filter(e=>e.kind==='circuits'||e.kind==='connections').map(e=>e.kind),
 break:id=>{state.symbols.find(o=>o.id===id).x-=.1;changed();cbRenderLanding()},
 preview:()=>({f:cbSecurityFocusedRun,hits:cbPreviewHits,segments:cbAsFitSegments(state,cbSecurityFocusedRun)})
};`;
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));const html=source.replace(marker,h+marker);
const server=http.createServer((req,res)=>{
 const path=(req.url||'/').split('?')[0].slice(1)||'index.html';
 try{const ext=path.split('.').pop();res.setHeader('Content-Type',({js:'text/javascript',html:'text/html',webp:'image/webp',png:'image/png',svg:'image/svg+xml'})[ext]||'application/octet-stream');res.end(path==='index.html'?html:fs.readFileSync(path))}catch(e){res.statusCode=404;res.end()}
}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(ok=>server.once('listening',ok));
 const b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const p=await b.newPage({viewport:{width:1180,height:900},reducedMotion:'reduce'}),logs=[];
  p.on('pageerror',e=>{logs.push(e.message);console.error(e.stack)});
  p.on('dialog',d=>d.accept());
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  await p.waitForFunction(()=>window.fitProbe?.ready());
  await p.evaluate(()=>fitProbe.setup());
  const rows=p.locator('#cbConventionalZones'), board=p.locator('#cbCanvas');
  assert.match(await rows.locator('[data-cctv-link=first]').innerText(),/PoE relay.*Camera 1[\s\S]*Not traced/);
  assert.equal(await rows.locator('[data-cctv-link=missing]').isDisabled(),true);
  assert.equal(await p.locator('#cbAddressableStart').isVisible(),false);
  const trace=async(link,start,end)=>{
   await rows.locator('[data-cctv-link='+link+']').click();
   await board.waitFor({state:'visible'});
   assert.equal(await p.locator('#cbBridgeToggle').isVisible(),false);
   const rect=await board.boundingBox(), [a,c]=await p.evaluate(([x,y])=>[fitProbe.point(x),fitProbe.point(y)],[start,end]);
   const move=(x,y,steps=1)=>p.mouse.move(rect.x+x,rect.y+y,{steps});
   await move(a.x,a.y);await p.mouse.down();
   if(link==='first'){
    const middle=a.x+(c.x-a.x)*.4;
    await move(middle,a.y,15);await move(middle,c.y,25);
   }else{
    const left=a.x+(c.x-a.x)*.2,right=a.x+(c.x-a.x)*.75,y=(a.y+c.y)/2;
    await move(left,a.y,10);await move(left,y,13);await move(right,y,20);await move(right,c.y,13);
   }
   await move(c.x,c.y,20);await p.mouse.up();
   const path=await p.evaluate(id=>fitProbe.trace(id),link);
   assert(path?.length>2,JSON.stringify(await p.evaluate(()=>fitProbe.state().circuits)));
   const saved=p.locator('#cbCelebrate');
   if(await saved.isVisible())await p.locator('#cbCelebrateKeep').click();
   else await p.locator('#cbGameHome').click();
  };
  await trace('first','relay','camera');await trace('second','switch','nvr');
  assert((await p.evaluate(()=>fitProbe.state())).circuits[1].bridges.length>0,'second cable records a non-joining crossing');
  assert.deepEqual(await p.evaluate(()=>fitProbe.entries()),['connections','connections','connections']);
  assert.deepEqual((await p.evaluate(()=>fitProbe.state())).connections.map(l=>l.route),[[],[],[]]);
  await p.locator('#cbFinishAsFitMain').click();
  await p.locator('#cbAsFit').waitFor({state:'visible'});
  const run=await p.locator('#cbSecurityFocus option').nth(1).getAttribute('value');
  await p.locator('#cbSecurityFocus').selectOption(run);
  const focused=await p.evaluate(()=>fitProbe.preview());
  assert(focused.hits.length>=4);
  assert(focused.segments.some(s=>s.focused&&s.alpha===1));
  assert(focused.segments.some(s=>!s.focused&&s.alpha<1));
  await p.locator('#cbAsFitBack').click();
  await p.evaluate(()=>fitProbe.break('camera'));
  assert.match(await rows.locator('[data-cctv-link=first]').innerText(),/Endpoints changed/);
  assert.equal(await p.evaluate(()=>fitProbe.trace('first')),null);
  assert.deepEqual(logs,[]);
  console.log('PASS CCTV As-Fit mixed scope endpoints, independent traces, focus, missing connection, and stale endpoint guard');
 }finally{await b.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

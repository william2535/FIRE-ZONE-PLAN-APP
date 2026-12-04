const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openHeader}=require('./header-navigation.cjs');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.overlayProbe={
 async start(type,walls,hasDoor,trim=false,other=null,guides={smoke:true}){
  const p=fresh();p.site='Coverage preview test';p.systemType=type;
  p.image=blankImage(1000,800);p.isBlank=true;
  p.scaleCalibration={a:{x:.1,y:.1},b:{x:.6,y:.1},metres:20};
  p.walls=walls;
  p.doors=hasDoor?[{id:'door',a:{x:.5,y:.4},b:{x:.5,y:.6}}]:[];
  p.coverageSettings={radiusGuides:guides};
  p.symbols=type==='fire'?[{id:'d',scope:'survey',type:'smoke',x:.4,y:.5}]:
  [{id:'c',scope:'survey',type:'cctvFixed',x:.4,y:.5,rotation:0,coverage:{enabled:true,angle:95,reachM:8,rounded:!trim,...(trim?{corners:[{angle:-47.5,fraction:.5},{angle:47.5,fraction:1}]}:{})}}];
  if(other)p.symbols.push({id:'d2',scope:'survey',type:other,x:.58,y:.5});
  await activateProject('overlay-'+type,p);
  document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(true);draw();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 },
 pixel(q){const p=screenPoint(q),m=ctx.getTransform();return Array.from(ctx.getImageData(Math.round(p.x*m.a),Math.round(p.y*m.d),1,1).data)},
 async exportPixel(q){
  const p=clone(),floor=p.floors.find(f=>f.id===p.activeFloor);
  const output=await renderModeFloorCanvas(floor,1000,'survey',1,p);
  const x=Math.round(50+1000*q.x),y=Math.round(85+800*q.y);
  return Array.from(output.getContext('2d').getImageData(x,y,1,1).data);
 }
};`;
const server=http.createServer((req,res)=>{
 try{const file=(req.url||'/').split('?')[0].slice(1)||'index.html';res.end(file==='index.html'?source.replace(marker,hook+marker):fs.readFileSync(file))}
 catch{res.statusCode=404;res.end()}
}).listen(0,'127.0.0.1');
(async()=>{
 await new Promise(resolve=>server.once('listening',resolve));
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,deviceScaleFactor:2,reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#zsSplash').waitFor({state:'detached'});
  await page.waitForFunction(()=>!document.querySelector('#homeNew').disabled);
  let wallId=0;const wall=(a,b)=>({kind:'wall',id:'wall-'+(++wallId),points:[a,b]});
  const solid=wall({x:.5,y:.25},{x:.5,y:.75}),
    opening=[wall({x:.5,y:.25},{x:.5,y:.4}),wall({x:.5,y:.6},{x:.5,y:.75})];
  const samples=[{x:.473,y:.493},{x:.542,y:.493},{x:.542,y:.337},{x:.295,y:.504}];
  const read=async(type,walls,door=false,trim=false)=>{
   await page.evaluate(args=>overlayProbe.start(...args),[type,walls,door,trim]);
   return page.evaluate(points=>points.map(overlayProbe.pixel),samples)
  };
  const blue=p=>p[2]-p[0]>12;
  const green=p=>p[1]-p[0]>13&&p[1]-p[2]>7;
  for(const type of ['fire','cctv']){
   const covered=type==='fire'?green:blue;
   let result=await read(type,[]);
   assert(covered(result[0])&&covered(result[1]),JSON.stringify(result));
   result=await read(type,[solid]);
   assert(covered(result[0])&&!covered(result[1]),type+' must clip behind a solid wall: '+JSON.stringify(result));
   result=await read(type,[{...solid,points:solid.points.slice().reverse()}]);
   assert(covered(result[0])&&!covered(result[1]),type+' must not depend on wall direction');
   result=await read(type,[{...solid,kind:'pen'}]);
   assert(covered(result[1]),type+' should not treat freehand ink as a wall');
   result=await read(type,opening,true);
   assert.equal(covered(result[1]),type==='cctv',type+' door handling');
  }
  const diagonal=wall({x:.51,y:.26},{x:.45,y:.72});
  const rotated=await read('cctv',[diagonal],false,true);
  assert(!blue(rotated[1]),'A diagonal wall clips a corner-trimmed camera view');
  await read('cctv',[solid]);
  const output=await page.evaluate(async points=>Promise.all(points.slice(0,2).map(overlayProbe.exportPixel)),samples);
  assert(blue(output[0])&&!blue(output[1]),'CCTV survey exports must match wall clipping: '+JSON.stringify(output));
  const overlapPoints=[.388,.393,.397,.401,.407,.448,.452,.458,.48,.5,.66].map(x=>({x,y:.449}));
  const fire=async(walls,other,guides)=>{
   await page.evaluate(args=>overlayProbe.start(...args),['fire',walls,false,false,other,guides]);
   return page.evaluate(points=>points.map(overlayProbe.pixel),overlapPoints)
  };
  for(const walls of [[],[wall({x:.8,y:.2},{x:.8,y:.8})]]){
   const single=await fire(walls,null,{smoke:true});
   assert(single.slice(0,-1).every(green)&&!green(single.at(-1)));
   for(const other of ['smoke','heat']){
    const both=await fire(walls,other,{smoke:true,heat:other==='heat'});
    assert.deepEqual(both.slice(0,-1),single.slice(0,-1),'No seams or darker overlaps anywhere in the previously covered area');
    assert(green(both.at(-1)),'The second detector adds green coverage outside the first');
   }
   const off=await fire(walls,'heat',{smoke:false,heat:false});
   assert(off.every(p=>!green(p)),'Turning the guides off removes the fill');
  }
  const modeSample={x:.473,y:.493};
  const sample=()=>page.evaluate(q=>overlayProbe.pixel(q),modeSample);
  await read('fire',[solid]);
  const brighter=await sample();
  assert(brighter[1]-brighter[0]>=33,'Zone Sketch should use a brighter, more saturated green');
  await openHeader(page);await page.locator('#surveyModeBtn').tap();
  await page.waitForFunction(()=>!document.querySelector('.app').classList.contains('surveyMode'));
  await page.locator('#canvasOptionsBtn').tap();
  assert(!(await page.locator('#zsRadiusOpen').isVisible()),'The quick guide control is hidden in Zone Plan');
  assert(!green(await sample()),'Zone Plan never shows detector coverage');
  await openHeader(page);await page.locator('#surveyModeBtn').tap();
  await page.waitForFunction(()=>document.querySelector('.app').classList.contains('surveyMode'));
  await page.waitForFunction(q=>{const px=overlayProbe.pixel(q);return px[1]-px[0]>=33;},modeSample);
  await page.locator('#canvasOptionsBtn').tap();
  assert(await page.locator('#zsRadiusOpen').isVisible(),'The quick guide control returns in Site Survey');
  assert.deepEqual(errors,[]);
  console.log('PASS high-DPI phone preview: even green smoke and heat union, independent toggles, wall clipping and unchanged CCTV export');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});

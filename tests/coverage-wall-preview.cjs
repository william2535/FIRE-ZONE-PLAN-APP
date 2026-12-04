const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.ZONE_ENTRY||'index.html','utf8');
const marker="document.querySelector('.app').inert=true;\nensureUiState();";
assert(source.includes(marker));
const hook=`window.overlayProbe={
 async start(type,walls,hasDoor,trim=false){
  const p=fresh();p.site='Coverage preview test';p.systemType=type;
  p.image=blankImage(1000,800);p.isBlank=true;
  p.scaleCalibration={a:{x:.1,y:.1},b:{x:.6,y:.1},metres:20};
  p.walls=walls;
  p.doors=hasDoor?[{id:'door',a:{x:.5,y:.4},b:{x:.5,y:.6}}]:[];
  p.coverageSettings={radiusGuides:{smoke:true}};
  p.symbols=type==='fire'?[{id:'d',scope:'survey',type:'smoke',x:.4,y:.5}]:
  [{id:'c',scope:'survey',type:'cctvFixed',x:.4,y:.5,rotation:0,coverage:{enabled:true,angle:95,reachM:8,rounded:!trim,...(trim?{corners:[{angle:-47.5,fraction:.5},{angle:47.5,fraction:1}]}:{})}}];
  await activateProject('overlay-'+type,p);
  document.querySelector('#projectsHome').hidden=true;document.querySelector('.app').inert=false;
  setSurveyMode(true);draw();
 },
 pixel(q){const p=screenPoint(q);return Array.from(ctx.getImageData(Math.round(p.x),Math.round(p.y),1,1).data)},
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
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,reducedMotion:'reduce'}),errors=[];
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
  for(const type of ['fire','cctv']){
   let result=await read(type,[]);
   assert(blue(result[0])&&blue(result[1]),JSON.stringify(result));
   result=await read(type,[solid]);
   assert(blue(result[0])&&!blue(result[1]),type+' must clip behind a solid wall: '+JSON.stringify(result));
   result=await read(type,[{...solid,points:solid.points.slice().reverse()}]);
   assert(blue(result[0])&&!blue(result[1]),type+' must not depend on wall direction');
   result=await read(type,[{...solid,kind:'pen'}]);
   assert(blue(result[1]),type+' should not treat freehand ink as a wall');
   result=await read(type,opening,true);
   assert.equal(blue(result[1]),type==='cctv',type+' door handling');
  }
  const diagonal=wall({x:.51,y:.26},{x:.45,y:.72});
  const rotated=await read('cctv',[diagonal],false,true);
  assert(!blue(rotated[1]),'A diagonal wall clips a corner-trimmed camera view');
  await read('cctv',[solid]);
  const output=await page.evaluate(async points=>Promise.all(points.slice(0,2).map(overlayProbe.exportPixel)),samples);
  assert(blue(output[0])&&!blue(output[1]),'CCTV survey exports must match wall clipping: '+JSON.stringify(output));
  assert.deepEqual(errors,[]);
  console.log('PASS phone canvas wall clipping, both wall directions, fire doorway boundary, CCTV opening, ink and trimmed camera');
 }finally{await browser.close();server.close()}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});

const test=require('node:test');
const assert=require('node:assert/strict');
const {checkCctv,checkCctvTarget,checkFire,estimateImageDetail,checkCctvFraming,layoutFireDetectors}=require('../app/src/main/assets/coverage-check-core.js');

const square={width:1000,height:1000,metresPerPixel:.01};
const wide={width:1000,height:500,metresPerPixel:.01};
const camera=(extras={})=>({id:'C1',x:.25,y:.5,rotation:0,coverage:{enabled:true,angle:90,reachM:5,rounded:true},...extras});
const spot=(x,y)=>({id:'S',label:'Loading bay',x,y});
const wall=(x,a,b)=>({kind:'wall',points:[{x,y:a},{x,y:b}]});
const cctv=(extras={})=>checkCctv({floor:square,areas:[spot(.5,.5)],cameras:[camera()],...extras})[0];

test('CCTV tests metric distance and clock-wise rotation with non-square source image',()=>{
  assert.equal(cctv({areas:[spot(.75,.5)],floor:wide}).status,'geometry-only');
  assert.equal(cctv({areas:[spot(.751,.5)]}).status,'potential-gap');
  assert.equal(cctv({areas:[spot(.25,.98)],floor:wide,cameras:[camera({rotation:90})]}).status,'geometry-only');
  assert.equal(cctv({areas:[spot(.25,.98)],floor:wide,cameras:[camera({rotation:-90})]}).status,'potential-gap');
  assert.equal(cctv({areas:[spot(.5,.89)],floor:wide}).status,'geometry-only');
  assert.equal(cctv({areas:[spot(.5,.89)],floor:square}).status,'potential-gap');
});
test('CCTV distinguishes triangle drawn range from rounded range and does not treat PTZ sweep as coverage',()=>{
  const setting=camera().coverage;
  assert.equal(cctv({areas:[spot(.7,.5)]}).status,'geometry-only');
  assert.equal(cctv({areas:[spot(.7,.5)],cameras:[camera({coverage:{...setting,rounded:false}})]}).status,'potential-gap');
  assert.equal(cctv({areas:[spot(.1,.5)],cameras:[camera({type:'cctvPtz',coverage:{...setting,ptz:true}})]}).status,'potential-gap');
});
test('CCTV traced walls block direct line of sight, but a mounting wall and ink do not',()=>{
  assert.equal(cctv({walls:[wall(.4,.2,.8)]}).status,'potential-gap');
  assert.equal(cctv({walls:[wall(.4,.2,.49),wall(.4,.51,.8)]}).status,'geometry-only');
  assert.equal(cctv({walls:[wall(.25,.2,.8)]}).status,'geometry-only');
  assert.equal(cctv({walls:[{...wall(.4,.2,.8),kind:'pen'}]}).status,'geometry-only');
  assert.equal(cctv({walls:[{kind:'wall',points:[{x:.4,y:.5},{x:.55,y:.5}]}]}).status,'potential-gap');
});
test('CCTV does not assume scale, active cameras or measured reach',()=>{
  assert.equal(cctv({floor:{width:1000,height:1000}}).status,'not-assessed');
  assert.equal(cctv({cameras:[]}).status,'not-assessed');
  assert.equal(cctv({cameras:[camera({coverage:{enabled:true,angle:90,reach:40}})]}).status,'needs-review');
  assert.equal(cctv({cameras:[camera(),camera({rotation:undefined})]}).status,'needs-review');
  assert.equal(cctv({walls:[{kind:'wall',points:[{x:-5,y:0},{x:1,y:1}]}]}).status,'needs-review');
});
test('CCTV area result returns a navigable uncovered plan point and counts',()=>{
  const a={id:'A',label:'Landing',x:.35,y:.1,width:.45,height:.55};
  const row=cctv({areas:[a]});
  assert.equal(row.status,'potential-gap');
  assert(row.coveredCount>0&&row.coveredCount<row.sampleCount);
  assert.equal(row.id,'A');
  assert.equal(row.markers[0],row.point);
  assert(row.point.y>=a.y&&row.point.y<=a.y+a.height);
});
const area={id:'R',label:'Workshop',x:.1,y:.1,width:.8,height:.8,required:true,flat:true,unobstructed:true,ceilingHeightM:3,detectorType:'smoke'};
const profile={edition:'Engineer-verified test rule',smoke:{maxDistanceM:6,maxHeightM:8},heat:{maxDistanceM:4,maxHeightM:6}};
const smoke={id:'D1',x:.5,y:.5,type:'smoke'};
const fire=(extras={})=>checkFire({floor:square,areas:[area],detectors:[smoke],profile,...extras})[0];
test('fire needs explicit flat-room, height, scale and rule evidence',()=>{
  assert.equal(fire({areas:[{...area,required:false}]}).status,'not-assessed');
  assert.equal(fire({areas:[{...area,flat:false}]}).status,'needs-review');
  assert.equal(fire({areas:[{...area,unobstructed:false}]}).status,'needs-review');
  assert.equal(fire({areas:[{...area,ceilingHeightM:8.1}]}).status,'needs-review');
  assert.equal(fire({areas:[{...area,ceilingHeightM:null}]}).status,'needs-review');
  assert.equal(fire({areas:[{...area,detectorType:'beam'}]}).status,'needs-review');
  assert.equal(fire({profile:null}).status,'needs-review');
  assert.equal(fire({floor:null}).status,'not-assessed');
});
test('fire can provide supported geometry, never a compliance pass',()=>{
  const row=fire();
  assert.equal(row.status,'geometry-only');
  assert.equal(row.edition,profile.edition);
  assert.match(row.reason,/engineer review/);
  assert.equal(fire({areas:[{...area,detectorType:'heat'}],detectors:[{...smoke,type:'heat'}]}).status,'potential-gap');
});
test('fire flags the gap on the correct room; rejects different room, detector kind and boundary positions',()=>{
  const left={...area,x:.1,width:.3};
  assert.equal(fire({areas:[left]}).status,'potential-gap');
  assert.equal(fire({areas:[left],detectors:[{...smoke,x:.1}]}).status,'needs-review');
  assert.equal(fire({detectors:[{...smoke,type:'heat'}]}).status,'potential-gap');
  assert.equal(fire({detectors:[{...smoke,x:.2}]}).status,'potential-gap');
  const row=fire({detectors:[{...smoke,x:.2}]});
  assert(row.markers.length>0);
  assert(row.point.x>=area.x&&row.point.x<=area.x+area.width);
});
test('fire does not infer geometry from exact-radius/borderline sample results',()=>{
  const exact={...profile,smoke:{...profile.smoke,maxDistanceM:Math.hypot(4,4)}};
  assert.equal(fire({profile:exact}).status,'needs-review');
});


test('CCTV image detail estimates horizontal scene width and pixel density without a quality claim',()=>{
 const params={horizontalPixels:1920,angle:90,distanceM:10};
 const a=estimateImageDetail(params);
 assert(Math.abs(a.sceneWidthM-20)<1e-9);
 assert(Math.abs(a.pixelsPerMetre-96)<1e-9);
 const b=estimateImageDetail({...params,horizontalPixels:3840,distanceM:20});
 assert(Math.abs(b.sceneWidthM-40)<1e-9);
 assert(Math.abs(b.pixelsPerMetre-a.pixelsPerMetre)<1e-9);
 assert(estimateImageDetail({...params,angle:60}).pixelsPerMetre>a.pixelsPerMetre);
 for(const changed of [{angle:180},{angle:0},{distanceM:0},{distanceM:Infinity},{horizontalPixels:1920.5},{horizontalPixels:Infinity}])assert.equal(estimateImageDetail({...params,...changed}),null);
});


test('CCTV target checks tell drawn range, traced walls, direction and unconfigured cameras apart',()=>{
 const specs=camera().coverage;
 const check=checkCctvTarget({target:spot(.5,.5),floor:square,walls:[wall(.4,.4,.55)],cameras:[
  camera({id:'wall'}),
  camera({id:'view',x:.6,rotation:180}),
  camera({id:'short',coverage:{...specs,reachM:1}}),
  camera({id:'wrong-way',rotation:180}),
  camera({id:'no-range',coverage:{...specs,reachM:null}}),
  camera({id:'off',coverage:{...specs,enabled:false}}),
  camera({id:'at-target',x:.5})
 ]});
 assert.equal(check.issue,'');
 assert.deepEqual(check.cameras.map(c=>[c.id,c.status]),[['wall','wall-blocked'],['view','in-view'],['short','out-of-range'],['wrong-way','out-of-angle'],['no-range','needs-setup'],['off','off'],['at-target','at-camera']]);
 assert(Math.abs(check.cameras[1].depthM-1)<1e-9);
 assert.equal(checkCctvTarget({target:spot(1.2,.5),floor:square,cameras:[camera()]}).cameras.length,0);
 assert.equal(checkCctvTarget({target:spot(.5,.5),cameras:[camera()]}).cameras.length,0);
 const all=checkCctvTarget({target:spot(.5,.5),floor:square,walls:[{kind:'wall',points:[]}],cameras:[camera()]});
 assert.match(all.issue,/walls could not be checked/);
});

test('CCTV mount check uses camera forward depth and keeps vertical framing independent',()=>{
  const r=checkCctvTarget({floor:square,target:spot(.9,.6),cameras:[camera({
    x:.1,coverage:{enabled:true,angle:90,reachM:10}
  })]}).cameras[0];
  assert.equal(r.status,'in-view');
  assert.equal(r.depthM,8);
  assert(r.distanceM>r.depthM);
  const setup={depthM:r.depthM,mountHeightM:4,targetHeightM:1.6,verticalFovDeg:20};
  const level=checkCctvFraming({...setup,tiltDownDeg:0});
  assert(Math.abs(level.aimDownDeg-16.699244)<.00001);
  assert.equal(level.status,'below');
  assert.equal(checkCctvFraming({...setup,tiltDownDeg:20}).status,'within');
  assert.equal(checkCctvFraming({...setup,tiltDownDeg:50}).status,'above');
  assert.equal(checkCctvFraming({...setup,tiltDownDeg:-90}).status,'behind lens');
  assert.equal(checkCctvFraming({...setup,tiltDownDeg:NaN}).status,'aim-only');
  assert.equal(checkCctvFraming({...setup,verticalFovDeg:180,tiltDownDeg:20}).status,'aim-only');
  assert.equal(checkCctvFraming({...setup,targetHeightM:NaN}),null);
  assert.equal(checkCctvFraming({...setup,depthM:0}),null);
  assert.equal(checkCctvFraming({...setup,depthM:-1}),null);
  assert.equal(checkCctvFraming({...setup,targetHeightM:0}).status,'aim-only');
  const boundary=checkCctvFraming({...setup,tiltDownDeg:level.aimDownDeg+10});
  assert.equal(boundary.status,'within');
  const upper=checkCctvFraming({...setup,targetHeightM:6,tiltDownDeg:-14});
  assert(upper.aimDownDeg<0);assert.equal(upper.status,'within');
});

test('CCTV planning outline clips a trimmed corner without moving the other corner or changing optics',()=>{
 const geom={enabled:true,angle:90,reachM:6,rounded:false};
 const c=camera({x:.15,coverage:geom});
 const target=(x,y)=>checkCctvTarget({floor:square,target:spot(x,y),cameras:[c]}).cameras[0];
 const near=spot(.24,.44),trimmedSide=spot(.44,.30),keptSide=spot(.44,.70);
 assert.equal(target(trimmedSide.x,trimmedSide.y).status,'in-view');
 assert.equal(target(keptSide.x,keptSide.y).status,'in-view');
 geom.corners=[{angle:-45,fraction:.35},{angle:45,fraction:1}];
 assert.equal(target(near.x,near.y).status,'in-view');
 assert.equal(target(trimmedSide.x,trimmedSide.y).status,'outside-outline');
 const other=target(keptSide.x,keptSide.y);
 assert.equal(other.status,'in-view');assert.equal(other.angle,90);
 const area=checkCctv({floor:square,areas:[trimmedSide,keptSide],cameras:[c]});
 assert.deepEqual(area.map(r=>r.status),['potential-gap','geometry-only']);
 const blocked=checkCctvTarget({floor:square,target:keptSide,cameras:[c],walls:[wall(.3,.4,.7)]});
 assert.equal(blocked.cameras[0].status,'wall-blocked');
 geom.corners.reverse();
 assert.equal(target(trimmedSide.x,trimmedSide.y).status,'outside-outline','Swapping corners does not change the triangle');
 geom.corners[0].fraction=5;
 assert.equal(target(trimmedSide.x,trimmedSide.y).status,'in-view','Malformed imported outlines fall back to the standard view');
});

test('A drawn outline can exceed the measured angle without claiming extra optical coverage',()=>{
 const geom={enabled:true,angle:60,reachM:6,rounded:false,corners:[{angle:-85,fraction:1},{angle:80,fraction:1}]};
 const c=camera({coverage:geom});
 const target=(x,y)=>checkCctvTarget({floor:square,target:spot(x,y),cameras:[c]}).cameras[0];
 assert.equal(target(.27,.35).status,'out-of-angle');
 assert.equal(target(.28,.5).status,'in-view');
 assert.equal(target(.4,.5).status,'outside-outline');
 geom.corners[0].fraction=0;
 assert.equal(target(.28,.5).status,'outside-outline','Collapsed outline does not cover a room');
});

test('CCTV blind spots show separate counts and visible marks for wall-blocked and outside-view samples',()=>{
  const a={id:'R',label:'Mixed view and shadow',x:.44,y:.32,width:.27,height:.56};
  const opts={areas:[a],walls:[wall(.39,.46,.54)]};
  const row=cctv(opts);
  assert.equal(row.status,'potential-gap');
  assert(row.wallBlockedCount>0&&row.outsideViewCount>0&&row.coveredCount>0);
  assert.equal(row.wallBlockedCount+row.outsideViewCount+row.coveredCount,row.sampleCount);
  assert(row.markers.length<=24);
  assert.deepEqual(new Set(row.markers.map(p=>p.kind)),new Set(['wall-blocked','outside-view']));
  assert(new Set(row.markers.map(p=>p.x)).size>1,'Markers should span the area rather than one scan column');
  const target=spot(.56,.5);
  const blocked=cctv({areas:[target],walls:opts.walls});
  assert.equal(blocked.markers[0].kind,'wall-blocked');
  const extra=camera({x:.51,y:.5});
  const overlap=cctv({areas:[target],walls:opts.walls,cameras:[camera(),extra]});
  assert.equal(overlap.status,'geometry-only');
  assert.equal(overlap.wallBlockedCount,0,'A different unblocked camera still covers this sample');
});

test('Fire Quick Place centres a measured grid without treating diameter as spacing',()=>{
 const floor={width:1000,height:800,metresPerPixel:.04},area={x:.2,y:.25,width:.45,height:.4};
 for(const [radiusM,cols,rows] of [[7.5,2,2],[5.3,3,2]]){
  const r=layoutFireDetectors({floor,area,radiusM});
  assert(r.ok);assert.equal(r.cols,cols);assert.equal(r.rows,rows);assert.equal(r.points.length,cols*rows);
  assert(Math.hypot(r.dx/2,r.dy/2)<=radiusM);
  assert(r.points.every(p=>p.x>area.x&&p.x<area.x+area.width&&p.y>area.y&&p.y<area.y+area.height));
 }
 const boxed={floor,area,radiusM:7.5},a={x:.2,y:.25},b={x:.65,y:.25},c={x:.65,y:.65},d={x:.2,y:.65};
 assert(layoutFireDetectors({...boxed,walls:[{kind:'wall',points:[a,b,c,d,a]}]}).ok,'perimeter walls may touch the box');
 assert.equal(layoutFireDetectors({...boxed,walls:[{a:{x:.4,y:.27},b:{x:.4,y:.45}}]}).reason,'partition');
 assert.equal(layoutFireDetectors({...boxed,detectors:[{x:.3,y:.55}]}).reason,'detectors');
 assert.equal(layoutFireDetectors({...boxed,floor:null}).reason,'scale');
 assert.equal(layoutFireDetectors({...boxed,floor:{...floor,metresPerPixel:1}}).reason,'limit');
 assert.equal(layoutFireDetectors({...boxed,area:{...area,width:.01}}).reason,'area');
});

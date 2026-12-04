/* Zone Sketch screening engine: geometry estimates only, never a compliance result. */
(function(root, factory){
  const api=factory();
  if(typeof module==='object' && module.exports) module.exports=api;
  else root.ZoneSketchCoverage=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const EPS=1e-9, RAD=Math.PI/180, MAX_AXIS=48, MAX_CAMERAS=256, MAX_WALLS=4000, MAX_DETECTORS=256;
  const finite=Number.isFinite;
  const positive=n=>finite(n)&&n>0;
  const list=v=>Array.isArray(v)?v:[];
  const validPoint=p=>p&&finite(p.x)&&finite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;
  const metricFloor=f=>f&&positive(f.width)&&positive(f.height)&&positive(f.metresPerPixel)&&finite(f.width*f.metresPerPixel)&&finite(f.height*f.metresPerPixel)?{w:f.width*f.metresPerPixel,h:f.height*f.metresPerPixel}:null;
  const metric=(p,s)=>({x:p.x*s.w,y:p.y*s.h});
  const normal=(p,s)=>({x:p.x/s.w,y:p.y/s.h});
  const rect=a=>{
    if(!validPoint(a)||!positive(a.width)||!positive(a.height)||a.x+a.width>1+EPS||a.y+a.height>1+EPS)return null;
    return {x:a.x,y:a.y,width:Math.min(a.width,1-a.x),height:Math.min(a.height,1-a.y)};
  };
  const mid=a=>({x:a.x+a.width/2,y:a.y+a.height/2});
  const result=(a,status,reason,extra={})=>({id:a?.id??null,label:a?.label??'',status,reason,point:validPoint(a)?rect(a)?mid(rect(a)):{x:a.x,y:a.y}:null,markers:[],...extra});
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const cross=(a,b)=>a.x*b.y-a.y*b.x;
  const diff=(a,b)=>({x:a.x-b.x,y:a.y-b.y});
  function blocks(a,b,c,d){
    const ray=diff(b,a), wall=diff(d,c), delta=diff(c,a), scale=Math.hypot(ray.x,ray.y)*Math.hypot(wall.x,wall.y);
    if(!positive(scale))return false;
    const denominator=cross(ray,wall);
    if(Math.abs(denominator)<=scale*EPS){
      if(Math.abs(cross(delta,ray))>EPS*Math.hypot(ray.x,ray.y)*Math.hypot(delta.x,delta.y))return false;
      const project=q=>(q.x*ray.x+q.y*ray.y)/(ray.x**2+ray.y**2);
      const cT=project(delta),dT=project(diff(d,a));
      return Math.min(cT,dT)<1-EPS&&Math.max(cT,dT)>EPS;
    }
    const t=cross(delta,wall)/denominator, u=cross(delta,ray)/denominator;
    // An origin on a wall (wall-mounted camera), or target on wall, is not itself an intervening wall.
    return t>EPS&&t<1-EPS&&u>=-EPS&&u<=1+EPS;
  }
  function wallSegments(walls,s){
    let incomplete=false;
    const segments=[];
    for(const w of list(walls)){
      if(w?.kind&&w.kind!=='wall')continue; // Freehand ink is not a modelled obstruction.
      const ps=Array.isArray(w?.points)?w.points:[w?.a,w?.b];
      if(ps.length<2){incomplete=true;continue;}
      for(let i=1;i<ps.length;i++){
        if(!validPoint(ps[i-1])||!validPoint(ps[i])){incomplete=true;continue;}
        if(segments.length===MAX_WALLS)return {segments,incomplete:true,limited:true};
        segments.push([metric(ps[i-1],s),metric(ps[i],s)]);
      }
    }
    return {segments,incomplete,limited:false};
  }
  function dimensions(a,s,maxAxis=MAX_AXIS,step=.5){
    const nx=Math.max(1,Math.min(maxAxis,Math.ceil(a.width*s.w/step)));
    const ny=Math.max(1,Math.min(maxAxis,Math.ceil(a.height*s.h/step)));
    return {nx,ny,dx:a.width/nx,dy:a.height/ny};
  }
  // The drawn outline is independent of the measured lens angle. The two
  // corners can cross the aim line or trade sides without moving each other.
  function coverageCorners(d){
    const corners=d?.corners;
    if(!Array.isArray(corners)||corners.length!==2||
      !corners.every(c=>finite(c?.angle)&&Math.abs(c.angle)<=180+EPS&&finite(c?.fraction)&&c.fraction>=0&&c.fraction<=1))return null;
    return corners.map(({angle,fraction})=>({angle,fraction}));
  }
  function insideCoverageOutline(forward,side,reach,corners){
    const [a,b]=corners.map(c=>({x:Math.cos(c.angle*RAD)*c.fraction,y:Math.sin(c.angle*RAD)*c.fraction}));
    const p={x:forward/reach,y:side/reach};
    const winding=cross(a,b);
    // A collapsed triangle has no coverage area. Handle either winding so
    // a corner can cross the other without invalidating the saved outline.
    if(Math.abs(winding)<=EPS)return false;
    const sign=Math.sign(winding);
    return sign*cross(a,p)>=-EPS&&sign*cross(diff(b,a),diff(p,a))>=-EPS&&sign*cross(p,b)>=-EPS;
  }
  const validCamera=c=>validPoint(c)&&finite(c.rotation)&&positive(c.coverage?.reachM)&&positive(c.coverage?.angle)&&c.coverage.angle<=170;
  function cameraViewAt(source,camera,target,walls,details=false){
    const v=diff(target,source),distanceM=Math.hypot(v.x,v.y),a=camera.rotation*RAD,half=camera.coverage.angle*RAD/2;
    const depthM=v.x*Math.cos(a)+v.y*Math.sin(a),side=-v.x*Math.sin(a)+v.y*Math.cos(a);
    let status='in-view';
    const outline=coverageCorners(camera.coverage);
    if(distanceM<=EPS)status='at-camera';
    else if(depthM<0||Math.abs(Math.atan2(side,depthM))>half+EPS)status='out-of-angle';
    else if(outline?!insideCoverageOutline(depthM,side,camera.coverage.reachM,outline):
      camera.coverage.rounded===false?depthM>camera.coverage.reachM*Math.cos(half)+EPS:distanceM>camera.coverage.reachM+EPS)status=outline?'outside-outline':'out-of-range';
    else if(walls.some(([p,q])=>blocks(source,target,p,q)))status='wall-blocked';
    return details?{status,distanceM,depthM}:status;
  }
  function checkCctvTarget({target,cameras=[],walls=[],floor}={}){
    const scale=metricFloor(floor), source=list(cameras);
    if(!scale||!validPoint(target))return {cameras:[],issue:'Choose a point inside a calibrated floor.'};
    const occlusion=wallSegments(walls,scale);
    if(occlusion.limited)return {cameras:[],issue:'Too many wall segments to check this target reliably.'};
    const to=metric(target,scale);
    return {issue:source.length>MAX_CAMERAS?'Only the first 256 camera records were checked.':
      occlusion.incomplete?'Some traced walls could not be checked. Review the drawing before relying on this estimate.':'',
      cameras:source.slice(0,MAX_CAMERAS).map(camera=>{
        const check=camera?.coverage?.enabled!==true?{status:'off'}:
          !validCamera(camera)?{status:'needs-setup'}:cameraViewAt(metric(camera,scale),camera,to,occlusion.segments,true);
        return {...check,id:camera?.id,angle:camera?.coverage?.angle};
      })};
  }
  function checkCctv({areas=[],cameras=[],walls=[],floor}={}){
    const s=metricFloor(floor), enabled=list(cameras).filter(c=>c?.coverage?.enabled===true);
    const prepared=s?enabled.slice(0,MAX_CAMERAS).filter(validCamera).map(c=>[metric(c,s),c]):[];
    const missing=enabled.length!==prepared.length;
    const occlusion=s?wallSegments(walls,s):{segments:[]};
    return list(areas).map(a=>{
      const box=rect(a), pointOnly=validPoint(a)&&a.width==null&&a.height==null;
      if(!box&&!pointOnly)return result(a,'needs-review','Define a valid assessment point or rectangular area on the floor.');
      if(!s)return result(a,'not-assessed','Calibrate this floor in metres before checking CCTV coverage.');
      if(!enabled.length)return result(a,'not-assessed','No enabled camera coverage on this floor.');
      if(!prepared.length)return result(a,'needs-review','Set a measured range, horizontal view angle and direction for the planned cameras.');
      if(occlusion.limited)return result(a,'needs-review','The plan has too many wall segments for this screening tool.');
      const points=[];
      if(pointOnly)points.push({x:a.x,y:a.y});
      else {
        const effort=Math.max(1,prepared.length*Math.max(1,occlusion.segments.length));
        const cap=Math.min(MAX_AXIS,Math.max(2,Math.floor(Math.sqrt(2500000/effort))));
        const {nx,ny,dx,dy}=dimensions(box,s,cap);
        for(let x=0;x<=nx;x++)for(let y=0;y<=ny;y++)points.push({x:box.x+x*dx,y:box.y+y*dy});
      }
      const blocked=[], outside=[];
      let covered=0;
      for(const p of points){
        const at=metric(p,s);
        let hit=false, wallBlocked=false;
        for(const [c,d] of prepared){
          const status=cameraViewAt(c,d,at,occlusion.segments);
          if(status==='in-view'||status==='at-camera'){hit=true;break}
          if(status==='wall-blocked')wallBlocked=true;
        }
        if(hit)covered++;
        else (wallBlocked?blocked:outside).push(p);
      }
      // Spread markers throughout each class rather than drawing the earliest column only.
      // Exact totals use all sampled points; drawing is capped independently.
      const spread=(xs,n,kind)=>Array.from({length:Math.min(xs.length,n)},(_,i)=>
        ({...xs[xs.length<=n?i:Math.round(i*(xs.length-1)/Math.max(n-1,1))],kind}));
      const markers=[...spread(blocked,outside.length?12:24,'wall-blocked'),...spread(outside,blocked.length?12:24,'outside-view')];
      const extra={sampleCount:points.length,coveredCount:covered,wallBlockedCount:blocked.length,outsideViewCount:outside.length,markers,...(markers.length?{point:markers[0]}:{})};
      if(missing||occlusion.incomplete)return result(a,'needs-review','Some enabled cameras or wall lines could not be assessed. Review before relying on this estimate.',extra);
      if(markers.length)return result(a,'potential-gap','One or more sampled points have no unblocked modelled camera view.',extra);
      return result(a,'geometry-only','Sampled points are inside at least one modelled 2D view. Verify real visibility, mounting, lighting and image detail on site.',extra);
    });
  }
  function checkFire({areas=[],detectors=[],floor,profile}={}){
    const s=metricFloor(floor);
    return list(areas).map(a=>{
      const box=rect(a), kind=a?.detectorType;
      if(a?.required!==true)return result(a,'not-assessed','This area has not been marked for detector-layout screening.');
      if(!box||a.flat!==true||a.unobstructed!==true)return result(a,'needs-review','Only confirmed rectangular, flat, unobstructed ceilings can be screened.');
      if(!s)return result(a,'not-assessed','Calibrate this floor in metres before checking detector layout.');
      if(!positive(a.ceilingHeightM))return result(a,'needs-review','Confirm the ceiling height for this area.');
      if(kind!=='smoke'&&kind!=='heat')return result(a,'needs-review','Select a supported point smoke or heat detector design.');
      const criteria=profile?.[kind];
      if(typeof profile?.edition!=='string'||!profile.edition.trim()||!positive(criteria?.maxDistanceM)||!positive(criteria?.maxHeightM))return result(a,'needs-review','Record the verified standard edition and engineer-selected distance and height limits for this detector type.');
      const meta={edition:profile.edition.trim(),maxDistanceM:criteria.maxDistanceM,maxHeightM:criteria.maxHeightM};
      if(a.ceilingHeightM>criteria.maxHeightM)return result(a,'needs-review','Ceiling height is outside the entered screening limit.',meta);
      const right=box.x+box.width,bottom=box.y+box.height;
      const matches=list(detectors).filter(d=>d?.type===kind);
      if(matches.length>MAX_DETECTORS)return result(a,'needs-review','Too many detectors for this floor screening; review separately.',meta);
      const centres=matches.filter(d=>validPoint(d)&&d.x>box.x+EPS&&d.x<right-EPS&&d.y>box.y+EPS&&d.y<bottom-EPS).map(d=>metric(d,s));
      if(!centres.length){
        const uncertain=matches.some(d=>!validPoint(d)||d.x>=box.x-EPS&&d.x<=right+EPS&&d.y>=box.y-EPS&&d.y<=bottom+EPS);
        return result(a,uncertain?'needs-review':'potential-gap',uncertain?'Confirm which room the detector belongs in and check wall clearances.':'No matching point detector is mapped inside this room.',meta);
      }
      const {nx,ny,dx,dy}=dimensions(box,s,MAX_AXIS,Math.min(.5,criteria.maxDistanceM/4)), limit=criteria.maxDistanceM;
      const markers=[];
      let uncertain=false;
      for(let x=0;x<nx;x++)for(let y=0;y<ny;y++){
        const bounds={x:box.x+x*dx,y:box.y+y*dy,width:dx,height:dy};
        const samples=[{x:bounds.x,y:bounds.y},{x:bounds.x+dx,y:bounds.y},{x:bounds.x,y:bounds.y+dy},{x:bounds.x+dx,y:bounds.y+dy},mid(bounds)].map(p=>metric(p,s));
        // A cell is wholly within the radius if one detector covers all four corners
        // (a disk is convex). Sample hits alone do not demonstrate coverage.
        if(centres.some(c=>samples.slice(0,4).every(p=>distance(c,p)<=limit-EPS)))continue;
        const miss=samples.find(p=>centres.every(c=>distance(c,p)>limit+EPS));
        if(miss&&markers.length<24)markers.push(normal(miss,s));
        uncertain=true;
      }
      if(markers.length)return result(a,'potential-gap','At least one point exceeds the entered distance to all matching detectors in this room. Review the design.',{...meta,markers,point:markers[0]});
      if(uncertain)return result(a,'needs-review','Some cells lie close to overlapping range boundaries; this screen cannot confirm their full geometry.',meta);
      return result(a,'geometry-only','No gap found against the entered distance and height limits. Detector siting, wall clearances and the full design still require engineer review.',meta);
    });
  }
  // Ideal horizontal rectilinear projection at a perpendicular plane, not an image-quality or standards result.
  function estimateImageDetail({horizontalPixels, angle, distanceM}={}){
    if(!Number.isInteger(horizontalPixels)||horizontalPixels<1||horizontalPixels>32768||
       !finite(angle)||angle<1||angle>170||!finite(distanceM)||distanceM<.1||distanceM>10000)return null;
    const sceneWidthM=2*distanceM*Math.tan(angle*RAD/2);
    return {sceneWidthM,pixelsPerMetre:horizontalPixels/sceneWidthM};
  }
  // Vertical projection in camera coordinates, with a shared local floor datum.
  // This is independent of the top-down wall/range check; it is not a 3D visibility test.
  function checkCctvFraming({depthM,mountHeightM,targetHeightM,tiltDownDeg,verticalFovDeg}={}){
    if(!positive(depthM)||depthM<EPS||!finite(mountHeightM)||mountHeightM<.01||mountHeightM>100||
       !finite(targetHeightM)||targetHeightM<0||targetHeightM>100)return null;
    const riseM=targetHeightM-mountHeightM;
    const aimDownDeg=Math.atan2(-riseM,depthM)/RAD;
    const hasAim=finite(tiltDownDeg)&&Math.abs(tiltDownDeg)<=90&&
      finite(verticalFovDeg)&&verticalFovDeg>=1&&verticalFovDeg<=170;
    if(!hasAim)return {aimDownDeg,riseM,status:'aim-only'};
    const offset=(tiltDownDeg-aimDownDeg)*RAD;
    const status=Math.cos(offset)<=EPS?'behind lens':
      Math.abs(offset)<=verticalFovDeg*RAD/2+EPS?'within':offset>0?'above':'below';
    return {aimDownDeg,riseM,status};
  }
  // Open, rectangular plan geometry only: limit both cell sides to radius × √2,
  // so the farthest point of each cell is at most the requested radius away.
  function layoutFireDetectors({area,floor,radiusM,walls,detectors}={}){
    const box=rect(area),s=metricFloor(floor);
    const reject=reason=>({ok:false,reason,points:[]});
    if(!s||!positive(radiusM))return reject('scale');
    if(!box)return reject('area');
    const width=box.width*s.w,height=box.height*s.h;
    if(width<1-EPS||height<1-EPS)return reject('area');
    const occlusion=wallSegments(walls,s);
    if(occlusion.limited||occlusion.incomplete)return reject('walls');
    // Ignore boundaries that only touch the perimeter. Stop if a traced
    // partition enters this rectangle, even if it doesn't cross both edges.
    const margin=.001,left=box.x*s.w+margin,top=box.y*s.h+margin,
          right=(box.x+box.width)*s.w-margin,bottom=(box.y+box.height)*s.h-margin;
    const enters=([a,b])=>{
      const dx=b.x-a.x,dy=b.y-a.y;
      let start=0,end=1;
      for(const [p,q] of [[-dx,a.x-left],[dx,right-a.x],[-dy,a.y-top],[dy,bottom-a.y]]){
        if(Math.abs(p)<EPS){if(q<0)return false;continue}
        const t=q/p;
        if(p<0)start=Math.max(start,t);else end=Math.min(end,t);
        if(start>end)return false;
      }
      return true;
    };
    if(occlusion.segments.some(enters))return reject('partition');
    if(list(detectors).some(o=>validPoint(o)&&o.x>=box.x-EPS&&o.y>=box.y-EPS&&o.x<=box.x+box.width+EPS&&o.y<=box.y+box.height+EPS))return reject('detectors');
    const step=radiusM*Math.SQRT2,cols=Math.ceil(width/step),rows=Math.ceil(height/step),count=rows*cols;
    if(!Number.isSafeInteger(count)||count<1||count>100)return reject('limit');
    const points=[];
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)points.push({x:box.x+box.width*(x+.5)/cols,y:box.y+box.height*(y+.5)/rows});
    return {ok:true,points,cols,rows,dx:width/cols,dy:height/rows};
  }
  return Object.freeze({checkCctv,checkCctvTarget,checkFire,estimateImageDetail,checkCctvFraming,coverageCorners,layoutFireDetectors});
});

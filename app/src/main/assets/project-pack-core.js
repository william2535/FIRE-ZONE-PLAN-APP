(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.ZoneSketchPack=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const VERSION=1;
  const RECORDS=Object.freeze({
    notRecorded:'Not recorded',existing:'Surveyed existing',proposed:'Proposed',
    installed:'Installed',removed:'Removed',verified:'Verified As-Fit'
  });
  const KINDS=['circuits','connections','existingCables'];
  const array=v=>Array.isArray(v)?v:[];
  const str=(v,max=300)=>typeof v==='string'?v.trim().slice(0,max):'';
  const copy=v=>JSON.parse(JSON.stringify(v));
  const freeze=v=>{
    if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}
    return v;
  };
  const has=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
  const finite=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
  const stateOf=item=>has(RECORDS,item?.recordState?.state)?item.recordState.state:'notRecorded';
  const positiveDate=v=>{
    if(v===undefined)return new Date().toISOString();
    if(typeof v!=='string'||!Number.isFinite(Date.parse(v)))throw Error('Enter a valid issue date.');
    return new Date(v).toISOString();
  };
  const identity=(floorId,kind,id)=>JSON.stringify([floorId,kind,id]);
  const position=item=>finite(item?.x,0,1)&&finite(item?.y,0,1)?{x:item.x,y:item.y}:null;
  const pathFingerprint=(item,kind,data,physical)=>{
    const ids=kind==='circuits'?[item.panelId,item.startRef?.id,item.returnRef?.id,...array(item.deviceIds)]:
      kind==='connections'?[item.sourceId,item.targetId]:[];
    const items=[...array(data.symbols),...array(data.doors),...array(data.cableJoints)];
    const endpoints=ids.filter(Boolean).map(id=>{
      const endpoint=items.find(o=>o?.id===id);
      return [id,position(endpoint),position(endpoint?.a),position(endpoint?.b)];
    });
    const route=kind==='circuits'?[item.bounds,array(item.legs).map(leg=>[leg.from,leg.to,array(leg.points).map(position)])]:
      kind==='connections'?(physical?['traced',array(physical).map(position)]:[item.metadata?.elbow,array(item.route).map(position)]):
      array(item.points).map(position);
    return JSON.stringify([endpoints,route]);
  };
  const stateLabel=state=>RECORDS[state]||RECORDS.notRecorded;
  function pence(value){
    const text=String(value??'').trim();
    if(!/^\d{1,7}(?:\.\d{1,2})?$/.test(text))throw Error('Enter a price in pounds with up to two decimal places.');
    const [whole,fraction='']=text.split('.');
    return Number(whole)*100+Number(fraction.padEnd(2,'0'));
  }
  function formatMoney(value){
    if(!Number.isSafeInteger(value)||value<0)throw Error('Invalid pence amount.');
    return new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(value/100);
  }
  function thousandths(value){
    const text=String(value??'').trim();
    if(!/^\d{1,7}(?:\.\d{1,3})?$/.test(text))throw Error('Enter a non-negative quantity with up to three decimal places.');
    const [whole,fraction='']=text.split('.');
    return Number(whole)*1000+Number(fraction.padEnd(3,'0'));
  }
  function quoteLines(lines,{strict=true}={}){
    if(!Array.isArray(lines)||lines.length>1000)throw Error('Use at most 1,000 quote lines.');
    const out=[],seen=new Set();
    for(const raw of lines){
      try{
        if(!raw||typeof raw!=='object')throw Error('Invalid quote line.');
        const id=str(raw.id,256),description=str(raw.description,250),unit=str(raw.unit,24);
        if(!id||seen.has(id)||!description||!unit)throw Error('Every quote line needs a description, unit and unique ID.');
        const qty=thousandths(raw.quantity);
        const ratePence=raw.ratePence;
        if(!Number.isSafeInteger(ratePence)||ratePence<0||ratePence>999999999)throw Error('Invalid unit rate.');
        seen.add(id);
        out.push({id,description,unit,quantity:qty/1000,ratePence});
      }catch(e){if(strict)throw e;}
    }
    return out;
  }
  function totalsFor(lines){
    let penceTotal=0;
    for(const line of lines){
      // BigInt multiplication keeps decimal quantities exact before half-up rounding.
      const amount=Number((BigInt(thousandths(line.quantity))*BigInt(line.ratePence)+500n)/1000n);
      if(!Number.isSafeInteger(amount)||!Number.isSafeInteger(penceTotal+amount))throw Error('Quote amount is too large.');
      penceTotal+=amount;
    }
    return penceTotal;
  }
  function quoteTotal(lines){return totalsFor(quoteLines(lines));}
  function specFrom(spec){
    return {scope:str(spec?.scope,6000),exclusions:str(spec?.exclusions,6000),notes:str(spec?.notes,6000)};
  }
  function snapshot(project,opts={}){
    if(!project||typeof project!=='object')throw Error('No project selected.');
    const devices=[],routes=[],floors=[],keys=new Set();
    const isSurvey=typeof opts.isSurvey==='function'?opts.isSurvey:item=>item.scope!=='plan';
    const deviceLabel=typeof opts.deviceLabel==='function'?opts.deviceLabel:item=>item.type;
    const routeLength=typeof opts.routeLength==='function'?opts.routeLength:()=>null;
    const physicalRoute=typeof opts.physicalRoute==='function'?opts.physicalRoute:()=>null;
    for(const floor of array(project.floors)){
      const fid=str(floor?.id,120),name=str(floor?.name,120)||'Unnamed floor',d=floor?.data;
      if(!fid||!d||floors.some(f=>f.id===fid))continue;
      const zones=array(d.zones).filter(z=>z&&typeof z.id==='string').map(z=>({id:str(z.id,120),name:str(z.name,120),number:str(String(z.number??''),24)}));
      const rooms=array(d.labels).filter(r=>r&&position(r)&&str(r.text)).map(r=>({name:str(r.text,120),...position(r)}));
      floors.push({id:fid,name,zones,rooms});
      for(const device of array(d.symbols)){
        const id=str(device?.id,120),type=str(device?.type,120);
        if(!id||!type||!isSurvey(device))continue;
        const key=identity(fid,'symbols',id);
        if(keys.has(key))continue;
        keys.add(key);
        devices.push({
          id,key,floorId:fid,floor:name,type,label:str(deviceLabel(device),120)||type,
          reference:str(device.reference||device.systemData?.name||'',150),
          state:stateOf(device),note:str(device.recordState?.note,1000),
          position:position(device)
        });
      }
      for(const kind of KINDS){
        for(const item of array(d[kind])){
          if(kind==='circuits'&&item?.cctvLinkId)continue; // Route geometry belongs to its logical CCTV connection record.
          const id=str(item?.id,120);
          if(!id)continue;
          const key=identity(fid,kind,id);
          if(keys.has(key))continue;
          keys.add(key);
          const state=kind==='existingCables'?'existing':stateOf(item);
          const complete=kind==='circuits'?item.complete===true&&!item.editDraft&&!item.routeDraft:true;
          const measured=complete?routeLength(item,kind,floor):null;
          routes.push({
            id,key,floorId:fid,floor:name,kind,state,complete,
            pathFingerprint:pathFingerprint(item,kind,d,kind==='connections'&&item.systemType==='cctv'?physicalRoute(item,d):null),
            label:str(item.name||item.metadata?.name||item.reference||'',140)||({circuits:'Circuit',connections:'Connection',existingCables:'Existing cable'}[kind]),
            lengthM:finite(measured,0.001,1000000)?Math.round(measured*1000)/1000:null,
            note:str(item.recordState?.note,1000)
          });
        }
      }
    }
    return {
      site:str(project.site,150),systemType:str(project.systemType,40),
      drawingRef:str(project.meta?.drawingRef,80),revision:str(project.meta?.revision,40),
      at:positiveDate(opts.at),floors,devices,routes
    };
  }
  function validSnapshot(s){
    return s&&typeof s==='object'&&typeof s.site==='string'&&typeof s.at==='string'&&
      ['floors','devices','routes'].every(k=>Array.isArray(s[k])&&s[k].length<=20000);
  }
  function compare(approved,current){
    if(!validSnapshot(current))throw Error('Invalid current device snapshot.');
    const before=validSnapshot(approved)?approved:null;
    const previousItems=before?[...before.devices,...before.routes]:[];
    const currentItems=[...current.devices,...current.routes];
    const prior=new Map(previousItems.map(x=>[x.key,x]));
    const next=new Map(currentItems.map(x=>[x.key,x]));
    const installed=[],changed=[],pending=[],rows=[];
    for(const item of currentItems){
      const old=prior.get(item.key);
      const isInstalled=['existing','installed','verified'].includes(item.state);
      // A record can report a design difference without asserting anything was installed.
      let change='unchanged';
      if(item.state==='removed')change='removed-record';
      else if(before&&!old)change='added-to-drawing';
      else if(old&&item.type&&old.type!==item.type)change='type-changed';
      else if(old&&item.position&&old.position&&(Math.abs(old.position.x-item.position.x)>1e-6||Math.abs(old.position.y-item.position.y)>1e-6))change='moved-on-drawing';
      else if(old&&(old.lengthM!==item.lengthM||old.complete!==item.complete||old.pathFingerprint!==item.pathFingerprint))change='route-changed';
      else if(old&&old.state!==item.state)change='state-changed';
      const row={...copy(item),change,previousState:old?.state??null};
      rows.push(row);
      if(change!=='unchanged')changed.push(row);
      if(isInstalled&&(item.kind!=='circuits'||item.complete))installed.push(row);
      else if(item.state!=='removed')pending.push(row);
    }
    for(const old of previousItems){
      if(next.has(old.key))continue;
      const row={...copy(old),change:'missing-from-drawing',previousState:old.state,state:'notRecorded'};
      changed.push(row);rows.push(row);pending.push(row);
    }
    return {hasApprovedDesign:!!before,rows,changed,installed,pending};
  }
  function quoteSeeds(s){
    if(!validSnapshot(s))throw Error('Invalid quantity snapshot.');
    const groups=new Map();
    const candidate=d=>d.state==='proposed'||d.state==='notRecorded';
    const add=(key,description,unit,qty)=>{
      if(!groups.has(key))groups.set(key,{id:key,description,unit,quantity:0,ratePence:0});
      const row=groups.get(key);
      row.quantity=Math.round((row.quantity+qty)*1000)/1000;
    };
    for(const d of s.devices.filter(candidate))add('device:'+d.type,d.label,'each',1);
    for(const r of s.routes.filter(r=>candidate(r)&&r.complete&&r.lengthM!=null))add('cable:'+r.kind,r.kind==='circuits'?'Circuit cable':'Connection cable','m',r.lengthM);
    return [...groups.values()];
  }
  function normalise(raw){
    if(raw?.version!==undefined&&raw.version!==VERSION)throw Error('This Project Pack was saved by a different version.');
    const quotes=[];
    const tags=new Set();
    for(const item of array(raw?.acceptedQuotes).slice(0,100)){
      try{
        const revision=str(item?.revision,40),tag=revision.toLowerCase();
        if(!revision||tags.has(tag)||!validSnapshot(item?.drawing))continue;
        const lines=quoteLines(item.lines);
        const accepted={revision,at:positiveDate(item.at),lines,drawing:copy(item.drawing),totalPence:totalsFor(lines)};
        tags.add(tag); quotes.push(accepted);
      }catch(e){/* A malformed record is not treated as accepted. */}
    }
    const approved=validSnapshot(raw?.approvedDesign)?copy(raw.approvedDesign):null;
    const draftLines=array(raw?.quote?.lines).slice(0,1000);
    return {
      version:VERSION,spec:specFrom(raw?.spec),quote:{lines:quoteLines(draftLines,{strict:false})},
      approvedDesign:approved?freeze(approved):null,acceptedQuotes:quotes.map(freeze)
    };
  }
  function approveDesign(raw,drawing,{revision,at}={}){
    const pack=normalise(raw),name=str(revision||drawing?.revision,40);
    if(!validSnapshot(drawing)||!name)throw Error('Choose a drawing revision before saving the approved design.');
    if(pack.approvedDesign)throw Error('An approved design is already saved; keep that baseline for comparison.');
    return {...pack,approvedDesign:freeze({...copy(drawing),revision:name,at:positiveDate(at)})};
  }
  function acceptQuote(raw,drawing,{revision,at}={}){
    const name=str(revision,40);
    if(!validSnapshot(drawing)||!name)throw Error('Enter a quote revision and select a drawing before saving.');
    const original=quoteLines(raw?.quote?.lines||[]);
    const pack=normalise(raw);
    if(!original.length||!original.some(line=>line.quantity>0))throw Error('Add at least one line with a quantity.');
    if(pack.acceptedQuotes.some(q=>q.revision.toLowerCase()===name.toLowerCase()))throw Error('That quote revision already exists.');
    if(pack.acceptedQuotes.length>=100)throw Error('This project already has 100 accepted quote revisions.');
    const accepted=freeze({revision:name,at:positiveDate(at),drawing:copy(drawing),lines:original,totalPence:totalsFor(original)});
    return {...pack,acceptedQuotes:[...pack.acceptedQuotes,accepted]};
  }
  return Object.freeze({VERSION,RECORDS,stateLabel,pence,formatMoney,quoteTotal,snapshot,compare,quoteSeeds,normalise,approveDesign,acceptQuote});
});

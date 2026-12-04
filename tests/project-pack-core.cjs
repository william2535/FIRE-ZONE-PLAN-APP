const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../app/src/main/assets/project-pack-core.js');

const at='2026-12-04T09:00:00.000Z';
const build=()=>({
  site:'Example job',systemType:'fire',meta:{drawingRef:'FRAME-01',revision:'A'},
  floors:[
    {id:'g',name:'Ground',data:{
      zones:[{id:'z1',name:'Zone one',number:1}],
      labels:[{text:'Reception',x:.2,y:.2}],
      symbols:[
        {id:'same',type:'smoke',scope:'survey',x:.25,y:.3,reference:'D1',recordState:{state:'proposed'}},
        {id:'panel',type:'panel',scope:'survey',x:.1,y:.3,recordState:{state:'existing'}},
        {id:'plan-sign',type:'plansymbol',scope:'plan',x:.1,y:.3},
      ],
      circuits:[{id:'c1',type:'addressable',name:'Loop 1',complete:true,panelId:'panel',deviceIds:['same'],legs:[{from:'panel',to:'same',points:[{x:.1,y:.3},{x:.25,y:.3}]}]},{id:'c2',type:'conventional',complete:true,editDraft:{}}],
      existingCables:[{id:'e1',points:[{x:.1,y:.3},{x:.25,y:.3}]}]
    }},
    {id:'f',name:'First',data:{symbols:[{id:'same',type:'heat',scope:'survey',x:.2,y:.3,recordState:{state:'notRecorded'}}]}}
  ]
});
const snapshot=project=>P.snapshot(project,{at,deviceLabel:d=>d.type==='smoke'?'Point smoke':d.type,routeLength:(item,kind)=>kind==='circuits'&&item.id==='c1'?42.3814:null});
const line=(id,quantity,ratePence)=>({id,description:id,unit:'each',quantity,ratePence});

test('device and calibrated route schedule is detached, floor-aware and ignores plan markers',()=>{
  const project=build(),s=snapshot(project);
  assert.equal(s.devices.length,3);
  assert.deepEqual(s.devices.map(d=>[d.floorId,d.id]),[['g','same'],['g','panel'],['f','same']]);
  assert.notEqual(s.devices[0].key,s.devices[2].key);
  assert.equal(s.devices[0].label,'Point smoke');
  assert.equal(s.floors[0].zones[0].number,'1');
  assert.equal(s.floors[0].rooms[0].name,'Reception');
  assert.deepEqual(s.routes.map(r=>[r.id,r.complete,r.lengthM,r.state]),[['c1',true,42.381,'notRecorded'],['c2',false,null,'notRecorded'],['e1',true,null,'existing']]);
  project.floors[0].data.symbols[0].x=.5;
  assert.equal(s.devices[0].position.x,.25);
});

test('changes describe drawing differences, never promote proposed or missing records to installed',()=>{
  const project=build(),approved=snapshot(project);
  const [ground,up]=project.floors;
  ground.data.symbols[0].x=.4;
  ground.data.circuits[0].legs[0].points[0].y=.7;
  ground.data.symbols[1].recordState.state='removed';
  up.data.symbols=[];
  ground.data.symbols.push({id:'new',type:'smoke',x:.4,y:.6,recordState:{state:'installed'}});
  const delta=P.compare(approved,snapshot(project));
  const byId=(id,floor)=>delta.changed.find(d=>d.id===id&&d.floorId===floor);
  assert.equal(byId('same','g').change,'moved-on-drawing');
  assert.equal(byId('same','f').change,'missing-from-drawing');
  assert.equal(byId('panel','g').change,'removed-record');
  assert.equal(byId('new','g').change,'added-to-drawing');
  assert.equal(byId('c1','g').change,'route-changed');
  assert.deepEqual(delta.installed.filter(d=>!d.kind).map(d=>d.id),['new']);
  assert.ok(delta.pending.some(d=>d.id==='same'&&d.floorId==='f'));
});

test('quote seed uses proposed/unknown devices and measurable drawing routes, excluding existing and draft cable',()=>{
  const rows=P.quoteSeeds(snapshot(build()));
  assert.deepEqual(rows.map(x=>[x.description,x.unit,x.quantity,x.ratePence]),[
    ['Point smoke','each',1,0],['heat','each',1,0],['Circuit cable','m',42.381,0]
  ]);
});

test('GBP is integer pence and fractional quantities round per line, with invalid inputs rejected',()=>{
  assert.equal(P.pence('19.99'),1999);
  assert.equal(P.pence('0.5'),50);
  assert.equal(P.formatMoney(1999),'£19.99');
  assert.throws(()=>P.pence('-1'));
  assert.throws(()=>P.pence('1.005'));
  assert.throws(()=>P.pence('1e3'));
  assert.equal(P.quoteTotal([line('Cable',2.125,49),line('Fitting',0.5,1)]),105);
  assert.throws(()=>P.quoteTotal([line('Bad',1.0001,10)]),/quantity/);
  assert.throws(()=>P.quoteTotal([line('Labour',1,10.5)]),/unit rate/);
  assert.throws(()=>P.quoteTotal([line('Labour',1,10),line('Labour',2,10)]),/unique/);
});

test('approved design and accepted quote persist detached from drawing and edit operations',()=>{
  const s=snapshot(build()),raw=P.normalise();
  raw.spec.scope='Refit reception';
  const withDesign=P.approveDesign(raw,s,{revision:'A',at});
  withDesign.quote.lines=[line('Labour',1.25,9000)];
  const withQuote=P.acceptQuote(withDesign,s,{revision:'Q01',at});
  withQuote.quote.lines[0].quantity=3;
  s.devices[0].reference='changed';
  assert.equal(withQuote.acceptedQuotes[0].drawing.devices[0].reference,'D1');
  assert.equal(withQuote.acceptedQuotes[0].lines[0].quantity,1.25);
  assert.equal(withQuote.acceptedQuotes[0].totalPence,11250);
  assert.equal(withQuote.approvedDesign.devices[0].reference,'D1');
  assert(Object.isFrozen(withQuote.acceptedQuotes[0].lines[0]));
  assert.throws(()=>P.acceptQuote(withQuote,s,{revision:'q01',at}),/already exists/);
  assert.throws(()=>P.approveDesign(withQuote,s,{revision:'D2',at}),/already saved/);
  const saved=P.normalise(JSON.parse(JSON.stringify(withQuote)));
  assert.equal(saved.quote.lines[0].quantity,3);
  assert.equal(saved.acceptedQuotes[0].totalPence,11250);
  assert.equal(saved.spec.scope,'Refit reception');
  assert.throws(()=>P.normalise({version:2}),/different version/);
});

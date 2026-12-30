/* HY Zoning District Studio. Local operations, whole-tax-lot assignment, shared across 2D/3D. */
const HYDistrictStudio=(()=>{
'use strict';
// General base district inventory from ZR §11-122. C1-1–5 and C2-1–5 are overlays, not base replacements.
// Map-only districts remain assignable without fabricating a legal massing.
const lowFAR=Object.fromEntries([['R1-1 R1-2 R1-2A R2 R2A R3-1 R3-2 R3A R3X',.75],['R2X R4 R4-1 R4A R4B',1],['R5 R5A R5B',1.5],['R5D',2]].flatMap(([names,far])=>names.split(' ').map(d=>[d,far])));
const mapOnly='R10H C5-2.5 C5-3.5 C5-P C6-1G C6-2G C6-2M C6-4.5 C6-4M C6-5.5 C6-6.5 C6-7.5 C6-7T M1-1A M1-1D M1-2A M1-2D M1-3A M1-3D M1-4A M1-4D M1-5A M1-5B M1-5D M1-5M M1-6A M1-6D M1-6M M1-7A M1-8A M1-9A M2-1A M2-2A M2-3A M2-4A M3-1A M3-2A'.split(' ');
const districts=[...new Set([...Object.keys(lowFAR),...mapOnly,...Object.keys(HYZoning.standardFAR),...HYZoning.districts,...Object.keys(HYZoning.manufacturingFAR)])].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
const validZone=d=>d===''||districts.includes(d);
const palette=['#007f82','#7356c7','#c44074','#2865b6','#657334','#668c23','#a66a32','#344d9b'];
const fmt=n=>Number.isFinite(n)?Math.round(n).toLocaleString('en-US'):'—';
const copy=v=>JSON.parse(JSON.stringify(v));
const fc=features=>({type:'FeatureCollection',features});
function state(data){return data.studio??=( {...defaults(),ops:[],undo:[],redo:[],zone:'R7A'} )}
function polygon(t,points){
 if(!Array.isArray(points)||points.length<3||points.length>500||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error('Invalid corners');
 const f=t.polygon([[...points,points[0]]]);
 if(!t.booleanValid(f)||t.kinks(f).features.length||t.area(f)<1)throw Error('Draw a non-crossing polygon with positive area.');
 return f;
}
function validate(data,raw,t){
 if(!raw||!Array.isArray(raw.ops)||raw.ops.length>1000||!validZone(raw.zone))throw Error('Invalid district scenario');
 const ids=new Set(data.rows.filter(r=>raw.method||!r.part).map(r=>String(r.id)));
 const ops=raw.ops.map(op=>{
  const method=op.method;if(method&&!['exact','snap','inside'].includes(method))throw Error('Invalid selection');const overlay=op.overlay??'';if(!overlayOK(op.zone,overlay)||!validZone(op.zone))throw Error('Invalid district');
  if(op.kind==='polygon'){polygon(t,op.points);return {kind:'polygon',zone:op.zone,overlay,method,points:copy(op.points)}}
  if(op.kind!=='lots'||!Array.isArray(op.ids)||op.ids.length>5000||op.ids.some(id=>typeof id!=='string'||!ids.has(id)))throw Error('Invalid lot selection');
  return {kind:'lots',zone:op.zone,overlay,method,ids:[...new Set(op.ids)]};
 });
 const cfg=settings(raw),used=new Set();
 if(cfg.boundary)polygon(t,cfg.boundary);
 for(const list of [cfg.excluded,cfg.included,...cfg.groups]){
  if(!Array.isArray(list)||list.length>ids.size||list.some(id=>!ids.has(id)||used.has(id)))throw Error('Invalid site membership');
  if(cfg.groups.includes(list))list.forEach(id=>used.add(id));
 }
 return {...cfg,ops,zone:raw.zone,undo:[],redo:[]};
}
function derive(data,t){
 const s=state(data),plans=data.plans=new Map(),overlays=data.overlays=new Map(),hits=[],sites=data.sites=[],parts=new Map();
 const byId=new Map(data.rows.map(r=>[String(r.id),r]));
 data.index=byId;data.errors=0;
 // The lookup footprint can grow without moving the study boundary.
 if(data.poly?.geometry.type==='Polygon'&&!s.boundary)s.boundary=data.poly.geometry.coordinates[0].slice(0,-1).map(p=>p.slice(0,2));
 if(data.boundaryKey!==s.boundary||data.inventoryRows!==data.rows){
  data.study=s.boundary?polygon(t,s.boundary):data.poly;
  data.boundaryKey=s.boundary;data.inventoryRows=data.rows;
  for(const r of data.rows){
   try{
    const hit=data.study&&data.study!==data.poly?t.intersect(fc([data.study,r.f])):r.hit||r.f;
    r.studyHit=hit;r.studyArea=hit?t.area(hit):0;
   }catch{r.studyArea=0;r.studyHit=null;data.errors++}
  }
 }
 for(const r of data.rows){
  r.studioPoint??=t.pointOnFeature(r.f);r.box??=t.bbox(r.f);
 }
 const safePiece=(p)=>p&&t.area(p)>.01;
 for(const [i,op] of s.ops.entries()){
  let count=0;
  const p=op.kind==='polygon'?polygon(t,op.points):null,b=p?t.bbox(p):null;
  const candidates=p?data.rows:op.ids.map(x=>byId.get(x)).filter(Boolean);
  for(const r of candidates){
   const a=r.box;
   if(b&&(a[0]>=b[2]||a[2]<=b[0]||a[1]>=b[3]||a[3]<=b[1]))continue;
   try{
    let hit=r.f;
    if(p){
     if(!op.method){
      if(r.part||!t.booleanPointInPolygon(r.studioPoint,p))continue;
     }else{
      opMemo.get(op)||opMemo.set(op,new WeakMap());
      const memo=opMemo.get(op);
      if(!memo.has(r))memo.set(r,t.intersect(fc([p,r.f])));
      hit=memo.get(r);
      if(!safePiece(hit))continue;
      if(op.method==='inside'&&t.area(hit)<r.whole-.01)continue;
     }
    }else if(op.method==='exact'){hit=r.studyHit;if(!safePiece(hit))continue}
    if(op.method==='inside'&&op.kind==='lots'&&r.studyArea<r.whole-.01)continue;
    if(op.method==='exact'&&t.area(hit)<r.whole-.01){
     const old=[];
     for(const prev of parts.get(r)||[]){
      const rest=t.difference(fc([prev.hit,hit]));
      if(safePiece(rest))old.push({...prev,hit:rest});
     }
     if(op.zone)old.push({op,i,hit});parts.set(r,old);
    }else parts.set(r,op.zone?[{op,i,hit:r.f}]:[]);
    count++;
   }catch{data.errors++}
  }
  hits.push(count);
 }
 const whole=[];
 for(const r of data.rows){
  const entries=parts.get(r)||[];
  if(!entries.length){if(!r.part||s.method==='snap'&&r.inside<r.whole-.01)whole.push(r);continue}

  for(const {op,i,hit} of entries){
   const frac=Math.min(1,t.area(hit)/r.whole),split=t.area(hit)<r.whole-.01;
   const id=split?r.id+'@'+i:r.id;
   const size=(r.f.properties.LotArea||r.whole*10.763910417)*frac;
   const site=split?{...r,id,source:r.id,split:true,frac,part:false,hit,inside:t.area(hit),whole:t.area(hit),f:t.feature(hit.geometry,{...r.f.properties,LotArea:size})}:{...r,source:r.id,part:false,hit:r.f,inside:r.whole,frac:1};
   if(!split){whole.push(r)}
   sites.push(site);plans.set(id,op.zone);if(op.overlay)overlays.set(id,op.overlay);
  }
 }
 applyTransit(data,t,whole);
 const assigned=new Set(sites.map(r=>r.id));
 for(const r of whole)if(plans.has(r.id)&&!assigned.has(r.id))sites.push({...r,source:r.id,part:false,hit:r.f,inside:r.whole,frac:1});
 data.colors??=new Map();
 data.faces=sites;
 data.assigned=new Set(sites.map(r=>r.source));
 data.excluded=new Set(s.excluded);
 data.sites=sites.filter(r=>!data.excluded.has(r.source));
 // Explicit study sites outside amendments retain their mapped district.
 for(const id of s.included){
  const r=byId.get(id);
  if(!r||data.assigned.has(id)||data.excluded.has(id))continue;
  const p=r.f.properties,codes=HYZoning.overlayCodes(p);
  const valid=!p.ZoneDist2&&p.SplitZone!=='Y'&&codes.length<=1&&overlayOK(p.ZoneDist1,codes[0]);
  plans.set(id,valid&&districts.includes(p.ZoneDist1)?p.ZoneDist1:'Unverified');
  if(valid&&codes.length)overlays.set(id,codes[0]);
  data.sites.push({...r,source:id,hit:r.f,inside:r.whole,part:false,frac:1,mapped:true});
 }
 for(const d of plans.values())if(!data.colors.has(d))data.colors.set(d,palette[data.colors.size%palette.length]);
 data.selected??=new Set();
 data.membership=new Map(s.groups.flatMap((g,i)=>g.map(id=>[id,i])));
 return hits;
}
const opMemo=new WeakMap();
function jobs(data,t){
 const s=state(data),out=[],groups=new Map();
 for(const r of data.sites){
  const d=data.plans.get(r.id),o=data.overlays.get(r.id)||'';
  const group=data.membership.get(r.source);
  if(group==null||r.split){out.push({r,d,o,members:[r]});continue}
  const k=[group,String(r.source).slice(0,6),d,o].join('/');
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push(r);
 }
 for(const group of groups.values()){
  const first=group[0],d=data.plans.get(first.id),o=data.overlays.get(first.id)||'';
  const solo=r=>out.push({r,d,o,members:[r]});
  const index=data.membership.get(first.source);
  if(index!=null&&group.length!==s.groups[index].length){group.forEach(solo);continue}
  if(group.length===1){solo(first);continue}
  const pending=[];
  try{
   const merged=t.flatten(t.union(fc(group.map(r=>r.f))));
   if(index!=null&&merged.features.length!==1)throw Error('Disconnected');
   const taken=new Set();
   for(const f of merged.features){
    const members=group.filter(r=>!taken.has(r)&&t.booleanPointInPolygon(r.studioPoint,f));
    if(!members.length)continue;
    members.forEach(r=>taken.add(r));
    if(members.length===1){pending.push({r:members[0],d,o,members});continue}
    const sum=members.reduce((v,r)=>v+(r.f.properties.LotArea||r.whole*10.76391),0);
    const reason=members.find(r=>r.regulatory?.reason)?.regulatory.reason|| (members.some(r=>!r.regulatory||r.f.properties.SPDist1||r.f.properties.SPDist2||r.f.properties.ZoneDist2||r.f.properties.SplitZone==='Y'||!(r.f.properties.LotArea>0))?'Check assemblage members':'');
    const r={id:members.map(x=>x.id).join('+'),f:t.feature(f.geometry,{...first.f.properties,LotArea:sum}),regulatory:{reason},whole:t.area(f)};
    pending.push({r,d,o,members});
   }
   if(taken.size!==group.length)throw Error();
   out.push(...pending);
  }catch{group.forEach(solo)}
 }
 return out;
}
function estimate(data){
 const s=state(data),rows=records(data),ids=new Set(),measured=rows.filter(r=>r.standard_residential_far!==null);
 let existing=0,unknown=0;
 for(const r of data.sites){
  if(ids.has(r.source))continue;ids.add(r.source);
  if(r.split||!Number.isFinite(r.f.properties.UnitsRes))unknown++;else existing+=r.f.properties.UnitsRes;
 }
 const sf=measured.reduce((n,r)=>n+r.residential_zfa_sf,0);
 const units=measured.length?Math.floor(sf/s.unit):null;
 return {rows,sf,units,delta:unknown||measured.length!==rows.length||units===null?null:units-existing,unknown:rows.length-measured.length};
}
function snapshot(data){const s=state(data);return {...settings(s),ops:copy(s.ops),zone:s.zone}}
function restore(data,raw,t){data.studio=validate(data,raw,t);derive(data,t);return data}
function change(data,ops){
 const s=state(data);if(ops.length>1000)throw Error('Scenario has too many actions; clear an action first.');s.undo.push(checkpoint(s));if(s.undo.length>50)s.undo.shift();s.ops=ops;s.redo=[];
}
function checkpoint(s){return {ops:s.ops,boundary:s.boundary,excluded:s.excluded,included:s.included,groups:s.groups,merge:s.merge,tod:s.tod}}
function history(data,redo){const s=state(data),from=redo?s.redo:s.undo,to=redo?s.undo:s.redo;if(!from.length)return;to.push(checkpoint(s));Object.assign(s,from.pop())}
const forms={standard:'Full footprint',slim:'Slender',podium:'Stepped',low:'Lower rise'};
const targets=['R6A','R7A','R7X','R8A','R9A','R10'];
const supports=d=>Object.hasOwn(HYZoning.standardFAR,d)||Object.hasOwn(lowFAR,d);
const overlayOK=(d,o)=>!o||supports(d)&&/^C[12]-[1-5]$/.test(o);
function defaults(){return {excluded:[],included:[],groups:[],method:'snap',merge:false,unit:1000,concept:true,form:'standard',overlay:'',strict:true,tod:false,radius:.25,target:'R8A',stations:[]}}
function settings(raw){
 const a={...defaults(),...raw};
 if(!['snap','exact','inside'].includes(a.method)||typeof a.merge!=='boolean'||typeof a.concept!=='boolean'||!Number.isFinite(a.unit)||a.unit<200||a.unit>5000||!Object.hasOwn(forms,a.form)||typeof a.strict!=='boolean'||typeof a.tod!=='boolean'||![.25,.5,.75].includes(a.radius)||!targets.includes(a.target)||!overlayOK(a.zone,a.overlay)||!Array.isArray(a.stations)||a.stations.length>600)throw Error('Invalid settings');
 const stations=a.stations.map(v=>{
  if(!Array.isArray(v)||v.length!==3||!Number.isFinite(v[0])||!Number.isFinite(v[1])||v[0]<-74.4||v[0]>-73.6||v[1]<40.45||v[1]>40.95||typeof v[2]!=='string'||v[2].length>120)throw Error('Invalid station');
  return v.slice()
 });
 if(!Array.isArray(a.groups)||a.groups.length>2500)throw Error('Invalid assemblages');
 return {boundary:a.boundary?copy(a.boundary):null,work:a.work==="study"?"study":"map",excluded:a.excluded,included:a.included,groups:a.groups,method:a.method,merge:false,unit:a.unit,concept:a.concept,form:a.form,overlay:a.overlay,strict:true,tod:a.tod,radius:a.radius,target:a.target,stations};
}
async function fetchStops(t,data,signal){
 const [w,s,e,n]=t.bbox(data.poly);
 const geometry=JSON.stringify({xmin:w-.016,ymin:s-.013,xmax:e+.016,ymax:n+.013,spatialReference:{wkid:4326}});
 for(const url of ['https://services.arcgis.com/5e8P2PHwGNSRUvq3/ArcGIS/rest/services/New_York_City_Region_Transit_Layers/FeatureServer/0/query',SERVICE_ROOT+'SubwayStations_share/FeatureServer/0/query']){
  try{
   const result=await request(url,{...gisParams(geometry,'esriGeometryEnvelope'),outFields:'*'},signal);
   if(HYGeo.incomplete(result))continue;
   const points=new Map();
   for(const f of result.features){
    if(f.geometry?.type!=='Point')continue;
    const [x,y]=f.geometry.coordinates,p=f.properties||{};
    points.set(x+','+y,[x,y,String(p.stop_name||p.station_name||p.name||p.NAME||p.STOP_NAME||'Subway').slice(0,120)]);
   }
   if(points.size)return settings({zone:'R7A',stations:[...points.values()]}).stations;
   if(url.includes('SubwayStations_share'))return [];
  }catch{if(signal.aborted)return []}
 }
 throw Error('Station service unavailable. Toggle TOD to retry.');
}
function applyTransit(data,t,whole){
 const s=state(data);data.transit=new Map();data.rings=[];data.nearby=0;
 if(!s.tod)return;
 const target=HYZoning.standardFAR[s.target];
 for(const [x,y,name] of s.stations){
  const center=[x,y],ring=t.circle(center,s.radius,{steps:64,units:'miles'});
  if(!t.booleanIntersects(ring,data.study||data.poly))continue;
  data.rings.push(ring,t.point(center,{name}));
  for(const r of whole){
   if(r.studyArea<=.01)continue;
   const dist=t.distance(center,r.studioPoint,{units:'miles'});
   if(dist>s.radius||dist>=(data.transit.get(r.id)?.distance??Infinity))continue;
   const d=data.plans.get(r.id)||r.f.properties.ZoneDist1;
   const far=lowFAR[d]??HYZoning.standardFAR[d];
   const boost=Number.isFinite(far)&&far<target&&!r.f.properties.ZoneDist2&&r.f.properties.SplitZone!=='Y'&&!['07','08','09'].includes(String(r.f.properties.LandUse).padStart(2,'0'));
   data.transit.set(r.id,{name,distance:dist,boost,prior:d});
  }
 }
 for(const [id,meta] of data.transit)if(meta.boost){
  const row=data.index.get(id);
  if(!data.plans.has(id)){
   const codes=HYZoning.overlayCodes(row.f.properties);
   if(codes.length===1&&overlayOK(s.target,codes[0]))data.overlays.set(id,codes[0]);
  }
  data.plans.set(id,s.target);data.nearby++;
 }
}
function records(data){
 const out=[],s=state(data);
 for(const r of data.sites){
  const d=data.plans.get(r.id);if(!d)continue;
  const p=r.f.properties,o=data.overlays.get(r.id)||'',l=HYZoning.districtLimits(d,o,'no');
  const v=l&&!(lowFAR[d]&&o)?HYZoning.areaCapacity([r],d,o,'no').lots[0]:null;
  const size=Number.isFinite(p.LotArea)&&p.LotArea>0?p.LotArea:r.whole*10.763910417;
  const low=lowFAR[d]!=null,conditional=l?.mihMappingRequired;
  const res=conditional?null:low?lowFAR[d]:l?l.residential??0:null;
  const com=conditional?null:low&&o?(/^R[12]/.test(d)||/^R3/.test(d)&&d!=='R3-2'?1:d==='R3-2'?1.6:2):l?l.commercial??0:null;
  const cf=conditional?null:low&&o?(/^R[12]/.test(d)?.5:com):v?.proposed.facility??null;
  const baseLow=r.regulatory&&!r.regulatory.reason&&v?.reason==='Unsupported mapped district'&&!HYZoning.overlayCodes(p).length?lowFAR[p.ZoneDist1]:null;
  const base=baseLow??(r.regulatory&&v?.change.residential!=null?v.base.residential:null);
  const meta=data.transit.get(r.id),audit=data.audit?.get(r.id);
  const screen=data.draft||{},vUnits=p.UnitsRes,rate=screen.share??100;
  const eligible=!r.split&&r.regulatory&&!r.regulatory.reason&&res>0&&p.LotArea>0&&Number.isFinite(vUnits)&&vUnits>=0&&Number.isFinite(p.BldgArea)&&p.BldgArea>=0&&/^(0[1-6]|10|11)$/.test(String(p.LandUse).padStart(2,'0'))&&!p.ZoneDist2&&p.SplitZone!=='Y'&&!p.SPDist1&&p.LotArea>=Number(screen.minArea??5000)&&vUnits<=Number(screen.maxUnits??5)&&p.BldgArea*100<=size*res*Number(screen.maxBuilt??50)&&Math.floor(size*res/s.unit)>vUnits;
  const flags=[r.mapped?'Included at mapped zoning':r.part||data.index.get(r.source)?.studyArea<r.whole-.01?'Check study extent':'',l?.variable?'Wide-street uplift omitted':'',r.split?'Exact portion only. Verify split-lot rules':'',audit?.site?'Hypothetical assemblage. Gross sf prorated by area':'',data.partial||data.skipped?'Incomplete inventory':'',!r.regulatory?'Geography unchecked':r.regulatory.reason,low?'Standard FAR only':!l?'Map only':baseLow!=null?'Low-density baseline FAR only':v?.reason,conditional?'MIH mapping required':'',o?'Full-lot overlay assumed. Check use and depth':'',!(p.LotArea>0)?'Measured area':'',meta?.boost?'Hypothetical TOD':''].filter(Boolean);
  const sf=n=>n==null?null:n*size;
  out.push({bbl:String(r.source),piece:r.id,screen_candidate:!!eligible,screen_net_units:eligible?(Math.floor(size*res/s.unit)-vUnits)*rate/100:0,lot_fraction:r.frac,assumed_sf_per_unit:s.unit,capacity_unit_equivalents:res==null?null:sf(res)/s.unit,modeled_unit_equivalents:audit?.sf==null||audit.sketch?null:audit.sf/s.unit,assembly:audit?.site||'',mapped_district:p.ZoneDist1||'',mapped_overlay:HYZoning.overlayCodes(p).join('/'),proposed_district:d,proposed_overlay:o,lot_sf:size,standard_residential_far:res,standard_commercial_far:com,industrial_far:l?.industrial??null,community_facility_far:cf,residential_zfa_sf:sf(res),commercial_zfa_sf:sf(com),industrial_zfa_sf:sf(l?l.industrial??0:null),facility_zfa_sf:sf(cf),mapped_residential_zfa_sf:sf(base),delta_residential_zfa_sf:base!=null&&res!=null?sf(res-base):null,existing_building_sf:r.split?null:p.BldgArea??null,existing_units:r.split?null:p.UnitsRes??null,review:[...new Set(flags)].join(' | '),tod:!!meta?.boost,prior_zone:meta?.prior||'',station:meta?.name||'',distance_miles:meta?.distance??null,radius_miles:s.tod?s.radius:null,form:forms[s.form],unrealized_residential_far:audit?.unrealized==null?null:audit.unrealized/size,unrealized_residential_sf:audit?.unrealized??null,amber_envelope_sf:audit?.envelopeSF??null,fit:audit?.status||'Not evaluated',gross_sf:audit?.sf??null,roof_ft:audit?.roof??null,wall_ft:audit?.wall??null,street_ft:audit?.width??null,setback_ft:audit?.step??null,base_max_ft:l?.residential&&!l.low?l.standard[0]:null,roof_max_ft:l?.residential&&!l.low?l.standard[1]:null});
 }
 return out;
}
function fitSite(t,r,d,o,s,streets){
 const l=HYZoning.districtLimits(d,o,'no'),p=r.f.properties;
 const size=p.LotArea>0?p.LotArea:r.whole*10.763910417;
 const budget=l?.residential&&!l.mihMappingRequired&&size>0?size*l.residential:null;
 const fail=status=>({status,allowSketch:status==='Frontage unresolved',mass:[],budget,unrealized:budget});
 if(!l||l.low||!l.residential||l.mihMappingRequired)return fail('Residential bulk unsupported or conditional');
 if(r.split)return fail('Exact lot portion · check split regulations');
 if(s.strict&&(!r.regulatory||r.regulatory.reason||p.SPDist1||p.SPDist2||p.ZoneDist2||p.SplitZone==='Y'||!(p.LotArea>0)))return fail(r.regulatory?.reason||'Verify mapped conditions or lot area');
 let mass;
 try{mass=HYZoning.frontageSite(t,r.f,l,size,streets,s.form)}catch{return fail('Invalid site geometry')}
 if(!mass?.length)return fail(mass?'No usable floor plate fits':'Frontage unresolved');
 const a=mass[0].properties,sf=mass.reduce((n,f)=>n+f.properties.sf,0);
 if(!(sf>0&&sf<=size*l.residential+.01&&a.roof<=l.standard[1]&&a.wall<=l.standard[0]&&a.step>=(a.width>=75?10:15)))return fail('Bulk check failed');
 // §23-431(b) stops at the roof on short buildings. §23-433 still
 // requires a setback at or above the minimum if there is an upper wall.
 if(a.wall<Math.min(a.roof,l.minBase))return fail('Below minimum base height');
 return {status:'Conceptual residential fit',mass,sf,budget,unrealized:Math.max(0,budget-sf),roof:a.roof,wall:a.wall,yard:a.yard,upperYard:a.upperYard,width:a.width,step:a.step};
}
function toolOptions(box,seed){
 const zone=box.querySelector('.ds-zone'),overlay=box.querySelector('.ds-overlay');
 for(const [title,start] of [['Residential','R'],['Commercial','C'],['Manufacturing','M']]){
  const g=document.createElement('optgroup');g.label=title;
  for(const d of districts.filter(d=>d.startsWith(start)))g.append(new Option(d+(lowFAR[d]?' · FAR only':mapOnly.includes(d)?' · map only':''),d));
  zone.append(g);
 }
 for(const c of ['C1','C2'])for(let i=1;i<=5;i++)overlay.add(new Option(c+'-'+i,c+'-'+i));
 zone.value=seed.zone;overlay.value=seed.overlay||'';
}
const choices=`<div class="ds-pair"><label>District<select class="ds-zone"></select></label><label>Commercial overlay<select class="ds-overlay"><option value="">None</option></select></label></div>`;
const methodSelect=`<select class="ds-methodSel" aria-label="Boundary selection"><option value="snap">Snap to lots</option><option value="exact">Exact boundary</option><option value="inside">Fully inside</option></select>`;
const modes='<div class="ds-row ds-work"><button data-work="study">Development Study</button><button data-work="map">Zoning Map Amendment</button></div>';
function workflow(root,key){
 root.dataset.work=key;
 for(const b of root.querySelectorAll('button[data-work]'))b.setAttribute('aria-pressed',String(b.dataset.work===key));
}
function starter(box,seed,onPan){
 box.innerHTML=modes+`<div class="ds-row"><button data-tool="draw">✎ Draw</button><button data-tool="pan">✥ Pan</button></div>`+choices+methodSelect+'<small class="ds-guidance"></small>';
 toolOptions(box,seed);
 const $=sel=>box.querySelector(sel),z=$('.ds-zone'),o=$('.ds-overlay'),method=$('.ds-methodSel');
 function setPan(v){onPan(v);$('[data-tool=draw]').setAttribute('aria-pressed',String(!v));$('[data-tool=pan]').setAttribute('aria-pressed',String(v))}
 function update(){
  o.disabled=!supports(z.value);if(o.disabled)o.value='';
  Object.assign(seed,{zone:z.value,overlay:o.value,method:method.value});
  $('.ds-guidance').textContent=({snap:'Includes each lot touched. Drag to pan or use Pan.',exact:'Counts the area inside your line. Split lots require review.',inside:'Only lots entirely inside the drawing qualify.'})[method.value];
 }
 for(const b of box.querySelectorAll('button[data-work]'))b.onclick=()=>{seed.work=b.dataset.work;sync()};
 function sync(){workflow(box,seed.work||'map');z.value=seed.zone;o.value=seed.overlay;method.value=seed.method;update();setPan(false);
 if(seed.work==='study')$('.ds-guidance').textContent='Draw the study boundary. Whole lots inside use mapped zoning. Select crossing lots to include them.'}
 z.onchange=o.onchange=method.onchange=update;
 $('[data-tool=draw]').onclick=()=>setPan(false);$('[data-tool=pan]').onclick=()=>setPan(true);
 sync();return {sync,setPan};
}
// Compare in CSS pixels. Keep exact source vertices and interpolate along the
// original geographic segment so two adjacent proposals share an edge.
function snap(coord,project,features){
 const p=project(coord);
 const [x0,y0]=coord;
 const bounds=project([x0+.001,y0]);
 const radius=.03/Math.max(.00001,Math.hypot(p.x-bounds.x,p.y-bounds.y));
 let best=null,score=11;
 for(const [label,f] of features){
  const g=f.geometry;
  if(!g)continue;
  for(const polygon of g.type==='Polygon'?[g.coordinates]:g.coordinates){
   for(const ring of polygon){
    let a;
    const close=(u,v,k,z)=>Math.min(u[k],v[k])<=z+radius&&Math.max(u[k],v[k])>=z-radius;
    for(let i=1;i<ring.length;i++){
     if(!close(ring[i-1],ring[i],0,x0)||!close(ring[i-1],ring[i],1,y0)){a=null;continue}
     a??=project(ring[i-1]);
     const b=project(ring[i]),x=b.x-a.x,y=b.y-a.y;
     const u=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)));
     const vertex=Math.hypot(p.x-b.x,p.y-b.y);
     const d=vertex<=9?vertex-10:Math.hypot(p.x-a.x-u*x,p.y-a.y-u*y);
     if(d<score){
      score=d;
      best={point:vertex<=9?ring[i].slice(0,2):[0,1].map(k=>ring[i-1][k]+u*(ring[i][k]-ring[i-1][k])),
       label:label+(vertex<=9?' vertex':' edge'),segment:[ring[i-1],ring[i]]};
     }
     a=b;
    }
   }
  }
 }
 return best;
}
function guide(surface,project){
 const badge=document.createElement('span');badge.className='ds-snap';badge.hidden=true;surface.append(badge);
 return hit=>{
  badge.hidden=!hit;
  if(hit){const p=project(hit.point);badge.style.left=p.x+'px';badge.style.top=p.y+'px';badge.textContent=hit.label}
 };
}
function mount({host,data,t,adapter,onChange,onSave}){
 const s=state(data),root=document.createElement('section');root.className='ds-studio';
 root.innerHTML=`
 ${modes}<div class="ds-key">Study perimeter navy · Proposal dashed · Cyan selected · Red excluded · District color = illustrative fit · <b>Amber</b> approximate inset only</div>
 <div class="ds-head"><div class="ds-kpi"><b>—</b><span>Potential homes</span></div><div class="ds-kpi"><b>—</b><span>Net vs existing</span></div><div class="ds-kpi"><b>—</b><span>3D estimate</span></div></div>
 <div class="ds-title"><span class="ds-count"></span><label><input class="ds-unit" type="number" min="200" max="5000" step="25"> sf / unit</label></div>
 <div class="ds-inspect" hidden></div>
 <div class="ds-row ds-tools"><button data-action="select">Select</button><button data-action="draw" title="Draw or resume a polygon (D)">✎ Draw</button><button data-action="paint" title="Drag over lots (B)">Brush</button><button data-action="pan" title="Pan (H) or hold Space">✥ Pan</button></div>
 <div class="ds-sites">
 <div class="ds-row"><button data-action="include">Include / restore</button><button data-action="exclude">Exclude</button><button data-action="clear">Clear selection</button></div>
 <div class="ds-row"><button data-action="join">Assemble</button><button data-action="remove">Remove lot</button><button data-action="dissolve">Dissolve</button></div>
 <small class="ds-site-status"></small></div>
 <div class="ds-edit" hidden><span class="ds-draft-status"></span><div class="ds-row"><button data-action="vertex">Undo point</button><button class="ds-primary" data-action="finish">Finish</button><button data-action="cancel">Discard</button></div></div>
 <div class="ds-row ds-history"><button data-action="undo">↶ Undo</button><button data-action="redo">↷ Redo</button><button data-action="reset">Reset scenario</button></div>
 <div class="ds-amend"><div class="ds-swatches"></div>`+choices+`
 <button class="ds-token" draggable="true"></button><div class="ds-rule"></div>
 <div class="ds-pair"><label>Draw selection`+methodSelect+`</label><label>Brush &amp; drop<select class="ds-scope"><option value="lot">One lot</option><option value="block">Tax block</option><option value="zone">Same district</option></select></label></div>
 <div class="ds-row"><button data-action="last">Replace last</button><button data-action="all">Fill study</button></div>
 <div class="ds-message" role="status"></div><div class="ds-ops"></div></div>
 <div class="ds-pair"><label>Massing<select class="ds-form"></select></label><button data-action="boundary">Edit study boundary</button></div>
 <label class="ds-check"><input type="checkbox" class="ds-tod"> TOD · test subway density</label>
 <div class="ds-transit" hidden><div class="ds-pair"><label>Station radius<select class="ds-radius"><option value="0.25">¼ mile</option><option value="0.5">½ mile</option><option value="0.75">¾ mile</option></select></label><label>Raise to<select class="ds-target"></select></label></div><small class="ds-todstatus"></small></div>
 <label class="ds-check"><input type="checkbox" class="ds-concept"> Show unverified envelopes in amber</label>
 <div class="ds-summary"></div>
 <div class="ds-row ds-exports"><button data-action="save">Save study</button><button data-action="csv">CSV</button><button data-action="geo">GeoJSON</button></div>
 <details class="ds-screen"><summary>Soft-site estimate</summary><div class="ds-pair"><label>Min lot sf<input type="number" data-filter="minArea" min="0" max="1000000000"></label><label>Max built % of proposed<input type="number" data-filter="maxBuilt" min="0" max="100"></label><label>Max existing units<input type="number" data-filter="maxUnits" min="0" max="1000000000"></label><label>Redevelopment %<input type="number" data-filter="share" min="0" max="100"></label></div><div class="ds-yield"></div><small>Separate whole-lot screen. Excludes unknown or conflicting data, transport, institutions, open space and sites without a unit gain. Assumed redevelopment share is applied to net gains.</small></details>
 <details class="ds-method"><summary>Assumptions &amp; zoning sources</summary>
 <p>Potential homes divide known standard residential floor area by the selected sf/unit. Net subtracts reported existing homes on those lots, where comparable. The 3D estimate divides fitted gross residential plates by the same assumption. Rounded down across the study. Full redevelopment, no retail deduction, no affordability bonus, no wide-street increase. These are scenarios, not forecasts or legal dwelling-unit limits.</p>
 <p>Snap takes any intersected lot over 0.01 m². Exact counts only drawn portions, weighted by reported lot area. Overlaps go to the last action. Unassigned remainders are excluded. Verify §§77-11 and 77-22 and zoning-lot boundaries. Brush and drop always assign full lots in the study. Assemble joins selected adjacent whole lots with the same district and overlay. A broken or mixed group is modeled separately. No ownership or merger rights assumed.</p>
 <p>10 ft floors. Street matching estimates frontage, yard and setback. Amber envelopes use approximate inset plates. Street walls, yards and frontage require review. C1/C2 commercial capacity is separate. TOD is hypothetical and uses straight-line distance from subway points to representative lot points. Known split lots, transport, public institutions and open space are excluded from TOD.</p>
 <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-22" target="_blank" rel="noopener">FAR §23-22</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-432" target="_blank" rel="noopener">Height §23-432</a> · <a href="https://zr.planning.nyc.gov/article-iii/chapter-3/33-121" target="_blank" rel="noopener">Overlays §33-121</a> · <a href="https://zr.planning.nyc.gov/article-vii/chapter-7/77-22" target="_blank" rel="noopener">Split lots §77-22</a></details>`;
 host.append(root);
 const $=sel=>root.querySelector(sel),btn=a=>$('[data-action="'+a+'"]'),zone=$('.ds-zone');
 toolOptions(root,s);zone.add(new Option('Restore mapped zoning',''));zone.value=s.zone;
 const screen=data.draft??={};
 for(const control of root.querySelectorAll('[data-filter]')){
  const key=control.dataset.filter;screen[key]??=({minArea:5000,maxBuilt:50,maxUnits:5,share:100})[key];control.value=screen[key];
  control.oninput=()=>{if(control.value!==''&&control.checkValidity()){screen[key]=control.valueAsNumber;metrics()}};
  control.onchange=()=>{control.value=screen[key]};
 }
 const method=$('.ds-methodSel'),unit=$('.ds-unit'),concept=$('.ds-concept');
 let mode='',points=[],editing=-1,hits=[],active=true,pending=null,paused='',painting=null,frame=0;
 const overlay=$('.ds-overlay'),form=$('.ds-form'),tod=$('.ds-tod'),radius=$('.ds-radius'),target=$('.ds-target'),message=$('.ds-message');
 for(const [k,label] of Object.entries(forms))form.add(new Option(label,k));
 for(const d of targets)target.add(new Option(d,d));
 for(const b of root.querySelectorAll('button[data-work]'))b.onclick=()=>{
  stop();s.work=b.dataset.work;sync();setMode(s.work==='study'?'select':'');
 };
 function sync(){
  workflow(root,s.work||'map');
  if(mode!=='draw'){zone.value=s.zone;overlay.value=s.overlay}
  overlay.disabled=!supports(zone.value);if(overlay.disabled)overlay.value='';
  form.value=s.form;method.value=s.method;concept.checked=s.concept;unit.value=s.unit;tod.checked=s.tod;radius.value=s.radius;target.value=s.target;
  $('.ds-transit').hidden=!s.tod;
  $('.ds-token').textContent=zone.value?'⠿  Drag '+zone.value+(overlay.value?' + '+overlay.value:'')+' onto map':'⠿  Drag to restore mapped zoning';
  const d=zone.value,l=HYZoning.districtLimits(d,overlay.value,'no');
  $('.ds-rule').textContent=!d?'Remove the proposed assignment':lowFAR[d]?'Residential FAR '+lowFAR[d]+' · capacity only':!l?'Map only':l.mihMappingRequired?'Conditional · verify MIH requirements':l.residential&&!l.low?'Res FAR '+l.residential+' · Base '+l.minBase+'–'+l.standard[0]+' ft · Max '+l.standard[1]+' ft'+(l.commercial?' · Com FAR '+l.commercial:''):'Capacity only · no 3D fit';
  for(const b of root.querySelectorAll('[data-district]'))b.setAttribute('aria-pressed',String(zone.value===b.dataset.district));
  $('.ds-todstatus').textContent=s.tod?(loading?'Checking nearby subway stations…':s.stations.length?data.nearby+' lots raised · '+data.transit.size+' within radius · hypothetical': 'No stations found near this study.'):'';
 }
 function choose(d,o=overlay.value){
  zone.value=d;overlay.value=overlayOK(d,o)?o:'';s.zone=d;s.overlay=overlay.value;sync();
  message.textContent=mapOnly.includes(d)?'Map only. No capacity or massing.':lowFAR[d]?'FAR only. No 3D bulk model.':s.overlay?'Pink lot edges · separate commercial ceiling.':'';
 }
 let loading=false,lookup,dragZone=null;
 function token(node,get){
  node.draggable=true;
  node.ondragstart=e=>{dragZone=get();e.dataTransfer.setData('text/plain',dragZone||'Restore');e.dataTransfer.effectAllowed='copy'};
  node.ondragend=()=>{dragZone=null};
 }
 for(const d of ['R6B','R6A','R7A','R7X','R8A','C4-5X']){
  const b=document.createElement('button');b.dataset.district=d;b.textContent=d;b.title='Select or drag '+d+' to map';b.onclick=()=>choose(d);token(b,()=>d);$('.ds-swatches').append(b)
 }
 token($('.ds-token'),()=>zone.value);$('.ds-token').onclick=()=>btn('paint').click();
 const surface=adapter.surface;
 const guidePoint=adapter.guide;
 function nearby(coord){
  const [x,y]=coord,features=[];
  for(const r of data.rows){
   const [w,s,e,n]=r.box;
   if(x>=w-.0002&&x<=e+.0002&&y>=s-.0002&&y<=n+.0002)features.push(['Lot',r.f]);
  }
  for(const f of data.sources?.zoning||[])features.push(['Zoning',f]);
  for(const op of s.ops)if(op.points)features.push(['Proposal',{geometry:{type:'Polygon',coordinates:[[...op.points,op.points[0]]]}}]);
  return snap(coord,adapter.project,features);
 }
 function drag(e){if(dragZone!==null){e.preventDefault();e.dataTransfer.dropEffect='copy'}}
 function drop(e){
  if(dragZone===null||root.closest('.presenting'))return;
  e.preventDefault();const d=dragZone;dragZone=null;
  const coord=adapter.coord(e);stop();choose(d);assign(coord,$('.ds-scope').value)
 }
 surface.addEventListener('dragover',drag);surface.addEventListener('drop',drop);
 function pick(coord,scope){
  const point=t.point(coord),[x,y]=coord,row=data.rows.find(r=>x>=r.box[0]&&x<=r.box[2]&&y>=r.box[1]&&y<=r.box[3]&&t.booleanPointInPolygon(point,r.f));
  if(!row)return [];
  const current=r=>data.plans.get(r.id)||r.f.properties.ZoneDist1;
  return (scope==='lot'?[row]:data.rows.filter(r=>scope==='block'?String(r.id).slice(0,6)===String(row.id).slice(0,6):current(r)===current(row))).map(r=>String(r.id));
 }
 function assign(coord,scope){
  const ids=pick(coord,scope);
  if(!ids.length){message.textContent='Drop on a study lot. Use Draw to add a new area.';return}
  act([...s.ops,{kind:'lots',zone:s.zone,overlay:s.overlay,ids}])
 }
 function stroke(e){
  if(!painting)return;
  const ids=new Set(),a=painting.lastPoint||[e.clientX,e.clientY],dx=e.clientX-a[0],dy=e.clientY-a[1],steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/5));
  for(let i=1;i<=steps;i++)for(const id of pick(adapter.coord({clientX:a[0]+dx*i/steps,clientY:a[1]+dy*i/steps}),$('.ds-scope').value))ids.add(id);
  Object.defineProperty(painting,'lastPoint',{value:[e.clientX,e.clientY],writable:true,configurable:true});
  const last=painting.ids.length;
  for(const id of ids)if(!painting.ids.includes(id))painting.ids.push(id);
  if(painting.ids.length===last)return;
  if(!last)change(data,[...s.ops,painting]);
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;refresh(true)});
 }
 function down(e){
  if(root.closest('.presenting')||mode!=='paint'||e.button!==0||s.ops.length>=1000||e.target.closest('.leaflet-control,.maplibregl-ctrl,.leaflet-marker-icon'))return;
  e.preventDefault();e.stopImmediatePropagation();surface.setPointerCapture(e.pointerId);
  painting={kind:'lots',zone:s.zone,overlay:s.overlay,ids:[]};stroke(e);
 }
 function up(){
  if(!painting)return;
  message.textContent=painting.ids.length?painting.ids.length+' lots brushed. Drag again or press H to pan.':'Brush over a study lot or draw a new area.';
  painting=null;
 }
 const events=new AbortController();
 surface.addEventListener('pointermove',e=>{
  if(mode==='draw'&&!pending)guidePoint(e.altKey?null:nearby(adapter.coord(e)));
 },{signal:events.signal});
 for(const [k,fn] of Object.entries({pointerdown:down,pointermove:stroke,pointerup:up,pointercancel:up,lostpointercapture:up}))surface.addEventListener(k,fn,{capture:true,signal:events.signal});
 async function transit(){
  lookup?.abort();s.tod=tod.checked;loading=false;
  if(!s.tod||s.stations.length){refresh(true);return}
  const controller=lookup=new AbortController();loading=true;refresh(true);
  try{
   const stops=await fetchStops(t,data,controller.signal);
   if(!active||controller.signal.aborted)return;
   s.stations=stops;
  }catch(err){if(controller.signal.aborted)return;s.tod=false;message.textContent=err.message}
  if(active&&!controller.signal.aborted){loading=false;refresh(true)}
 }
 tod.onchange=transit;
 for(const [control,key] of [[form,'form'],[radius,'radius'],[target,'target'],[concept,'concept']])control.onchange=()=>{
  s[key]=control===radius?Number(control.value):control===concept?control.checked:control.value;
  message.textContent='';
  refresh(true);
 };
 method.onchange=()=>{s.method=method.value;message.textContent='Selection applies to the next shape, Fill study or Replace last.'};
 unit.oninput=()=>{if(unit.valueAsNumber>=200&&unit.valueAsNumber<=5000){s.unit=unit.valueAsNumber;metrics();adapter.units?.();}};
 unit.onchange=()=>{unit.value=s.unit;onChange?.(true)};
 zone.onchange=()=>choose(zone.value);overlay.onchange=()=>choose(zone.value);
 function setMode(next){
  if(editing!==-2&&['draw','paint'].includes(next)){s.work='map';workflow(root,'map')}
  guidePoint(null);up();mode=next;root.dataset.mode=mode;
  for(const a of ['select','paint','draw','pan'])btn(a).setAttribute('aria-pressed',String((mode||'pan')===a));
  $('.ds-edit').hidden=mode!=='draw'&&!points.length;adapter.mode(mode);
  if(!points.length)adapter.draft([],()=>{});
  if(mode==='draw')draft();
 }
 function draft(){
  adapter.draft(points,(i,p)=>{points[i]=nearby(p)?.point||p;draft()});
  $('.ds-draft-status').textContent=(editing===-2?'Study · ':'')+points.length+' points · '+(points.length<3?'Shift-click traces an edge · Alt bypasses snap':'drag to adjust, Enter to apply');
  btn('finish').disabled=points.length<3||!!pending;btn('vertex').disabled=!points.length||!!pending;
 }
 function startDraw(i=-1){
  if(i>=0){editing=i;points=copy(s.ops[i].points);s.method=s.ops[i].method||'snap';choose(s.ops[i].zone,s.ops[i].overlay||'')}
  setMode('draw');message.textContent='';
 }
 function stop(){pending?.abort();pending=null;points=[];editing=-1;setMode('');sync()}
 function act(ops){
  if(ops.length>1000){message.textContent='Save or clear before adding more actions.';return}
  message.textContent='';change(data,ops);stop();refresh(true);
 }
 async function finish(){
  if(pending)return;
  const op={kind:'polygon',zone:zone.value,overlay:overlay.value,method:s.method,points:copy(points)};
  try{
   const p=polygon(t,points);
   if(t.difference(fc([p,data.poly]))){
    const ac=pending=new AbortController();message.textContent='Adding lots and checking zoning…';draft();
    await window.areaWorkspace.extend(data,p,ac.signal);
    if(!active||ac.signal.aborted)return;
    pending=null;
   }
   if(editing===-2){
    change(data,s.ops);s.boundary=copy(points);stop();refresh(true);return;
   }
   const ops=s.ops.slice(),index=editing<0?ops.length:editing;
   ops[index]=op;act(ops);
   if(!hits[index])message.textContent='No qualifying lots. Try Snap to lots or adjust the corners.';
   if(s.tod&&!s.stations.length)transit();
  }catch(err){if(!active||!pending&&mode!=='draw')return;pending=null;draft();message.textContent=err.message||'Check the boundary and retry.'}
 }
 function metrics(){
  const {rows,sf,units,delta,unknown}=estimate(data);inspect(rows);
  for(const input of root.querySelectorAll('[data-filter]'))if(input!==document.activeElement)input.value=screen[input.dataset.filter];
  $('.ds-yield').textContent=rows.filter(r=>r.screen_candidate).length+' candidate lots · '+fmt(rows.reduce((sum,r)=>sum+r.screen_net_units,0))+' estimated net homes';
  const k=root.querySelectorAll('.ds-kpi b');
  k[0].textContent=fmt(units)+(unknown?'*':'');k[1].textContent=delta>0?'+'+fmt(delta):fmt(delta);
  const modeled=data.audit&&[...data.audit.values()].filter(v=>v.sf&&!v.sketch);
  k[2].textContent=modeled?.length?fmt(Math.floor(modeled.reduce((a,v)=>a+v.sf,0)/s.unit)):'—';
  $('.ds-count').textContent=new Set(data.sites.map(r=>r.source)).size+' sites · '+data.assigned.size+' rezoned';
  const total=key=>rows.reduce((a,r)=>a+(r[key]??0),0);
  $('.ds-summary').textContent=!rows.length?'Draw a shape or fill the study to start.':(unknown===rows.length?'No residential model':fmt(sf)+' sf residential ZFA')+' · '+fmt(total('commercial_zfa_sf'))+' sf commercial (separate)'+(unknown?' · * '+unknown+' unknown':'')+(data.sites.some(r=>r.split)?' · Split portions only':'')+' · Full redevelopment. Modeled housing excludes amber envelopes.';
  if(rows.length&&rows.every(r=>r.delta_residential_zfa_sf!=null))$('.ds-summary').textContent+=' Change in residential capacity vs mapped '+fmt(total('delta_residential_zfa_sf'))+' sf.';
  if(data.errors||data.partial||data.skipped)$('.ds-summary').textContent+=' Incomplete geometry or inventory.';
 }
 function refresh(notify=false){
  if(notify)data.audit=null;
  hits=derive(data,t);sync();adapter.plans(data);adapter.highlight(data);metrics();
  btn('undo').disabled=!s.undo.length;btn('redo').disabled=!s.redo.length;
  btn('boundary').disabled=!s.boundary;btn('reset').disabled=!s.ops.length&&!s.tod&&!s.groups.length&&!s.excluded.length&&!s.included.length;btn('last').disabled=!s.ops.length;
  for(const a of ['csv','geo'])btn(a).disabled=!data.plans.size;
  const list=$('.ds-ops'),expanded=list.querySelector('details')?.open;list.replaceChildren();
  const group=new Map();for(const r of data.faces){
   const d=data.plans.get(r.id);
   if(!group.has(d))group.set(d,new Set());group.get(d).add(r.source);
  }
  const legend=document.createElement('div');legend.className='ds-legend';
  for(const [d,n] of group){
   const tag=document.createElement('button');tag.onclick=()=>choose(d);token(tag,()=>d);tag.style.setProperty('--ink',data.colors.get(d));tag.textContent=d+' · '+n.size;legend.append(tag)
  }
  if(group.size)list.append(legend);
  if(s.ops.length){
   const details=document.createElement('details');details.open=!!expanded;const title=document.createElement('summary');title.textContent='Edit boundaries & strokes ('+s.ops.length+')';details.append(title);
   s.ops.forEach((op,i)=>{
    const row=document.createElement('div');row.className='ds-op';
    const label=document.createElement('span');label.textContent=(op.zone||'Mapped')+(op.overlay?' / '+op.overlay:'')+' · '+hits[i]+' lots';row.append(label);
    const apply=document.createElement('button');apply.textContent='Replace';apply.title='Use selected zoning';apply.onclick=()=>replace(i);row.append(apply);
    if(op.kind==='polygon'){const edit=document.createElement('button');edit.textContent='Edit';edit.onclick=()=>startDraw(i);row.append(edit)}
    const remove=document.createElement('button');remove.textContent='Delete';remove.title='Remove action '+(i+1);remove.onclick=()=>act(s.ops.filter((_,j)=>i!==j));row.append(remove);details.append(row)
   });list.append(details)
  }
  if(s.ops.length&&!data.plans.size&&!s.tod)message.textContent='No assigned lots. Choose Snap to lots and Replace last.';
  if(notify)onChange?.();
 }
 function replace(i){act(s.ops.map((op,j)=>i!==j?op:{...op,zone:s.zone,overlay:s.overlay,method:op.kind==='polygon'||op.method?s.method:undefined}))}
 root.addEventListener('click',e=>{
  const a=e.target.closest('button[data-action]')?.dataset.action;if(!a)return;
  if(a==='boundary'){stop();editing=-2;points=copy(s.boundary);setMode('draw');return}
  if(a==='clear'){data.selected.clear();data.focus=null;selection();return}
  if(['include','exclude','join','remove','dissolve'].includes(a)){modify(a);return}
  if(a==='select'){s.work='study';stop();setMode('select');return}
  if(a==='draw'){if(editing===-2)stop();startDraw();return}
  if(a==='pan'){stop();return}
  if(a==='paint'){stop();setMode('paint');message.textContent='Drag across study lots. Press H to pan.';return}
  if(a==='cancel'){stop();return}
  if(a==='vertex'){points.pop();draft();return}
  if(a==='finish'){finish();return}
  if(a==='last'){replace(s.ops.length-1);return}
  if(a==='undo'||a==='redo'){message.textContent='';stop();history(data,a==='redo');refresh(true);return}
  if(a==='all'){act([...s.ops,{kind:'lots',zone:s.zone,overlay:s.overlay,method:s.method,ids:data.rows.filter(r=>r.studyArea>.01).map(r=>String(r.id))}]);return}
  if(a==='reset'){
   if(!confirm('Reset zoning, site choices and assumptions within this study boundary?'))return;
   lookup?.abort();loading=false;stop();data.selected.clear();data.focus=null;
   Object.assign(s,defaults(),{zone:'R7A',ops:[],undo:[],redo:[]});
   Object.assign(screen,{minArea:5000,maxUnits:5,maxBuilt:50,share:100});refresh(true);return;
  }
  if(a==='save'){onSave?.();return}
  const rec=records(data);if(!rec.length)return;
  if(a==='csv')studyDownload('csv',studyCSV(rec),'text/csv;charset=utf-8');
  if(a==='geo')studyDownload('geojson',JSON.stringify(fc(data.sites.map((r,i)=>t.feature(r.f.geometry,rec[i])))),'application/geo+json');
 });
 function selection(){
  adapter.highlight(data);
  inspect(records(data));
 }
 function modify(action){
  const ids=[...data.selected],has=id=>data.selected.has(id);
  const report=text=>$('.ds-site-status').textContent=text;
  if(!ids.length)return report('Select lots on the map first.');
  let groups=s.groups,excluded=s.excluded,included=s.included;
  if(action==='join'){
   const members=data.sites.filter(r=>has(r.source));
   if(ids.length<2||members.length!==ids.length||members.some(r=>r.split||data.membership.has(r.source))||
    new Set(members.map(r=>[r.source.slice(0,6),data.plans.get(r.id),data.overlays.get(r.id)].join('/'))).size!==1)
    return report('Select independent whole sites with matching zoning on one block.');
   try{
    const union=t.union(fc(members.map(r=>r.f)));
    if(union.geometry.type!=='Polygon'||!t.booleanValid(union)||Math.abs(t.area(union)-members.reduce((a,r)=>a+r.whole,0))>.01)throw Error();
   }catch{return report('Lots must share edges without overlapping.')}
   groups=[...groups,ids];
  }
  if(action==='dissolve')groups=groups.filter(g=>!g.some(has));
  if(action==='remove'||action==='exclude')groups=groups.map(g=>g.filter(id=>!has(id))).filter(g=>g.length>1);
  if(action==='include'){excluded=excluded.filter(id=>!has(id));included=[...new Set([...included,...ids])]}
  if(action==='exclude'){included=included.filter(id=>!has(id));excluded=[...new Set([...excluded,...ids])]}
  change(data,s.ops);Object.assign(s,{groups,excluded,included,merge:false});refresh(true);
 }
 function inspect(rows){
  $('.ds-site-status').textContent=data.selected.size+' selected · '+data.excluded.size+' excluded · '+s.groups.length+' hypothetical groups';

  const box=$('.ds-inspect'),id=data.focus;
  box.hidden=!id;
  if(!id)return;
  const lot=data.index.get(id),p=lot.f.properties;
  const lines=[id+' · Mapped '+(p.ZoneDist1||'unknown')+' · '+fmt(p.UnitsRes)+' existing homes'];
  if(lot.studyArea<lot.whole-.01)lines.push(lot.studyArea?'Study covers '+fmt(lot.studyArea/lot.whole*100)+'% of lot':'Outside study perimeter');
  const pieces=rows.filter(v=>v.bbl===id);
  if(!pieces.length)lines.push(data.excluded.has(id)?'Excluded from projections · '+(data.faces.filter(r=>r.source===id).map(r=>data.plans.get(r.id)).join('/')||'mapped zoning'):'Outside projections · Include to use mapped zoning');
  const group=s.groups[data.membership.get(id)];
  if(group)lines.push('Hypothetical group '+group.join(', ')+(pieces.some(v=>v.assembly)?'':' · verify adjacency and uniform zoning before relying on fit'));
  for(const v of pieces){
   const a=data.audit?.get(v.piece),l=HYZoning.districtLimits(v.proposed_district,v.proposed_overlay,'no');
   lines.push([v.proposed_district,v.proposed_overlay,l?.eq&&l.eq!==v.proposed_district?'Equivalent '+l.eq:''].filter(Boolean).join(' · '),
    a?.sketch?a.status+' (excluded from fit)':a?.sf?'District color · '+fmt(a.sf)+(a.site?' gross sf prorated':' gross sf fitted'):a?'No massing · '+a.status:'Fit pending 3D evaluation',
    fmt(v.lot_sf)+' sf × '+(v.standard_residential_far??'unknown')+' residential FAR = '+fmt(v.residential_zfa_sf)+' sf zoning floor area',
    'Change vs mapped '+fmt(v.delta_residential_zfa_sf)+' sf · Commercial / facility FAR '+(v.standard_commercial_far??'—')+' / '+(v.community_facility_far??'—')+' (separate)');
   if(v.base_max_ft)lines.push('Base '+l.minBase+'–'+v.base_max_ft+' ft · Maximum '+v.roof_max_ft+' ft');
   if(a?.sf)lines.push('Wall '+a.wall+' ft · '+a.width+' ft street · '+a.step+' ft setback · rear yard '+a.yard+'/'+a.upperYard+' ft · roof '+a.roof+' ft');
   if(a?.site)lines.push('Combined site '+fmt(a.budget)+' sf capacity · '+fmt(a.combinedSF)+' gross sf fitted');
   if(l?.residential&&!l.low)lines.push(['R6B','R7B','R8B'].includes(l.eq)?'Verify adjacent street wall lineup':a?.width?'Check 70% of wall within '+(a.width>=75?8:10)+' ft of street line':'Street wall unverified');
   lines.push(v.review,l?.variable?'Beyond wide-street band assumed':'','Verify street wall, coverage, yard and program eligibility.');
  }
  box.textContent=lines.filter(Boolean).join('\n');
 }
 function click(coord,hit,event={}){
  if(mode==='select'||!mode){
   const id=hit||data.rows.find(r=>t.booleanPointInPolygon(coord,r.f))?.id;
   if(mode!=='select')data.selected.clear();
   if(id&&data.index.has(id)){
    if(data.selected.has(id))data.selected.delete(id);else data.selected.add(id);
   }
   data.focus=[...data.selected].at(-1);selection();
   if(data.focus&&$('.ds-inspect').getBoundingClientRect().top<0)$('.ds-inspect').scrollIntoView({block:'nearest'});return true;
  }
  if(mode==='draw'&&!pending){
   const target=!event.altKey&&nearby(coord);
   if(target&&event.shiftKey){
    let [a,b]=target.segment;
    if(points.length&&t.distance(points.at(-1),b)<t.distance(points.at(-1),a))[a,b]=[b,a];
    for(const v of [a,b])if(points.length<500&&!points.some(p=>p[0]===v[0]&&p[1]===v[1]))points.push(v.slice(0,2));
    draft();return true;
   }
   coord=target?.point||coord;
   if(points.length>=3&&t.distance(points[0],coord,{units:'feet'})<4){finish();return true}if(points.length<500&&!points.some(p=>p[0]===coord[0]&&p[1]===coord[1])){points.push(coord);draft()}return true}
  return mode==='paint';
 }
 function resume(){if(paused){const next=paused;paused='';setMode(next)}}
 const key=e=>{
  if(root.closest('.presenting')||!active||!root.getClientRects().length||document.querySelector('dialog[open]')&&!root.closest('dialog')||e.target.closest('input,select,textarea,[contenteditable]'))return;
  const k=e.key.toLowerCase();
  if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();btn(mode==='draw'?'vertex':e.shiftKey?'redo':'undo').click();return}
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  if(k===' '&&mode){e.preventDefault();paused=mode;setMode('');return}
  if(k==='d'||k==='h'||k==='b'){e.preventDefault();btn(({d:'draw',h:'pan',b:'paint'})[k]).click();return}
  if(k==='escape'&&(mode||points.length)){e.preventDefault();e.stopImmediatePropagation();stop();return}
  if(!mode&&!points.length)return;

  if(k==='enter'&&mode==='draw'&&points.length>=3){e.preventDefault();e.stopImmediatePropagation();finish()}
 };
 document.addEventListener('keydown',key,{capture:true,signal:events.signal});
 document.addEventListener('keyup',e=>{if(e.key===' ')resume()},{signal:events.signal});
 window.addEventListener('blur',resume,{signal:events.signal});
 adapter.attach(click);refresh();setMode(s.work==='study'?'select':'');
 if(data.draftStroke){({points,editing,mode}=data.draftStroke);delete data.draftStroke;setMode(mode);if(points.length)draft()}
 if(s.tod&&!s.stations.length)transit();
 return {refresh:()=>refresh(false),metrics,pause:()=>stop(),stash:()=>{data.draftStroke={points:copy(points),editing,mode};stop()},restore:()=>{if(data.draftStroke){({points,editing,mode}=data.draftStroke);delete data.draftStroke;setMode(mode);if(points.length)draft()}},destroy:()=>{active=false;lookup?.abort();events.abort();cancelAnimationFrame(frame);surface.removeEventListener('dragover',drag);surface.removeEventListener('drop',drop);stop();adapter.detach();root.remove()}};
}
return {snap,guide,starter,jobs,estimate,fitSite,fetchStops,districts,polygon,state,restore,snapshot,derive,records,change,history,mount};
})();
if(typeof module!=='undefined')module.exports=HYDistrictStudio;

/* HY Zoning District Studio. Local operations, whole-tax-lot assignment, shared across 2D/3D. */
const HYDistrictStudio=(()=>{
'use strict';
// General base district inventory from ZR §11-122. C1-1–5 and C2-1–5 are overlays, not base replacements.
// Map-only districts remain assignable without fabricating a legal massing.
const lowFAR=Object.fromEntries([['R1-1 R1-2 R1-2A R2 R2A R3-1 R3-2 R3A R3X',.75],['R2X R4 R4-1 R4A R4B',1],['R5 R5A R5B',1.5],['R5D',2]].flatMap(([names,far])=>names.split(' ').map(d=>[d,far])));
const mapOnly='R10H C5-2.5 C5-3.5 C5-P C6-1G C6-2G C6-2M C6-4.5 C6-4M C6-5.5 C6-6.5 C6-7.5 C6-7T M1-1A M1-1D M1-2A M1-2D M1-3A M1-3D M1-4A M1-4D M1-5A M1-5B M1-5D M1-5M M1-6A M1-6D M1-6M M1-7A M1-8A M1-9A M2-1A M2-2A M2-3A M2-4A M3-1A M3-2A'.split(' ');
const districts=[...new Set([...Object.keys(lowFAR),...mapOnly,...Object.keys(HYZoning.standardFAR),...HYZoning.districts,...Object.keys(HYZoning.manufacturingFAR)])].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
const validZone=d=>d===''||districts.includes(d);
const palette=['#7251d4','#098b9d','#d46c32','#326bd2','#bb447c','#72982d','#a66a32','#344d9b'];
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
 const ids=new Set(data.rows.filter(r=>!r.part).map(r=>String(r.id)));
 const ops=raw.ops.map(op=>{
  const overlay=op.overlay??'';if(!overlayOK(op.zone,overlay)||!validZone(op.zone))throw Error('Invalid district');
  if(op.kind==='polygon'){polygon(t,op.points);return {kind:'polygon',zone:op.zone,overlay,points:copy(op.points)}}
  if(op.kind!=='lots'||!Array.isArray(op.ids)||op.ids.length>5000||op.ids.some(id=>typeof id!=='string'||!ids.has(id)))throw Error('Invalid lot selection');
  return {kind:'lots',zone:op.zone,overlay,ids:[...new Set(op.ids)]};
 });
 return {...settings(raw),ops,zone:raw.zone,undo:[],redo:[]};
}
function derive(data,t){
 const s=state(data),plans=new Map(),hits=[],whole=data.rows.filter(r=>!r.part);
 // A representative point guaranteed to be on the lot, not a bounding box proxy.
 // Later strokes override earlier ones. Partial study lots are never assigned.
 for(const r of whole)r.studioPoint??=t.pointOnFeature(r.f);
 const byId=new Map(whole.map(r=>[String(r.id),r]));
 data.overlays=new Map();data.index=byId;for(const op of s.ops){
  let rows;
  if(op.kind==='polygon'){
   const p=polygon(t,op.points),b=t.bbox(p);
   rows=whole.filter(r=>{const [x,y]=r.studioPoint.geometry.coordinates;return x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]&&t.booleanPointInPolygon(r.studioPoint,p)});
  }else rows=op.ids.map(id=>byId.get(id)).filter(Boolean);
  hits.push(rows.length);
  for(const r of rows){if(op.overlay)data.overlays.set(r.id,op.overlay);else data.overlays.delete(r.id);if(op.zone)plans.set(r.id,op.zone);else plans.delete(r.id)}
 }
 data.plans=plans;applyTransit(data,t,whole);data.colors??=new Map();
 for(const d of plans.values())if(!data.colors.has(d))data.colors.set(d,palette[data.colors.size%palette.length]);
 return hits;
}
function snapshot(data){const s=state(data);return {...settings(s),ops:copy(s.ops),zone:s.zone}}
function restore(data,raw,t){data.studio=validate(data,raw,t);derive(data,t);return data}
function change(data,ops){
 const s=state(data);if(ops.length>1000)throw Error('Scenario has too many actions; clear an action first.');s.undo.push(s.ops);if(s.undo.length>50)s.undo.shift();s.ops=ops;s.redo=[];
}
function history(data,redo){const s=state(data),from=redo?s.redo:s.undo,to=redo?s.undo:s.redo;if(!from.length)return;to.push(s.ops);s.ops=from.pop()}
const forms={standard:'Full footprint',slim:'Slender',podium:'Stepped',low:'Lower rise'};
const targets=['R6A','R7A','R7X','R8A','R9A','R10'];
const supports=d=>Object.hasOwn(HYZoning.standardFAR,d)||Object.hasOwn(lowFAR,d);
const overlayOK=(d,o)=>!o||supports(d)&&/^C[12]-[1-5]$/.test(o);
function defaults(){return {form:'standard',overlay:'',strict:true,tod:false,radius:.25,target:'R8A',stations:[]}}
function settings(raw){
 const a={...defaults(),...raw};
 if(!Object.hasOwn(forms,a.form)||typeof a.strict!=='boolean'||typeof a.tod!=='boolean'||![.25,.5,.75].includes(a.radius)||!targets.includes(a.target)||!overlayOK(a.zone,a.overlay)||!Array.isArray(a.stations)||a.stations.length>600)throw Error('Invalid settings');
 const stations=a.stations.map(v=>{
  if(!Array.isArray(v)||v.length!==3||!Number.isFinite(v[0])||!Number.isFinite(v[1])||v[0]<-74.4||v[0]>-73.6||v[1]<40.45||v[1]>40.95||typeof v[2]!=='string'||v[2].length>120)throw Error('Invalid station');
  return v.slice()
 });
 return {form:a.form,overlay:a.overlay,strict:a.strict,tod:a.tod,radius:a.radius,target:a.target,stations};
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
  if(!t.booleanIntersects(ring,data.poly))continue;
  data.rings.push(ring,t.point(center,{name}));
  for(const r of whole){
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
 for(const r of data.rows){
  const d=data.plans.get(r.id);if(!d)continue;
  const p=r.f.properties,o=data.overlays.get(r.id)||'',l=HYZoning.districtLimits(d,o,'no');
  const v=l?HYZoning.areaCapacity([r],d,o,'no').lots[0]:null;
  const size=Number.isFinite(p.LotArea)&&p.LotArea>0?p.LotArea:r.whole*10.763910417;
  const low=lowFAR[d]!=null,conditional=l?.mihMappingRequired;
  const res=conditional?null:low?lowFAR[d]:l?l.residential??0:null;
  const com=conditional?null:low&&o?(/^R[12]/.test(d)||/^R3/.test(d)&&d!=='R3-2'?1:d==='R3-2'?1.6:2):l?l.commercial??0:null;
  const cf=conditional?null:low&&o?(/^R[12]/.test(d)?.5:com):v?.proposed.facility??null;
  const baseLow=r.regulatory&&!r.regulatory.reason&&v?.reason==='Unsupported mapped district'&&!HYZoning.overlayCodes(p).length?lowFAR[p.ZoneDist1]:null;
  const base=baseLow??(r.regulatory&&v?.change.residential!=null?v.base.residential:null);
  const meta=data.transit.get(r.id),audit=data.audit?.get(r.id);
  const flags=[data.partial||data.skipped?'Incomplete inventory':'',!r.regulatory?'Geography unchecked':r.regulatory.reason,low?'Standard FAR only':!l?'Map only':baseLow!=null?'Low-density baseline FAR only':v?.reason,conditional?'MIH mapping required':'',o?'Full-lot overlay assumed. Check use and depth':'',!(p.LotArea>0)?'Measured area':'',meta?.boost?'Hypothetical TOD':''].filter(Boolean);
  const sf=n=>n==null?null:n*size;
  out.push({bbl:String(r.id),mapped_district:p.ZoneDist1||'',mapped_overlay:HYZoning.overlayCodes(p).join('/'),proposed_district:d,proposed_overlay:o,lot_sf:size,standard_residential_far:res,standard_commercial_far:com,industrial_far:l?.industrial??null,community_facility_far:cf,residential_zfa_sf:sf(res),commercial_zfa_sf:sf(com),industrial_zfa_sf:sf(l?l.industrial??0:null),facility_zfa_sf:sf(cf),mapped_residential_zfa_sf:sf(base),delta_residential_zfa_sf:base!=null&&res!=null?sf(res-base):null,existing_building_sf:p.BldgArea??null,existing_units:p.UnitsRes??null,review:[...new Set(flags)].join(' | '),tod:!!meta?.boost,prior_zone:meta?.prior||'',station:meta?.name||'',distance_miles:meta?.distance??null,radius_miles:s.tod?s.radius:null,form:forms[s.form],fit:audit?.status||'Not evaluated',gross_sf:audit?.sf??null,roof_ft:audit?.roof??null,wall_ft:audit?.wall??null,street_ft:audit?.width??null,setback_ft:audit?.step??null,base_max_ft:l?.residential&&!l.low?l.standard[0]:null,roof_max_ft:l?.residential&&!l.low?l.standard[1]:null});
 }
 return out;
}
function fitSite(t,r,d,o,s,streets){
 const l=HYZoning.districtLimits(d,o,'no'),p=r.f.properties;
 const fail=status=>({status,mass:[]});
 if(!l||l.low||!l.residential||l.mihMappingRequired)return fail('Residential bulk unsupported or conditional');
 if(s.strict&&(!r.regulatory||r.regulatory.reason||p.SPDist1||p.SPDist2||p.ZoneDist2||p.SplitZone==='Y'||!(p.LotArea>0)))return fail(r.regulatory?.reason||'Verify mapped conditions or lot area');
 const size=p.LotArea>0?p.LotArea:r.whole*10.763910417;
 const mass=HYZoning.frontageSite(t,r.f,l,size,streets,s.form);
 if(!mass?.length)return fail(mass?'No floor fits':'Frontage unresolved');
 const a=mass[0].properties,sf=mass.reduce((n,f)=>n+f.properties.sf,0);
 if(!(sf>0&&sf<=size*l.residential+.01&&a.roof<=l.standard[1]&&a.wall<=l.standard[0]&&a.step>=(a.width>=75?10:15)))return fail('Bulk check failed');
 if(a.wall<l.minBase)return fail('Below minimum base height');
 return {status:'Conceptual residential fit',mass,sf,roof:a.roof,wall:a.wall,width:a.width,step:a.step};
}
function mount({host,data,t,adapter,onChange,onSave,onOpen,onClose}){
 const s=state(data);
 const root=document.createElement('section');root.className='ds-studio';
 root.innerHTML=` <div class="ds-title"><strong>District studio</strong><span class="ds-count"></span></div>
 <div class="ds-row ds-history"><button data-action="undo">↶ Undo</button><button data-action="redo">↷ Redo</button><button data-action="reset">Clear plan</button></div>
 <div class="ds-swatches"></div>
 <div class="ds-pair"><label>Base district<select class="ds-zone" aria-label="Proposed district"></select></label><label>Commercial overlay<select class="ds-overlay"><option value="">None</option></select></label></div>
 <button class="ds-token" draggable="true"></button><div class="ds-rule"></div>
 <div class="ds-row"><button class="ds-primary" data-action="draw">Draw district</button><button data-action="paint">Paint lots</button><button data-action="all">Fill study</button></div>
 <div class="ds-edit" hidden><span class="ds-draft-status"></span><div class="ds-row"><button data-action="vertex">Undo corner</button><button class="ds-primary" data-action="finish">Finish</button><button data-action="cancel">Discard</button></div></div>
 <div role="status" class="ds-message"></div>
 <div class="ds-pair"><label>Massing<select class="ds-form"></select></label><label>Drop onto<select class="ds-scope"><option value="lot">One lot</option><option value="block">Tax block</option><option value="zone">Same district</option></select></label></div>
 <label class="ds-check"><input type="checkbox" class="ds-strict"> Hide fits with mapped conflicts</label>
 <label class="ds-check"><input type="checkbox" class="ds-tod"> TOD · test higher subway density</label>
 <div class="ds-transit" hidden><div class="ds-pair"><label>Station radius<select class="ds-radius"><option value="0.25">¼ mile</option><option value="0.5">½ mile</option><option value="0.75">¾ mile</option></select></label><label>Raise to<select class="ds-target"></select></label></div><small class="ds-todstatus"></small></div>
 <div class="ds-ops"></div>
 <div class="ds-summary"></div>
 <div class="ds-row ds-exports"><button data-action="save">Save study</button><button data-action="csv">CSV</button><button data-action="geo">GeoJSON</button></div>
 <details class="ds-group"><summary>Apply to mapped district</summary><div class="ds-row"><select class="ds-source" aria-label="Mapped district"></select><button data-action="group">Apply group</button></div></details>
 <details class="ds-method"><summary>Model assumptions &amp; zoning sources</summary>
 <p>Each shape selects whole tax lots by a point on the parcel. Later actions win. Edge lots are excluded. Dropping on a tax block or district affects only whole lots inside this study. Same district uses the current assignment or PLUTO district.</p>
 <p>Standard residential FAR and heights, no wide-street increase or bonus. Matched centerlines estimate street widths, setbacks and yards. Full footprint uses available coverage, slender caps coverage at 48%, stepped narrows upper floors and lower rise targets 70% of maximum height. Whole 10 ft floors only. Gross plates approximate ZFA. Verify zoning-lot boundaries, frontage, special rules, transitions, affordability and eligibility.</p>
 <p>C1/C2 overlays replace commercial designations across assigned lots. Commercial capacity is a separate alternative. The residential model assumes no retail floors. Commercial and industrial bulk are excluded. Pink edges indicate proposed overlays.</p>
 <p>TOD is a hypothetical rezoning, independent of mapped transit zones. Straight-line distance to the nearest subway point targets lower-FAR residence districts only. Excludes known split zoning and reported transport, institutional and open space uses. Switch off to restore your plan.</p>
 <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-22" target="_blank" rel="noopener">FAR §23-22</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-432" target="_blank" rel="noopener">Height §23-432</a> · <a href="https://zr.planning.nyc.gov/article-iii/chapter-3/33-121" target="_blank" rel="noopener">Overlays §33-121</a></details>
`;
 host.append(root);
 const $=s=>root.querySelector(s),btn=a=>$('[data-action="'+a+'"]'),zone=$('.ds-zone');
 for(const [title,items] of [['Residential',districts.filter(d=>d.startsWith('R'))],['Commercial',districts.filter(d=>d.startsWith('C'))],['Manufacturing',districts.filter(d=>d.startsWith('M'))]]){
  const g=document.createElement('optgroup');g.label=title;for(const d of items)g.append(new Option(d+(Object.hasOwn(lowFAR,d)?' · FAR only':mapOnly.includes(d)?' · map only':''),d));zone.append(g)
 }
 zone.add(new Option('Restore mapped zoning',''));zone.value=s.zone;
 const source=$('.ds-source'),byZone=new Map();for(const r of data.rows)if(!r.part){const d=r.f.properties.ZoneDist1||'Unknown';byZone.set(d,(byZone.get(d)||0)+1)}
 for(const [d,n] of byZone)source.add(new Option(d+' · '+n+' lots',d));$('.ds-group').hidden=!byZone.size;
 let mode='',points=[],editing=-1,hits=[],active=true;
 const overlay=$('.ds-overlay'),form=$('.ds-form'),strict=$('.ds-strict'),tod=$('.ds-tod'),radius=$('.ds-radius'),target=$('.ds-target'),message=$('.ds-message');
 for(const item of ['C1','C2'])for(let i=1;i<=5;i++)overlay.add(new Option(item+'-'+i,item+'-'+i));
 for(const [k,label] of Object.entries(forms))form.add(new Option(label,k));
 for(const d of targets)target.add(new Option(d,d));
 function sync(){
  if(mode!=='draw'){zone.value=s.zone;overlay.value=s.overlay}
  overlay.disabled=!supports(zone.value);if(overlay.disabled)overlay.value='';
  form.value=s.form;strict.checked=s.strict;tod.checked=s.tod;radius.value=s.radius;target.value=s.target;
  $('.ds-transit').hidden=!s.tod;
  $('.ds-token').textContent=zone.value?'⠿  Drag '+zone.value+(overlay.value?' + '+overlay.value:'')+' onto map':'⠿  Drag to restore mapped zoning';
  const d=zone.value,l=HYZoning.districtLimits(d,overlay.value,'no');
  $('.ds-rule').textContent=!d?'Remove the proposed assignment':lowFAR[d]?'Residential FAR '+lowFAR[d]+' · capacity only':!l?'Map only':l.mihMappingRequired?'Conditional · verify MIH requirements':l.residential&&!l.low?'Res FAR '+l.residential+' · Base '+l.minBase+'–'+l.standard[0]+' ft · Max '+l.standard[1]+' ft'+(l.commercial?' · Commercial FAR '+l.commercial:''):'Capacity only · no 3D fit';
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
 function drag(e){if(dragZone!==null){e.preventDefault();e.dataTransfer.dropEffect='copy'}}
 function drop(e){
  if(dragZone===null)return;
  e.preventDefault();const d=dragZone;dragZone=null;
  const coord=adapter.coord(e);stop();choose(d);assign(coord,$('.ds-scope').value)
 }
 surface.addEventListener('dragover',drag);surface.addEventListener('drop',drop);
 function assign(coord,scope='lot'){
  const point=t.point(coord),row=data.rows.find(r=>!r.part&&t.booleanPointInPolygon(point,r.f));
  if(!row){message.textContent='Drop inside a whole lot in the study.';return}
  if(s.ops.length>=1000){message.textContent='Action limit reached. Save or clear the plan.';return}
  const current=r=>data.plans.get(r.id)||r.f.properties.ZoneDist1;
  const ids=data.rows.filter(r=>!r.part&&(scope==='block'?String(r.id).slice(0,6)===String(row.id).slice(0,6):scope==='zone'?current(r)===current(row):r===row)).map(r=>String(r.id));
  change(data,[...s.ops,{kind:'lots',zone:s.zone,overlay:s.overlay,ids}]);refresh(true);
  message.textContent=ids.length+' lot'+(ids.length===1?'':'s')+' updated'+(s.tod?' · TOD preview applied last':'');
 }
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
 for(const [control,key] of [[form,'form'],[radius,'radius'],[target,'target'],[strict,'strict']])control.onchange=()=>{
  s[key]=control===radius?Number(control.value):control===strict?control.checked:control.value;refresh(true)
 };
 zone.onchange=()=>choose(zone.value);overlay.onchange=()=>choose(zone.value);
 function setMode(next){
  mode=next;btn('reset').disabled=!s.ops.length&&!s.tod&&mode!=='draw';root.dataset.mode=mode;btn('draw').setAttribute('aria-pressed',String(mode==='draw'));btn('paint').setAttribute('aria-pressed',String(mode==='paint'));btn('paint').textContent=mode==='paint'?'Done painting':'Paint lots';
  $('.ds-edit').hidden=mode!=='draw';adapter.mode(mode);if(mode!=='draw')adapter.draft([],()=>{});
 }
 function draft(){adapter.draft(points,(i,p)=>{points[i]=p;draft()});$('.ds-draft-status').textContent=points.length+' corners · '+(points.length<3?'click to add corners':'drag corners to refine; Finish when ready');btn('finish').disabled=points.length<3;btn('vertex').disabled=!points.length;}
 function startDraw(i=-1){
  editing=i;points=i<0?[]:copy(s.ops[i].points);if(i>=0){zone.value=s.ops[i].zone;overlay.value=s.ops[i].overlay||''}
  setMode('draw');sync();draft();
 }
 function stop(){setMode('');points=[];editing=-1;sync()}
 function act(ops){change(data,ops);stop();refresh(true)}
 function refresh(notify=false){
  if(notify)data.audit=null;hits=derive(data,t);sync();adapter.plans(data);
  $('.ds-count').textContent=data.plans.size.toLocaleString()+' assigned / '+data.rows.filter(r=>!r.part).length.toLocaleString()+' whole lots';
  btn('draw').disabled=s.ops.length>=1000;btn('paint').disabled=s.ops.length>=1000;btn('undo').disabled=!s.undo.length;btn('redo').disabled=!s.redo.length;btn('reset').disabled=!s.ops.length&&!s.tod&&mode!=='draw';btn('all').disabled=s.ops.length>=1000||!data.rows.some(r=>!r.part);btn('group').disabled=s.ops.length>=1000||!source.options.length;
  let group=new Map();for(const d of data.plans.values())group.set(d,(group.get(d)||0)+1);
  const list=$('.ds-ops');list.replaceChildren();
  if(group.size){const legend=document.createElement('div');legend.className='ds-legend';for(const [d,n] of group){const tag=document.createElement('button');tag.onclick=()=>choose(d);token(tag,()=>d);tag.style.setProperty('--ink',data.colors.get(d));tag.textContent=d+' · '+n;legend.append(tag)}list.append(legend)}
  if(s.ops.length){
   const details=document.createElement('details');details.open=false;const title=document.createElement('summary');title.textContent='District actions ('+s.ops.length+')';details.append(title);
   s.ops.forEach((op,i)=>{const row=document.createElement('div');row.className='ds-op';const label=document.createElement('span');label.textContent=(op.zone||'Mapped')+(op.overlay?' / '+op.overlay:'')+' · '+(op.kind==='polygon'?'Shape':'Lots')+' · '+hits[i];row.append(label);
    const edit=document.createElement('button');edit.textContent='Edit';edit.hidden=op.kind!=='polygon';edit.onclick=()=>startDraw(i);row.append(edit);
    const remove=document.createElement('button');remove.textContent='×';remove.title='Remove district action '+(i+1);remove.onclick=()=>act(s.ops.filter((_,j)=>i!==j));row.append(remove);details.append(row)});
   list.append(details)
  }
  const rows=records(data),total=rows.reduce((n,r)=>n+(r.residential_zfa_sf??0),0),reviews=rows.filter(r=>r.review).length,unknown=rows.filter(r=>r.residential_zfa_sf===null).length;
  const summary=$('.ds-summary');summary.replaceChildren();
  const main=document.createElement('strong');main.textContent=rows.length&&unknown===rows.length?'Residential capacity unavailable':rows.length?fmt(total)+' sf residential ZFA ceiling'+(unknown?' (known lots only)':''):'Draw a district or choose Paint lots.';summary.append(main);
  if(rows.length){const grid=document.createElement('div');grid.className='ds-metrics';const comparable=rows.filter(r=>r.delta_residential_zfa_sf!==null);if(comparable.length){const n=comparable.reduce((sum,r)=>sum+r.delta_residential_zfa_sf,0),delta=document.createElement('strong');delta.className='ds-delta';delta.textContent=(n>=0?'+':'')+fmt(n)+' sf vs mapped · '+comparable.length+' comparable lots';grid.append(delta)}for(const [key,label] of [['commercial_zfa_sf','Commercial'],['industrial_zfa_sf','Industrial'],['facility_zfa_sf','Community facility']]){const known=rows.filter(r=>r[key]!=null),el=document.createElement('div');el.textContent=label+' · '+(known.length?fmt(known.reduce((a,r)=>a+r[key],0))+' sf':'—');if(known.length!==rows.length)el.textContent+='*';grid.append(el)}summary.append(grid)}
  const note=document.createElement('small');note.textContent=rows.length?reviews+' review flags · '+unknown+' unresolved residential ceiling · separate use ceilings, not additive; * incomplete'+(data.partial||data.skipped?' · Incomplete inventory':''):'Choose a district, then draw a polygon over the lots to assign.';summary.append(note);
  for(const a of ['csv','geo'])btn(a).disabled=!rows.length;btn('save').hidden=!onSave;
  if(notify)onChange?.();
 }
 
 root.addEventListener('click',e=>{
  const a=e.target.closest('button[data-action]')?.dataset.action;if(!a)return;
  if(a==='draw'){if(mode==='draw')stop();else startDraw();return}
  if(a==='paint'){const was=mode==='paint';stop();if(!was)setMode('paint');return}
  if(a==='cancel'){stop();return}
  if(a==='vertex'){points.pop();draft();return}
  if(a==='finish'){try{polygon(t,points);const op={kind:'polygon',zone:zone.value,overlay:overlay.value,points:copy(points)},ops=s.ops.slice();if(editing<0)ops.push(op);else ops[editing]=op;act(ops)}catch(err){$('.ds-draft-status').textContent=err.message}return}
  if(a==='undo'||a==='redo'){message.textContent='';stop();history(data,a==='redo');refresh(true);return}
  if(a==='all'){message.textContent='';act([...s.ops,{kind:'lots',zone:s.zone,overlay:s.overlay,ids:data.rows.filter(r=>!r.part).map(r=>String(r.id))}]);return}
  if(a==='group'){act([...s.ops,{kind:'lots',zone:s.zone,overlay:s.overlay,ids:data.rows.filter(r=>!r.part&&(r.f.properties.ZoneDist1||'Unknown')===source.value).map(r=>String(r.id))}]);return}
  if(a==='reset'){lookup?.abort();s.tod=false;loading=false;message.textContent='Plan cleared. Study boundary retained.';act([]);return}
  if(a==='save'){onSave?.();return}
  const rec=records(data);if(!rec.length)return;
  if(a==='csv')studyDownload('csv',studyCSV(rec),'text/csv;charset=utf-8');
  if(a==='geo'){const index=new Map(rec.map(r=>[r.bbl,r]));const features=data.rows.filter(r=>index.has(String(r.id))).map(r=>t.feature(r.f.geometry,index.get(String(r.id))));studyDownload('geojson',JSON.stringify(fc(features)),'application/geo+json')}
 });
 function click(coord){
  if(mode==='draw'){if(points.length>=3&&t.distance(points[0],coord,{units:'feet'})<4){btn('finish').click();return true}if(points.length<500&&!points.some(p=>p[0]===coord[0]&&p[1]===coord[1])){points.push(coord);draft()}return true}
  if(mode==='paint'){assign(coord,$('.ds-scope').value);return true}return false;
 }
 const key=e=>{if(!active||!root.getClientRects().length||document.querySelector('dialog[open]')&&!root.closest('dialog'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!e.target.closest('input,select,textarea')){e.preventDefault();btn(mode==='draw'?'vertex':e.shiftKey?'redo':'undo').click();return}
  if(!mode||e.target.closest('input,select,textarea'))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop()}else if(e.key==='Enter'&&mode==='draw'&&points.length>=3){e.preventDefault();btn('finish').click()}};
 document.addEventListener('keydown',key,true);
 adapter.attach(click);
 refresh();if(s.tod&&!s.stations.length)transit();
 return {refresh:()=>refresh(false),pause:()=>stop(),destroy:()=>{active=false;lookup?.abort();surface.removeEventListener('dragover',drag);surface.removeEventListener('drop',drop);stop();adapter.detach();document.removeEventListener('keydown',key,true);root.remove()}};
}
return {fitSite,fetchStops,districts,polygon,state,restore,snapshot,derive,records,change,history,mount};
})();
if(typeof module!=='undefined')module.exports=HYDistrictStudio;

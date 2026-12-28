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
function state(data){return data.studio??=( {ops:[],undo:[],redo:[],zone:'R7A'} )}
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
  if(!validZone(op.zone))throw Error('Invalid district');
  if(op.kind==='polygon'){polygon(t,op.points);return {kind:'polygon',zone:op.zone,points:copy(op.points)}}
  if(op.kind!=='lots'||!Array.isArray(op.ids)||op.ids.length>5000||op.ids.some(id=>typeof id!=='string'||!ids.has(id)))throw Error('Invalid lot selection');
  return {kind:'lots',zone:op.zone,ids:[...new Set(op.ids)]};
 });
 return {ops,zone:raw.zone,undo:[],redo:[]};
}
function derive(data,t){
 const s=state(data),plans=new Map(),hits=[],whole=data.rows.filter(r=>!r.part);
 // A representative point guaranteed to be on the lot, not a bounding box proxy.
 // Later strokes override earlier ones. Partial study lots are never assigned.
 for(const r of whole)r.studioPoint??=t.pointOnFeature(r.f);
 const byId=new Map(whole.map(r=>[String(r.id),r]));
 for(const op of s.ops){
  let rows;
  if(op.kind==='polygon'){
   const p=polygon(t,op.points),b=t.bbox(p);
   rows=whole.filter(r=>{const [x,y]=r.studioPoint.geometry.coordinates;return x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]&&t.booleanPointInPolygon(r.studioPoint,p)});
  }else rows=op.ids.map(id=>byId.get(id)).filter(Boolean);
  hits.push(rows.length);
  for(const r of rows){if(op.zone)plans.set(r.id,op.zone);else plans.delete(r.id)}
 }
 data.plans=plans;data.colors??=new Map();
 for(const d of plans.values())if(!data.colors.has(d))data.colors.set(d,palette[data.colors.size%palette.length]);
 return hits;
}
function snapshot(data){const s=state(data);return {ops:copy(s.ops),zone:s.zone}}
function restore(data,raw,t){data.studio=validate(data,raw,t);derive(data,t);return data}
function change(data,ops){
 const s=state(data);if(ops.length>1000)throw Error('Scenario has too many actions; clear an action first.');s.undo.push(s.ops);if(s.undo.length>50)s.undo.shift();s.ops=ops;s.redo=[];
}
function history(data,redo){const s=state(data),from=redo?s.redo:s.undo,to=redo?s.undo:s.redo;if(!from.length)return;to.push(s.ops);s.ops=from.pop()}
function records(data){
 const groups=new Map(),out=[];
 for(const r of data.rows){const d=data.plans.get(r.id);if(!d)continue;if(!groups.has(d))groups.set(d,[]);groups.get(d).push(r)}
 for(const [d,rows] of groups){
  const limits=HYZoning.districtLimits(d,'','no');
  if(!limits){for(const r of rows){const p=r.f.properties,size=Number.isFinite(p.LotArea)&&p.LotArea>0?p.LotArea:r.whole*10.763910417,far=lowFAR[d]??null;out.push({bbl:String(r.id),mapped_district:p.ZoneDist1||'',proposed_district:d,lot_sf:size,standard_residential_far:far,standard_commercial_far:null,industrial_far:null,community_facility_far:null,residential_zfa_sf:far===null?null:far*size,commercial_zfa_sf:null,industrial_zfa_sf:null,facility_zfa_sf:null,mapped_residential_zfa_sf:null,delta_residential_zfa_sf:null,existing_building_sf:p.BldgArea??null,existing_units:p.UnitsRes??null,review:far===null?'Map only · district rules not implemented':'ZR §23-21 · standard FAR ceiling only; lot, dwelling and bulk rules unresolved'})}continue}
  const a=HYZoning.areaCapacity(rows,d,'','no');
  rows.forEach((r,i)=>{const v=a.lots[i],l=HYZoning.districtLimits(d,'','no'),p=r.f.properties;
   const lowBase=!!r.regulatory&&!r.regulatory.reason&&v.reason==='Unsupported mapped district'&&Object.hasOwn(lowFAR,p.ZoneDist1)&&!HYZoning.overlayCodes(p).length?lowFAR[p.ZoneDist1]*v.size:null;
   const reason=[data.partial||data.skipped?'Incomplete inventory':'',!r.regulatory?'Mapped geography unchecked':'',lowBase!==null?'Mapped low-density FAR only · lot/dwelling rules unresolved':v.reason,l.mihMappingRequired?'MIH mapping required':''].filter(Boolean).join(' | ');
   out.push({bbl:String(r.id),mapped_district:p.ZoneDist1||'',proposed_district:d,lot_sf:v.size,standard_residential_far:l.residential??null,standard_commercial_far:l.commercial??null,industrial_far:l.industrial??null,community_facility_far:l.facility??null,
    residential_zfa_sf:l.mihMappingRequired?null:(l.residential??0)*v.size,commercial_zfa_sf:l.mihMappingRequired?null:(l.commercial??0)*v.size,industrial_zfa_sf:l.mihMappingRequired?null:(l.industrial??0)*v.size,facility_zfa_sf:l.mihMappingRequired||l.facility==null?null:l.facility*v.size,
    mapped_residential_zfa_sf:lowBase??(!r.regulatory||v.change.residential===null?null:v.base.residential*v.size),delta_residential_zfa_sf:lowBase!==null&&!l.mihMappingRequired?(l.residential??0)*v.size-lowBase:!r.regulatory?null:v.change.residential,existing_building_sf:p.BldgArea??null,existing_units:p.UnitsRes??null,review:reason});
  });
 }
 return out;
}
function mount({host,data,t,adapter,onChange,onSave,onOpen,onClose}){
 const s=state(data);
 const root=document.createElement('section');root.className='ds-studio';
 root.innerHTML='<div class="ds-title"><strong>District studio</strong><span class="ds-count"></span></div><div class="ds-toolbar"><label>District<select class="ds-zone" aria-label="Proposed district"></select></label><button class="ds-primary" data-action="draw">＋ Draw district</button><button data-action="paint">Paint lots</button><button data-action="all">Apply to all</button></div><div class="ds-edit" hidden><span class="ds-draft-status"></span><div class="ds-row"><button data-action="vertex">Undo corner</button><button class="ds-primary" data-action="finish">Finish</button><button data-action="cancel">Cancel</button></div></div><div class="ds-row ds-history"><button data-action="undo" title="Undo district action">↶ Undo</button><button data-action="redo" title="Redo district action">↷ Redo</button><button data-action="reset">Clear all</button></div><details class="ds-group"><summary>Apply to mapped district</summary><div class="ds-row"><select class="ds-source" aria-label="Mapped district"></select><button data-action="group">Apply group</button></div></details><div class="ds-ops"></div><div class="ds-summary"></div><div class="ds-row ds-exports"><button data-action="save">Save study</button><button data-action="csv">CSV</button><button data-action="geo">GeoJSON</button></div><details class="ds-method"><summary>Method &amp; limitations</summary><p>Scenario assignments snap to whole tax lots; polygon lines are schematic, not proposed legal zoning-map boundaries. Assignments use whole tax lots using a point on each parcel. Later shapes or paint actions override earlier ones. Partial lots at the study edge are excluded. Proposed districts use standard FAR, no overlays, no wide-street increase, no bonuses. Capacity is theoretical, not buildable or projected development. Districts requiring MIH mapping, special rules and unresolved mapped geography require review. No scenario is sent to a server. <a href="https://zr.planning.nyc.gov/article-i/chapter-1/11-122" target="_blank" rel="noopener">§11-122</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-21" target="_blank" rel="noopener">§23-21</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-22" target="_blank" rel="noopener">§23-22</a>.</p></details>';
 host.append(root);
 const $=s=>root.querySelector(s),btn=a=>$('[data-action="'+a+'"]'),zone=$('.ds-zone');
 for(const [title,items] of [['Residential',districts.filter(d=>d.startsWith('R'))],['Commercial',districts.filter(d=>d.startsWith('C'))],['Manufacturing',districts.filter(d=>d.startsWith('M'))]]){
  const g=document.createElement('optgroup');g.label=title;for(const d of items)g.append(new Option(d+(Object.hasOwn(lowFAR,d)?' · FAR only':mapOnly.includes(d)?' · map only':''),d));zone.append(g)
 }
 zone.add(new Option('Restore mapped zoning',''));zone.value=s.zone;
 const source=$('.ds-source'),byZone=new Map();for(const r of data.rows)if(!r.part){const d=r.f.properties.ZoneDist1||'Unknown';byZone.set(d,(byZone.get(d)||0)+1)}
 for(const [d,n] of byZone)source.add(new Option(d+' · '+n+' lots',d));$('.ds-group').hidden=!byZone.size;
 let mode='',points=[],editing=-1,hits=[],active=true;
 function setMode(next){
  mode=next;root.dataset.mode=mode;btn('draw').setAttribute('aria-pressed',String(mode==='draw'));btn('paint').setAttribute('aria-pressed',String(mode==='paint'));btn('paint').textContent=mode==='paint'?'Done painting':'Paint lots';
  $('.ds-edit').hidden=mode!=='draw';adapter.mode(mode);if(mode!=='draw')adapter.draft([],()=>{});
 }
 function draft(){adapter.draft(points,(i,p)=>{points[i]=p;draft()});$('.ds-draft-status').textContent=points.length+' corners · '+(points.length<3?'click to add corners':'drag corners to refine; Finish when ready');btn('finish').disabled=points.length<3;btn('vertex').disabled=!points.length;}
 function startDraw(i=-1){
  editing=i;points=i<0?[]:copy(s.ops[i].points);if(i>=0){zone.value=s.ops[i].zone}
  setMode('draw');draft();
 }
 function stop(){setMode('');points=[];editing=-1;zone.value=s.zone}
 function act(ops){change(data,ops);stop();refresh(true)}
 function refresh(notify=false){
  hits=derive(data,t);if(mode!=='draw')zone.value=s.zone;adapter.plans(data);
  $('.ds-count').textContent=data.plans.size.toLocaleString()+' assigned / '+data.rows.filter(r=>!r.part).length.toLocaleString()+' whole lots';
  btn('draw').disabled=s.ops.length>=1000;btn('paint').disabled=s.ops.length>=1000;btn('undo').disabled=!s.undo.length;btn('redo').disabled=!s.redo.length;btn('reset').disabled=!s.ops.length;btn('all').disabled=s.ops.length>=1000||!data.rows.some(r=>!r.part);btn('group').disabled=s.ops.length>=1000||!source.options.length;
  let group=new Map();for(const d of data.plans.values())group.set(d,(group.get(d)||0)+1);
  const list=$('.ds-ops');list.replaceChildren();
  if(group.size){const legend=document.createElement('div');legend.className='ds-legend';for(const [d,n] of group){const tag=document.createElement('span');tag.style.setProperty('--ink',data.colors.get(d));tag.textContent=d+' · '+n;legend.append(tag)}list.append(legend)}
  if(s.ops.length){
   const details=document.createElement('details');details.open=s.ops.length<7;const title=document.createElement('summary');title.textContent='District actions ('+s.ops.length+')';details.append(title);
   s.ops.forEach((op,i)=>{const row=document.createElement('div');row.className='ds-op';const label=document.createElement('span');label.textContent=(op.zone||'Mapped')+' · '+(op.kind==='polygon'?'Shape':'Lots')+' · '+hits[i];row.append(label);
    const edit=document.createElement('button');edit.textContent='Edit';edit.hidden=op.kind!=='polygon';edit.onclick=()=>startDraw(i);row.append(edit);
    const remove=document.createElement('button');remove.textContent='×';remove.title='Remove district action '+(i+1);remove.onclick=()=>act(s.ops.filter((_,j)=>i!==j));row.append(remove);details.append(row)});
   list.append(details)
  }
  const rows=records(data),total=rows.reduce((n,r)=>n+(r.residential_zfa_sf??0),0),reviews=rows.filter(r=>r.review).length,unknown=rows.filter(r=>r.residential_zfa_sf===null).length;
  const summary=$('.ds-summary');summary.replaceChildren();
  const main=document.createElement('strong');main.textContent=rows.length?fmt(total)+' sf residential ZFA ceiling'+(unknown?' (known lots only)':''):'Draw a district or choose Paint lots.';summary.append(main);
  if(rows.length){const grid=document.createElement('div');grid.className='ds-metrics';const comparable=rows.filter(r=>r.delta_residential_zfa_sf!==null);if(comparable.length){const n=comparable.reduce((sum,r)=>sum+r.delta_residential_zfa_sf,0),delta=document.createElement('strong');delta.className='ds-delta';delta.textContent=(n>=0?'+':'')+fmt(n)+' sf vs mapped · '+comparable.length+' comparable lots';grid.append(delta)}for(const [key,label] of [['commercial_zfa_sf','Commercial'],['industrial_zfa_sf','Industrial'],['facility_zfa_sf','Community facility']]){const known=rows.filter(r=>r[key]!=null),el=document.createElement('div');el.textContent=label+' · '+(known.length?fmt(known.reduce((a,r)=>a+r[key],0))+' sf':'—');if(known.length!==rows.length)el.textContent+='*';grid.append(el)}summary.append(grid)}
  const note=document.createElement('small');note.textContent=rows.length?reviews+' review flags · '+unknown+' unresolved residential ceiling · separate use ceilings, not additive; * incomplete'+(data.partial||data.skipped?' · Incomplete inventory':''):'Choose a district, then draw a polygon over the lots to assign.';summary.append(note);
  for(const a of ['csv','geo'])btn(a).disabled=!rows.length;btn('save').hidden=!onSave;
  if(notify)onChange?.();
 }
 zone.onchange=()=>{s.zone=zone.value};
 root.addEventListener('click',e=>{
  const a=e.target.closest('button[data-action]')?.dataset.action;if(!a)return;
  if(a==='draw'){if(mode==='draw')stop();else startDraw();return}
  if(a==='paint'){const was=mode==='paint';stop();if(!was)setMode('paint');return}
  if(a==='cancel'){stop();return}
  if(a==='vertex'){points.pop();draft();return}
  if(a==='finish'){try{polygon(t,points);const op={kind:'polygon',zone:zone.value,points:copy(points)},ops=s.ops.slice();if(editing<0)ops.push(op);else ops[editing]=op;act(ops)}catch(err){$('.ds-draft-status').textContent=err.message}return}
  if(a==='undo'||a==='redo'){stop();history(data,a==='redo');refresh(true);return}
  if(a==='all'){act([...s.ops,{kind:'lots',zone:s.zone,ids:data.rows.filter(r=>!r.part).map(r=>String(r.id))}]);return}
  if(a==='group'){act([...s.ops,{kind:'lots',zone:s.zone,ids:data.rows.filter(r=>!r.part&&(r.f.properties.ZoneDist1||'Unknown')===source.value).map(r=>String(r.id))}]);return}
  if(a==='reset'){act([]);return}
  if(a==='save'){onSave?.();return}
  const rec=records(data);if(!rec.length)return;
  if(a==='csv')studyDownload('csv',studyCSV(rec),'text/csv;charset=utf-8');
  if(a==='geo'){const index=new Map(rec.map(r=>[r.bbl,r]));const features=data.rows.filter(r=>index.has(String(r.id))).map(r=>t.feature(r.f.geometry,index.get(String(r.id))));studyDownload('geojson',JSON.stringify(fc(features)),'application/geo+json')}
 });
 function click(coord){
  if(mode==='draw'){if(points.length<500&&!points.some(p=>p[0]===coord[0]&&p[1]===coord[1])){points.push(coord);draft()}return true}
  if(mode==='paint'){
   const point=t.point(coord),row=data.rows.find(r=>!r.part&&t.booleanPointInPolygon(point,r.f));
   if(row&&s.ops.length<1000){const op={kind:'lots',zone:s.zone,ids:[String(row.id)]};change(data,[...s.ops,op]);refresh(true)}
   return true
  }return false;
 }
 const key=e=>{if(!active||!mode||e.target.closest('input,select,textarea'))return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();stop()}else if(e.key==='Enter'&&mode==='draw'&&points.length>=3){e.preventDefault();btn('finish').click()}};
 document.addEventListener('keydown',key,true);
 adapter.attach(click);
 refresh();
 return {refresh:()=>refresh(false),pause:()=>stop(),destroy:()=>{active=false;stop();adapter.detach();document.removeEventListener('keydown',key,true);root.remove()}};
}
return {districts,polygon,state,restore,snapshot,derive,records,change,history,mount};
})();
if(typeof module!=='undefined')module.exports=HYDistrictStudio;

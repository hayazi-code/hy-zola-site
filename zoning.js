/* Zoning scenarios. Geometry functions take Turf 7 explicitly. */
const HYZoning = (() => {
'use strict';
// ZR 23-432, standard residences only. Omit rows needing street-distance choices.
const heights = {
 R6A:[65,75],'R6-1':[65,75],R6B:[45,55],R6D:[45,65],'R6-2':[45,65],
 R7A:[75,85],R7B:[65,75],R7D:[85,105],R7X:[95,125],'R7-3':[95,125],
 R8A:[95,125],R8B:[65,75],R8X:[95,155],R9D:[125,175],'R9-1':[125,175],R12:[155,325]
};
// Standard residential FAR references, ZR §23-22. Variable rows below default to the beyond-band value; districtLimits resolves actual portions.
const standardFAR={R6A:3,'R6-1':3,R6B:2,R6D:2.5,'R6-2':2.5,R7A:4,R7B:3,R7D:4.66,R7X:5,'R7-3':5,
 R8A:6.02,R8B:4,R8X:6.02,R9D:9,'R9-1':9,R12:15,
 R6:2.2,'R7-1':3.44,'R7-2':3.44,R8:6.02,R9:7.52,R9A:7.52,R9X:9,R10:10,R10A:10,R10X:10,R11:12,R11A:12};
// [qualifying FAR, qualifying base ft, qualifying roof ft, general facility FAR]
// ZR §§23-22, 23-432, 24-11, 33-121. Special uses and site exceptions excluded.
const useRows={
 R6A:[3.9,65,95,3],'R6-1':[3.9,65,95,4.8],R6B:[2.4,45,65,2],
 R6D:[3,55,75,2.5],'R6-2':[3,55,75,2.5],R7A:[5.01,85,115,4],
 R7B:[3.9,65,95,3],R7D:[5.6,95,125,4.66],R7X:[6,105,145,5],
 'R7-3':[6,105,145,6.5],R8A:[7.2,105,145,6.5],R8B:[4.8,85,95,4],
 R8X:[7.2,105,175,6],R9D:[10.8,155,215,9],'R9-1':[10.8,155,215,10],
 R12:[18,155,395,15],R9:[9.02,135,185,10],
 R6:[3.9,65,85,4.8],'R7-1':[5.01,85,105,4.8],'R7-2':[5.01,85,105,6.5],
 R8:[7.2,105,145,6.5],R9A:[9.02,135,185,7.5],R9X:[10.8,155,215,9],
 R10:[12,155,235,10],R10A:[12,155,235,10],R10X:[12,155,235,10],R11:[15,155,325,12],R11A:[15,155,325,12]
};
// Historical FAR only. Use literal rows of the June 2020 ZR §23-153 table.
const legacyQH={R6A:3,R6B:2,R7A:4,R7B:3,R7D:4.2,R7X:5,R8A:6.02,R8X:6.02,R8B:4};
// Base districts only. C1/C2 overlays use §33-121 instead.
// [residential equivalent, commercial FAR, general facility FAR]
// §§34-03, 34-112, 33-122, 33-123. C4-3 follows the ZR over handbook p. 111.
const commercialRows={};
function add(names,eq,commercial,facility){
 for(const d of names.split(' '))commercialRows[d]={eq,commercial,facility};
}
add('C1-6 C2-6','R7-2',2,6.5);
add('C1-6A C2-6A','R7A',2,4);
add('C1-7','R8',2,6.5);
add('C1-7A','R8A',2,6.5);
add('C1-8 C2-7','R9',2,10);
add('C1-8A C2-7A','R9A',2,7.5);
add('C1-8X C2-7X','R9X',2,9);
add('C1-9 C2-8','R10',2,10);
add('C1-9A C2-8A','R10A',2,10);
add('C3','R3-2',.5,1);
add('C3A','R3A',.5,1);
add('C4-1','R5',1,2);
add('C4-2 C4-3','R6',3.4,4.8);
add('C4-2A C4-3A','R6A',3,3);
add('C4-2F C4-8','R8',3.4,6.5);
add('C4-4 C4-5','R7-2',3.4,6.5);
add('C4-4A C4-4L C4-5A','R7A',4,4);
add('C4-4D','R8A',3.4,6.5);
add('C4-5D','R7D',4.2,4.2);
add('C4-5X','R7X',4,5);
add('C4-6','R10',3.4,10);
add('C4-6A','R10A',3.4,10);
add('C4-7 C5-2 C5-4 C6-4 C6-5 C6-8','R10',10,10);
add('C4-7A C5-2A C6-4A','R10A',10,10);
add('C4-9','R9',3.4,10);
add('C4-11','R11',3.4,12);
add('C4-11A','R11A',3.4,12);
add('C4-12','R12',3.4,15);
add('C5-1','R10',4,10);
add('C5-1A','R10A',4,10);
add('C5-3 C5-5 C6-6 C6-7 C6-9','R10',15,15);
add('C6-1','R7-2',6,6.5);
add('C6-1A','R6',6,6);
add('C6-2','R8',6,6.5);
add('C6-2A','R8A',6,6.5);
add('C6-3','R9',6,10);
add('C6-3A','R9A',6,7.5);
add('C6-3D','R9D',9,9);
add('C6-3X','R9X',6,9);
add('C6-4X','R10X',10,10);
add('C6-11','R11',12,12);
add('C6-12','R12',15,15);
[2,3,4,5,6.5,8,10,12,15].forEach((far,i)=>add('C7-'+(i+1),null,far,far));
add('C8-1',null,1,2.4);
add('C8-2',null,2,4.8);
add('C8-3',null,2,6.5);
add('C8-4',null,5,6.5);
const districts=Object.keys(commercialRows).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
// Conventional manufacturing districts: ZR §§43-12, 43-122 (no bonuses or exceptions).
const manufacturingFAR=Object.freeze({'M1-1':1,'M1-2':2,'M1-3':5,'M1-4':2,'M1-5':5,'M1-6':10,'M2-1':2,'M2-2':5,'M2-3':2,'M2-4':5,'M3-1':2,'M3-2':2});
const manufacturingFacility=Object.freeze({'M1-1':2.4,'M1-2':4.8,'M1-3':6.5,'M1-4':6.5,'M1-5':6.5,'M1-6':10});
// General sky-exposure-plane option only. Exclude contextual suffixes, overlays,
 // low commercial use-group restrictions, C7, and alternate/tower provisions.
function nonResidentialBulk(d,kind,overlay=''){
 if(overlay||!['commercial','facility','industrial'].includes(kind))return null;
 const m=Object.hasOwn(manufacturingFAR,d);
 if(!m&&kind==='industrial')return null;
 if(m&&kind==='facility'&&!Object.hasOwn(manufacturingFacility,d))return null;
 let wall,stories,narrow,wide;
 if(m){
  if(d==='M1-1'){wall=30;stories=2;narrow=wide=1;}
  else if(['M1-2','M1-4','M2-1','M2-3','M3-1','M3-2'].includes(d)){wall=60;stories=4;narrow=2.7;wide=5.6;}
  else{wall=85;stories=6;narrow=2.7;wide=5.6;}
  if(kind==='facility'&&d==='M1-1'){wall=35;stories=3;}
  if(kind==='facility'&&d==='M1-4')stories=6;
 }else{
  if(['C4-1','C8-1'].includes(d)){wall=30;stories=2;narrow=wide=1;}
  else if(['C4-2','C4-3','C4-4','C4-5','C8-2','C8-3'].includes(d)){wall=60;stories=4;narrow=2.7;wide=5.6;}
  else if(['C4-2F','C4-6','C4-7','C4-8','C4-9','C4-11','C4-12','C8-4'].includes(d)||/^C[56]-[0-9]+$/.test(d)&&districts.includes(d)){wall=85;stories=6;narrow=2.7;wide=5.6;}
  else return null;
  if(kind==='facility'&&['C4-1','C8-1'].includes(d)){wall=35;stories=3;}
  if(kind==='facility'&&['C4-4','C4-5'].includes(d))stories=6;
 }
 return {wall,stories,narrow,wide,ref:m?'43-43':'33-432',yardRef:m?'43-26':'33-26',sideRef:m?'43-25':'33-25',throughRef:m?'43-28':null};
}
function skySetback(rule,width,z,base,minimum=0){
 if(z<=base+1e-8)return 0;
 const wide=width>=75;
 return Math.max(minimum,wide?15:20,(z-rule.wall)/(wide?rule.wide:rule.narrow));
}
function towerEligible(eq){
 return ['R9','R9-1','R9D','R10','R10X','R11','R12'].includes(eq);
}
function opFacilityRule(eq,subdistrict){
 if(subdistrict)return 'subdistrict';
 if(/^R[67][A-Z]$/.test(eq))return 'facility';
 return /^R/.test(eq)?'residential':'unknown';
}
function overlayCodes(p){
 return [...new Set([p.Overlay1,p.Overlay2].map(value=>String(value??'').trim()).filter(Boolean))];
}
function scenarioMetrics(r,size,residential){
 // A fitted polygon can fall thousandths of a square foot below its target.
 // Round only the input to the illustrative estimate, never FAR or fitted area.
 const gross=residential==null?null:Math.round(Math.max(0,residential)*100)/100;
 return {far:r.used/size,area:r.used,height:r.height,units:gross==null?null:Math.floor(gross*.8/850)};
}
function districtLimits(d,overlay,band='unknown',options={}){
 if(Object.hasOwn(manufacturingFAR,d)){
  const far=manufacturingFAR[d],facility=manufacturingFacility[d]??null;
  return {manufacturing:true,eq:null,residential:null,qualifying:null,commercial:far,industrial:far,facility,standard:[60,Math.max(80,Math.ceil(Math.max(far,facility??0)/.65)*14)]};
 }
 const row=Object.hasOwn(commercialRows,d)?commercialRows[d]:null;
 const eq=row?row.eq:d,near=band==='yes';
 const r8Enhanced=d==='R8'&&near&&options.outsideMIH===true&&['uap','senior'].includes(options.qualifyingProgram)&&options.verified===true;
 if(row&&!eq)return {...row,residential:null,qualifying:null,standard:[60,Math.max(80,Math.ceil(row.facility/.65)*14)]};
 const low=['R3A','R3-2','R5'].includes(eq);
 const variable=['R6','R7-1','R7-2','R8','R9','R9A','R9X','R10','R10A','R10X','R11A'].includes(eq);
 // Standard FAR, qualifying FAR, standard heights, qualifying heights.
 const r9=[7.52,9.02,near?[105,145]:[95,135],[135,185]];
 const r10=[10,12,near?[155,215]:[125,185],[155,235]];
 const r11=[12,15,[155,255],[155,325]];
 const extra={
  R6:[near?3:2.2,3.9,near?[65,75]:[45,55],[65,near?95:85]],
  'R7-1':[near?4:3.44,5.01,near?[75,85]:[65,75],[85,near?115:105]],
  'R7-2':[near?4:3.44,5.01,near?[75,85]:[65,75],[85,near?115:105]],
  R8:[near?7.2:6.02,r8Enhanced?8.64:7.2,near?[95,135]:[85,115],r8Enhanced?[125,175]:[105,145]],
  R9:r9,R9A:r9,R9X:[9,10.8,[125,near?175:165],[155,215]],
  R10:r10,R10A:r10,R10X:r10,R11:r11,R11A:r11
 };
 if(!row&&!Object.hasOwn(standardFAR,d))return null;
 const base=useRows[eq];
 const [residential,qualifying,standard,bonus]=low?[eq==='R5'?1.5:.75,null,[25,35],null]:
  extra[eq]||[standardFAR[eq],base[0],heights[eq],base.slice(1,3)];
 // ZR §23-432, minimum base height. The first column applies to both programs.
 const minBase=low?null:near&&['R10A','R11A'].includes(eq)?125:
  near&&eq==='R9X'?105:eq==='R8B'?55:
  ['R6B','R6D','R6-2'].includes(eq)||eq==='R6'&&!near?30:
  ['R6','R6A','R6-1','R7A','R7B','R7-1','R7-2'].includes(eq)?40:60;
 return {r8Enhanced,handbookFAR:eq==='R11A',mihMappingRequired:['R11','R11A','R12'].includes(eq),facilityThreshold:d==="R6"?2.5:d==="R7-1"?3.5:null,minBase,eq,low,variable,residential,qualifying,standard,bonus,
  commercial:row?row.commercial:overlay?2:null,facility:row?row.facility:base[3]};
}
// ZR §24-11, general community facility use in residence districts only.
// Commercial overlay and base-commercial provisions need their own rule paths.
const facilityCoverageTable={
 R6A:[80,60],R6B:[80,60],R6D:[80,65],R7A:[80,65],R7B:[80,65],R7D:[80,65],R7X:[80,70],
 R8A:[80,70],R8B:[80,70],R8X:[80,70],R9A:[80,70],R9D:[80,70],R9X:[80,70],R10A:[100,70],R10X:[100,70],R11A:[100,70],
 R6:[70,65],'R6-1':[70,65],'R6-2':[70,65],'R7-1':[70,65],'R7-2':[70,65],'R7-3':[70,65],
 R8:[75,65],R9:[75,65],'R9-1':[75,65],R10:[75,65],R11:[100,70],R12:[100,70]
};
function facilityCoverage(d,overlay,type){
 const row=!overlay?facilityCoverageTable[d]:null;
 return row?row[type==='corner'?0:1]/100:null;
}
function lotInfo(p,lot){
 const ring=lot.geometry.coordinates[0];
 const irregular=p.IrrLotCode==='Y'||lot.geometry.type!=='Polygon'||lot.geometry.coordinates.length!==1||ring.length!==5;
 return {type:({3:'corner',4:'through',5:'interior'})[p.LotType]||'unknown',irregular};
}
// DCM type values: Mapped_St, Former_St, Not_mapped. Unknown status does
// not prove a mapped street; a variable or missing width is not a scalar.
function mappedCenter(p={}){
 return p.Feat_Type==='Mapped_St'&&!/unmapped|not.mapped|former|record|paper|proposed|closed|discontinued|demapped/i.test(String(p.Feat_status||''))&&!/^yes$/i.test(String(p.Record_ST||''));
}
function mappedWidth(p={}){
 const raw=String(p.Streetwidth??'').trim();
 if(!mappedCenter(p)||!/^\d+(?:\.\d+)?\s*'?$/.test(raw)||!String(p.Street_NM??'').trim())return null;
 const n=parseFloat(raw);return n>0?n:null;
}
// Match a frontage, not simply the nearest centerline at an intersection.
function streetMatch(turf,edge,features){
 const [a,b]=edge, mid=turf.midpoint(a,b), options={units:'feet'};
 const matches=new Map();
 for(const f of features){
  const p=f.properties||{},width=mappedWidth(p);
  if(width===null||!f.geometry)continue;
  for(const line of turf.flatten(f).features){
   if(line.geometry.type!=='LineString')continue;
   const pts=line.geometry.coordinates;
   const samples=[turf.midpoint(a,mid),mid,turf.midpoint(mid,b)];
   if(samples.some(pt=>{
    const nearest=turf.nearestPointOnLine(line,pt,options);
    const i=Math.min(nearest.properties.index,pts.length-2);
    const delta=turf.bearing(a,b)-turf.bearing(pts[i],pts[i+1]);
    return Math.abs(Math.sin(delta*Math.PI/180))>.17||
     Math.abs(turf.pointToLineDistance(pt,line,options)-width/2)>5;
   }))continue;
   // A short centerline endpoint near an edge is not evidence of frontage.
   const loc=samples.map(pt=>turf.nearestPointOnLine(line,pt,options).properties.location);
   if(loc.some(x=>!Number.isFinite(x))||Math.abs(loc[2]-loc[0])<turf.distance(a,b,options)*.4)continue;
   matches.set(p.Street_NM+'|'+width,{name:p.Street_NM,width});
  }
 }
 return matches.size===1?[...matches.values()][0]:null;
}
// Detect only strong geometric cases from matched, independently identified street lines.
function frontageLayout(turf,lot,edges,matches,primary=0){
 const frontages=edges.map((edge,i)=>matches[i]?{edge,index:i,...matches[i]}:null).filter(Boolean);
 const a=frontages.find(f=>f.index===primary);
 const result={mode:'single',frontages,primary,depth:null};
 if(!a)return result;
 const others=frontages.filter(f=>f.name!==a.name);
 if(!others.length)return result;
 if(new Set(frontages.map(f=>f.name)).size!==2)return {...result,mode:'complex'};
 const b=others.reduce((x,y)=>turf.distance(...x.edge,{units:'feet'})>=turf.distance(...y.edge,{units:'feet'})?x:y);
 const [p,q]=a.edge,[u,v]=b.edge;
 const options={units:'feet'};
 const angle=Math.abs(Math.sin((turf.bearing(p,q)-turf.bearing(u,v))*Math.PI/180));
 const shared=[p,q].find(x=>[u,v].some(y=>turf.distance(x,y,options)<1));
 if(shared&&angle>.17){
  const endA=turf.distance(shared,p,options)<1?q:p,endB=turf.distance(shared,u,options)<1?v:u;
  const interiorAngle=Math.abs(((turf.bearing(shared,endA)-turf.bearing(shared,endB)+540)%360)-180);
  const extent=Math.max(...turf.coordAll(lot).map(x=>turf.distance(shared,x,options)));
  return {...result,mode:interiorAngle<=135?(extent<=100?'corner':'partial-corner'):'complex',extent,corner:shared};
 }
 if(!shared&&angle<.087&&lot.geometry.type==='Polygon'){
  const depth=turf.pointToLineDistance(turf.midpoint(u,v),turf.lineString(a.edge),options);
  // Limit automatic through-lot geometry to two straight, parallel street edges;
  // additional bends or offset ends need manual review.
  const far=turf.pointToLineDistance(turf.midpoint(p,q),turf.lineString(b.edge),options);
  const lenA=turf.distance(p,q,options),lenB=turf.distance(u,v,options);
  if(depth>1&&Math.abs(depth-far)<3&&Math.abs(lenA-lenB)<Math.max(3,lenA*.15)&&lot.geometry.coordinates[0].length<=7)
   return {...result,mode:'through',depth};
 }
 return {...result,mode:'complex'};
}
// ZR 23-443(d). Qualification refers to the ADJACENT site.
function transitionBands(eq,adjacent,qualifying,width){
 const group=Number(/^R(\d+)(?:[A-Z]|-|$)/.exec(eq||'')?.[1]);
 const neighbor=Number(/^R([1-5])(?:[A-Z]|-|$)/.exec(adjacent||'')?.[1]);
 if(!(group>=6&&group<=12)||!neighbor||!(width>0))return [];
 const low=neighbor<=3;
 const inner=qualifying?(low?65:85):low?([7,8,9,10].includes(group)?65:45):65;
 const outer=qualifying?85:low?65:85;
 return width<=30?[{distance:width/3,height:inner}]:[{distance:15,height:inner},{distance:25,height:outer}];
}
function shallowThrough(depth,verified,large=false){
 if(depth<110||large)return {low:0,high:0};
 const reduction=verified?Math.max(0,190-depth):0;
 return {low:Math.max(20,40-reduction),high:Math.max(20,60-reduction)};
}
// Hard bounds for the currently encoded standard residential contextual path.
function regulatoryBounds({limits,cap,code,qualifying=false,limitedHeight=0,size,streetOffset=0}){
 const h=qualifying?limits?.bonus:limits?.standard;
 if(!h||!Number.isFinite(cap)||!Number.isFinite(limits?.minBase)||!(size>0))return null;
 const maxHeight=Math.min(h[1],limitedHeight||Infinity);
 const maxBase=Math.min(h[0],maxHeight);
 return {size,far:cap,minBase:Math.min(limits.minBase,maxBase),maxBase,maxHeight,
  minSetback:code.step,minYard:code.low,upperYard:code.high,coverage:code.coverage,streetOffset};
}
function enforceBounds(args,b){
 if(!b)return {...args};
 const clamp=(n,min,max)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):n;
 const max=clamp(args.max,1,b.maxHeight);
 const base=clamp(args.base,Math.min(b.minBase,max),Math.min(b.maxBase,max));
 const yard=clamp(args.yard,b.minYard,500);
 const far=clamp(args.far,0,b.far);
 const step=clamp(args.step,b.minSetback,500);
 return {...args,max,base,yard,far,step,size:b.size,coverage:b.coverage,high:Math.max(yard,b.upperYard),minBase:b.minBase,
  streetOffset:b.streetOffset,stories:Math.min(args.stories,Math.max(1,Math.floor(max/args.floor+1e-10)))};
}
function validBase(result,args){
 if(!result?.count)return false;
 const top=result.height??result.count*result.floor;
 const wall=Math.min(top,result.wall);
 return args.minBase==null||wall+1e-6>=Math.min(top,args.minBase);
}
// Exploration is allowed with incomplete site facts, but the status must
// never claim compliance. Known constraints still apply before geometry.
function previewStatus({bounds,issues=[],specials=[],mappedReady,subdistrict=false}){
 const unresolved=issues.length>0||!mappedReady||!bounds;
 return {unresolved,title:!bounds?'Illustrative massing · bulk rules incomplete':subdistrict?'Underlying district preview · subdistrict overrides unresolved':unresolved?'Zoning preview · assumptions apply':'Rule-constrained zoning preview',
  specialLabel:specials.length?'Special district: '+specials.join(', '):''};
}
function regulatoryBlockers({limits,kind,manualQuality,specials=[],mappedReady,mih,qualifying,qualified,siteType,layoutMode,streetVerified,lotWidth,assembly,legal,siteClass,lineup,lineupConfirmed,transitionConfirmed,overlay}){
 const reasons=[];
 if(!limits||limits.low||manualQuality)reasons.push('Current dimensional rules for this district or historical program are not fully encoded.');
 if(!['residential','mixed'].includes(kind))reasons.push('Use-specific nonresidential bulk rules are not fully encoded.');
 if(!mappedReady)reasons.push('Mapped special district, subdistrict and MIH check is pending or unavailable.');
 if(specials.length)reasons.push('Special district/subdistrict rules require additional implementation: '+specials.join(', ')+'.');
 if(limits?.handbookFAR)reasons.push('R11A: DCP district guide supplies 12.00 / 15.00 residential FAR; §23-22 omits a separate R11A row. Verify controlling text.');
 if(limits?.mihMappingRequired)reasons.push('§21-14: R11, R11A and R12 mapping requires an MIH area; a hypothetical district selection does not establish an MIH designation or program eligibility.');
 if(mih)reasons.push('Mapped MIH area: §27-131 affordability and area-specific options must be resolved.');
 if(qualifying&&!qualified)reasons.push('Confirm eligibility for qualifying affordable or senior housing before using its higher limits.');
 if(!streetVerified||!(lotWidth>0)||siteType==='unknown')reasons.push('Confirm frontage, mapped street width, zoning lot width and lot type.');
 if(['corner','through'].includes(siteType)&&layoutMode!==siteType)reasons.push('Corner/through lot geometry or lot-portion regulations are unresolved.');
 if(assembly&&!legal)reasons.push('Confirm legal zoning lot basis under §12-10.');
 if(siteClass!=='standard')reasons.push('Eligible-site bulk modifications are not fully encoded.');
 if(lineup&&!lineupConfirmed)reasons.push('§23-431(a) adjacent street-wall line-up must be verified.');
 if(!transitionConfirmed)reasons.push('Confirm whether a lot line coincides with a lower-density district boundary.');
 if(overlay)reasons.push('Commercial overlay depth and use/bulk interaction require verification.');
 if(limits?.manufacturing)reasons.push('§43-12 general FAR only; verify permitted use, special provisions, bonuses and dimensional exceptions. Mixed manufacturing and residential D-suffix/paired districts are not modeled.');
 return reasons;
}
function rules({type,width,detached,street,near,site,size}){
 const wide=street>=75;
 const coverage=site==='large'?.5:site==='eligible'&&size>=30000?.65:type==='corner'?1:.8;
 const low=type==='interior'&&!detached&&width>0&&width<40?30:20;
 return {wide,coverage,low,high:type==='interior'?30:low,step:wide?10:15,
   r9:near==='yes'?[105,145]:[95,135]};
}
// Single mixed building, general facilities only (§§24-162, 35-33).
// Keep the district-wide ceiling separate from the conditional use cap.
function mixedFacilityLimit(limits,totalFAR){
 return limits.facilityThreshold && totalFAR>limits.facilityThreshold+1e-9 ? 1 : limits.facility;
}
function ceiling(limits,kind,res,c,f){
 if(kind==='mixed')return Math.max(res,c?limits.commercial:0,f?limits.facility:0);
 return kind==='residential'?res:limits[kind];
}
// ZR 23-22, 23-432: apply different limits to different lot portions.
function distanceBandLimits(d,overlay,fraction,options={}){
 const far=districtLimits(d,overlay,'no',options),near=districtLimits(d,overlay,'yes',options);
 if(!far||!near)return null;
 const f=Math.max(0,Math.min(1,fraction));
 if(f===0||f===1)return {...(f===1?near:far),fraction:f,farBand:far,nearBand:near};
 return {...far,r8Enhanced:near.r8Enhanced&&f>0,residential:far.residential==null?null:far.residential*(1-f)+near.residential*f,
  qualifying:far.qualifying==null?null:far.qualifying*(1-f)+near.qualifying*f,
  standard:[Math.min(far.standard[0],near.standard[0]),Math.max(far.standard[1],near.standard[1])],
  bonus:far.bonus&&near.bonus?[Math.min(far.bonus[0],near.bonus[0]),Math.max(far.bonus[1],near.bonus[1])]:far.bonus,
  minBase:Math.max(far.minBase||0,near.minBase||0),fraction:f,farBand:far,nearBand:near};
}
// Conceptual floor-plate minimums, in feet and square feet.
const minPlateWidth=12,minPlateArea=300,sfPerSquareMeter=1/.09290304;
function usablePlate(t,shape,support=null){
 if(!shape)return null;
 const parts=[];
 const valid=f=>t.booleanValid(f)&&!t.kinks(f).features.length;
 try{
  for(const part of t.flatten(shape).features){
   try{
    const clean=t.cleanCoords(t.truncate(part,{precision:9}));
    if(t.area(clean)*sfPerSquareMeter<minPlateArea||!valid(clean))continue;
    const footprint=support?t.intersect(t.featureCollection([clean,support])):clean;
    if(!footprint)continue;
    // Erode and restore to strip narrow fingers and bridges, then clip
    // back to the footprint so cleanup cannot add area outside the limits.
    const units={units:'feet',steps:4},radius=minPlateWidth/2;
    const core=t.buffer(footprint,-radius,units);
    if(!core)continue;
    const restored=t.buffer(core,radius,units);
    const clipped=restored&&t.intersect(t.featureCollection([footprint,restored]));
    if(!clipped)continue;
    for(const piece of t.flatten(clipped).features){
     const plate=t.cleanCoords(piece);
     if(t.area(plate)*sfPerSquareMeter>=minPlateArea&&valid(plate)&&t.buffer(plate,-radius,units))parts.push(plate);
    }
   }catch{/* Skip an invalid component. */}
  }
  if(parts.length<2)return parts[0]||null;
  const plate=t.multiPolygon(parts.map(f=>f.geometry.coordinates));
  return valid(plate)?plate:null;
 }catch{return null}
}
function geometry(turf){
const fc=features=>({type:'FeatureCollection',features});
// Real city polygons often contain nearly coincident vertices. Retry a
// failed overlay on a small, common coordinate grid, never drop a constraint.
function polygonOp(op,features){
 try{return turf[op](fc(features))}
 catch(original){
  for(const precision of [9,8,7]){
   try{
    const snapped=features.map(f=>turf.cleanCoords(turf.truncate(f,{precision,mutate:false})));
    return turf[op](fc(snapped));
   }catch{/* Try the next sub-inch grid. */}
  }
  throw original;
 }
}
const intersection=(a,b)=>a&&b?polygonOp('intersect',[a,b]):null;
const union=parts=>{const list=parts.filter(Boolean);return list.length===1?list[0]:list.length?polygonOp('union',list):null};
const difference=(a,b)=>a&&b?polygonOp('difference',[a,b]):a||null;
// Clip perpendicular to the selected inward normal. Preserve holes and disconnected parts.
function plates(lot,edge){
 const [a,b]=edge;
 const x=364800*Math.cos(a[1]*Math.PI/180),y=364800;
 const dx=(b[0]-a[0])*x,dy=(b[1]-a[1])*y,len=Math.hypot(dx,dy);
 const u=dx/len,v=dy/len;
 const depths=turf.coordAll(lot).map(([lng,lat])=>-(lng-a[0])*x*v+(lat-a[1])*y*u);
 const sign=Math.max(...depths)>=-Math.min(...depths)?1:-1;
 const depth=Math.max(...depths.map(d=>d*sign));
 const point=(s,t)=>[a[0]+(s*u-sign*t*v)/x,a[1]+(s*v+sign*t*u)/y];
 function cut(lo,hi){
  if(hi<=lo)return null;
  const corners=[point(-1e5,lo),point(1e5,lo),point(1e5,hi),point(-1e5,hi)];
  return intersection(lot,turf.polygon([[...corners,corners[0]]]));
 }
 return {depth,cut};
}
const area=f=>f?turf.area(f)/.09290304:0;
// DCM street lines do not carry street names/widths. Associate their actual
// segments with the width-bearing centerline using the existing strict match.
function streetBands(lot,centers,mappedLines){
 const usable=centers.filter(f=>mappedWidth(f.properties)!==null&&f.geometry);
 const unknownWidths=centers.filter(f=>mappedCenter(f.properties)&&mappedWidth(f.properties)===null).length;
 const lines=[],verified=[],estimated=[];
 const merge=union;
 const clip=shape=>shape?intersection(lot,shape):null;
 const buffer=(line,feet)=>turf.buffer(line,feet/5280,{units:'miles',steps:12});
 for(const f of usable)for(const line of turf.flatten(f).features){
  if(line.geometry.type!=='LineString')continue;
  const width=mappedWidth(f.properties);
  lines.push(turf.feature(line.geometry,{name:f.properties.Street_NM,width,wide:width>=75}));
  if(width>=75){const q=clip(buffer(line,100+width/2));if(q)estimated.push(q)}
 }
 for(const f of mappedLines||[]){
  if(f.properties?.Feat_Type!=='Mapped_St')continue;
  for(const line of turf.flatten(f).features){
   if(line.geometry.type!=='LineString')continue;
   for(const segment of turf.lineSegment(line).features){
    const coords=segment.geometry.coordinates;
    if(turf.length(segment,{units:'feet'})<3)continue;
    const match=streetMatch(turf,coords,usable);
    if(!match||match.width<75)continue;
    const q=clip(buffer(segment,100));if(q)verified.push(q);
   }
  }
 }
 const near=merge(verified),estimate=merge(estimated),total=area(lot);
 const fraction=total>0?Math.min(1,area(near)/total):0;
 const estimatedFraction=total>0?Math.min(1,area(estimate)/total):0;
 const far=near?difference(lot,near):lot;
 return {near,far,estimate,lines,fraction:area(far)<.01?1:fraction,estimatedFraction,
  unknownWidths,incomplete:estimatedFraction>fraction+.015||unknownWidths>0,source:near?'Mapped street-line match':estimate?'Centerline estimate only':'No nearby wide street identified'};
}
function restrictDistance(shape,z,band){
 if(!shape||!band?.near||z<=band.farHeight)return shape;
 return intersection(shape,band.near);
}
// Site geometry shares the exact same cuts for the envelope, floor stack and yard display.
function siteGeometry(lot,edge,args){
 const {depth,cut}=plates(lot,edge);
 const {base,step,yard,high=yard,layout,transitions=[],frontYards=[],partialRear=null,streetOffset=0,distanceBand=null,skyPlane=null,rearEdges=[],mixedYard=null}=args;
 const through=layout?.mode==='through',corner=layout?.mode==='corner';
 const merge=union;
 const sameEdge=(a,b)=>JSON.stringify(a)===JSON.stringify(b)||JSON.stringify(a)===JSON.stringify([...b].reverse());
 const yardFor=e=>Math.max(0,...frontYards.filter(f=>sameEdge(f.edge,e)).map(f=>f.distance));
 const primaryOffset=Math.max(streetOffset,yardFor(edge));
 const secondary=(layout?.frontages||[]).filter(f=>f.index!==layout.primary).map(f=>({clip:plates(lot,f.edge),width:f.width,offset:yardFor(f.edge),step:(f.width>=75?10:15)+yardFor(f.edge)}));
 const frontInset=z=>skyPlane?skySetback(skyPlane,skyPlane.streetWidth,z,base,step):z>base?step:0;
 const explicitRear=rearEdges.length>0&&!through;
 const yardAt=z=>mixedYard&&z<=mixedYard.height?Math.min(yard,mixedYard.depth):z>75?high:yard;
 const rearCache=new Map();
 function rearStrips(d){
  if(!explicitRear||!(d>0))return null;
  if(!rearCache.has(d))rearCache.set(d,merge(rearEdges.map(e=>intersection(lot,turf.buffer(turf.lineString(e),d/5280,{units:'miles',steps:12})))));
  return rearCache.get(d);
 }
 const cuts=transitions.map(t=>({...t,clip:plates(lot,t.edge)}));
 const fronts=frontYards.map(t=>({...t,clip:plates(lot,t.edge)}));
 const partial=partialRear?{...partialRear,clip:plates(lot,partialRear.edge),relief:turf.circle(partialRear.corner,100/5280,{units:'miles',steps:96})}:null;
 function partialYard(z){
  if(!partial)return null;
  const d=z>75?high:yard;
  const strip=d>0?partial.clip.cut(0,d):null;
  return strip?difference(strip,partial.relief):null;
 }
 function plate(z,x){
  let result;
  if(through){
   const gap=z>75?high:yard,half=Math.min(x/2,Math.max(0,(depth-gap)/2));
   result=merge([cut(0,half),cut(depth-half,depth)]);
   if(z>base&&result&&frontInset(z)>0){const front=cut(primaryOffset+frontInset(z),depth);result=front?intersection(result,front):null}
  }else{
   result=cut(primaryOffset+frontInset(z),Math.min(x,depth-(partial||explicitRear?0:yardAt(z))));
  }
  // Apply each street wall setback independently, assuming street-line walls.
  if(z>base)for(const s of secondary){
   if(!result)break;
   const inset=s.clip.cut(skyPlane?s.offset+skySetback(skyPlane,s.width,z,base):s.step,s.clip.depth);
   result=inset?intersection(result,inset):null;
  }
  for(const t of cuts){
   if(!result)break;
   if(z>t.height){const inset=t.clip.cut(t.distance,t.clip.depth);result=inset?intersection(result,inset):null}
  }
  for(const t of fronts){
   if(!result)break;
   const inset=t.clip.cut(t.distance,t.clip.depth);
   result=inset?intersection(result,inset):null;
  }
  const partialCut=partialYard(z);
  if(result&&partialCut)result=difference(result,partialCut);
  if(result&&explicitRear)result=difference(result,rearStrips(z>75?high:yard));
  return restrictDistance(result,z,distanceBand);
 }
 const rear=explicitRear?rearStrips(yard):partial?partialYard(0):through?(yard>0?cut(Math.max(0,(depth-yard)/2),Math.min(depth,(depth+yard)/2)):null):
  yardAt(0)>0?cut(Math.max(0,depth-yardAt(0)),depth):null;
 return {depth,plate,rear,end:through||partial||explicitRear?depth:Math.max(0,depth-yardAt(0))};
}
// Normalize arithmetic noise at the setback before comparing or caching plates.
// Use the same tolerance in feet as the multi-frontage height bands.
const snapBase=(z,base)=>Math.abs(z-base)<=1e-8?base:z;
function floorSchedule(floors,{floor,base,step,alignBase=false,skyPlane},mixedLevels){
 // Optionally distribute floor heights separately below and above the
 // proposed street wall. Keep the total height and floor count fixed.
 const top=floors*floor;
 const split=Math.max(1,Math.min(floors-1,Math.round(base/floor)));
 const below=base/split,above=(top-base)/(floors-split);
 const aligned=!skyPlane&&!mixedLevels&&alignBase&&floors>1&&step>0&&base>0&&base<top&&
  below>=6&&below<=40&&above>=6&&above<=40;
 const elevations=Array.from({length:floors+1},(_,i)=>{
  const z=mixedLevels?mixedLevels[i]:!aligned?i*floor:i===split?base:i<split?i*below:base+(i-split)*above;
  return i===0?0:snapBase(z,base);
 });
 const wall=elevations.findLast(z=>z<=base)??0;
 return {elevations,wall,aligned,below,above,split};
}
function model(lot,edge,{max,base,step,yard,high=yard,coverage=1,far,floor,stories,alignBase=false,useCaps=null,layout=null,transitions=[],frontYards=[],partialRear=null,streetOffset=0,minBase=null,distanceBand=null,skyPlane=null,rearEdges=[],mixedYard=null,podium=false,towerBase=null,storyLimit=100,wholeFloors=false},size){
 if(skyPlane)base=Math.min(base,skyPlane.wall,skyPlane.stories*floor);
 const {depth,plate:buildPlate,rear,end}=siteGeometry(lot,edge,{base,step,yard,high,layout,transitions,frontYards,partialRear,streetOffset,distanceBand,skyPlane,rearEdges,mixedYard}),budget=far*size;
 // Accept a roof-derived average rounded up to hundredths, while
 // keeping the actual stack at or below the entered roof elevation.
 const fitted=max/stories;
 const rounded=!skyPlane&&!useCaps&&floor>fitted && fitted>=6 && Math.abs(floor-Math.round(fitted*100)/100)<1e-9;
 if(rounded)floor=fitted;
 const mixedLevels=[0];
 if(useCaps)for(let i=0;i<stories;i++){
  const h=i<useCaps.commercialFloors?Math.max(14,floor):i<useCaps.commercialFloors+useCaps.facilityFloors?Math.max(12,floor):floor;
  if(mixedLevels.at(-1)+h>max+1e-9)break;
  mixedLevels.push(mixedLevels.at(-1)+h);
 }
 const floors=useCaps?mixedLevels.length-1:Math.min(storyLimit,stories,Math.floor(max/floor+1e-10));
 const {elevations,wall,aligned,below,above,split}=floorSchedule(floors,{floor,base,step,alignBase,skyPlane},useCaps?mixedLevels:null);
 const level=i=>elevations[i];
 const envelope=[],mass=[];

 const levels=[...new Set([0,base,75,max,...(towerBase!=null?[towerBase,300]:[]),...(skyPlane?Array.from({length:Math.min(100,Math.floor(max/floor))},(_,i)=>(i+1)*floor):[]),...(distanceBand?[distanceBand.farHeight]:[]),...(mixedYard?[mixedYard.height]:[]),...transitions.map(t=>t.height)])].filter(z=>z<=max).sort((a,b)=>a-b);
 const box=(target,plate,a,b)=>{
  if(plate&&b>a)target.push(turf.feature(plate.geometry,{low:a*.3048,high:b*.3048}));
 };
 function fit(end,ok){
  if(ok(end))return end;
  let lo=0,hi=end;
  for(let i=0;i<24;i++){
   const mid=(lo+hi)/2;
   if(ok(mid))lo=mid;else hi=mid;
  }
  return lo;
 }
 // A common rear cut keeps all higher plates supported. Coverage is
 // conservatively applied to the entire stack, including mixed-use bases.
 const back=fit(end,x=>area(buildPlate(0,x))<=size*coverage);
 // Floor-top tests use the more restrictive band for a crossing story.
 const towerCuts=new Map();
 function depthAt(z,x){
  if(towerBase==null||z<=towerBase)return x;
  const band=z>300?300:towerBase,ratio=z>300?.50:.65;
  if(!towerCuts.has(band))towerCuts.set(band,fit(back,v=>area(buildPlate(band+.0001,v))<=size*ratio));
  return Math.min(x,towerCuts.get(band));
 }
 for(let i=1;i<levels.length;i++){
  const plate=usablePlate(turf,buildPlate(levels[i],depthAt(levels[i],back)),envelope.at(-1));
  if(!plate)break;
  box(envelope,plate,levels[i-1],levels[i]);
 }
 function stack(x,clean=false){
  const cache=new Map(),list=[];
  let total=0;
  for(let i=1;i<=floors;i++){
   const z=level(i),key=[skyPlane?z:z>base,z>75,towerBase!=null&&z>towerBase,z>300,!!mixedYard&&z>mixedYard.height,!!distanceBand&&z>distanceBand.farHeight,...transitions.map(t=>z>t.height)].join('/');
   if(!cache.has(key)){
    const start=streetOffset+step;
    const upper=start+Math.max(0,x-start)*.70;
    const shape=buildPlate(z,depthAt(z,podium&&z>base?Math.min(x,upper):x));
    const plate=clean?usablePlate(turf,shape,list.at(-1)):shape;
    cache.set(key,{plate,sf:area(plate)});
   }
   const {plate,sf}=cache.get(key);
   if(!plate||clean&&total+sf>budget)break;
   total+=sf;
   list.push(plate);
  }
  return {list,total};
 }
 // Fit combined and individual use budgets before allocating the stack.
 function fits(x){
  const {list,total}=stack(x);
  if(total>budget)return false;
  if(!useCaps)return true;
  const {commercialFloors:c,facilityFloors:f,commercial,facility,residential}=useCaps;
  const sum=plates=>plates.reduce((s,p)=>s+area(p),0);
  return sum(list.slice(0,c))<=commercial*size &&
   sum(list.slice(c,c+f))<=mixedFacilityLimit(useCaps,total/size)*size &&
   sum(list.slice(c+f))<=residential*size;
 }
 const {list,total}=stack(wholeFloors?back:fit(back,fits),true);
 list.forEach((plate,i)=>box(mass,plate,level(i),level(i+1)-(wholeFloors?0:.12)));
 const height=level(mass.length);
 return {mass,envelope,height,podium:podium&&height>base&&area(mass.at(-1))<area(mass[0])*.90,mixedSchedule:!!useCaps,wall:Math.min(wall,height),aligned,below,above,split,used:total,budget,count:mass.length,floor,rounded};
}
function allocate(r,c,f,size,limits,res){
 if(c+f>=r.count||(!c&&!f))return null;
 const commercial=r.mass.slice(0,c).reduce((s,g)=>s+area(g),0);
 const facility=r.mass.slice(c,c+f).reduce((s,g)=>s+area(g),0);
 if(commercial>(limits.commercial||0)*size+.001||facility>mixedFacilityLimit(limits,r.used/size)*size+.001||
    r.used-commercial-facility>res*size+.001)return null;
 return {commercial,facility};
}
// Compare actual geometrically fitted stacks, not FAR divided by nominal coverage.
function massingPreset(lot,edge,args,size,mode){
 args={...args,podium:mode==='podium'};
 const maxStories=Math.max(1,Math.min(args.storyLimit??100,Math.floor(args.max/args.floor+1e-10)));
 const tallest=model(lot,edge,{...args,stories:maxStories},size);
 const ground=tallest.envelope.find(f=>f.properties.low===0);
 const minStories=Math.max(1,(args.useCaps?.commercialFloors||0)+(args.useCaps?.facilityFloors||0)+1);
 const eligible=r=>r.count>=minStories&&(mode!=='podium'||r.podium)&&validBase(r,args)&&(!args.useCaps||r.count>(args.useCaps.commercialFloors+args.useCaps.facilityFloors));
 const candidates=[];
 const add=r=>{if(eligible(r))candidates.push(r);return r};
 // Only a feasible stack can set the area threshold for skipping shorter
 // stacks. A tall stack may miss the minimum wall while a lower roof fits.
 const tallFits=eligible(tallest);
 if(tallFits)candidates.push(tallest);
 const budget=args.far*size,tol=Math.max(1,budget*.005);
 if((mode==='height'||args.towerBase!=null)&&tallFits&&tallest.used>=budget-tol)return tallest;
 const lower=tallFits&&ground?Math.max(minStories,Math.ceil(Math.max(0,tallest.used-tol)/Math.max(1,area(ground)))):minStories;
 for(let n=Math.min(maxStories,lower);n<maxStories;n++){
  const candidate=add(model(lot,edge,{...args,stories:n},size));
  if(mode==='coverage'&&eligible(candidate)&&candidate.used>=budget-tol)return candidate;
 }
 if(!candidates.length)return mode==='podium'?null:tallest;
 const best=Math.max(...candidates.map(r=>r.used));
 const feasible=candidates.filter(r=>r.used>=best-tol).sort((a,b)=>a.count-b.count);
 if(mode==='height'||mode==='podium'||args.towerBase!=null)return feasible[feasible.length-1];
 if(mode==='yield')return candidates.reduce((a,b)=>b.used>a.used+1e-6?b:a);
 if(mode==='context')return feasible.reduce((a,b)=>b.height<a.height-1e-6?b:a);
 if(mode==='coverage')return feasible.reduce((a,b)=>area(b.mass[0])>area(a.mass[0])+1?b:a);
 const middle=(feasible[0].count+feasible[feasible.length-1].count)/2;
 return feasible.reduce((a,b)=>Math.abs(b.count-middle)<Math.abs(a.count-middle)?b:a);
}
// Multi-frontage site preview. No street frontage is arbitrarily designated
// a rear lot line. Unmatched boundaries are conservatively treated as rear
// lines until §23-344 lot portions and adjoining rear lines are verified.
// Project exterior segments within eight feet onto each matched frontage.
// Union overlaps so return walls and separate wings cannot double-count length.
function frontageContinuity(shape,frontages){
 if(!shape)return 0;
 let total=0,covered=0;
 const rings=turf.flatten(shape).features.map(f=>f.geometry.coordinates[0]);
 for(const {edge:[a,b]} of frontages){
  const scale=364800*Math.cos(a[1]*Math.PI/180),dx=(b[0]-a[0])*scale,dy=(b[1]-a[1])*364800;
  const len=Math.hypot(dx,dy);if(!len)continue;
  const local=([x,y])=>{x=(x-a[0])*scale;y=(y-a[1])*364800;return [(dx*x+dy*y)/len,(dx*y-dy*x)/len]};
  const spans=[];total+=len;
  for(const ring of rings)for(let i=1;i<ring.length;i++){
   const [x,y]=local(ring[i-1]),[u,v]=local(ring[i]);
   if(Math.min(y,v)>8.00001||Math.max(y,v)<-8.00001)continue;
   const clip=(s,t)=>Math.abs(t)<=8.00001?s:x+(u-x)*(Math.sign(t)*8-y)/(v-y);
   const l=clip(x,y),r=clip(u,v);
   spans.push([Math.max(0,Math.min(l,r)),Math.min(len,Math.max(l,r))]);
  }
  let end=0;
  for(const [l,r] of spans.sort((x,y)=>x[0]-y[0])){
   covered+=Math.max(0,r-Math.max(l,end));end=Math.max(end,r);
  }
 }
 return total?Math.min(1,covered/total):0;
}
function streetWallReport(result,frontages){
 // Floor bottoms are in meters. The next floor starts at the wall height,
 // whereas the rendered tops include small visual gaps.
 const plate=result.mass.findLast(f=>f.properties.low<result.wall*.3048-1e-8);
 if(!plate)return [];
 const streets=new Map();
 for(const f of frontages){
  if(!streets.has(f.name))streets.set(f.name,[]);
  streets.get(f.name).push(f);
 }
 return Array.from(streets,([name,edges])=>({name,share:frontageContinuity(plate,edges)}));
}
function architecturalMassing(lot,edge,args,size,{orientation='auto',preference='balanced',unmatched=[]}={}){
 const frontage=args.layout?.frontages||[];
 const unique=[...new Map(frontage.map(f=>[f.name,f])).values()];
 if(unique.length<2)return null;
 const multi=unique.length>=3||!["corner","through","partial-corner"].includes(args.layout?.mode);
 const merge=union;
 const intersect=intersection;
 const yardFor=e=>Math.max(0,...(args.frontYards||[]).filter(f=>JSON.stringify(f.edge)===JSON.stringify(e)||JSON.stringify(f.edge)===JSON.stringify([...e].reverse())).map(f=>f.distance));
 const streets=frontage.map(f=>({...f,clip:plates(lot,f.edge),offset:yardFor(f.edge)}));
 const selectedRear=args.rearEdges?.length?args.rearEdges:null;
 const rear=unmatched.map(e=>plates(lot,e));
 function selectedStrips(d){
  return d>0&&selectedRear?merge(selectedRear.map(e=>intersect(lot,turf.buffer(turf.lineString(e),d/5280,{units:'miles',steps:12})))):null;
 }
 const transition=(args.transitions||[]).map(t=>({...t,clip:plates(lot,t.edge)}));
 const rules=siteGeometry(lot,edge,args);
 const cuts=[...new Set([0,args.base,75,args.max,...(args.distanceBand?[args.distanceBand.farHeight]:[]),...transition.map(t=>t.height)])].filter(z=>z>=0&&z<=args.max).sort((a,b)=>a-b);
 const bands=[];
 for(let i=1;i<cuts.length;i++){
  const z=cuts[i];
  let shape;
  if(multi){
   shape=lot;
   for(const s of streets){
    const offset=Math.max(s.offset,s.index===args.layout.primary?(args.streetOffset||0):0)+(z>args.base?Math.max(s.width>=75?10:15,s.index===args.layout.primary?args.step:0):0);
    if(offset>0)shape=intersect(shape,s.clip.cut(offset,s.clip.depth));
   }
   const yard=z>75?args.high:args.yard;
   if(yard>0){if(selectedRear)shape=difference(shape,selectedStrips(yard));else for(const q of rear)shape=intersect(shape,q.cut(yard,q.depth));}
   for(const t of transition)if(z>t.height)shape=intersect(shape,t.clip.cut(t.distance,t.clip.depth));
  }else shape=rules.plate(z,rules.end);
  bands.push({z,low:cuts[i-1],shape:restrictDistance(shape,z,args.distanceBand)});
 }
 const envelope=[];
 for(const band of bands){
  const plate=usablePlate(turf,band.shape,envelope.at(-1));
  if(!plate)break;
  envelope.push(turf.feature(plate.geometry,{low:band.low*.3048,high:band.z*.3048}));
 }
 const ground=bands[0]?.shape;
 if(!ground)return null;
 const byName=new Map(unique.map(f=>[f.name,streets.filter(s=>s.name===f.name)]));
 const widest=unique.slice().sort((a,b)=>b.width-a.width||a.name.localeCompare(b.name))[0];
 const ordered=[widest,...unique.filter(f=>f!==widest).sort((a,b)=>b.width-a.width)];
 const forms=ordered.map(f=>({name:f.name+' bar',keys:[f.name],type:'Street-oriented bar'}));
 for(const f of ordered.slice(1,3))forms.push({name:widest.name+' + '+f.name,keys:[widest.name,f.name],type:'Two-frontage wings'});
 // Distinct massing alternative: a deeper main-street wing and shallower
 // secondary wings rather than equal-depth bars everywhere.
 if(ordered.length>=2&&ordered[0].width>ordered[1].width)forms.push({name:'Main-street-led wings',keys:ordered.map(f=>f.name),type:'Main-street-led wings',weights:Object.fromEntries(ordered.map(f=>[f.name,f===widest?1:.60]))});
 forms.push({name:'Multiple frontages',keys:ordered.map(f=>f.name),type:'Perimeter / courtyard wings'});
 let chosenForms=orientation==='auto'?forms:orientation==='distributed'?forms.filter(f=>f.keys.length===ordered.length&&!f.weights):orientation==='main-led'?forms.filter(f=>f.weights):forms.filter(f=>f.keys.length===1&&f.keys[0]===orientation);
 if(!chosenForms.length)chosenForms=forms;
 if(preference==='podium'){
  const primary=unique.find(f=>f.name===orientation)||widest;
  chosenForms=[.60,.75,.90].map(ratio=>({name:primary.name+' upper wing',keys:ordered.map(f=>f.name),type:'Podium with upper wing',upperKey:primary.name,ratio,
   weights:Object.fromEntries(ordered.map(f=>[f.name,f.name===primary.name?1:.70]))}));
 }
 const budget=args.far*size,c=args.useCaps?.commercialFloors||0,f=args.useCaps?.facilityFloors||0;
 const mixed=!!args.useCaps;
 const floorH=i=>mixed&&i<c?Math.max(14,args.floor):mixed&&i<c+f?Math.max(12,args.floor):args.floor;
 // A floor crossing the first empty band cannot be supported. Bound the
 // sampling range before choosing story counts, using actual floor heights.
 const roofLimit=bands.find(b=>area(b.shape)<1)?.low??args.max;
 const heights=[0];
 while(heights.length<=100){
  const top=heights.at(-1)+floorH(heights.length-1);
  if(top>roofLimit+1e-8)break;
  heights.push(top);
 }
 const maxN=heights.length-1,minN=mixed?c+f+1:1;
 if(maxN<minN)return null;
 const minBase=args.minBase||0;
 // Alignment changes the upper story heights for each candidate count.
 // Use one schedule for feasibility, clipping, scoring and rendered plates.
 const schedules=new Map();
 const feasibleN=Array.from({length:maxN-minN+1},(_,i)=>i+minN).filter(n=>{
  const schedule=floorSchedule(n,args,mixed?heights:null);
  schedules.set(n,schedule);
  const {wall,elevations}=schedule,top=elevations[n];
  return wall+1e-8>=Math.min(top,minBase)&&(preference!=='podium'||top>args.base);
 });
 const ideal=Math.ceil(budget/Math.max(1,Math.min(area(ground),size*args.coverage)));
 // Sample bounded, representative heights rather than exhaustively solving
 // hundreds of polygon intersections on a phone.
 const samples=preference==='manual'?[args.stories]:[...new Set([ideal,ideal+2,Math.round((ideal+maxN)/2),maxN].map(n=>Math.max(minN,Math.min(maxN,n))))];
 const counts=feasibleN.filter(n=>samples.includes(n));
 if(!counts.length&&feasibleN.length&&preference!=='manual')counts.push(feasibleN.at(-1));
 const candidates=[];let failedCandidates=0;
 // These strips are geometric proximity metrics, not zoning districts or
 // mutually exclusive floor-area allocations. Intersections may overlap.
 const profiles=ordered.map(f=>({name:f.name,width:f.width,shapes:(byName.get(f.name)||[]).map(s=>s.clip.cut(s.offset,Math.min(s.clip.depth,s.offset+65)))}));
 function proximity(plate){
  return profiles.map(p=>{
   let nearby=null,sf=0;
   try{nearby=merge(p.shapes);sf=area(intersect(plate,nearby));}catch{/* metrics must not invalidate geometry */}
   return {name:p.name,width:p.width,share:sf/Math.max(1,area(plate))};
  });
 }
 function cleanStack(raw){
  const list=[];
  let previous,shape,total=0,comm=0,facility=0;
  for(const floor of raw.list){
   if(floor.shape!==previous){
    previous=floor.shape;
    shape=usablePlate(turf,floor.shape,list.at(-1)?.shape);
   }
   if(!shape)break;
   const sf=area(shape),i=list.length;
   list.push({...floor,shape,sf});total+=sf;
   if(i<c)comm+=sf;else if(i<c+f)facility+=sf;
  }
  return {list,total,comm,facility};
 }
 for(const form of chosenForms){
  const fs=form.keys.flatMap(k=>byName.get(k)||[]);
  const maxDepth=Math.max(...fs.map(s=>s.clip.depth));
  // A single common footprint mask is intersected with each height band,
  // keeping upper floors supported and every candidate inside one envelope.
  function stack(depth,n){
   const {elevations}=schedules.get(n);
   const mask=merge(fs.map(s=>s.clip.cut(s.offset,Math.min(s.clip.depth,s.offset+depth*(form.weights?.[s.name]??1)))));
   const upperMask=form.upperKey?merge((byName.get(form.upperKey)||[]).map(s=>s.clip.cut(s.offset,Math.min(s.clip.depth,s.offset+depth*form.ratio)))):null;
   const cache=new Map(),list=[];let total=0,comm=0,facility=0;
   for(let i=0;i<n;i++){
    const z=elevations[i+1],band=bands.find(b=>z<=b.z+1e-8);
    if(!band||!mask)break;
    if(!cache.has(band.z)){
     const active=form.upperKey&&z>args.base?intersect(mask,upperMask):mask;
     const shape=intersect(band.shape,active);cache.set(band.z,{shape,sf:area(shape)});
    }
    const {shape,sf}=cache.get(band.z);
    if(!shape||sf<1)break;
    list.push({shape,sf,low:elevations[i],high:z});total+=sf;
    if(i<c)comm+=sf;else if(i<c+f)facility+=sf;
   }
   return {list,total,comm,facility};
  }
  function fits(s){
   return s.total<=budget+.00001&&(!s.list.length||s.list[0].sf<=size*args.coverage+.00001)&&
    (!mixed||(s.comm<=args.useCaps.commercial*size+.00001&&s.facility<=mixedFacilityLimit(args.useCaps,s.total/size)*size+.00001&&s.total-s.comm-s.facility<=args.useCaps.residential*size+.00001));
  }
  for(const n of counts){
   try{
   let lo=0,hi=Math.min(maxDepth,form.keys.length===1?120:100);
   let best=stack(hi,n);
   if(!fits(best)){
    for(let i=0;i<17;i++){const mid=(lo+hi)/2,s=stack(mid,n);if(fits(s))lo=mid;else hi=mid}
    best=stack(lo,n);
   }else lo=hi;
   if(!fits(best))continue;
   best=cleanStack(best);
   const count=best.list.length,top=best.list.at(-1)?.high;
   const {elevations,wall:scheduledWall,...alignment}=schedules.get(n),wall=Math.min(scheduledWall,top);
   if(count<minN||wall<Math.min(top,minBase)-1e-8||!fits(best)||
    preference==='manual'&&count!==n||form.upperKey&&top<=args.base)continue;
   const mass=best.list.map(g=>turf.feature(g.shape.geometry,{low:g.low*.3048,high:(g.high-.12)*.3048}));
   if(form.upperKey&&best.list.at(-1).sf>=best.list[0].sf*.90)continue;
   const utilization=budget>0?best.total/budget:0;
   const depthScore=Math.max(0,1-Math.abs(lo-65)/65);
   const upperProfile=proximity(best.list.at(-1).shape);
   const avenue=upperProfile[0]?.share||0;
   // Rank on observed upper-plate proximity, not just the named candidate.
   const streetScore=upperProfile.reduce((sum,p)=>sum+Math.min(1,p.share/.25),0)/upperProfile.length;
   const wallPlate=best.list.filter(q=>q.high<=args.base+1e-8).at(-1)?.shape||best.list[0].shape;
   const continuity=frontageContinuity(wallPlate,frontage);
   const proportion=best.list.at(-1).sf/best.list[0].sf;
   const score=preference==='podium'?utilization*6+continuity*1.4+avenue*.8+depthScore*.35-Math.abs(proportion-.45):
    preference==='yield'?utilization*100+depthScore*.1:
    preference==='height'?utilization*10+top/Math.max(1,args.max)*2:
    preference==='coverage'?utilization*10+best.list[0].sf/Math.max(1,size)*2:
    preference==='context'?utilization*4+continuity*1.5+streetScore*.8+avenue*.4+depthScore*.5+(1-top/args.max)*.6:
    utilization*6+continuity+streetScore*.6+avenue*.45+depthScore*.5+(1-top/args.max)*.15;
   candidates.push({mass,envelope,wall,used:best.total,budget,count,floor:top/count,height:top,rounded:false,mixedSchedule:mixed,...alignment,
    continuity,podium:!!form.upperKey,form:form.type,orientation:form.name,depth:lo,score,upperProfile,utilization,commercial:best.comm,facility:best.facility,groundArea:best.list[0].sf});
   }catch(error){failedCandidates++;}
  }
 }
 // If wing unions fail or leave no feasible stack, try a simple footprint
 // inside the same already-computed bands. Do not discard yard/setback cuts.
 if(!candidates.length&&preference!=='podium'){
  const primary=streets.find(s=>s.name===orientation)||streets.find(s=>s.index===args.layout.primary)||streets[0];
  for(const n of counts.slice().reverse()){
   try{
    const build=depth=>{
     const {elevations}=schedules.get(n);
     const mask=primary.clip.cut(primary.offset,Math.min(primary.clip.depth,primary.offset+depth));
     let total=0,comm=0,facility=0;const list=[],cache=new Map();
     for(let i=0;i<n;i++){
      const z=elevations[i+1],band=bands.find(b=>z<=b.z+1e-8);
      if(!cache.has(band?.z))cache.set(band?.z,intersect(band?.shape,mask));
      const shape=cache.get(band?.z),sf=area(shape);
      if(!shape||sf<1)break;
      list.push({shape,sf,low:elevations[i],high:z});total+=sf;if(i<c)comm+=sf;else if(i<c+f)facility+=sf;
     }
     return {list,total,comm,facility};
    };
    const fits=s=>s.total<=budget+.00001&&(!s.list.length||s.list[0].sf<=size*args.coverage+.00001)&&(!mixed||(s.comm<=args.useCaps.commercial*size+.00001&&s.facility<=mixedFacilityLimit(args.useCaps,s.total/size)*size+.00001&&s.total-s.comm-s.facility<=args.useCaps.residential*size+.00001));
    let lo=0,hi=primary.clip.depth;
    if(fits(build(hi)))lo=hi;
    else for(let i=0;i<20;i++){const mid=(lo+hi)/2;if(fits(build(mid)))lo=mid;else hi=mid}
    const b=cleanStack(build(lo)),count=b.list.length,top=b.list.at(-1)?.high;
    const {elevations,wall:scheduledWall,...alignment}=schedules.get(n),wall=Math.min(scheduledWall,top);
    if(count<minN||wall<Math.min(top,minBase)-1e-8||!fits(b)||preference==='manual'&&count!==n)continue;
    candidates.push({mass:b.list.map(g=>turf.feature(g.shape.geometry,{low:g.low*.3048,high:(g.high-.12)*.3048})),envelope,wall,used:b.total,budget,count,floor:top/count,height:top,rounded:false,mixedSchedule:mixed,...alignment,form:'Simplified street bar',orientation:primary.name,depth:lo,score:b.total/Math.max(1,budget),utilization:b.total/Math.max(1,budget),commercial:b.comm,facility:b.facility,groundArea:b.list[0].sf,fallback:true});
   }catch{failedCandidates++}
  }
 }
 if(!candidates.length)return null;
 const maxUsed=Math.max(...candidates.map(c=>c.used));
 // Give context/form preferences room only among similarly productive stacks.
 // Yield remains strict maximum; avoid hiding a large capacity loss in scoring.
 const finalists=preference==='yield'?candidates:candidates.filter(c=>c.used>=maxUsed-Math.max(1,maxUsed*.02));
 finalists.sort((a,b)=>preference==='yield'?b.used-a.used||b.score-a.score:b.score-a.score||b.used-a.used||a.orientation.localeCompare(b.orientation));
 const best=finalists[0];
 let rearShape=null;
 try{rearShape=multi&&args.yard>0?(selectedRear?selectedStrips(args.yard):merge(rear.map(q=>q.cut(0,Math.min(q.depth,args.yard))))):rules.rear}catch{/* Optional yard illustration cannot invalidate a valid stack. */}
 return {...best,alternatives:candidates.length,failedCandidates,architectural:true,approximateRear:multi&&!selectedRear,rearShape};
}
// Export a self-contained vector study, preserving site geometry and the
// selected floor-stack dimensions. This is a schematic, not a zoning drawing.
function studyDrawing(lot,result,meta={}){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
 const n=v=>Number.isFinite(v)?Math.round(v).toLocaleString('en-US'):'—';
 const [w,s,e,north]=turf.bbox(lot),cx=(w+e)/2;
 const dx=364800*Math.cos((s+north)/2*Math.PI/180),dy=364800;
 const width=(e-w)*dx,depth=(north-s)*dy,scale=Math.min(360/Math.max(1,width),350/Math.max(1,depth));
 const project=([x,y])=>[55+(x-w)*dx*scale,110+(north-y)*dy*scale];
 const path=f=>{
  if(!f)return '';
  const polys=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;
  return polys.flatMap(poly=>poly.map(ring=>ring.map((p,i)=>{const [x,y]=project(p);return (i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)}).join(' ')+' Z')).join(' ');
 };
 const ground=result.mass[0],upper=result.mass.at(-1);
 const height=result.height??result.count*result.floor;
 const face=(p,y0)=>{const rings=p.geometry.type==='Polygon'?[p.geometry.coordinates]:p.geometry.coordinates;return rings.map(poly=>{
  const xs=poly[0].map(q=> (q[0]-w)*dx);
  const x0=Math.min(...xs),x1=Math.max(...xs);
  const elevScale=Math.min(310/Math.max(1,width),290/Math.max(1,height));
  const top=y0-p.properties.high/.3048*elevScale,bottom=y0-p.properties.low/.3048*elevScale;
  return '<rect x="'+(535+x0*elevScale).toFixed(2)+'" y="'+top.toFixed(2)+'" width="'+((x1-x0)*elevScale).toFixed(2)+'" height="'+Math.max(.5,bottom-top).toFixed(2)+'" fill="#e4a16d" stroke="#aa6538" stroke-width=".65"/>';
 }).join('')};
 const line=(x,y,label,size=13)=>'<text x="'+x+'" y="'+y+'" font-family="Arial,sans-serif" font-size="'+size+'" fill="#293342">'+esc(label)+'</text>';
 const stats=[
  ['Existing / proposed district',meta.existing+' / '+meta.proposed],
  ['Selected lot area',n(meta.size)+' sf'],
  ['Modeled floor area',n(result.used)+' sf'],
  ['Modeled FAR',(result.used/meta.size).toFixed(2)],
  ['Stories / building height',result.count+' / '+n(height)+' ft'],
  ['Base height',n(result.wall)+' ft'],
  ['Development form',result.form||'Contextual stack'],
  ['Orientation',result.orientation||meta.frontage||'Primary frontage']
 ];
 const scaleLen=50*scale;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="780" viewBox="0 0 1000 780"><rect width="1000" height="780" fill="#fff"/>'+
 line(40,38,'HY ZoLa · CONCEPTUAL DEVELOPMENT STUDY',22)+line(40,66,meta.address,17)+line(40,88,'Illustrative geometry · not a certified zoning or architectural drawing',12)+
 line(55,105,'01  SITE PLAN · NORTH UP',14)+
 '<path d="'+path(lot)+'" fill="#f1f2f4" stroke="#8c3156" stroke-width="2" fill-rule="evenodd"/>'+
 '<path d="'+path(ground)+'" fill="#e6a574" stroke="#aa6538" stroke-width="1.2" fill-rule="evenodd"/>'+
 '<path d="'+path(upper)+'" fill="none" stroke="#633c9f" stroke-width="1.5" stroke-dasharray="5 4" fill-rule="evenodd"/>'+
 '<path d="M450 138 V115 M445 123 L450 115 L455 123" fill="none" stroke="#293342" stroke-width="1.5"/>'+line(445,108,'N',11)+
 '<path d="M55 478 h'+scaleLen.toFixed(2)+'" stroke="#293342" stroke-width="2"/>'+line(55,496,'50 ft',11)+
 line(535,105,'02  SCHEMATIC EAST–WEST PROJECTION',14)+
 '<path d="M520 455 H930" stroke="#293342"/>'+result.mass.map(p=>face(p,455)).join('')+
 line(535,478,'Projected extents; not a measured building section.',11)+
 '<rect x="55" y="514" width="890" height="1" fill="#d4d7df"/>'+
 stats.map(([k,v],i)=>line(55+(i%2)*445,545+Math.floor(i/2)*40,k,11)+line(55+(i%2)*445,562+Math.floor(i/2)*40,v,15)).join('')+
 line(55,725,'Orange: footprint / building projection. Dashed purple: uppermost floor. Magenta: lot boundary.',11)+
 line(55,746,'Review applicable Zoning Resolution provisions, site conditions, legal zoning lot and Building Code separately.',11)+'</svg>';
}
function openSpace(lot,edge,args,envelope,mass){
 const {rear}=siteGeometry(lot,edge,args);
 const ground=envelope.find(f=>f.properties.low===0);
 const footprint=mass.find(f=>f.properties.low===0);
 const unused=ground&&footprint?turf.difference(fc([ground,footprint])):ground||null;
 return {rear,unused};
}
// Compare gross modeled area against the requested and reference FAR budgets.
function capacityComparison({size,referenceFar,targetFar,used,existingArea,existingFar,existingHeight,modeledHeight}){
 const number=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
 const a=number(size),ref=number(referenceFar),target=number(targetFar),fit=number(used);
 const prior=number(existingArea),priorFar=number(existingFar),priorHeight=number(existingHeight),roof=number(modeledHeight);
 const budget=a>0&&target!==null?a*target:null,reference=a>0&&ref!==null?a*ref:null;
 return {reference,budget,fit,prior,priorFar,priorHeight,roof,fitFar:a>0&&fit!==null?fit/a:null,
  shortfall:budget!==null&&fit!==null?Math.max(0,budget-fit):null,
  utilization:budget>0&&fit!==null?fit/budget:null,areaChange:prior!==null&&fit!==null?fit-prior:null,
  heightChange:priorHeight!==null&&roof!==null?roof-priorHeight:null};
}
// Assemble actual adjacent tax-lot polygons, never just an increased numeric lot area.
function assembleLots(lots){
 if(!lots.length)throw Error('Select at least one tax lot.');
 if(lots.length===1)return lots[0];
 const ids=lots.map(f=>String(Number(f.properties.BBL)));
 if(new Set(ids.map(id=>id.slice(0,6))).size!==1)throw Error('ZR 12-10: lots must be in the same tax block.');
 if(new Set(ids).size!==ids.length)throw Error('A tax lot cannot be added twice.');
 const connected=new Set([0]);
 for(let pass=0;pass<lots.length;pass++){
  for(const i of [...connected])for(let j=0;j<lots.length;j++){
   if(connected.has(j))continue;
   const lines=f=>turf.flatten(turf.polygonToLine(f)).features;
   let shared=0;
   for(const a of lines(lots[i]))for(const b of lines(lots[j])){
    for(const line of turf.lineOverlap(a,b,{tolerance:0}).features)shared+=turf.length(line,{units:'feet'});
   }
   if(shared>=10-1e-6)connected.add(j);
  }
 }
 if(connected.size!==lots.length)throw Error('Lots must be contiguous along at least 10 linear feet of boundary (ZR 12-10).');
 const combined=turf.union(fc(lots));
 if(!combined||combined.geometry.type!=='Polygon')throw Error('Lots must share a boundary and form one contiguous site.');
 const sumGeom=lots.reduce((n,f)=>n+area(f),0);
 if(Math.abs(sumGeom-area(combined))>Math.max(1,sumGeom*.0001))throw Error('Tax-lot geometries overlap. Verify the selected boundaries.');
 const known=(f,k)=>f.properties[k]!=null&&f.properties[k]!==''&&Number.isFinite(+f.properties[k])&&+f.properties[k]>=0;
 const sum=k=>lots.every(f=>known(f,k))?lots.reduce((n,f)=>n+Number(f.properties[k]),0):null;
 const allAreas=lots.every(f=>known(f,'LotArea')&&+f.properties.LotArea>0);
 const reportedArea=allAreas?sum('LotArea'):null;
 const max=k=>lots.every(f=>known(f,k))?Math.max(...lots.map(f=>Number(f.properties[k]))):null;
 const zones=[...new Set(lots.flatMap(f=>[f.properties.ZoneDist1,f.properties.ZoneDist2,f.properties.ZoneDist3,f.properties.ZoneDist4]).filter(Boolean))];
 const p={Address:lots.length+'-lot assemblage',BBL:ids[0],MemberBBLs:ids,LotArea:reportedArea??area(combined),AreaBasis:allAreas?'reported':'measured',BldgArea:sum('BldgArea'),ComArea:sum('ComArea'),ResArea:sum('ResArea'),UnitsRes:sum('UnitsRes'),NumFloors:max('NumFloors'),LotFront:null,LotType:0,IrrLotCode:'Y',Version:lots[0].properties.Version};
 zones.slice(0,4).forEach((z,i)=>p['ZoneDist'+(i+1)]=z);
 p.SplitZone=zones.length>1||lots.some(f=>f.properties.SplitZone==='Y')?'Y':'N';
 const special=[...new Set(lots.flatMap(f=>[f.properties.SPDist1,f.properties.SPDist2]).filter(Boolean))];
 special.slice(0,2).forEach((s,i)=>p['SPDist'+(i+1)]=s);
 p.MemberSpecialDistricts=special;
 const byLot=lots.map(f=>overlayCodes(f.properties));
 const overlays=[...new Set(byLot.flat())];
 p.OverlayCounts=overlays.map(code=>({code,lots:byLot.filter(list=>list.includes(code)).length}));
 overlays.slice(0,2).forEach((o,i)=>p['Overlay'+(i+1)]=o);
 p.MemberOverlays=overlays;
 p.BuiltFAR=allAreas&&lots.every(f=>known(f,'BuiltFAR'))?lots.reduce((n,f)=>n+f.properties.BuiltFAR*f.properties.LotArea,0)/p.LotArea:null;
 return turf.feature(combined.geometry,p);
}
return {streetWallReport,frontageContinuity,model,area,allocate,massingPreset,architecturalMassing,studyDrawing,openSpace,assembleLots,streetBands,capacityComparison};
}
// Match actual DCM edges only. Street names cannot establish the statutory segment.
function parkwayReview(p,frontages,op,east,district){
 const names=f=>String(f.name||'').trim().toUpperCase().replace(/\./g,'').replace(/\s+/g,' ');
 const notes=[],yards=[];
 const result={notes,yards,eastern:false,ocean:false};
 if(!(String(p.BoroCode)==='3'||/^brooklyn$/i.test(p.Borough)||/^3\d{9}$/.test(String(p.BBL))))return result;
 const on=name=>frontages.filter(f=>new RegExp('^'+name+' (PARKWAY|PKWY|PKY)$').test(names(f)));
 const eastern=on('EASTERN'),ocean=on('OCEAN');
 result.eastern=!!eastern.length;result.ocean=!!ocean.length;
 function cut(list,road){for(const {edge} of list)yards.push({edge,distance:30,road})}
 if(eastern.length){
  if(east==='inside'){
   cut(eastern,'Eastern Parkway');
   notes.push('Eastern Parkway · 30 ft building exclusion applied to matched edges under AC §18-112(a–b). In Brooklyn CDs 8 and 9, ZR §23-442(b)(1) shifts the street line for §§23-431 and 23-432. Verify surveyed lines, permitted projections and use restrictions.');
  }else if(east==='outside')notes.push('Eastern Parkway · Outside the confirmed segment. No 30 ft cut under §18-112(a–b). Check separate use rules under §18-112(d).');
  else notes.push('Eastern Parkway · Confirm the segment below. No 30 ft cut yet. Capacity may be overstated. Local Law 159 of 2026 ends the restriction at Rockaway Avenue.');
 }
 if(ocean.length){
  cut(ocean,'Ocean Parkway');
  notes.push('Ocean Parkway · 30 ft building exclusion from the outside line under AC §18-113. Verify the mapped edge. '+(op?'ZR §113-12 also requires an unobstructed front yard. Check driveway orientation and §113-21 parking.':'Verify special district boundaries before applying §113-12.'));
 }
 if(op&&!ocean.length)notes.push('Special Ocean Parkway District · No matched Ocean Parkway frontage. Check the mapped line before relying on this model.');
 if(!ocean.length&&!eastern.length&&/\b(EASTERN|OCEAN) (PARKWAY|PKWY|PKY)\b/i.test(p.Address||''))notes.push('Parkway address without a matched edge. Verify frontage. No automatic cut.');
 if(frontages.some(f=>/^(UNION (ST|STREET)|LINCOLN (PL|PLACE))$/.test(names(f))))notes.push('AC §18-112(c–d) · Check use limits east of New York Avenue to the former Brooklyn city line. No automatic yard change.');
 if(district==='R8A'&&frontages.some(f=>/^(PARK|MACHATE|PARK CIRCLE[- ]MACHATE) (CIRCLE|CIR)$/.test(names(f))))notes.push('Park Circle–Machate Circle · Verify OP district and §113-13. A 115 ft base and 10 ft upper setback may apply within 125 ft of a wide street. Separate 115/125/140 ft caps depend on location. These exceptions are not modeled.');
 return result;
}
// Existing conditions: measured intersection land area, but whole-lot
// reported units and building area are never prorated across an arbitrary boundary.
function areaInventory(rows){
 const landUses=new Map();
 const groups={full:{count:0,units:{sum:0,n:0},building:{sum:0,n:0}},partial:{count:0,units:{sum:0,n:0},building:{sum:0,n:0}}};
 for(const {f,inside,whole,part} of rows){
  if(!(Number.isFinite(inside)&&inside>0&&Number.isFinite(whole)&&whole>0))throw Error('Invalid inventory area');
  const p=f.properties;
  const raw=String(p.LandUse??'').trim().padStart(2,'0');
  const code=/^(0[1-9]|1[01])$/.test(raw)?raw:'unknown';
  const land=landUses.get(code)||{code,count:0,partial:0,sf:0};
  land.count++;if(part)land.partial++;land.sf+=Math.min(inside,whole)*10.763910417;
  landUses.set(code,land);
  const g=part?groups.partial:groups.full;
  g.count++;
  for(const [key,field] of [['units','UnitsRes'],['building','BldgArea']]){
   const v=p[field];
   if(Number.isFinite(v)&&v>=0){g[key].sum+=v;g[key].n++}
  }
 }
 return {...groups,landUses:[...landUses.values()].sort((a,b)=>a.code.localeCompare(b.code))};
}
// Spatial review of the lot portion inside a study boundary. These are map
// intersections, not a legal zoning-lot or eligibility determination.
function areaRegulatory(t,rows,sources){
 const definitions={zoning:'ZONEDIST',commercial:'OVERLAY',special:'SDLBL',mih:null,height:'LHLBL'};
 const overlaps=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
 const prepared=Object.entries(definitions).map(([key,field])=>{
  const records=sources[key];
  if(!Array.isArray(records))return {key,records:null};
  try{
   return {key,records:records.map(f=>{
    const code=field?String(f.properties?.[field]??'').trim():'MIH';
    if(!code||!['Polygon','MultiPolygon'].includes(f.geometry?.type)||!t.booleanValid(f)||!(t.area(f)>0))throw Error('Invalid regulatory feature');
    return {f,code,bounds:t.bbox(f,{recompute:true})};
   })};
  }catch{return {key,records:null}}
 });
 const union=features=>features.length===1?features[0]:t.union(t.featureCollection(features));
 return rows.map(row=>{
  const p=row.f.properties,area=t.area(row.hit),bounds=t.bbox(row.hit,{recompute:true});
  // Allow at most one tenth of a square metre (and at most 0.1% of
  // the clipped parcel) for numerical/boundary slivers; disclose the tolerance.
  const tol=Math.min(.1,area*.001);
  const result={reason:'',layers:{}},reasons=[];
  for(const {key,records} of prepared){
   try{
    if(!records||!(area>0))throw Error('Unavailable');
    const groups=new Map();
    for(const item of records){
     if(!overlaps(bounds,item.bounds))continue;
     const intersection=t.intersect(t.featureCollection([row.hit,item.f]));
     if(!intersection||t.area(intersection)<=0)continue;
     const group=groups.get(item.code)||[];group.push(intersection);groups.set(item.code,group);
    }
    const merged=[...groups].map(([code,parts])=>({code,poly:union(parts)}));
    const hits=merged.map(({code,poly})=>({code,sf:t.area(poly)*10.763910417,fraction:t.area(poly)/area}));
    const total=merged.length?t.area(union(merged.map(x=>x.poly))):0;
    const sum=hits.reduce((s,h)=>s+h.fraction*area,0);
    const meaningful=hits.filter(h=>h.fraction*area>tol);
    result.layers[key]={hits:meaningful,coverage:total/area,overlap:Math.max(0,sum-total)/area};
    if(key==='zoning'){
     if(Math.abs(total-area)>tol)reasons.push('Zoning geography incomplete');
     if(sum-total>tol)reasons.push('Overlapping zoning geography');
     if(meaningful.length!==1)reasons.push('Split or missing mapped district');
     else if(meaningful[0].code!==String(p.ZoneDist1??'').trim())reasons.push('Mapped district differs from PLUTO');
    }else if(key==='commercial'){
     const pluto=overlayCodes(p);
     if(sum-total>tol||meaningful.length>1)reasons.push('Overlapping or multiple mapped overlays');
     if(meaningful.length&&Math.abs(total-area)>tol)reasons.push('Partial mapped overlay');
     if(meaningful.map(x=>x.code).sort().join('|')!==pluto.sort().join('|'))reasons.push('Mapped overlay differs from PLUTO');
    }else if(meaningful.length)reasons.push(({special:'Mapped special district',mih:'Mapped MIH area',height:'Mapped limited height district'})[key]+' · review');
   }catch{result.layers[key]=null;reasons.push(key+' geography unavailable')}
  }
  result.reason=[...new Set(reasons)].join('; ');
  return result;
 });
}
// Compare the same fraction of each tax lot on both sides. Separate use ceilings
// are alternatives, never additive. No building fit or eligibility is inferred.
function capacityTrace(d,overlay,band,size,rates){
 if(!rates)return [];
 const direct=Object.hasOwn(standardFAR,d)&&d!=='R11A';
 const refs=direct?['23-22',overlay?'33-121':null,overlay?'33-121':'24-11']:
  Object.hasOwn(manufacturingFAR,d)?[null,'43-12','43-122']:[d==='C3A'?'34-03':'34-112','33-122','33-123'];
 return ['residential','commercial','facility'].map((use,i)=>{
  const far=rates[use],section=refs[i],supported=Number.isFinite(far)&&Number.isFinite(size)&&size>0;
  const [chapter]=section?.split('-')||[];
  const article=({23:'ii',24:'ii',33:'iii',34:'iii',43:'iv'})[chapter];
  return {district:d,overlay,use,far,size,section,equivalent:rates.eq,
   condition:i===0?'Standard residences · '+(band==='yes'?'within 100 ft of wide street':'no wide-street increase'):i===1?'Commercial only':'General facility only',
   status:!supported||!section?'Unsupported':rates.conditional?'MIH review':direct?'Verified table · site unverified':'Unverified model',
   href:section?'https://zr.planning.nyc.gov/article-'+article+'/chapter-'+chapter[1]+'/'+section:null,
   sf:supported?far*size:null};
 });
}
function areaCapacity(rows,district,overlay='',band='no'){
 if(!districtLimits(district,'')||!['yes','no'].includes(band))throw Error('Unsupported area scenario');
 if(overlay&&(!Object.hasOwn(standardFAR,district)||!/^C[12]-[1-5]$/.test(overlay)))throw Error('Incompatible overlay');
 const uses=['residential','commercial','facility'];
 const cache=new Map();
 function rates(d,o,cd){
  const exception=d==='R8B'&&!!o;
  if(!Object.hasOwn(standardFAR,d)&&!Object.hasOwn(commercialRows,d)&&!Object.hasOwn(manufacturingFAR,d))return null;
  const key=d+'|'+o+(exception?'|'+cd:'');
  if(cache.has(key))return cache.get(key);
  const l=districtLimits(d,o,band);
  if(!l)return null;
  // §33-121 column B footnote, facility-only alternative.
  const facility=exception?(Number(cd)===108?5.1:/^[1-5]\d\d$/.test(String(cd))?4:null):l.facility??null;
  const result={residential:l.residential??0,commercial:l.commercial??0,facility,conditional:l.mihMappingRequired,eq:l.eq};
  cache.set(key,result);
  return result;
 }
 const target=rates(district,overlay);
 const totals=Object.fromEntries(uses.map(k=>[k,{mapped:0,proposed:0,all:0,n:0,delta:null}]));
 let area=0,estimated=0,review=0;
 const lots=rows.map(({f,inside,whole,id,part,regulatory})=>{
  if(!(whole>0&&inside>0&&Number.isFinite(whole)&&Number.isFinite(inside)))throw Error('Invalid area');
  const p=f.properties,d=String(p.ZoneDist1||'').trim(),overlays=overlayCodes(p);
  const reported=Number.isFinite(p.LotArea)&&p.LotArea>0;
  const size=reported?p.LotArea*Math.min(1,inside/whole):inside*10.763910417;
  const proposed=district==='R8B'&&overlay?rates(district,overlay,p.CD):target;
  if(!reported)estimated++;
  area+=size;
  const reasons=[];
  let base=null;
  if(regulatory?.reason)reasons.push(regulatory.reason);
  else if(p.ZoneDist2||p.ZoneDist3||p.ZoneDist4||p.SplitZone==='Y')reasons.push('Split zoning');
  else if(p.SPDist1||p.SPDist2)reasons.push('Special district');
  else if(overlays.length>1||overlays.length&&(!d.startsWith('R')||!/^C[12]-[1-5]$/.test(overlays[0])))reasons.push('Overlay extent unresolved');
  else{
   base=rates(d,overlays[0]||'',p.CD);
   if(!base)reasons.push('Unsupported mapped district');
  }
  if(base?.conditional)reasons.push('Mapped district requires MIH mapping review');
  if(target.conditional)reasons.push('Proposed district requires MIH mapping review');
  if(reasons.length){base=null;review++}
  const change={};
  for(const k of uses){
   const t=totals[k],a=base?.[k],b=proposed[k];
   if(!Number.isFinite(b))t.all=null;
   else if(t.all!==null)t.all+=b*size;
   change[k]=null;
   if(!Number.isFinite(a)||!Number.isFinite(b))continue;
   t.n++;t.mapped+=a*size;t.proposed+=b*size;
   change[k]=(b-a)*size;
  }
  return {id,size,part,base,proposed,change,reason:reasons.join(', ')};
 });
 for(const k of uses){
  const t=totals[k];
  if(t.n)t.delta=t.proposed-t.mapped;
  }
 if(district==='R8B'&&overlay)target.variableFacility=true;
 return {lots,totals,target,area,estimated,review};
}
// Illustrative redevelopment screen. Both alternatives use the same candidate set.
function screenHousing(rows,capacity,{minArea,maxBuilt,maxUnits,sfPerHome,share}){
 if(![minArea,maxBuilt,maxUnits,sfPerHome,share].every(Number.isSafeInteger)||
    minArea<0||maxBuilt<0||maxBuilt>100||maxUnits<0||sfPerHome<1||share<0||share>100)
  throw RangeError('Invalid housing assumptions');
 const result={count:0,existing:0,mapped:0,proposed:0};
 result.sites=capacity.lots.map((lot,i)=>{
  const p=rows[i].f.properties,units=p.UnitsRes,use=String(p.LandUse).padStart(2,'0');
  if(lot.part)return {reason:'Boundary lot'};
  if(lot.reason)return {reason:lot.reason};
  if(capacity.target.conditional)return {reason:'Proposed district requires MIH mapping review'};
  if(!Number.isFinite(p.LotArea)||p.LotArea<=0)return {reason:'Unknown lot area'};
  if(!/^(0[1-9]|10|11)$/.test(use))return {reason:'Unknown land use'};
  if(['07','08','09'].includes(use))return {reason:'Transport, institutional or open space'};
  if(!Number.isSafeInteger(units)||units<0)return {reason:'Unknown unit count'};
  if(!Number.isFinite(p.BldgArea)||p.BldgArea<0)return {reason:'Unknown building area'};
  if(p.LotArea<minArea)return {reason:'Below minimum area'};
  if(units>maxUnits)return {reason:'Above existing unit limit'};
  const ceiling=capacity.target.residential*lot.size;
  if(!(ceiling>0))return {reason:'No proposed residential capacity'};
  if(100*p.BldgArea>maxBuilt*ceiling)return {reason:'Above utilization limit'};
  const homes=sf=>Math.floor(sf/sfPerHome+1e-9);
  const proposed=homes(ceiling);
  if(proposed<=units)return {reason:'No gain over existing homes'};
  const mapped=Math.max(units,homes(ceiling-lot.change.residential));
  result.count++;result.existing+=units;result.mapped+=mapped;result.proposed+=proposed;
  return {proposed,existing:units,mapped};
 });
 result.net=Math.round((result.proposed-result.existing)*share/100);
 result.uplift=Math.sign(result.proposed-result.mapped)*Math.round(Math.abs(result.proposed-result.mapped)*share/100);
 return result;
}
// Neighborhood sketches only. Inward offsets approximate coverage without
// inferring which boundary is the street. Count only complete floor plates.
function sketchSite(t,f,limits,budget){
 const [base,max]=limits?.standard||[];
 if(!(base>=0&&max>=10&&max>=base&&budget>0&&Number.isFinite(budget)))return [];
 try{
  f=t.cleanCoords(f);
  if(!t.booleanValid(f)||t.kinks(f).features.length)return [];
 }catch{return []}
 const layers=[];
 let feet=0,remaining=budget;
 const inset=Math.sqrt(t.area(f)*sfPerSquareMeter)*.08;
 for(const [top,offset] of [[base,inset],[max,inset+6]]){
  if(top-feet<10)continue;
  let insetShape;
  try{insetShape=t.buffer(f,-offset,{units:'feet',steps:4})}catch{break}
  const plate=usablePlate(t,insetShape,layers.at(-1));
  if(!plate)break;
  const area=t.area(plate)*sfPerSquareMeter;
  const floors=Math.min(Math.floor((top-feet)/10),Math.floor(remaining/area));
  if(!floors)break;
  const sf=floors*area;
  layers.push({type:'Feature',geometry:plate.geometry,properties:{low:feet*.3048,high:(feet+floors*10)*.3048,sf,floors}});
  remaining-=sf;feet+=floors*10;
  // A smaller setback plate must not consume leftover FAR below the base.
  if(feet+10<=top)break;
 }
 return layers;
}
// Null means frontage is unresolved. An empty mass means the matched
// constraints do not fit a floor and must never trigger a looser sketch.
function frontageSite(t,f,limits,size,streets,form='standard'){
 if(!streets.length||limits.low||f.geometry.type!=='Polygon')return null;
 const clean=t.cleanCoords(f);
 if(!t.booleanValid(clean)||t.kinks(clean).features.length)throw Error('Invalid site polygon');
 const ring=clean.geometry.coordinates[0];
 const edges=ring.slice(1).map((b,i)=>[ring[i],b]).filter(e=>t.distance(...e,{units:'feet'})>=5);
 const [w,s,e,n]=t.bbox(f);
 const nearby=streets.filter(({box:[a,b,c,d]})=>a<=e+.0025&&c>=w-.0025&&b<=n+.0025&&d>=s-.0025).map(x=>x.line);
 const matches=edges.map(edge=>streetMatch(t,edge,nearby));
 const length=i=>t.distance(...edges[i],{units:'feet'});
 const primary=matches.reduce((best,m,i)=>m&&(best<0||m.width>matches[best].width||
  m.width===matches[best].width&&length(i)>length(best))?i:best,-1);
 if(primary<0)return null;
 const layout=frontageLayout(t,f,edges,matches,primary);
 if(!['single','corner','through'].includes(layout.mode))return null;
 const type=layout.mode==='single'?'interior':layout.mode;
 const code=rules({type,width:length(primary),street:matches[primary].width,size,detached:false});
 const yards=type==='through'?shallowThrough(layout.depth,false):type==='corner'?{low:0,high:0}:code;
 const [base,max]=limits.standard;
 const {model,area}=geometry(t);
 const height=form==='low'?Math.max(limits.minBase,Math.floor(max*.7/10)*10):max;
 const result=model(f,edges[primary],{base:Math.min(height,form==='podium'?Math.max(limits.minBase,Math.floor(base*.65/10)*10):base),max:height,step:code.step,coverage:Math.min(code.coverage,form==='slim'?.48:1),podium:form==='podium',yard:yards.low,
  high:yards.high,layout,far:limits.residential,floor:10,stories:Math.floor(height/10),wholeFloors:true},size);
 for(const layer of result.mass)Object.assign(layer.properties,{sf:area(layer),matched:true,type,street:matches[primary].name,width:matches[primary].width,
  step:code.step,base,roof:result.height,wall:result.wall,yard:yards.low,upperYard:yards.high,stories:result.count});
 return result.mass;
}
return {capacityTrace,frontageSite,sketchSite,screenHousing,areaRegulatory,areaInventory,areaCapacity,parkwayReview,overlayCodes,towerEligible,opFacilityRule,scenarioMetrics,districts,manufacturingFAR,nonResidentialBulk,skySetback,geometry,standardFAR,legacyQH,districtLimits,lotInfo,rules,mixedFacilityLimit,streetMatch,frontageLayout,ceiling,transitionBands,shallowThrough,regulatoryBounds,enforceBounds,validBase,regulatoryBlockers,previewStatus,distanceBandLimits,facilityCoverage};
})();
if(typeof module!=='undefined')module.exports=HYZoning;

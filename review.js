// Review the same scenario and fitted stack used by study.js. No independent presets.
const HYReview=(()=>{
'use strict';
const within='Within modeled limit',exceeds='Exceeds modeled limit',verify='Verification required',
 missing='Not modeled',na='Not applicable';
const finite=Number.isFinite;
const fmt=(n,unit='')=>finite(n)?n.toLocaleString('en-US',{maximumFractionDigits:3})+unit:'—';
const feet=n=>fmt(n,' ft'),sf=n=>fmt(n,' sf');
function reference(section){
 const [article,chapter]=section.split('-')[0].split('');
 const roman={1:'i',2:'ii',3:'iii',4:'iv',7:'vii'};
 const path=section.startsWith('113-')?'xi/chapter-3':roman[article]+'/chapter-'+chapter;
 return 'https://zr.planning.nyc.gov/article-'+path+'/'+section;
}
function compare(value,limit,{applies=true,encoded=true,unknown=false,minimum=false}={}){
 if(!applies)return na;
 if(!encoded)return missing;
 if(!finite(value)||!finite(limit)||value<0||limit<0)return verify;
 if(minimum?value<limit-1e-6:value>limit+1e-6)return exceeds;
 return unknown?verify:within;
}
function analysis(input){
 const {district,overlay,kind,limits:L,bounds:b,cap,qualifying,qualified,historical,code,args,result:r,
  commercial,facility,ground,siteType,checked,width,widthSource,lotWidth,band,bandSource,irregular,
  mapping,specials,legal,transition,siteClass,opSubdistrict,limitedHeight}=input;
 const rows=[];
 function add(name,requirement,value,status,...refs){
  rows.push({name,requirement,value,status,refs:refs.filter(Boolean)});
 }
 const mixed=kind==='mixed',res=mixed||kind==='residential',trade=kind==='commercial'||mixed&&(input.shops??args.useCaps?.commercialFloors)>0,
  service=kind==='facility'||mixed&&(input.services??args.useCaps?.facilityFloors)>0;
 const manufacturing=!!L?.manufacturing,industrial=kind==='industrial';
 const baseCommercial=district.startsWith('C'),commercialZone=baseCommercial||!!overlay;
 const current=!!L&&!historical,encoded=!!b&&current;
 const valid=!!r?.count&&finite(r.used)&&finite(args.size)&&args.size>0;
 const total=valid?r.used/args.size:null;
 const housingRef=L?.low?'23-21':'23-22',tradeRef=manufacturing?'43-12':overlay?'33-121':'33-122',
  serviceRef=manufacturing?'43-122':overlay?'33-121':baseCommercial?'33-123':'24-11';
 const threshold=mixed&&service&&L?.facilityThreshold;
 const combinedRef=mixed?(commercialZone?'35-31':threshold?'24-162':'24-161'):
  res?housingRef:trade||industrial?tradeRef:serviceRef;
 const bandUnknown=L?.variable&&res&&(band==='unknown'||!checked||band==='mixed');
 const conditional=qualifying&&res&&!qualified;
 const uncertain=conditional||bandUnknown||L?.handbookFAR||L?.mihMappingRequired||opSubdistrict;
 const maxRes=qualifying?L?.qualifying:L?.residential;
 const maxFacility=Math.min(args.opLimit??Infinity,threshold&&total>threshold+1e-9?1:L?.facility??Infinity);
 const programUnknown=uncertain||!!overlay||manufacturing||specials.length>0||mixed;
 function far(name,applies,limit,area,unknown,ref,extra){
  const value=valid?area/args.size:null;
  add(name,applies&&current?'≤ '+fmt(limit):'—',applies?fmt(value):'No use selected',
   compare(value,limit,{applies,encoded:current,unknown}),ref,extra);
 }
 far('Residential FAR',res,maxRes,r?.used-commercial-facility,uncertain,housingRef,
  baseCommercial?(district==='C3A'?'34-03':'34-112'):null);
 far('Commercial FAR',trade,L?.commercial,commercial,!!overlay||manufacturing,tradeRef);
 if(manufacturing)far('Manufacturing FAR',industrial,L?.industrial,r?.used,true,'43-12');
 far('Community facility FAR',service,maxFacility,facility,!!overlay||manufacturing||!!args.opRule,serviceRef,threshold&&(overlay?'35-33':'24-162'));
 if(threshold)add('Mixed facility restriction','Above '+threshold+' total FAR, facility ≤ 1.00','Total FAR '+fmt(total),
  compare(valid?facility/args.size:null,maxFacility,{encoded:current,unknown:!!overlay}),overlay?'35-33':'24-162');
 const combinedStatus=compare(total,cap,{encoded:current,unknown:programUnknown});
 add('Combined FAR',current?'≤ '+fmt(cap):'No current ceiling',fmt(total),combinedStatus,combinedRef,opSubdistrict&&'113-521');
 const maxArea=current&&finite(cap)&&args.size>0?cap*args.size:null;
 add('Maximum permitted zoning floor area',sf(maxArea)+' theoretical',valid?sf(r.used)+' gross proxy':'—',combinedStatus,combinedRef,'12-10');
 add('Modeled gross floor area',current?'Gross proxy ≤ '+sf(maxArea):'No encoded ceiling',valid?sf(r.used):'—',combinedStatus,'12-10',res&&'23-23');
 add('Zoning floor area exclusions','Verify deductions and shared space','No deductions',missing,'12-10',res&&'23-23',mixed&&commercialZone&&'35-31');
 const top=valid?r.height??r.count*r.floor:null;
 const wall=valid?Math.min(r.wall,top):null;
 const stepped=valid&&wall<top&&args.step>0;
 const hRef=commercialZone&&mixed&&!L?.low?'35-632':null;
 const sky=args.skyPlane, heightRef=sky?sky.ref:manufacturing?'43-40':res?(L?.low?'23-42':'23-432'):commercialZone?'33-40':'24-52';
 const heightCheck=(v,limit,minimum=false)=>compare(v,limit,{encoded,minimum,unknown:uncertain||siteClass!=='standard'});
 add('Minimum base height',encoded?'≥ '+feet(L.minBase)+' at setback':'—',valid&&!stepped?'No upper setback':feet(wall),
  encoded&&valid&&!stepped?na:heightCheck(wall,L?.minBase,true),heightRef,hRef);
 add('Maximum base height',sky?'≤ '+feet(sky.wall)+' and '+sky.stories+' stories':encoded?'≤ '+feet(b.maxBase):'—',feet(wall),sky?(valid?verify:missing):heightCheck(wall,b?.maxBase),heightRef,hRef);
 if(sky)add('Sky exposure plane','Slope '+sky.narrow+':1 narrow / '+sky.wide+':1 wide',valid?'Conservative floor-top cuts applied':'—',verify,sky.ref);
 const farRoof=args.distanceBand?.farHeight;
 if(args.opRule)add('Ocean Parkway facility bulk','Check §113-11 exceptions',args.opLimit!=null?'Standard residential FAR screen '+fmt(args.opLimit):args.opRule==='facility'?'Chapter 4 exception':'Separate review required',verify,'113-11');
 if((overlay||/^C[123](?:-|A|$)/.test(district))&&trade)add('Commercial stories','Use Groups VI–X · maximum 2',valid?String(mixed?input.shops:r.count):'—',valid?verify:missing,'32-421','32-423');
 if(args.towerBase!=null)add('Tower coverage','Above '+feet(args.towerBase)+' through 300 ft ≤65%, then ≤50%',valid?(top>args.towerBase?'Clipped at each floor top':'No tower floors'):'—',verify,'23-435',hRef);
 add('Maximum building height',args.towerBase!=null?'Tower alternative · study roof only':sky?'No fixed roof cap in general sky-plane path':encoded?'≤ '+feet(b.maxHeight)+(farRoof?' · beyond band ≤ '+feet(Math.min(b.maxHeight,farRoof)):''):'—',
  feet(top),sky||args.towerBase!=null?verify:heightCheck(top,b?.maxHeight),args.towerBase!=null?'23-435':heightRef,hRef,limitedHeight&&'23-443');
 const {frontages=[],mode,primary}=args.layout;
 const primaryMatch=frontages.find(f=>f.index===primary);
 const edges=[{name:primaryMatch?.name||'Selected edge',width,primary:true},...frontages.filter(f=>f.index!==primary)];
 for(const edge of edges){
  const w=edge.width,step=sky?(w>=75?15:20):w>=75?10:15;
  const confirmed=edge.primary&&checked&&w>0;
  add('Mapped street width · '+edge.name,'Wide ≥ 75 ft',w>0?feet(w)+' · '+(edge.primary?widthSource:'GIS estimate'):'Unknown · assume narrow',verify,'12-10');
  const modeled=edge.primary?args.step:step;
  add('Upper-story setback · '+edge.name,sky?'Initial ≥ '+feet(step)+'; increases under plane':encoded?'≥ '+feet(step):'—',
   valid&&!stepped?'No upper stories':valid?feet(modeled)+' cut':'—',
   sky?verify:encoded&&valid&&!stepped?na:compare(valid?modeled:null,step,{encoded,minimum:true,unknown:!confirmed}),encoded?'23-433':heightRef,hRef);
 }
 const simple=mode==='single'&&siteType==='interior'||mode===siteType&&['corner','through'].includes(mode);
 const yardUnknown=!checked||!simple||irregular||!(lotWidth>0)||mixed;
 function yard(name,applies,ref){
  const pair=(lo,hi)=>feet(lo)+(hi!==lo?' / '+feet(hi)+' above 75 ft':'');
  const margin=valid?Math.min(args.yard-code.low,top>75?args.high-code.high:Infinity):NaN;
  add(name,(encoded||sky)&&applies?'≥ '+pair(code.low,code.high):'—',applies&&valid?pair(args.yard,args.high):'—',
   sky?verify:!encoded?missing:!applies?(simple?na:verify):!finite(margin)?verify:margin<0?exceeds:yardUnknown?verify:within,
   sky?(mode==='through'&&sky.throughRef?sky.throughRef:sky.yardRef):manufacturing?'43-20':res?ref:commercialZone?'33-26':'24-36',res&&'23-344',mixed&&commercialZone&&'35-53');
 }
 yard('Rear yard',mode!=='through'&&(mode!=='corner'||args.rearEdges?.length>0),'23-342');
 yard('Rear yard equivalent',mode==='through','23-343');
 if(args.mixedYard)add('Elevated residential rear yard','Verify residential window and use conditions',feet(args.mixedYard.depth)+' below '+feet(args.mixedYard.height)+'; residential yard above',verify,'35-53','33-26');
 const road=args.frontYards?.[0]?.road;
 const op=road==='Ocean Parkway'&&specials.some(s=>/^OP(?:\s|\/|$)|OCEAN PARKWAY/i.test(s));
 const east=road==='Eastern Parkway';
 const parkRef=east?'23-442':op?'113-12':null;
 add('Front yard',road?road+' ≥ 30 ft':args.easternReview?'Verify AC §18-112 segment':encoded?'None under general rule':'Check use-specific rules',
  road?'30 ft cut':'—',road||args.easternReview?verify:!encoded?missing:specials.length||!mapping.ready?verify:na,road?parkRef:args.easternReview?'23-442':manufacturing?'43-20':!res?(commercialZone?'33-20':'24-34'):commercialZone&&mixed?'35-51':L?.low?'23-321':'23-322');
 add('Side yards',sky?(manufacturing?'None required; if provided ≥ 8 ft':'None required; 8 ft or conditional tapered open area'):encoded?'Check building form and 5 ft open areas':'Check use-specific yards','No side cuts',missing,sky?sky.sideRef:manufacturing?'43-20':!res?(commercialZone?'33-25':'24-35'):mixed&&commercialZone?'35-52':L?.low?'23-332':'23-335');
 const coverage=valid&&finite(ground)?ground/args.size:null;
 const facilityCoverage=kind==='facility'&&!commercialZone&&finite(args.facilityCoverage)?args.facilityCoverage:null;
 const coverageCap=facilityCoverage??code.coverage;
 add('Lot coverage',encoded||facilityCoverage!==null?'≤ '+fmt(coverageCap*100,'%'):'Use-specific rules',valid?fmt(coverage*100,'%')+' at grade':'—',
  compare(coverage,coverageCap,{encoded:encoded||facilityCoverage!==null,unknown:yardUnknown||siteClass!=='standard'}),manufacturing?'12-10':!res?(commercialZone?'33-20':'24-11'):L?.low?'23-361':'23-362',mixed&&!commercialZone&&'24-163');
 add('Street-wall location','Verify line-up and frontage percentages',valid?(road?road+' 30 ft':feet(args.streetOffset??0)+' assumed offset'):'—',missing,!res||L?.low?heightRef:commercialZone&&mixed?'35-631':'23-431');
 if(L?.eq==='R8'&&qualifying)add('R8 special increase','Check non-MIH UAP or senior eligibility within 100 ft',L.r8Enhanced?'Conditional increase applied to near band':'Increase excluded',L.r8Enhanced?verify:missing,'23-22','23-432');
 add('Wide-street distance bands','Within 100 ft of a wide street',bandSource,
  !current?missing:!L.variable||!res?na:verify,'23-22','23-432','77-22');
 add('Commercial overlay applicability','Confirm district and depth',overlay?overlay+' · full lot assumed':'None selected',overlay?verify:na,'11-14','33-121');
 add('Qualifying housing eligibility','Document affordability or senior housing',qualifying?(qualified?'User checked':'Assumed'):'Not selected',
  qualifying?verify:na,'12-10','23-22');
 if(L?.mihMappingRequired)add('MIH mapping prerequisite','R11 / R11A / R12 require MIH mapping','Hypothetical selection is not an MIH designation',verify,'21-14','27-131');
 add('Mandatory Inclusionary Housing','Check mapped area, options and exemptions',!mapping.ready?'GIS pending or unavailable':mapping.mih?'GIS intersection':'No GIS intersection',
  !mapping.ready?verify:mapping.mih?missing:na,'27-131');
 if(siteClass!=='standard')add('Eligible site modifications','Check eligibility and conditions','Coverage only',missing,'23-434','23-362');
 add('Special district modifications','Review district text',specials.join(', ')||(!mapping.ready?'GIS pending or unavailable':'None reported'),
  specials.length?missing:mapping.ready?na:verify,'11-123',opSubdistrict&&'113-521',op&&'113-12');
 if(limitedHeight)add('Limited Height District','Confirm designation',encoded&&!qualifying?feet(limitedHeight)+' cap':'No cap applied',verify,'23-443');
 add('District boundary transitions','Check adjacent R1–R5 lot and qualification',args.transitions?.length?
  args.transitions.map(t=>feet(t.height)+' within '+feet(t.distance)).join(', '):transition==='none'?'User reports none':'Unconfirmed',
  !encoded?missing:transition==='none'?na:verify,'23-443');
 add('Legal zoning lot status','Check title, declarations and boundaries',legal,verify,'12-10');
 return rows;
}
return {analysis,compare,reference};
})();
if(typeof module!=='undefined')module.exports=HYReview;

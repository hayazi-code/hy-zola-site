/* HY ZoLa — standalone, public-data client */
'use strict';
const DOM=id=>document.getElementById(id);
const SERVICE_ROOT='https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/';
const GEOSEARCH='https://geosearch.planninglabs.nyc/v2/';
const URLS={
  zoning:'nyzd',commercial:'nyco',special:'nysp',subdistrict:'nysp_sd',
  mih:'nycmih',lots:'MAPPLUTO'
};
const FIELDS={
  zoning:'ZONEDIST', commercial:'OVERLAY',special:'SDNAME,SDLBL',
  subdistrict:'SPNAME,SPLBL,SUBDIST,SUBSUB',mih:'*',
  lots:'BBL,CD,Borough,BoroCode,Block,Lot,Address,ZoneDist1,ZoneDist2,ZoneDist3,ZoneDist4,Overlay1,Overlay2,SPDist1,SPDist2,LandUse,LotType,IrrLotCode,LotFront,LotArea,BldgArea,ComArea,ResArea,NumBldgs,NumFloors,UnitsRes,UnitsTotal,YearBuilt,YearAlter1,OwnerName,ResidFAR,AffResFAR,CommFAR,FacilFAR,BuiltFAR,SplitZone,Version'
};
const BASE={zoning:13,commercial:14,special:12,subdistrict:14,mih:12,lots:16};
const LOT_USES={
 '01':'One- and two-family buildings','02':'Multi-family walk-up buildings',
 '03':'Multi-family elevator buildings','04':'Mixed residential and commercial',
 '05':'Commercial and office buildings','06':'Industrial and manufacturing',
 '07':'Transportation and utility','08':'Public facilities and institutions',
 '09':'Open space and outdoor recreation','10':'Parking facilities','11':'Vacant land'
};
// Source: NYC DCP Area Map Standard v1.7, page 3, 14 August 2019.
// Exact HEX equivalents of DCP's published RGB land-use color codes.
// 40% transparency in the specification equals CSS/Leaflet fillOpacity 0.60.
const LOT_COLORS=Object.freeze({
 '01':'#FFFFB3', // One & Two Family Buildings: RGB(255,255,179)
 '02':'#FFEB8A', // Multi-Family Walk-Up Buildings: RGB(255,235,138)
 '03':'#FFC400', // Multi-Family Elevator Buildings: RGB(255,196,0)
 '04':'#FF9966', // Mixed Residential & Commercial Buildings: RGB(255,153,102)
 '05':'#E83333', // Commercial & Office Buildings: RGB(232,51,51)
 '06':'#AB59C9', // Industrial & Manufacturing: RGB(171,89,201)
 '07':'#FFCCFF', // Transportation & Utility: RGB(255,204,255)
 '08':'#2E6DFF', // Public Facilities & Institutions: RGB(46,109,255)
 '09':'#99FF66', // Open Space & Outdoor Recreation: RGB(153,255,102)
 '10':'#AAAAAA', // Parking Facilities: RGB(170,170,170)
 '11':'#2E2E2E'  // Vacant Land: RGB(46,46,46)
});
const UNKNOWN_LANDUSE_COLOR='#EBEBEB'; // All Others / No Data: RGB(235,235,235)
// Independent, fill-only display controls; lines, labels, and pointer hit-testing are unchanged.
const layerFillOpacity={zoning:0.59,landuse:0.60};
const lotOutlineSettings={visible:true,color:'gray',weight:1};
const LOT_OUTLINE_COLORS=Object.freeze({red:'#dc3545',purple:'#7543a0',gray:'#55525b'});
const LANDUSE_STANDARD_URL='https://www.nyc.gov/assets/planning/download/pdf/applicants/applicant-portal/area_map_standard.pdf';
const FORMAT=new Intl.NumberFormat('en-US',{maximumFractionDigits:0});
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const fmt=v=>Number.isFinite(Number(v))&&v!==''&&v!=null?FORMAT.format(Number(v)):'Not available';
const farDisplay=v=>v!==''&&v!=null&&Number.isFinite(Number(v))&&Number(v)>0?Number(v).toFixed(2):null;
// MapPLUTO reports use-specific zoning FAR ceilings, not a single interchangeable FAR.
function allowableFarSummary(properties={}){
 const parts=[['Res',properties.ResidFAR],['Comm',properties.CommFAR],['CF',properties.FacilFAR]]
  .map(([label,value])=>({label,value:farDisplay(value)}))
  .filter(entry=>entry.value!==null);
 return parts.length?parts.map(entry=>entry.label+' '+entry.value).join(' · '):'Not reported';
}
const bblOf=f=>HYGeo.bbl((f?.properties||f||{}).BBL)||'';
const boroughOf=b=>({'1':'Manhattan','2':'Bronx','3':'Brooklyn','4':'Queens','5':'Staten Island'})[String(b)[0]]||'NYC';
const apiLayer=key=>SERVICE_ROOT+URLS[key]+'/FeatureServer/0/query';
let map,inspectLayer;
const layerGroups={},requests={};
let currentParcel=null,searchTimer=null,searchSeq=0,loadTimer=null,parcelPreview=null;
let parcelLookupSeq=0,parcelLookupController=null;
const flags={zoning:true,commercial:false,special:false,subdistrict:false,mih:false,lots:true,landuse:false};
let toggleToken=0;

function notice(message,kind='info'){
 const n=DOM('status');n.textContent=message;n.dataset.kind=kind;
}
function signalLight(key,text,kind=''){
 for(const id of key==='lots'?['lots','landuse']:[key]){
  const n=DOM('state-'+id);if(!n)continue;
  n.textContent=flags[id]?text:'Off';n.dataset.kind=flags[id]?kind:'';
 }
}
async function request(url,params={},signal,options={}){
 return window.ZOLA_GIS.request(url,params,signal,{cache:true,...options});
}

function extent(){const b=map.getBounds();return JSON.stringify({xmin:b.getWest(),ymin:b.getSouth(),xmax:b.getEast(),ymax:b.getNorth(),spatialReference:{wkid:4326}})}
function gisParams(geometry,geometryType){
 return {f:'geojson',where:'1=1',geometry,geometryType,inSR:4326,outSR:4326,spatialRel:'esriSpatialRelIntersects',returnGeometry:true};
}
const zoneColor=z=>{z=String(z||'');return z.startsWith('R')?'#f7d88c':z.startsWith('C')?'#eca3a6':z.startsWith('M')?'#b9a0cd':'#b6d8cd'};
const layerStyles={
 zoning:f=>({color:'#957d89',weight:.8,fillColor:zoneColor(f.properties?.ZONEDIST),fillOpacity:layerFillOpacity.zoning}),
 commercial:()=>({color:'#ce4f75',weight:1.4,fillColor:'#f18eb4',fillOpacity:.24,dashArray:'4 3'}),
 special:()=>({color:'#544091',weight:2,fillColor:'#c8b9e8',fillOpacity:.08,dashArray:'6 4'}),
 subdistrict:()=>({color:'#8e55b1',weight:1.4,fillColor:'#d7b5e8',fillOpacity:.08,dashArray:'2 5'}),
 mih:()=>({color:'#2d997e',weight:2.2,fillColor:'#80d8ba',fillOpacity:.13,dashArray:'6 3'}),
 lots:f=>({color:LOT_OUTLINE_COLORS[lotOutlineSettings.color],weight:lotOutlineSettings.weight,opacity:lotOutlineSettings.visible?1:0,fillColor:flags.landuse?(LOT_COLORS[String(f.properties?.LandUse??'').padStart(2,'0')]||UNKNOWN_LANDUSE_COLOR):'#fff',fillOpacity:flags.landuse?layerFillOpacity.landuse:0})
};
window.ZOLA_LEGEND_STYLE=(key,district)=>layerStyles[key]?.({properties:{ZONEDIST:district}});
const titles={zoning:'Zoning district',commercial:'Commercial overlay',special:'Special district',subdistrict:'Special subdistrict',mih:'Mandatory Inclusionary Housing',lots:'Tax lot'};
const featureLabel=(key,p)=>({
 zoning:p.ZONEDIST,commercial:p.OVERLAY,special:p.SDNAME,
 subdistrict:[p.SPNAME,p.SUBDIST,p.SUBSUB].filter(Boolean).join(' · '),
 mih:'MIH area',lots:p.Address||'BBL '+p.BBL
})[key]||titles[key];

function createLayers(){
 for(const key of Object.keys(URLS)){
  layerGroups[key]=L.geoJSON(null,{
   style:layerStyles[key],
   onEachFeature:(f,l)=>{
    if(key==='zoning'&&map.getZoom()>=15)l.bindTooltip(safe(featureLabel(key,f.properties||{})),{sticky:!(key==='zoning'&&map.getZoom()>=15),permanent:key==='zoning'&&map.getZoom()>=15,direction:key==='zoning'?'center':'top',className:key==='zoning'?'zoning-label':'district-tip'});
    if(key==='lots')l.on('click',e=>{L.DomEvent.stopPropagation(e.originalEvent);showParcelPreview(f,e.latlng)});
    else l.on('click',e=>{L.DomEvent.stopPropagation(e.originalEvent);inspectAt(e.latlng)});
   }
  });
 }
 // Ordering matters: zoning below thematic overlays and selectable lot outlines.
 for(const key of Object.keys(URLS))layerGroups[key].addTo(map);
 inspectLayer=L.geoJSON(null,{style:{color:'#4b277e',weight:3,fillColor:'#8b6bb7',fillOpacity:.16},interactive:false}).addTo(map);
}
// Update rendered feature styles in place: no network fetch, geometry replacement or click-handler change.
window.ZOLA_SET_FILL_OPACITY=(type,percent)=>{
 if(!Object.prototype.hasOwnProperty.call(layerFillOpacity,type))return;
 const value=Number(percent);
 if(!Number.isFinite(value))return;
 layerFillOpacity[type]=Math.max(0,Math.min(100,value))/100;
 if(type==='zoning')layerGroups.zoning?.setStyle(layerStyles.zoning);
 else layerGroups.lots?.setStyle(layerStyles.lots);
};
// Fill and stroke styling is independent of parcel geometry and its inspection click events.
window.ZOLA_SET_LOT_OUTLINE=(patch={})=>{
 if(Object.hasOwn(patch,'visible'))lotOutlineSettings.visible=Boolean(patch.visible);
 if(Object.hasOwn(patch,'color')&&Object.hasOwn(LOT_OUTLINE_COLORS,patch.color))lotOutlineSettings.color=patch.color;
 if(Object.hasOwn(patch,'weight')){
  const weight=Number(patch.weight);
  if(Number.isFinite(weight))lotOutlineSettings.weight=Math.max(1,Math.min(5,weight));
 }
 layerGroups.lots?.setStyle(layerStyles.lots);
 bringHighlights();
};
function bringHighlights(){
 layerGroups.lots.bringToFront();
 // Keep clickable footprints above the transparent tax lot fills.
 window.ZOLA_BRING_BUILDINGS_FORWARD?.();
 inspectLayer.bringToFront();
}
window.ZOLA_RESTORE_PARCEL_HIGHLIGHTS=()=>bringHighlights();
function checkLayer(key){return key==='lots'?(flags.lots||flags.landuse):flags[key]}
async function refreshLayer(key){
 const group=layerGroups[key],prior=requests[key];if(prior)prior.abort();
 const ac=new AbortController();requests[key]=ac;
 if(!checkLayer(key)){group.clearLayers();signalLight(key,'Off');return}
 if(map.getZoom()<BASE[key]){group.clearLayers();signalLight(key,'Zoom in');return}
 group.clearLayers();signalLight(key,'Loading…');
 const query={...gisParams(extent(),'esriGeometryEnvelope'),outFields:FIELDS[key],resultRecordCount:2000,resultOffset:0};
 const features=[];
 try{
  // Map rendering has a bounded result budget; a tighter map extent loads more.
  const pages=window.matchMedia('(max-width: 740px)').matches?1:3;
  let clipped=false;
  for(let i=0;i<pages;i++){
   query.resultOffset=features.length;
   const data=await request(apiLayer(key),query,ac.signal);
   if(!Array.isArray(data.features))throw Error('Invalid feature response');
   const batch=data.features;
   if(batch.some(f=>!f?.properties||!HYGeo.validPolygon(f.geometry)))throw Error('Incomplete geometry');
   features.push(...batch);
   clipped=Boolean(data.exceededTransferLimit||data.properties?.exceededTransferLimit||batch.length>=2000);
   if(!batch.length||!clipped)break;
  }
  if(ac.signal.aborted)return;
  const visible=features.filter(f=>!window.ZOLA_VISIBLE_FEATURE||window.ZOLA_VISIBLE_FEATURE(key,f));
  group.clearLayers();group.addData({type:'FeatureCollection',features:visible});
  if(key==='lots')group.setStyle(layerStyles.lots);
  bringHighlights();
  window.ZOLA_BRING_TRANSIT_FORWARD?.();

  signalLight(key,clipped?'Zoom in for complete coverage':FORMAT.format(visible.length)+' shown',clipped?'warn':'good');
 }catch(e){
  if(ac.signal.aborted)return;
  group.clearLayers();signalLight(key,'Unavailable · unknown','error');
  notice(titles[key]+' layer: '+e.message,'error');
 }
}
// Atomic reset: cancel deferred viewport refreshes and every active core GIS request
// before synchronously removing layers. This avoids lingering geometry after a checkbox reset.
window.ZOLA_CLEAR_CORE_LAYERS=()=>{
 clearTimeout(loadTimer);
 loadTimer=null;
 for(const key of Object.keys(flags)){
  flags[key]=false;
  requests[key]?.abort();
  requests[key]=null;
  layerGroups[key]?.clearLayers();
  signalLight(key,'Off');
 }
 updateMapLegend();
};
window.ZOLA_RELOAD_CORE=key=>{if(Object.hasOwn(URLS,key))refreshLayer(key)};
function refreshMap(){
 clearTimeout(loadTimer);loadTimer=setTimeout(()=>{
  for(const key of Object.keys(URLS))refreshLayer(key);
 },260);
}
// The legend's visibility is independent of map layers and survives legend-content rebuilds.
function setLegendExpanded(expanded){
 const legend=DOM('map-key'),button=DOM('map-key-toggle'),content=DOM('map-key-content');
 if(!legend||!button||!content)return;
 legend.classList.toggle('is-collapsed',!expanded);
 content.hidden=!expanded;
 button.setAttribute('aria-expanded',String(expanded));
 button.setAttribute('aria-label',expanded?'Hide map legend':'Show map legend');
 const icon=button.querySelector('.map-key-chevron');
 if(icon)icon.textContent=expanded?'⌃':'⌄';
}
function setupLegendToggle(){
 const button=DOM('map-key-toggle');
 if(!button)return;
 // On small screens start compact to avoid covering the map and location controls.
 setLegendExpanded(!window.matchMedia('(max-width: 740px)').matches);
 button.addEventListener('click',()=>setLegendExpanded(button.getAttribute('aria-expanded')!=='true'));
}
function updateMapLegend(){
 const host=DOM('map-key-content');if(!host)return;
 if(flags.landuse){
  host.innerHTML='<strong>Land Use · NYC DCP Standard</strong>'+
   '<div class="landuse-key-grid">'+
   Array.from({length:11},(_,i)=>String(i+1).padStart(2,'0')).map(code=>[code,LOT_COLORS[code]]).map(([code,hex])=>
    '<span><i class="key-swatch" style="background:'+hex+'"></i><span>'+
    safe(code+' · '+LOT_USES[code])+'</span></span>').join('')+
   '<span><i class="key-swatch" style="background:'+UNKNOWN_LANDUSE_COLOR+'"></i><span>Other / No Data</span></span>'+
   '</div><small class="legend-source">DCP Area Map Standard v1.7 · 40% transparency · '+
   '<a href="'+LANDUSE_STANDARD_URL+'" target="_blank" rel="noopener">Official color specification</a></small>';
 } else if(flags.zoning){
  host.innerHTML='<strong>Zoning districts</strong><div class="key-items">'+
   '<span><i class="key-swatch" style="background:#f7d88c"></i> Residential</span>'+
   '<span><i class="key-swatch" style="background:#eca3a6"></i> Commercial</span>'+
   '<span><i class="key-swatch" style="background:#b9a0cd"></i> Manufacturing</span></div>';
 } else {
  host.innerHTML='<strong>Map layers</strong><small class="legend-source">Enable land use or zoning districts to show a color legend.</small>';
 }
}
function onFlagsChange(){
 for(const key of Object.keys(flags)){
  const ch=DOM('layer-'+key);if(ch)flags[key]=ch.checked;
 }
 // Hide disabled layers immediately; only enabled layers need network refresh.
 for(const key of Object.keys(URLS)){
  if(!checkLayer(key)){
   requests[key]?.abort();
   requests[key]=null;
   layerGroups[key]?.clearLayers();
   signalLight(key,'Off');
  }
 }
 layerGroups.lots.setStyle(layerStyles.lots);
 window.ZOLA_SYNC_CHILDREN?.();
 updateMapLegend();
 refreshMap();
}
window.ZOLA_SYNC_CORE_FLAGS=onFlagsChange;
// A lightweight map preview uses the already-loaded MapPLUTO feature for direct parcel clicks.
// Other map layers can still request a parcel by point. Escaped text avoids HTML injection.
function highlightParcel(f){
 currentParcel=f;
 inspectLayer.clearLayers();
 inspectLayer.addData(f);
 bringHighlights();
}
function cancelParcelLookup(){
 ++parcelLookupSeq;
 parcelLookupController?.abort();
 parcelLookupController=null;
}
function showParcelPreview(f,latlng,{fromLookup=false}={}){
 cancelSuggestions();
 if(!fromLookup)cancelParcelLookup();
 if(!HYGeo.validParcel(f))return notice('No valid mapped tax lot geometry.','warn');
 highlightParcel(f);
 const p=f.properties,b=bblOf(f);
 const card=document.createElement('div');
 card.className='parcel-preview-card';
 const heading=document.createElement('div');heading.className='parcel-preview-eyebrow';heading.textContent='MAPPLUTO · QUICK PREVIEW';
 const name=document.createElement('h3');name.textContent=p.Address||'Unnamed tax lot';
 const number=document.createElement('p');number.className='parcel-preview-bbl';number.textContent='BBL '+(b||'Unavailable')+' · '+boroughOf(b);
 const grid=document.createElement('dl');grid.className='parcel-preview-grid';
 const landuse=String(p.LandUse??'').padStart(2,'0');
 const zone=[p.ZoneDist1,p.ZoneDist2,p.ZoneDist3,p.ZoneDist4].filter(Boolean).join(', ')||'Not available';
 const values=[
  ['Zoning',zone],
  ['Land use',LOT_USES[landuse]?landuse+' · '+LOT_USES[landuse]:'Not available'],
  ['Lot area',p.LotArea==null||p.LotArea===''?'Not available':fmt(p.LotArea)+' sq ft'],
  ['Built FAR',p.BuiltFAR==null||p.BuiltFAR===''?'Not reported':String(p.BuiltFAR)],
  ['Standard residential FAR',farDisplay(p.ResidFAR)||'Not reported'],
  ['Qualifying affordable FAR*',farDisplay(p.AffResFAR)||'Not reported'],
  ['Commercial FAR',farDisplay(p.CommFAR)||'Not reported'],
  ['Community facility FAR',farDisplay(p.FacilFAR)||'Not reported']
 ];
 for(const [label,value] of values){
  const cell=document.createElement('div');
  const dt=document.createElement('dt');dt.textContent=label;
  const dd=document.createElement('dd');dd.textContent=value;
  cell.append(dt,dd);grid.append(cell);
 }
 const action=document.createElement('button');action.type='button';action.className='parcel-preview-details';action.textContent='View full details';
 action.addEventListener('click',()=>{
  map.closePopup(parcelPreview);
  inspect(f);
 });
 const farNote=document.createElement('p');
 farNote.className='parcel-preview-far-note';
 farNote.textContent='*Qualifying affordable FAR is a potential zoning maximum, not a determination that this lot or proposed development qualifies. Values are use-specific, not additive. Existing Built FAR is an estimate and cannot simply be subtracted to establish unused development rights. MIH, split zoning, special rules and other restrictions may apply.';
 const source=document.createElement('p');source.className='parcel-preview-source';
 source.append(document.createTextNode('Sources: '));
 const dictionary=document.createElement('a');dictionary.href='https://s-media.nyc.gov/agencies/dcp/assets/files/pdf/data-tools/bytes/meta_mappluto_unclipped.pdf';dictionary.textContent='DCP MapPLUTO metadata';dictionary.target='_blank';dictionary.rel='noopener noreferrer';
 const zoning=document.createElement('a');zoning.href='https://zoningresolution.planning.nyc.gov/article-ii/chapter-3';zoning.textContent='NYC Zoning Resolution';zoning.target='_blank';zoning.rel='noopener noreferrer';
 source.append(dictionary,document.createTextNode(' · '),zoning);
 const study=document.createElement('button');
 study.type='button';study.className='parcel-preview-details';study.textContent='Explore in 3D';
 study.onclick=()=>window.openStudy(f);
 card.append(heading,name,number,study,grid,farNote,source,action);
 if(parcelPreview)map.closePopup(parcelPreview);
 // Anchor at the clicked location, not at a fabricated parcel centroid.
 parcelPreview=L.popup({className:'parcel-quick-popup',maxWidth:310,minWidth:255,autoPan:true,
  autoPanPaddingTopLeft:[18,65],autoPanPaddingBottomRight:[18,window.matchMedia('(max-width: 740px)').matches?115:25]})
  .setLatLng(latlng||L.geoJSON(f).getBounds().getCenter()).setContent(card);
 parcelPreview.openOn(map);
 notice('Parcel preview loaded. Choose View full details to open the property panel.','good');
}
// Keep only identifiers and labels in memory. Recheck geometry on every revisit.
let recentLots=[];
function revisitLot(b){
 cancelSuggestions();
 DOM('search').value=b;
 map.closePopup();
 return lookupBBL(b);
}
function openLinkedLot(){
 if(!location.hash.startsWith('#bbl='))return;
 const b=HYGeo.linkedBBL(location.hash);
 // Consume the fragment so switching lots cannot leave a misleading bookmark.
 const clean=new URL(location.href);clean.hash='';
 history.replaceState(history.state,'',clean.href);
 if(b)revisitLot(b);
 else notice('Invalid parcel link. Use a 10-digit NYC BBL.','warn');
}
function parcelNavigation(b,address){
 const link=new URL(location.href);
 link.search='';
 link.hash='bbl='+b;
 const anchor=DOM('parcel-link');
 anchor.href=link.href;
 DOM('copy-parcel').onclick=async()=>{
  const status=DOM('parcel-link-status');
  try{
   await navigator.clipboard.writeText(link.href);
   status.textContent='Lot link copied.';
  }catch{
   status.textContent='Copy the selected link manually.';
   const field=document.createElement('input');
   field.readOnly=true;field.value=link.href;
   field.setAttribute('aria-label','Lot link');
   status.append(field);field.select();
  }
 };
 recentLots=[{b,address},...recentLots.filter(item=>item.b!==b)].slice(0,6);
 const select=DOM('recent-lots');
 for(const item of recentLots.slice(1))select.add(new Option((item.address||'Tax lot')+' · '+item.b,item.b));
 select.hidden=recentLots.length<2;
 select.onchange=()=>{
  const id=select.value;
  select.selectedIndex=0;
  if(id)revisitLot(id);
 };
}
function inspect(f){
 if(!HYGeo.validParcel(f))return notice('No valid mapped tax lot geometry.','warn');
 window.ZOLA_SHOW_DESKTOP_MENU?.();
 highlightParcel(f);
 const p=f.properties||{},b=bblOf(f),zones=[p.ZoneDist1,p.ZoneDist2,p.ZoneDist3,p.ZoneDist4].filter(Boolean);
 const row=(title,value)=>'<div class="detail-row"><span>'+safe(title)+'</span><strong>'+safe(value==null||value===''?'Not available':value)+'</strong></div>';
 let html='<div class="parcel-heading"><span class="eyebrow">Selected tax lot</span><h2>'+safe(p.Address||'Unnamed tax lot')+'</h2><div>'+safe(boroughOf(b))+' · BBL '+safe(b)+'</div></div>';
 html+='<div class="action-row"><button id="property-study">Explore in 3D</button></div>';
 html+='<div class="parcel-tools"><select id="recent-lots" aria-label="Revisit a recent lot" hidden><option value="">Recent lots in this tab</option></select><div class="action-row"><a id="parcel-link" target="_blank" rel="noopener noreferrer">Open lot in new tab</a><button id="copy-parcel" type="button">Copy lot link</button></div><div role="status" id="parcel-link-status"></div><small>Anyone with this link can see the mapped tax lot. Study settings stay here.</small></div>';
 html+='<div class="chips">'+zones.map(z=>'<span class="chip">'+safe(z)+'</span>').join('');
 if(p.Overlay1)html+='<span class="chip overlay">'+safe(p.Overlay1)+'</span>';html+='</div>';
 html+='<h4>Zoning and land use</h4>'+row('Zoning districts',zones.join(', '))+row('Commercial overlays',[p.Overlay1,p.Overlay2].filter(Boolean).join(', '))+row('Special districts',[p.SPDist1,p.SPDist2].filter(Boolean).join(', '))+row('Split zoning',p.SplitZone==='Y'?'Yes':p.SplitZone==='N'?'No':p.SplitZone)+row('Land use',LOT_USES[String(p.LandUse||'').padStart(2,'0')]||p.LandUse);
 html+='<h4>Tax lot and buildings</h4>'+row('BBL',b)+row('Block / lot',HYGeo.blockLot(b))+row('Lot area (sq ft)',fmt(p.LotArea))+row('Building area (sq ft)',fmt(p.BldgArea))+row('Buildings',fmt(p.NumBldgs))+row('Floors',p.NumFloors)+row('Residential units',fmt(p.UnitsRes))+row('Total units',fmt(p.UnitsTotal))+row('Year built',p.YearBuilt);
 html+='<h4>Reported FAR values (MapPLUTO)</h4>'+row('Built FAR',p.BuiltFAR)+row('Standard residential FAR',farDisplay(p.ResidFAR)||'Not reported')+row('Qualifying affordable residential FAR (conditional)',farDisplay(p.AffResFAR)||'Not reported')+row('Commercial FAR',p.CommFAR)+row('Community facility FAR',p.FacilFAR);
 html+='<p class="small-note">Qualifying affordable residential FAR is conditional and does not establish a site-specific entitlement. Existing Built FAR is an estimate, not zoning floor area. The FAR values are not additive. Verify eligibility and special conditions.</p>';
 html+='<div class="action-row"><button id="property-zoom">Zoom to lot</button></div>';
 html+='<p class="source-line">MapPLUTO version: '+safe(p.Version||'unspecified')+' · <a target="_blank" rel="noopener" href="https://zola.planning.nyc.gov/bbl/'+encodeURIComponent(b)+'">Official ZoLa</a></p>';
 DOM('property-info').innerHTML=html;
 parcelNavigation(b,p.Address);
 DOM('property-study').onclick=()=>window.openStudy(f);
 DOM('property-zoom').onclick=()=>focusFeatures([f]);

 window.ZOLA_MOBILE_OPEN?.();
 if(window.matchMedia('(max-width: 740px)').matches)requestAnimationFrame(()=>DOM('property-info')?.scrollIntoView({block:'start',behavior:'smooth'}));
}
function focusFeatures(features){if(!features.length)return;const b=L.geoJSON({type:'FeatureCollection',features}).getBounds();if(b.isValid())map.fitBounds(b.pad(.5),{maxZoom:18})}
async function inspectAt(latlng){
 cancelSuggestions();
 const seq=++parcelLookupSeq;
 parcelLookupController?.abort();
 const controller=new AbortController();parcelLookupController=controller;
 notice('Looking up tax lot…');
 try{
  const geom=JSON.stringify({x:latlng.lng,y:latlng.lat,spatialReference:{wkid:4326}});
  const data=await request(apiLayer('lots'),{f:'geojson',where:'1=1',outFields:'*',returnGeometry:true,outSR:4326,inSR:4326,geometry:geom,geometryType:'esriGeometryPoint',spatialRel:'esriSpatialRelIntersects',resultRecordCount:10},controller.signal,{priority:2});
  if(controller.signal.aborted||seq!==parcelLookupSeq)return;
  showParcelPreview(HYGeo.resolveParcel(data),latlng,{fromLookup:true});
 }catch(e){if(e.name!=='AbortError'&&seq===parcelLookupSeq)notice('Parcel lookup failed: '+e.message,'error')}
}
async function lookupBBL(value){
 const b=String(value).trim();
 if(!/^[1-5]\d{9}$/.test(b))return notice('Enter a 10-digit NYC BBL starting with 1–5.','warn');
 const seq=++parcelLookupSeq;
 parcelLookupController?.abort();
 const controller=new AbortController();parcelLookupController=controller;
 notice('Searching for BBL '+b+'…');
 try{
  const data=await request(apiLayer('lots'),{f:'geojson',where:'BBL = '+Number(b),outFields:'*',returnGeometry:true,outSR:4326,resultRecordCount:10},controller.signal,{priority:2});
  if(controller.signal.aborted||seq!==parcelLookupSeq)return;
  const parcel=HYGeo.resolveParcel(data,b);
  inspect(parcel);focusFeatures([parcel]);notice('Found BBL '+b,'good');
 }catch(e){if(e.name!=='AbortError'&&seq===parcelLookupSeq)notice('BBL search failed: '+e.message,'error')}
}

function bblFromGeosearch(f){
 const p=f.properties||{},a=p.addendum||{};
 const candidates=[a.pad?.bbl,a.bbl,p.pad_bbl,p.bbl];
 return candidates.map(HYGeo.bbl).find(Boolean)||null;
}
async function geocode(term,autocomplete=false,signal){
 return request(GEOSEARCH+(autocomplete?'autocomplete':'search'),{text:term,size:autocomplete?7:10},signal);
}
let autoController=null,activeChoice=-1;
function showMatches(features){
 const box=DOM('suggestions'),input=DOM('search');
 box.replaceChildren();activeChoice=-1;input.removeAttribute('aria-activedescendant');
 for(const f of features){
  const btn=document.createElement('button');
  btn.type='button';btn.className='suggestion';btn.tabIndex=-1;
  btn.id='address-choice-'+box.children.length;
  btn.setAttribute('role','option');btn.setAttribute('aria-selected','false');
  const label=f.properties?.label||f.properties?.name||'Unnamed address';
  const bbl=bblFromGeosearch(f);
  btn.textContent=label+(bbl?' · BBL '+bbl:'');
  btn.onclick=()=>pickAddress(f);
  box.appendChild(btn);
 }
 box.hidden=!box.children.length;
 input.setAttribute('aria-expanded',String(!box.hidden));
}
function searchKey(event){
 const box=DOM('suggestions'),input=DOM('search'),n=box.children.length;
 if(event.key==='Escape'||event.key==='Tab'){
  if(event.key==='Escape'&&!box.hidden)event.preventDefault();
  cancelSuggestions();return;
 }
 if(event.isComposing)return;
 if(event.key==='Enter'){
  event.preventDefault();
  if(!box.hidden&&activeChoice>=0)box.children[activeChoice].click();
  else runSearch();
 }else if(!box.hidden&&n&&['ArrowDown','ArrowUp'].includes(event.key)){
  event.preventDefault();
  const down=event.key==='ArrowDown';
  activeChoice=activeChoice<0?(down?0:n-1):(activeChoice+(down?1:-1)+n)%n;
  Array.from(box.children).forEach((item,i)=>item.setAttribute('aria-selected',String(i===activeChoice)));
  const current=box.children[activeChoice];
  input.setAttribute('aria-activedescendant',current.id);
  current.scrollIntoView({block:'nearest'});
 }
}
function cancelSuggestions(){
 clearTimeout(searchTimer);
 ++searchSeq;
 autoController?.abort();
 autoController=null;
 showMatches([]);
}
async function autocomplete(){
 const term=DOM('search').value.trim();const box=DOM('suggestions');
 if(autoController)autoController.abort();
 if(term.length<3||HYGeo.searchBBL(term)||/^[0-9]{1,10}$/.test(term)){box.hidden=true;return}
 const id=++searchSeq;autoController=new AbortController();
 try{
  const data=await geocode(term,true,autoController.signal);
  if(id!==searchSeq)return;
  showMatches((data.features||[]).slice(0,7));
 }catch(e){if(id===searchSeq&&e.name!=='AbortError'){box.hidden=true;notice('Address suggestions unavailable; try searching a full address.','warn')}}
}
async function pickAddress(f){
 cancelSuggestions();
 cancelParcelLookup();
 const label=f.properties?.label||f.properties?.name||'Address';
 DOM('search').value=label;DOM('suggestions').hidden=true;
 const coords=f.geometry?.coordinates;if(!coords)return;
 map.setView([coords[1],coords[0]],18);
 const b=bblFromGeosearch(f);if(b)await lookupBBL(String(b));
 else await inspectAt(L.latLng(coords[1],coords[0]));
}
async function runSearch(){
 cancelSuggestions();
 cancelParcelLookup();
 const term=DOM('search').value.trim();
 if(!term)return notice('Enter an address, place, or 10-digit BBL.','warn');
 const bbl=HYGeo.searchBBL(term);
 if(bbl)return lookupBBL(bbl);
 if(/^\d{10}$/.test(term))return lookupBBL(term);
 // Geocoding and parcel requests compete for the same selection.
 const seq=parcelLookupSeq,controller=new AbortController();
 parcelLookupController=controller;
 notice('Searching NYC addresses…');
 try{
  const data=await geocode(term,false,controller.signal);
  if(seq!==parcelLookupSeq||controller.signal.aborted)return;
  if(!data.features?.length)return notice('No matching NYC address was found.','warn');
  if(data.features.length>1){
   showMatches(data.features);
   DOM('search').focus({preventScroll:true});
   notice('Choose one of '+data.features.length+' matches. Use arrow keys and Enter or click a result.');
   return;
  }
  await pickAddress(data.features[0]);
 }catch(e){if(seq===parcelLookupSeq&&e.name!=='AbortError')notice('Address search failed: '+e.message,'error')}
}

function updateNetworkMetrics(){
 const api=window.ZOLA_GIS,host=DOM('network-metrics');
 if(!api||!host)return;
 const m=api.stats;
 host.textContent=m.network+' network requests · '+m.cacheHits+' cache hits · '+m.retries+' retries · '+m.failures+' failed · '+api.cacheSize()+' cached responses · peak '+m.peakActive+'/'+api.config.concurrency+' concurrent';
}
// Location remains in the browser's memory. It is never placed in a URL or submitted to GIS services.
// Geolocation is requested only after the user presses Locate me.
const userLocation={watchId:null,marker:null,accuracy:null,point:null,firstFix:true};
function updateLocateUI(active){
 const button=DOM('locate-me'),label=DOM('locate-me-label'),center=DOM('recenter-me');
 if(!button||!label)return;
 button.setAttribute('aria-pressed',String(active));
 button.setAttribute('aria-label',active?'Stop showing my location':'Show my current location on the map');
 button.classList.toggle('is-active',active);
 label.textContent=active?'Stop locating':'Locate me';
 if(center)center.hidden=!(active&&userLocation.point);
}
function stopLocation(message){
 if(userLocation.watchId!==null){
  navigator.geolocation?.clearWatch(userLocation.watchId);
  userLocation.watchId=null;
 }
 if(userLocation.marker){map.removeLayer(userLocation.marker);userLocation.marker=null}
 if(userLocation.accuracy){map.removeLayer(userLocation.accuracy);userLocation.accuracy=null}
 userLocation.point=null;userLocation.firstFix=true;
 updateLocateUI(false);
 if(message)notice(message,'info');
}
function onLocationFix(position){
 const {latitude,longitude,accuracy}=position.coords;
 if(!Number.isFinite(latitude)||!Number.isFinite(longitude))return;
 const point=L.latLng(latitude,longitude);
 userLocation.point=point;
 const radius=Number.isFinite(accuracy)?Math.max(0,accuracy):0;
 if(!userLocation.accuracy){
  userLocation.accuracy=L.circle(point,{radius,color:'#2f7de1',weight:1,opacity:.42,fillColor:'#4c9fff',fillOpacity:.12,interactive:false}).addTo(map);
 }else userLocation.accuracy.setLatLng(point).setRadius(radius);
 if(!userLocation.marker){
  userLocation.marker=L.marker(point,{icon:L.divIcon({className:'user-location-icon',html:'<span class="user-location-dot"></span>',iconSize:[24,24],iconAnchor:[12,12]}),keyboard:false,interactive:false,zIndexOffset:900}).addTo(map);
 }else userLocation.marker.setLatLng(point);
 userLocation.marker.bringToFront?.();
 if(userLocation.firstFix){
  userLocation.firstFix=false;
  map.setView(point,Math.max(map.getZoom(),16));
 }
 updateLocateUI(true);
 notice('Location shown (approximately ±'+Math.round(radius)+' m). Tap the center button to return to it.','good');
}
function onLocationError(error){
 const reason=error.code===1?'Location permission denied. Enable location access for this site in your browser settings.':
  error.code===2?'Your device could not determine its location.':
  error.code===3?'Location request timed out. Try again.':
  'Location could not be obtained.';
 stopLocation();
 notice(reason,'warn');
}
function toggleLocation(){
 if(userLocation.watchId!==null){stopLocation('Location tracking stopped.');return}
 if(!window.isSecureContext){notice('Location requires HTTPS or a secure browser context.','warn');return}
 if(!navigator.geolocation){notice('This browser does not support location access.','warn');return}
 userLocation.firstFix=true;
 notice('Requesting permission to show your location…');
 updateLocateUI(true);
 try{
  userLocation.watchId=navigator.geolocation.watchPosition(onLocationFix,onLocationError,{enableHighAccuracy:true,maximumAge:12000,timeout:20000});
 }catch(e){
  stopLocation();notice('Could not start location tracking: '+e.message,'error');
 }
}
// Build 34: rotate the Leaflet map itself, so GeoJSON parcel geometry and click hit-testing
// share the same coordinate transform as tiles and labels. No DOM-only map transforms.
const orientationState={heading:false,lastHeading:null,lastSensorAt:0,previousAt:0,sensorTimer:null};
const normalizeBearing=n=>(Math.round(n)%360+360)%360;
function setOrientationMessage(message){const n=DOM('orientation-message');if(n)n.textContent=message}
function updateOrientationBearing(){
 const angle=typeof map.getBearing==='function'?normalizeBearing(map.getBearing()):0;
 const output=DOM('orientation-bearing'),slider=DOM('orientation-angle');
 if(output)output.textContent=angle+'°';
 if(slider&&document.activeElement!==slider)slider.value=String(angle);
}
function stopCompassHeading(message){
 if(!orientationState.heading)return;
 orientationState.heading=false;
 window.removeEventListener('deviceorientation',onCompassOrientation);
 window.removeEventListener('deviceorientationabsolute',onCompassOrientation);
 if(orientationState.sensorTimer){clearTimeout(orientationState.sensorTimer);orientationState.sensorTimer=null}
 map.stopHeadingUp?.();
 const b=DOM('orientation-heading-toggle');
 if(b){b.setAttribute('aria-pressed','false');b.textContent='Follow compass'}
 if(message)setOrientationMessage(message);
}
function onCompassOrientation(event){
 if(!orientationState.heading)return;
 // iOS webkitCompassHeading is a north-referenced bearing. Non-absolute
 // alpha values have an arbitrary origin and must not be mistaken for true north.
 let heading=null;
 if(Number.isFinite(event.webkitCompassHeading)){
  if(Number.isFinite(event.webkitCompassAccuracy)&&event.webkitCompassAccuracy<0)return;
  heading=event.webkitCompassHeading;
 }else if(event.absolute===true&&Number.isFinite(event.alpha)){
  // Absolute alpha is counterclockwise from North; compensate for screen rotation.
  const screenAngle=Number(screen.orientation?.angle)||0;
  heading=(360-event.alpha+screenAngle)%360;
 }
 if(heading===null)return;
 const now=Date.now();
 if(now-orientationState.previousAt<80)return; // cap updates to limit GIS redraw work
 orientationState.previousAt=now;
 orientationState.lastSensorAt=now;
 orientationState.lastHeading=normalizeBearing(heading);
 map.setHeading?.(orientationState.lastHeading,{ease:0.12,deadzone:1.5});
 setOrientationMessage('Following compass · '+orientationState.lastHeading+'° · tap North up to stop');
}
async function toggleCompassHeading(){
 if(orientationState.heading){stopCompassHeading('Compass stopped. Rotate manually with two fingers or slider.');return}
 if(typeof map.setHeading!=='function'){setOrientationMessage('Rotation extension unavailable; compass mode cannot start.');return}
 if(!window.isSecureContext||typeof window.DeviceOrientationEvent==='undefined'){
  setOrientationMessage('Device orientation requires HTTPS and a supported motion sensor. Manual rotation remains available.');return;
 }
 // iPhone Safari only permits requestPermission in direct response to a user tap.
 const EventType=window.DeviceOrientationEvent;
 if(typeof EventType.requestPermission==='function'){
  try{
   const permission=await EventType.requestPermission();
   if(permission!=='granted'){setOrientationMessage('Compass permission denied. You can still rotate manually.');return}
  }catch(err){setOrientationMessage('Compass access was blocked. Check Safari motion permissions or rotate manually.');return}
 }
 orientationState.heading=true;orientationState.previousAt=0;orientationState.lastSensorAt=0;
 const b=DOM('orientation-heading-toggle');
 if(b){b.setAttribute('aria-pressed','true');b.textContent='Stop compass'}
 // Listen to both, but throttle duplicate events and refuse non-absolute headings.
 window.addEventListener('deviceorientation',onCompassOrientation);
 window.addEventListener('deviceorientationabsolute',onCompassOrientation);
 setOrientationMessage('Waiting for an accurate compass heading…');
 orientationState.sensorTimer=setTimeout(()=>{
  if(orientationState.heading&&!orientationState.lastSensorAt){
   stopCompassHeading('No north-referenced compass readings available. Use manual rotation.');
  }
 },6500);
}
function bindOrientationControls(){
 const trigger=DOM('orientation-toggle'),panel=DOM('orientation-panel');
 if(!trigger||!panel)return;
 const supported=typeof map.setBearing==='function'&&typeof map.getBearing==='function';
 if(!supported){
  trigger.disabled=true;trigger.title='Map rotation could not load';
  return;
 }
 trigger.onclick=()=>{
  panel.hidden=!panel.hidden;
  trigger.setAttribute('aria-expanded',String(!panel.hidden));
 };
 DOM('orientation-angle').addEventListener('input',e=>{
  stopCompassHeading('Manual rotation active.');
  map.setBearing(Number(e.target.value));
  updateOrientationBearing();
 });
 DOM('orientation-north').onclick=()=>{
  stopCompassHeading('North is up.');
  map.setBearing(0);
  updateOrientationBearing();
 };
 DOM('orientation-heading-toggle').onclick=toggleCompassHeading;
 map.on('rotate',updateOrientationBearing);
 map.on('rotatestart',()=>stopCompassHeading('Manual rotation active.'));
 updateOrientationBearing();
}
function bindControls(){
 DOM('locate-me').onclick=toggleLocation;
 DOM('recenter-me').onclick=()=>{if(userLocation.point)map.setView(userLocation.point,Math.max(16,map.getZoom()))};
 for(const key of Object.keys(flags)){const input=DOM('layer-'+key);if(input)input.addEventListener('change',onFlagsChange)}
 DOM('search-button').onclick=runSearch;DOM('search').onkeydown=searchKey;
 DOM('search').oninput=()=>{cancelSuggestions();cancelParcelLookup();searchTimer=setTimeout(autocomplete,350)};
 DOM('neighborhood-view').onclick=()=>{
  const {lat,lng}=map.getCenter();
  const {x:width,y:height}=map.getSize();
  const view={center:[lng,lat],zoom:map.getZoom(),width,height};
  const returnToMap=({center,zoom})=>{
   const next=L.latLng(center[1],center[0]);
   const nextZoom=Math.round(zoom);
   if(!next.equals(map.getCenter())||nextZoom!==map.getZoom())map.setView(next,nextZoom,{animate:false});
  };
  if(window.areaWorkspace?.current&&!DOM('area-panel').hidden)return window.areaWorkspace.open();
  // Use the highlighted feature even when only the quick preview is open.
  if(currentParcel&&HYGeo.validParcel(currentParcel)){
   return window.openStudy(currentParcel,{view,returnToMap});
  }
  return window.openNeighborhood(view,returnToMap);
 };
 DOM('home').onclick=()=>map.fitBounds([[40.49,-74.27],[40.94,-73.68]]);
 const boroughs={manhattan:[40.756,-73.98,14],bronx:[40.846,-73.888,13],brooklyn:[40.674,-73.95,14],queens:[40.736,-73.81,13],staten:[40.584,-74.148,13]};
 for(const [name,[lat,lng,zoom]] of Object.entries(boroughs))DOM('goto-'+name).onclick=()=>map.setView([lat,lng],zoom);
 document.addEventListener('click',e=>{if(!e.target.closest('.search-field'))cancelSuggestions()});
 DOM('info-button').onclick=()=>{updateNetworkMetrics();DOM('about-modal').showModal()};
 DOM('clear-gis-cache').onclick=()=>{window.ZOLA_GIS?.clearCache();updateNetworkMetrics();notice('Temporary GIS cache cleared. New map requests will fetch fresh public data.','good')};
 DOM('about-close').onclick=()=>DOM('about-modal').close();
}
// Leaflet 1.9.4 Canvas calls Renderer.onAdd without the map argument.
// leaflet-rotate 0.3.0 reads that argument after mounting the renderer.
// Use the map already attached by Layer._layerAdd for this call path.
if (window.L && L.Renderer && L.Map.prototype.setBearing) {
 const onAdd=L.Renderer.prototype.onAdd;
 L.Renderer.prototype.onAdd=function(mapInstance){
  return onAdd.call(this,mapInstance || this._map);
 };
}
function start(){
 const direct=new URLSearchParams(location.search).has('studio')&&!location.hash;
 map=L.map('map',{zoomControl:false,preferCanvas:true,rotate:true,touchRotate:true,dragRotate:true,shiftKeyRotate:true,rotateControl:false,bearing:0}).setView([40.674,-73.955],direct?17:14);
 L.control.zoom({position:'topleft'}).addTo(map);
 L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',{
  attribution:'USGS The National Map · NYC DCP public GIS data',
  maxNativeZoom:16,maxZoom:20,updateWhenIdle:true
 }).addTo(map);
 createLayers();window.setupLayerExplorer?.(map);bindControls();bindOrientationControls();setupLegendToggle();window.ZOLA_MOBILE_INSTALL?.(map);updateMapLegend();
 map.on('moveend',refreshMap);
 map.on('click',e=>inspectAt(e.latlng));
 setupStudyArea();
 if(direct)DOM("area-open").click();

 refreshMap();
 notice('Ready. Search an address or click a tax lot. Zoom in for lot boundaries.','good');
 window.addEventListener('hashchange',openLinkedLot);
 openLinkedLot();
}
window.addEventListener('DOMContentLoaded',start);

// Same public bounding rectangle used for MapPLUTO, never the drawn polygon.
// Fail closed if any response is incomplete, malformed, or repeats IDs.
async function studyRegulatorySources(geometry,signal){
 const layers={zoning:['nyzd','ZONEDIST'],commercial:['nyco','OVERLAY'],special:['nysp','SDLBL'],mih:['nycmih',null],height:['nylh','LHLBL']};
 return Object.fromEntries(await Promise.all(Object.entries(layers).map(async([key,[service,field]])=>{
  const features=[],ids=new Set();
  try{
   const params={...gisParams(geometry,'esriGeometryEnvelope'),outFields:field?'OBJECTID,'+field:'OBJECTID',orderByFields:'OBJECTID ASC',resultRecordCount:500,resultOffset:0};
   for(let page=0;page<10;page++){
    const data=await request(SERVICE_ROOT+service+'/FeatureServer/0/query',params,signal,{cache:false});
    if(!Array.isArray(data.features))return [key,null];
    for(const f of data.features){
     const id=f.properties?.OBJECTID;
     if(id==null||ids.has(id)||!HYGeo.validPolygon(f.geometry))return [key,null];
     ids.add(id);features.push(f);
    }
    const more=HYGeo.incomplete(data)||data.features.length===500;
    if(!more)return [key,features];
    if(!data.features.length)return [key,null];
    params.resultOffset+=data.features.length;
   }
  }catch{/* Preserve the parcel inventory, but no regulatory comparison. */}
  return [key,null];
 })));
}

// Polygon intersections stay local. Only the surrounding extent goes to NYC GIS services.
const studyFields=FIELDS.lots.split(',').filter(k=>k!=='OwnerName');
const studySources=['zoning','commercial','special','mih','height'];
const numericInputs={minArea:[0,1e9],maxBuilt:[0,100],maxUnits:[0,1e9],sfPerHome:[1,1e9],share:[0,100]};
function studyDownload(name,data,type){
 const link=document.createElement('a');
 link.href=URL.createObjectURL(new Blob([data],{type}));
 link.download='study.'+name;link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function studyCSV(records){
 const cell=value=>{
  let s=String(value??'');
  if(typeof value==='string'&&/^[\s\u0000-\u001f]*[=+@\-＝＋＠－]/u.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
 };
 const keys=Object.keys(records[0]);
 return [keys,...records.map(r=>keys.map(k=>r[k]))].map(row=>row.map(cell).join(',')).join('\r\n');
}
function studyRecords(rows,capacity,screen,draft,incomplete){
 return rows.map(({id,f,part,inside,whole},i)=>{
  const p=f.properties,l=capacity.lots[i],s=screen.sites[i];
  const known=v=>Number.isFinite(v)&&v>=0?v:null;
  const flags=[incomplete&&'Partial inventory',part&&'Clipped capacity only',l.reason,
   !(Number.isFinite(p.LotArea)&&p.LotArea>0)&&'Measured area',l.change.facility===null&&'Facility unresolved',
   known(p.BldgArea)===null&&'Missing building area',known(p.UnitsRes)===null&&'Missing units'].filter(Boolean);
  const record={bbl:id,partial:part,inside_fraction:Math.min(1,inside/whole),lot_sf:known(p.LotArea),analysis_sf:l.size,
   mapped_zone:p.ZoneDist1??null,mapped_overlay:HYZoning.overlayCodes(p).join('/'),proposed_zone:draft.zone,proposed_overlay:draft.overlay,
   community_district:p.CD??null,land_use:p.LandUse??null,whole_building_sf:known(p.BldgArea),whole_units:known(p.UnitsRes),
   soft_site:!s.reason,excluded_reason:s.reason||'',review_flags:flags.join(' | '),pluto_version:p.Version||'Unknown',
   screened_mapped_du:s.mapped??null,screened_proposed_du:s.proposed??null,
   incremental_du:s.reason?null:s.proposed-s.mapped,
   scenario_du_vs_mapped:s.reason?null:(s.proposed-s.mapped)*draft.share/100,
   min_lot_sf:+draft.minArea,max_util_pct:+draft.maxBuilt,max_units:+draft.maxUnits,wide_band:draft.band,share_pct:+draft.share,sf_per_home:+draft.sfPerHome};
  for(const k of ['residential','commercial','facility']){
   record['mapped_'+k+'_sf']=l.change[k]===null?null:l.base[k]*l.size;
   record['proposed_'+k+'_sf']=l.change[k]===null?null:l.proposed[k]*l.size;
   record['delta_'+k+'_sf']=l.change[k];
   record['hypothetical_'+k+'_sf']=l.proposed[k]==null?null:l.proposed[k]*l.size;
  }
  return record;
 });
}
function clipStudyLot(t,poly,f){
 const hit=t.intersect(t.featureCollection([poly,f]));
 if(!hit)return null;
 const inside=t.area(hit),whole=t.area(f);
 if(!(inside>0&&whole>0&&Number.isFinite(whole)&&Number.isFinite(inside)))return null;
 return {f,id:bblOf(f),inside,whole,hit,part:whole-inside>Math.min(.01,whole*.00001)};
}
function readStudy(t,file){
 const check=v=>{if(!v)throw Error('Invalid study')};
 const {boundary,parcels,sources,settings:s,captured,partial,skipped}=file;
 check(file.format==='HY ZOLA'&&file.version===1&&typeof captured==='string'&&new Date(captured).toISOString()===captured);
 check(typeof partial==='boolean'&&Number.isSafeInteger(skipped)&&skipped>=0);
 check(Array.isArray(parcels)&&parcels.length>0&&parcels.length<=5000);
 check(typeof s.zone==='string'&&(Object.hasOwn(HYZoning.standardFAR,s.zone)||HYZoning.districts.includes(s.zone)||Object.hasOwn(HYZoning.manufacturingFAR,s.zone))&&typeof s.overlay==='string'&&['yes','no'].includes(s.band));
 const draft={zone:s.zone,overlay:s.overlay,band:s.band};
 for(const [key,[min,max]] of Object.entries(numericInputs)){
  check(Number.isSafeInteger(s[key])&&s[key]>=min&&s[key]<=max);
  draft[key]=String(s[key]);
 }
 HYZoning.areaCapacity([],draft.zone,draft.overlay,draft.band);
 function feature(g,properties){
  check(HYGeo.validPolygon(g));
  const rings=g.type==='Polygon'?g.coordinates:g.coordinates.flat();
  check(rings.every(r=>r.every(p=>p.length===2||p.length===3&&Number.isFinite(p[2]))));
  const f=t.feature({type:g.type,coordinates:g.coordinates},properties);
  check(t.booleanValid(f)&&t.area(f)>0);
  return f;
 }
 check(boundary.type==='Polygon'&&boundary.coordinates.length===1&&boundary.coordinates[0].length<=2001);
 const poly=feature(boundary,{});
 check(!t.kinks(poly).features.length&&t.area(poly)>=1);
 const ids=new Set();
 const rows=parcels.map(({geometry,properties:p})=>{
  const props={};
  for(const k of studyFields){
   const v=p[k];
   check(v==null||typeof v==='string'&&v.length<=512||Number.isFinite(v));
   if(v!=null)props[k]=v;
  }
  for(const k of ['LotArea','UnitsRes','BldgArea','CD'])check(p[k]==null||Number.isFinite(p[k])&&Math.abs(p[k])<=1e10);
  const f=feature(geometry,props),id=bblOf(f);
  check(id&&!ids.has(id));ids.add(id);
  const row=clipStudyLot(t,poly,f);check(row);return row;
 });
 const clean={};
 for(const key of studySources){
  const list=sources[key],field=({zoning:'ZONEDIST',commercial:'OVERLAY',special:'SDLBL',height:'LHLBL'})[key];
  check(list===null||Array.isArray(list)&&list.length<=5000);
  clean[key]=list?.map(f=>{
   if(field)check(f.properties[field]==null||typeof f.properties[field]==='string'&&f.properties[field].length<=100);
   return feature(f.geometry,field?{[field]:f.properties[field]}:{});
  })??null;
 }
 const audits=HYZoning.areaRegulatory(t,rows,clean);
 rows.forEach((r,i)=>r.regulatory=audits[i]);
 HYZoning.areaCapacity(rows,draft.zone,draft.overlay,draft.band);
 const data={rows,poly,draft,sources:clean,partial,skipped,captured};
 if(file.scenario)HYDistrictStudio.restore(data,file.scenario,t);
 return data;
}
function setupStudyArea(){
 const panel=DOM('area-panel'),msg=DOM('area-message'),results=DOM('area-results'),button=DOM('area-open');
 const root=map.getContainer(),layer=L.layerGroup().addTo(map);
 const pane=map.createPane('studyArea',map._rotatePane||map.getPane('mapPane'));pane.style.zIndex='480';pane.style.pointerEvents='none';
 const style={pane:'studyArea',interactive:false};
 const launch=DOM('area3-launch');
 const bridge=window.areaWorkspace={
  current:null,
  refresh(){studio?.refresh()},
  save(){if(bridge.current)saveScenario(bridge.current)},
  open(){
   studio?.pause();const c=map.getCenter();
   window.openNeighborhood({camera:{center:[c.lng,c.lat],zoom:map.getZoom()-1,pitch:48},zoomOffset:-1,area:true},()=>bridge.refresh(),true);
  },
  async lookup(coords,signal){
   if(signal.aborted)return;
   retainedScenario=null;points=coords.map(([x,y])=>L.latLng(y,x));history=[];draft={};draw();
   const cancel=()=>{if(mode==='loading')draw()};
   signal.addEventListener('abort',cancel,{once:true});
   try{await DOM('area-finish').onclick();return bridge.current}
   finally{signal.removeEventListener('abort',cancel)}
  }
 };
 launch.onclick=bridge.open;
 let draft={},points=[],mode='off',controller,library,history=[],resumeZoom=false,studio,retainedScenario;
 const fmt=n=>Math.round(n).toLocaleString('en-US');
 const fileStatus=DOM('file-status'),fileInput=DOM('study-file');
 function enableFiles(enabled){
  for(const id of ['save','csv','geo'])DOM('study-'+id).disabled=!enabled;
 }
 DOM('study-open').onclick=()=>fileInput.click();
 fileInput.onchange=async()=>{
  const file=fileInput.files[0];fileInput.value='';
  if(!file)return;
  try{
   if(file.size>32*1024*1024)throw Error();
   const t=await geometryLibrary(),data=readStudy(t,JSON.parse(await file.text()));
   retainedScenario=null;stop();draft=data.draft;history=[];
   points=data.poly.geometry.coordinates[0].slice(0,-1).map(([x,y])=>L.latLng(y,x));
   display(data);
   fileStatus.textContent='Recalculated locally from saved inputs · '+data.captured+' · Geography unverified. Edit and Find lots to refresh public data.';
   if(innerWidth<=820)map.fitBounds(L.latLngBounds(points),{maxZoom:19,animate:false});
  }catch{fileStatus.textContent='Cannot open study. Check version 1, geometry and settings (32 MB limit).'}
 };
 function geometryLibrary(){
  if(window.turf)return Promise.resolve(window.turf);
  if(!library)library=new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   script.src='node_modules/@turf/turf/turf.min.js';
   script.onload=()=>resolve(window.turf);
   script.onerror=()=>{library=null;script.remove();reject(Error('Geometry unavailable'))};
   document.head.append(script);
  });
  return library;
 }
 function controls(next){
  const drawing=next==='draw';
  if(drawing&&mode!=='draw'){resumeZoom=map.doubleClickZoom.enabled();map.doubleClickZoom.disable();map.closePopup()}
  if(!drawing&&mode==='draw'&&resumeZoom)map.doubleClickZoom.enable();
  mode=next;
  root.classList.toggle('area-drawing',drawing);
  panel.hidden=mode==='off';
  button.setAttribute('aria-expanded',String(!panel.hidden));
  button.textContent=panel.hidden&&points.length?'Resume studio':panel.hidden?'District studio':'Hide studio';
  DOM('area-undo').hidden=DOM('area-finish').hidden=!drawing;
  DOM('area-edit').hidden=drawing;
  DOM('area-finish').disabled=points.length<3;
  DOM('area-undo').disabled=!history.length;
  DOM('area-clear').disabled=!points.length;
 }
 function stop(){controller?.abort();controller=null}
 function draw(){
  studio?.destroy();studio=null;bridge.current=null;launch.hidden=true;stop();enableFiles(false);fileStatus.textContent='';controls('draw');layer.clearLayers();results.replaceChildren();
  msg.textContent=points.length<3?'Click around the study area · '+points.length+'/3 minimum. Use public sites only.':points.length+' corners · Drag to edit. Enter or click the first corner to find lots. NYC GIS receives the extent.';
  if(points.length>1)(points.length>2?L.polygon:L.polyline)(points,{...style,color:'#174c85',weight:3,fillOpacity:.08}).addTo(layer);
  points.forEach((p,i)=>{
   const m=L.marker(p,{draggable:true,title:'Corner '+(i+1),icon:L.divIcon({className:'area-handle',iconSize:[20,20]})}).addTo(layer);
   if(i===0&&points.length>=3)m.on('click',()=>DOM('area-finish').click());m.on('dragend',()=>{history.push(points.slice());points[i]=m.getLatLng();draw()});
  });
 }
 root.addEventListener('click',e=>{
  if(mode!=='draw'||e.target.closest('.leaflet-control,.leaflet-marker-icon,.leaflet-popup'))return;
  e.stopImmediatePropagation();e.preventDefault();
  const p=map.mouseEventToLatLng(e);
  if(points.length>=3&&map.latLngToContainerPoint(points[0]).distanceTo(map.latLngToContainerPoint(p))<9){DOM('area-finish').click();return}
  if(points.some(q=>map.latLngToContainerPoint(q).distanceTo(map.latLngToContainerPoint(p))<5))return;
  history.push(points.slice());points.push(p);draw();
 },true);
 function hide(){
  studio?.pause();
  if(mode==='loading'){stop();draw()}
  controls('off');
  if(!results.childElementCount)layer.clearLayers();
 }
 button.onclick=()=>{if(!panel.hidden)return hide();if(innerWidth>740&&!DOM('mobile-sheet').hidden)DOM('desktop-menu-toggle').click();if(results.childElementCount)controls('done');else draw()};
 DOM('area-close').onclick=hide;
 DOM('area-undo').onclick=()=>{if(history.length){points=history.pop();draw()}};
 DOM('area-edit').onclick=()=>{if(bridge.current)retainedScenario={...HYDistrictStudio.snapshot(bridge.current),stations:[]};draw()};
 DOM('area-clear').onclick=()=>{retainedScenario=null;draft={};points=[];history=[];draw()};
 document.addEventListener('keydown',e=>{if(panel.hidden||document.querySelector('dialog[open]')||e.target.closest('input,select,textarea'))return;if(e.key==='Escape')hide();if(mode==='draw'&&e.key==='Enter'&&points.length>=3){e.preventDefault();DOM('area-finish').click()}});
 DOM('area-finish').onclick=async()=>{
  if(points.length<3||mode!=='draw')return;
  controls('loading');layer.clearLayers();
  const ac=controller=new AbortController();
  const ring=points.map(p=>[p.lng,p.lat]);ring.push(ring[0]);
  L.polygon(points,{...style,color:'#174c85',fillOpacity:.04}).addTo(layer);
  msg.textContent='Checking boundary…';
  try{
   const t=await geometryLibrary();if(ac.signal.aborted)return;
   const poly=t.polygon([ring]),area=t.area(poly);
   if(area<1||t.kinks(poly).features.length||!t.booleanValid(poly)){
    draw();msg.textContent='Use a non-crossing boundary with positive area. Drag a corner or undo.';return;
   }
   const [xmin,ymin,xmax,ymax]=t.bbox(poly);
   const q={...gisParams(JSON.stringify({xmin,ymin,xmax,ymax,spatialReference:{wkid:4326}}),'esriGeometryEnvelope'),outFields:FIELDS.lots,orderByFields:'BBL ASC',resultRecordCount:500,resultOffset:0};
   const seen=new Set(),rows=[];let partial=false,skipped=0,sources;
   for(let page=0;page<10;page++){
    msg.textContent='Checking MapPLUTO · '+fmt(q.resultOffset)+' records reviewed';
    const data=await request(apiLayer('lots'),{...q},ac.signal,{cache:false});
    if(ac.signal.aborted)return;
    if(!Array.isArray(data.features))throw Error('Missing features');
    for(const f of data.features){
     if(!HYGeo.validParcel(f)){skipped++;continue}
     const id=bblOf(f);
     if(seen.has(id)){skipped++;continue}
     seen.add(id);
     try{
      const row=clipStudyLot(t,poly,f);if(row)rows.push(row);
     }catch{skipped++}
    }
    q.resultOffset+=data.features.length;
    partial=HYGeo.incomplete(data)||data.features.length===500;
    if(!partial||!data.features.length)break;
    await new Promise(resolve=>setTimeout(resolve,0));if(ac.signal.aborted)return;
   }
   if(ac.signal.aborted)return;
   if(rows.length){
    msg.textContent='Checking mapped district and overlay geography…';
    sources=await studyRegulatorySources(q.geometry,ac.signal);
    if(ac.signal.aborted)return;
    const audits=HYZoning.areaRegulatory(t,rows,sources);
    rows.forEach((row,i)=>{row.regulatory=audits[i]});
   }
   display({rows,poly,partial,skipped,sources,captured:new Date().toISOString()});
  }catch{
   if(ac.signal.aborted)return;
   draw();msg.textContent='Area lookup failed. Your boundary is preserved. Retry or draw a smaller area.';
  }
 };

 function saveScenario(data){
   const {rows,poly,partial,skipped,sources,captured}=data;
   const settings={zone:draft.zone||[...data.plans.values()].find(d=>HYZoning.districtLimits(d,'','no'))||'R7A',overlay:draft.overlay||'',band:draft.band||'no'};
   if(!settings.zone.startsWith('R'))settings.overlay='';
   for(const [key,value] of Object.entries({minArea:5000,maxBuilt:50,maxUnits:5,sfPerHome:1000,share:100})){const n=Number(draft[key]??value);settings[key]=Number.isSafeInteger(n)&&n>=numericInputs[key][0]&&n<=numericInputs[key][1]?n:value}
   const parcels=rows.map(({f})=>({geometry:f.geometry,properties:Object.fromEntries(studyFields.map(k=>[k,f.properties[k]]))}));
   const payload=JSON.stringify({format:'HY ZOLA',version:1,captured,settings,partial,skipped,boundary:poly.geometry,parcels,sources,scenario:HYDistrictStudio.snapshot(data)});
   if(new Blob([payload]).size>32*1024*1024){fileStatus.textContent='Study too large to reopen. Reduce the boundary.';return}
   studyDownload('json',payload,'application/json');
 }
 function display(data){
   const {rows,poly,partial,skipped,sources,captured}=data;
   studio?.destroy();studio=null;
   bridge.current=rows.length?{...data,plans:data.plans||new Map()}:null;
   if(bridge.current&&retainedScenario&&!data.studio){const ids=new Set(rows.filter(r=>!r.part).map(r=>String(r.id)));const scenario={...retainedScenario,ops:retainedScenario.ops.map(op=>op.kind==='lots'?{...op,ids:op.ids.filter(id=>ids.has(id))}:op).filter(op=>op.kind!=='lots'||op.ids.length)};HYDistrictStudio.restore(bridge.current,scenario,window.turf);retainedScenario=null}
   launch.hidden=!rows.length;
   panel.scrollTop=0;
   const area=window.turf.area(poly);
   results.replaceChildren();enableFiles(false);
   controls('done');layer.clearLayers();
   if(innerWidth>820&&!document.querySelector('dialog[open]')&&points.length>2){
    map.fitBounds(L.latLngBounds(points),{maxZoom:19,paddingTopLeft:[65,100],paddingBottomRight:[430,60],animate:false});
   }
   const count=rows.filter(r=>r.part).length;
   msg.textContent=(area/4046.8564224).toFixed(2)+' acres drawn · '+fmt(rows.length)+' tax lots';
   function line(value,cls=''){const p=document.createElement('p');p.className=cls;p.textContent=value;results.append(p)}
   if(partial||skipped)line('Incomplete results · '+skipped+' records skipped. Check a smaller area.','incomplete');
   line((rows.length-count)+' fully inside (gray unless assigned) · '+count+' partial (amber)');
   const zones=new Set();
   const list=document.createElement('details'),title=document.createElement('summary');
   title.textContent='Inspect lots ('+rows.length+')';list.append(title);
   for(const r of rows){
    const p=r.f.properties,color=r.part?'#b45309':'#00796b';
    const codes=[p.ZoneDist1,p.ZoneDist2,p.ZoneDist3,p.ZoneDist4].filter(Boolean);
    codes.forEach(z=>zones.add(z));
    r.shape=L.geoJSON(r.hit,{...style,style:{...style,color,weight:1.5,fillOpacity:.36,dashArray:r.part?'4 3':null}}).addTo(layer);
    const b=document.createElement('button');b.className=r.part?'partial':'full';
    b.textContent=(p.Address||r.id)+' · '+(r.part?'Partial':'Full')+' · '+codes.join('/')+' · BBL '+r.id;
    b.onclick=()=>{hide();cancelParcelLookup();cancelSuggestions();inspect(r.f);focusFeatures([r.f])};
    if(r.regulatory){
     const audit=document.createElement('small');audit.style.display='block';
     const label={zoning:'District',commercial:'Overlay',special:'Special',mih:'MIH',height:'Limited height'};
     audit.textContent=Object.entries(r.regulatory.layers).map(([key,v])=>label[key]+': '+(v?v.hits.length?v.hits.map(h=>h.code+' '+(100*h.fraction).toFixed(1)+'%').join(', '):'None':'Unavailable')).join(' · ')+(r.regulatory.reason?' · Review: '+r.regulatory.reason:'');
     b.append(audit);
    }
    list.append(b);
   }
   L.polygon(points,{...style,color:'#174c85',weight:3,fill:false}).addTo(layer);
   if(rows.length){
    line(fmt(rows.reduce((n,r)=>n+r.inside,0)*10.76391)+' sf of tax lots inside boundary');
    const inventory=HYZoning.areaInventory(rows);
    const metric=(m,n)=>m.n?fmt(m.sum)+(m.n<n?' ('+m.n+'/'+n+' lots reporting)':''):'Unknown';
    const existing=document.createElement('section');existing.id='area-inventory';
    const head=document.createElement('strong');head.textContent='Existing conditions';existing.append(head);
    const add=value=>{const p=document.createElement('p');p.textContent=value;existing.append(p)};
    if(inventory.full.count)add('Fully contained lots · '+metric(inventory.full.units,inventory.full.count)+' residential units · '+metric(inventory.full.building,inventory.full.count)+' sf building area');
    else add('No fully contained lots.');
    if(inventory.partial.count)add('Boundary lots (whole-lot context only) · '+metric(inventory.partial.units,inventory.partial.count)+' residential units · '+metric(inventory.partial.building,inventory.partial.count)+' sf building area. These are not assigned to the study area.');
    const detail=document.createElement('details'),label=document.createElement('summary');
    label.textContent='Land use within boundary';detail.append(label);
    const table=document.createElement('table');
    table.innerHTML='<thead><tr><th>Reported use</th><th>Lots (partial)</th><th>Land sf</th></tr></thead>';
    const body=table.createTBody();
    for(const group of inventory.landUses){
     const tr=body.insertRow();
     for(const v of [LOT_USES[group.code]||'Unknown',group.count+' ('+group.partial+')',fmt(group.sf)])tr.insertCell().textContent=v;
    }
    const caveat=document.createElement('small');
    caveat.textContent='Land area is measured inside the polygon using reported whole-lot land-use categories. It is not a building-use survey.';
    detail.append(table,caveat);existing.append(detail);results.append(existing);
    line('Reported zoning · '+([...zones].sort().join(', ')||'Unknown'));
    const review=rows.filter(r=>r.regulatory?.reason).length;
    line('Mapped geography review · '+(rows.length-review)+' of '+rows.length+' lots clear this limited spatial check'+(review?' · '+review+' require review':''),review?'incomplete':'');
    line('Zoning, overlays, special districts, MIH and limited height checked against the clipped lot. Clearance is not legal verification.');
    function files(records){
     enableFiles(!!records);DOM('study-save').disabled=!bridge.current;DOM('study-save').onclick=()=>saveScenario(bridge.current);
     if(!records)return;
     DOM('study-csv').onclick=()=>studyDownload('csv',studyCSV(records),'text/csv;charset=utf-8');
     DOM('study-geo').onclick=()=>{
      const key=DOM('study-geometry').value;
      const features=rows.map((r,i)=>window.turf.feature(r[key].geometry,{...records[i],geometry_basis:key==='hit'?'study_clip':'original_tax_lot'}));
      studyDownload('geojson',JSON.stringify(window.turf.featureCollection(features)),'application/geo+json');
     };
     DOM('study-save').onclick=()=>saveScenario(bridge.current);
    }
    const container=document.createElement('div');results.prepend(container);
    const data=bridge.current,t=window.turf,sketch=L.layerGroup().addTo(layer),committed=L.layerGroup().addTo(layer);
    let activeMode='',onClick,zoomWas;
    const handle=e=>{
     if(!activeMode||panel.hidden||e.target.closest('.leaflet-control,.leaflet-marker-icon,.leaflet-popup')||e.target.closest('#area-panel'))return;
     const q=map.mouseEventToLatLng(e);e.stopImmediatePropagation();e.preventDefault();onClick?.([q.lng,q.lat]);
    };
    let adapter={surface:root,coord(e){const p=map.mouseEventToLatLng(e);return [p.lng,p.lat]},attach(fn){onClick=fn;root.addEventListener('click',handle,true)},
     detach(){root.removeEventListener('click',handle,true);sketch.clearLayers();committed.clearLayers()},
     mode(next){if(!activeMode&&next){zoomWas=map.doubleClickZoom.enabled();map.doubleClickZoom.disable();map.closePopup()}if(activeMode&&!next&&zoomWas)map.doubleClickZoom.enable();activeMode=next;root.classList.toggle('ds-map-drawing',!!next)},
     draft(points,move){sketch.clearLayers();const ll=points.map(([x,y])=>[y,x]);
      if(ll.length>1)(ll.length>2?L.polygon:L.polyline)(ll,{...style,color:'#143e7c',weight:3,dashArray:'5 4',fillOpacity:.10}).addTo(sketch);
      ll.forEach((p,i)=>{const m=L.marker(p,{draggable:true,icon:L.divIcon({className:'ds-corner',iconSize:[14,14]})}).addTo(sketch);m.on('dragend',()=>{const q=m.getLatLng();move(i,[q.lng,q.lat])})});
     },
     plans(data){committed.clearLayers();
      for(const f of data.rings)if(f.geometry.type==='Point'){const [x,y]=f.geometry.coordinates;L.circleMarker([y,x],{...style,radius:7,fillOpacity:1,fillColor:'#123f90',color:'white'}).addTo(committed)}
      else L.geoJSON(f,{...style,style:{...style,color:'#2149b2',weight:2,dashArray:'6 4',fillOpacity:.07}}).addTo(committed);
      for(const r of data.rows){const d=data.plans.get(r.id);r.shape.setStyle({weight:data.overlays.has(r.id)?2.6:1.3,color:data.overlays.has(r.id)?'#e02174':r.part?'#b45309':d?data.colors.get(d):'#657785',fillColor:r.part?'#b45309':d?data.colors.get(d):'#8795a2',fillOpacity:d? .59:.22})}
      for(const op of HYDistrictStudio.state(data).ops)if(op.kind==='polygon')L.polygon(op.points.map(([x,y])=>[y,x]),{...style,color:data.colors.get(op.zone)||'#505b6a',weight:2,dashArray:'5 4',fill:false}).addTo(committed);
     }};
    studio=HYDistrictStudio.mount({host:container,data,t,adapter,onSave:()=>saveScenario(data)});
    const legacy=document.createElement('details');legacy.className='ds-legacy';const summary=document.createElement('summary');summary.textContent='Single-district capacity & soft sites';legacy.append(summary,areaScenario(rows,list,draft,partial||skipped,files));results.append(legacy,list);
    DOM('study-save').disabled=false;DOM('study-save').onclick=()=>saveScenario(data);
    // Keep scenario assignments intact even when the optional single-district analysis is opened.
    bridge.refresh=()=>studio?.refresh();
   }
 }
}

// The draft is session-only and survives vertex edits of the same study.
async function studyStreets(t,[w,s,e,n]){
 const bbox=JSON.stringify({xmin:w-.0025,ymin:s-.0025,xmax:e+.0025,ymax:n+.0025,spatialReference:{wkid:4326}});
 const url='https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/DCM_Street_Center_Line/FeatureServer/0/query';
 const data=await request(url,{...gisParams(bbox,'esriGeometryEnvelope'),where:"Feat_Type = 'Mapped_St'",outFields:'Street_NM,Streetwidth,Feat_Type,Feat_status,Record_ST',returnZ:false,returnM:false},undefined,{timeout:8000});
 if(HYGeo.incomplete(data))return [];
 return data.features.map(line=>({line,box:t.bbox(line)}));
}
function areaScenario(rows,list,draft,incomplete,files){
 const box=document.createElement('section');
 box.id='area-capacity';
 box.innerHTML='<strong>Proposed zoning</strong><div class="ac-selects"><label>District<select id="ac-zone"></select></label><label>Overlay<select id="ac-overlay"></select></label></div>'+
 '<label>Wide-street assumption<select id="ac-band"><option value="no">No wide-street increase</option><option value="yes">All within 100 ft of a wide street</option></select></label>'+
 '<div id="ac-report" aria-live="polite"></div>';
 const zone=box.querySelector('#ac-zone'),overlay=box.querySelector('#ac-overlay'),band=box.querySelector('#ac-band'),report=box.querySelector('#ac-report');
 zone.add(new Option('Choose…',''));
 for(const [name,items] of [['Residence',Object.keys(HYZoning.standardFAR)],['Commercial',HYZoning.districts.slice()],['Manufacturing',Object.keys(HYZoning.manufacturingFAR)]]){
  const group=document.createElement('optgroup');group.label=name;
  for(const code of items.sort((a,b)=>a.localeCompare(b,'en',{numeric:true})))group.append(new Option(code,code));
  zone.append(group);
 }
 overlay.add(new Option('None',''));
 for(const type of ['C1','C2'])for(let i=1;i<=5;i++)overlay.add(new Option(type+'-'+i,type+'-'+i));
 zone.value=draft.zone||'';overlay.value=draft.overlay||'';band.value=draft.band||'no';
 const fmt=v=>Number.isFinite(v)?Math.round(v).toLocaleString('en-US'):'—';
 const signed=v=>Number.isFinite(v)&&Math.round(v)>0?'+'+fmt(v):fmt(v);
 const names={residential:'Residential',commercial:'Commercial',facility:'Community facility'};
 const panel=document.createElement('section');panel.id='soft-sites';box.append(panel);
 panel.innerHTML='<strong>Soft sites · Housing potential</strong><p>Illustrative assumptions · Whole lots only</p><div class="soft-grid"></div><div role="status"></div>';
 const controls={},status=panel.lastElementChild;
 for(const [key,title,start,min,max] of [
  ['minArea','Minimum lot sf',5000,0],['maxBuilt','Max utilization %',50,0,100],
  ['maxUnits','Max existing homes',5,0],['sfPerHome','Residential sf/home',1000,1],
  ['share','Share realized %',100,0,100]]){
  const label=document.createElement('label'),input=document.createElement('input');
  label.textContent=title;
  Object.assign(input,{type:'number',required:true,min,id:'soft-'+key,value:draft[key]??start});
  input.max=max??numericInputs[key][1];draft[key]=input.value;
  controls[key]=input;label.append(input);panel.querySelector('.soft-grid').append(label);
  input.oninput=()=>{draft[key]=input.value;render()};
 }
 const method=document.createElement('details');
 method.innerHTML='<summary>How estimates work</summary>Utilization compares existing gross building area with proposed standard residential capacity. Lots must gain homes and pass all filters. Transport, institutional, open space, unresolved zoning and missing data are excluded. Each case assumes all residential floor area, rounding down per lot. Mapped baseline retains at least existing homes. Share realized scales both differences evenly across the same sites. No building fit, timing, market or displacement analysis. This is a sensitivity test, not a forecast.';
 panel.append(method);
 const summaryPanel=document.createElement('div');summaryPanel.id='study-summary';panel.before(summaryPanel);
 const ledger=document.createElement('details');ledger.id='study-ledger';box.append(ledger);
 let sort='bbl',direction=1,cacheKey,cached;
 function render(){
  summaryPanel.replaceChildren();ledger.replaceChildren();ledger.hidden=true;files(null);
  const d=zone.value;
  overlay.disabled=!d.startsWith('R');if(overlay.disabled)overlay.value='';
  band.disabled=!d;
  Object.assign(draft,{zone:d,overlay:overlay.value,band:band.value});
  report.replaceChildren();
  for(const el of list.querySelectorAll('.ac-lot'))el.remove();
  panel.hidden=!d;
  for(const row of rows)if(row.highlighted){
   row.highlighted=false;row.shape.setStyle({fillColor:row.part?'#b45309':'#00796b',fillOpacity:.36});
  }
  if(!d)return;
  const key=[d,overlay.value,band.value].join('|');
  if(cacheKey!==key){cached=HYZoning.areaCapacity(rows,d,overlay.value,band.value);cacheKey=key}
  const a=cached;
  function note(value,cls=''){const p=document.createElement('p');p.textContent=value;p.className=cls;report.append(p)}
  if(incomplete)note('Partial inventory · Only retrieved lots are included.','incomplete');
  note(d+(overlay.value?' / '+overlay.value:'')+' · '+fmt(a.area)+' sf modeled land','ac-title');
  if(a.target.conditional)note('MIH mapping review required. Hypothetical ceilings only. Capacity changes and housing estimates are unavailable.','incomplete');
  note('Hypothetical proposal across '+rows.length+' lots · Independent ceilings, not additive.');
  const cards=document.createElement('div');cards.className='ac-cards';report.append(cards);
  for(const [k,label] of Object.entries(names)){
   const card=document.createElement('div'),n=document.createElement('strong');
   n.textContent=fmt(a.totals[k].all)+' sf';
   card.append(label,n,k==='facility'&&a.target.variableFacility?'By CD · §33-121':(a.target[k]??'—')+' FAR');cards.append(card);
  }
  note('Theoretical capacity · Comparable clipped land only','ac-title');
  if(a.review)note(a.review+' lots excluded from comparisons. See Inspect lots for reasons.','incomplete');
  const table=document.createElement('table');
  table.innerHTML='<thead><tr><th>Use · sf</th><th>Mapped</th><th>Proposed</th><th>Change</th></tr></thead>';
  const body=table.createTBody();
  for(const [k,label] of Object.entries(names)){
   const t=a.totals[k],tr=body.insertRow();
   for(const v of [label+' ('+t.n+')',fmt(t.n?t.mapped:null),fmt(t.n?t.proposed:null),signed(t.delta)+(t.mapped>0?' ('+(100*t.delta/t.mapped).toFixed(1)+'%)':'')])tr.insertCell().textContent=v;
  }
  report.append(table);
  note('Counts in parentheses show comparable lots. Dashes mean unavailable. Changes use unrounded values.');
  const details=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Calculation assumptions';
  details.append(summary,'Each use FAR × reported lot area × share inside. '+a.estimated+' lots use measured area instead. The chosen district and overlay replace existing designations inside the polygon. Mapped baseline comparisons require a spatial match to PLUTO with a single district and either no overlay or a full overlay; unresolved, partial, overlapping or special/MIH/limited-height cases are flagged. Intersections permit at most 0.1 m² and 0.1% boundary tolerance. Residential uses standard FAR. Both cases use the selected street assumption. A zero for residential or commercial means no general capacity modeled for that use. Underlying district estimates exclude special rules, bonuses, building fit, development rights and eligibility checks. These are zoning scenarios, not projected construction or net additions to existing buildings.');
  report.append(details);
  status.replaceChildren();
  const valid=Object.values(controls).every(input=>input.validity.valid&&Number.isSafeInteger(input.valueAsNumber));
  const screen=valid?HYZoning.screenHousing(rows,a,Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.valueAsNumber]))):null;
  if(screen){
   const records=studyRecords(rows,a,screen,draft,incomplete);
   files(records);
   const total=a.totals.residential;
   const screened=records.filter(r=>r.soft_site);
   const sum=k=>screened.reduce((n,r)=>n+r[k],0);
   const summary=document.createElement('strong');
   summary.textContent=screen.count+' soft sites · '+(rows.length-screen.count)+' excluded · '+a.review+' zoning reviews';
   summaryPanel.append(summary);
   const line=value=>{const p=document.createElement('p');p.textContent=value;summaryPanel.append(p)};
   line('Standard residential ZFA · '+total.n+' comparable tax lots including clipped portions · '+fmt(total.n?total.mapped:null)+' → '+fmt(total.n?total.proposed:null)+' sf ('+signed(total.delta)+')');
   if(screen.count){
    line('Screened whole lots · '+fmt(sum('mapped_residential_sf'))+' → '+fmt(sum('proposed_residential_sf'))+' sf · '+signed(sum('delta_residential_sf'))+' sf');
    line('Illustrative at '+draft.share+'% · '+signed(screen.uplift)+' homes vs mapped · '+signed(screen.net)+' vs observed');
   }
   line('Tax lots may differ from legal zoning lots. Modeled gross area may differ from zoning floor area (ZFA). No forecast or CEQR scenario.');
   const head=document.createElement('summary');head.textContent='Parcel results & FAR sources';
   const wrap=document.createElement('div'),table=document.createElement('table');
   wrap.append(table);ledger.append(head,wrap);ledger.hidden=false;
   const header=table.createTHead().insertRow(),body=table.createTBody();
   function populate(){
    body.replaceChildren();
    const order=records.map((_,i)=>i).sort((i,j)=>{
     const x=records[i][sort],y=records[j][sort];
     return x==null?y==null?0:1:y==null?-1:direction*(typeof x==='number'?x-y:String(x).localeCompare(String(y)));
    });
    for(const i of order){
     const r=records[i],tr=body.insertRow();
     const trace=document.createElement('details'),heading=document.createElement('summary');
     heading.textContent=r.bbl;trace.append(heading);tr.insertCell().append(trace);
     trace.ontoggle=()=>{
      if(!trace.open||trace.childElementCount>1)return;
      const l=a.lots[i];
      const info=document.createElement('p');
      info.textContent=(r.lot_sf>0?r.lot_sf+' sf × '+(100*r.inside_fraction).toFixed(3)+'%':'Measured intersection')+' · CD '+(r.community_district??'unknown')+' · '+(r.review_flags||'Limited map check only');
      trace.append(info);
      for(const [label,code,o,rates] of [['Mapped',r.mapped_zone,r.mapped_overlay,l.base],['User proposal',d,draft.overlay,l.proposed]]){
       const title=document.createElement('strong');title.textContent=label+' · '+(code||'unknown')+' '+o+(rates?.eq&&rates.eq!==code?' → '+rates.eq:'');trace.append(title);
       for(const c of HYZoning.capacityTrace(code,o,draft.band,l.size,rates)){
        const p=document.createElement('p');
        p.textContent=c.condition+' · '+(c.sf===null?'Unavailable':c.far+' FAR × '+l.size.toFixed(2)+' sf = '+fmt(c.sf)+' sf')+' · '+c.status+' ';
        if(c.href){const link=document.createElement('a');link.href=c.href;link.target='_blank';link.rel='noopener noreferrer';link.textContent='ZR §'+c.section;p.append(link)}
        trace.append(p);
       }
      }
      trace.append('Street band is a user assumption. Separate alternatives. Qualifying housing and mixed-use eligibility excluded.');
     };
     for(const value of [fmt(r.whole_units),fmt(r.mapped_residential_sf),fmt(r.proposed_residential_sf),signed(r.delta_residential_sf),r.excluded_reason||'Soft site'])tr.insertCell().textContent=value;
    }
   }
   for(const [field,name] of [['bbl','BBL / FAR'],['whole_units','Units'],['mapped_residential_sf','Mapped sf'],['proposed_residential_sf','Proposed sf'],['delta_residential_sf','Δ sf'],['excluded_reason','Screen']]){
    const b=document.createElement('button');b.textContent=name+' ↕';
    b.onclick=()=>{direction=sort===field?-direction:1;sort=field;populate()};header.insertCell().append(b);
   }
   ledger.ontoggle=()=>{if(ledger.open&&!body.rows.length)populate()};
   if(ledger.open)populate();
  }
  function line(message){const el=document.createElement('p');el.textContent=message;status.append(el)}
  if(!valid)line('Enter whole numbers within the indicated limits. Percentages must be 0–100.');
  else if(a.target.conditional)line('Housing estimates withheld pending proposed MIH mapping review.');
  else if(a.review===rows.length)line('Housing estimates unavailable. All lots require review.');
  else{
   line((incomplete?'Partial inventory · ':'')+screen.count+' of '+rows.length+' lots qualify · Purple on map');
   if(screen.count){
    line('Homes at full buildout · Existing '+fmt(screen.existing)+' / Mapped '+fmt(screen.mapped)+' / Proposed '+fmt(screen.proposed));
    line('At '+controls.share.value+'% realization · '+signed(screen.net)+' homes vs today · '+signed(screen.uplift)+' vs mapped baseline');
    const preview=document.createElement('button');
    preview.id='soft-preview';preview.textContent='View full buildout in 3D';
    status.append(preview);
    line('Tap a 3D proposal for assumptions. Purple · Street walls along matched frontages, width-based setbacks and modeled yards. Assumes attached housing, ordinary sites and 10 ft floors. Amber · Generic inset sketch where frontage or bulk is unresolved. Check actual street lines, exceptions and site conditions. Realization % affects totals only.');
    preview.onclick=async()=>{
     preview.disabled=true;preview.textContent='Matching mapped streets…';
     const limits=HYZoning.districtLimits(d,overlay.value,band.value);
     const features=[],ids=[];
     const bounds=window.turf.bbox(window.turf.featureCollection(rows.map(r=>r.hit)));
     const streets=await studyStreets(window.turf,bounds).catch(()=>[]);
     const stale=()=>!preview.isConnected||panel.hidden||DOM('area-panel').hidden;
     function reset(){preview.disabled=false;preview.textContent='View full buildout in 3D'}
     if(stale())return reset();
     let fitted=0,budget=0,matched=0,processed=0;
     for(let i=0;i<rows.length;i++){
      if(screen.sites[i].reason)continue;
      const f=rows[i].f,sf=a.lots[i].size*a.target.residential;
      budget+=sf;
      try{
       const layers=HYZoning.frontageSite(window.turf,f,limits,a.lots[i].size,streets)??HYZoning.sketchSite(window.turf,f,limits,sf);
       const fit=layers.reduce((n,l)=>n+l.properties.sf,0);
       const roof=layers.reduce((h,l)=>Math.max(h,l.properties.high/.3048),0);
       for(const l of layers)Object.assign(l.properties,{fit,roof,ceiling:sf,homes:screen.sites[i].proposed});
       if(layers[0]?.properties.matched)matched++;
       if(layers.length){
        features.push(...layers);ids.push(String(f.properties.BBL));
        fitted+=fit;
       }
      }catch{ /* Unusable geometry stays in the reported denominator. */ }
      if(++processed%5===0){
       preview.textContent='Modeling '+processed+' / '+screen.count;
       await new Promise(resolve=>setTimeout(resolve,0));
       if(stale())return reset();
      }
     }
     reset();
     if(!features.length){preview.textContent='No complete floor plates fit';preview.disabled=true;return}
     const scenario={features,ids,bounds,title:d+' · '+ids.length+' of '+screen.count+' soft sites'+(incomplete?' · Partial inventory':''),
      label:fmt(fitted)+' of '+fmt(budget)+' sf fit · '+matched+' frontage matched (purple) · '+(ids.length-matched)+' generic (amber)'};
     window.openNeighborhood({scenario,zoomOffset:0,camera:{center:[map.getCenter().lng,map.getCenter().lat],zoom:16,pitch:48}},()=>{});
    };
   }else line('Inspect lots for exclusion reasons.');
  }
  const buttons=list.querySelectorAll('button');
  a.lots.forEach((lot,i)=>{
   const detail=document.createElement('small');detail.className='ac-lot';
   detail.textContent=fmt(lot.size)+' sf land · '+(lot.reason?lot.reason+' · No comparison':'Change in sf · Res '+signed(lot.change.residential)+' / Comm '+signed(lot.change.commercial)+' / CF '+signed(lot.change.facility));
   const site=screen?.sites[i];
   if(site&&!site.reason){rows[i].highlighted=true;rows[i].shape.setStyle({fillColor:'#7728cb',fillOpacity:.76})}
   if(site)detail.textContent+=' · '+(site.reason?'Excluded · '+site.reason:'Soft site · '+site.existing+' existing / '+site.mapped+' mapped / '+site.proposed+' proposed homes');
   buttons[i].append(detail);
  });
 }
 for(const input of [zone,overlay,band])input.onchange=render;
 render();return box;
}

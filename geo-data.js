/* Public geographic source contracts and conservative parcel/building selection. */
const HYGeo=(()=>{
 'use strict';
 const buildingsURL='https://services6.arcgis.com/yG5s3afENB5iO9fj/ArcGIS/rest/services/BUILDING_view/FeatureServer/0/query';
 const buildingFields='OBJECTID,DOITT_ID,BIN,BASE_BBL,MAPPLUTO_BBL,HEIGHT_ROOF,FEATURE_CODE,GROUND_ELEVATION,LAST_EDITED_DATE';
 const bbl=value=>{const s=String(value??'').trim();return /^[1-5]\d{9}(?:\.0+)?$/.test(s)?s.slice(0,10):null};
 // Normalize only explicit search input. Provider IDs keep strict validation.
 function searchBBL(value){
  const text=String(value??'').trim();
  if(/^[1-5]\d{9}$/.test(text))return text;
  const parts=text.match(/^([1-5])\s*([-\/])\s*(\d{1,5})\s*\2\s*(\d{1,4})$/);
  return parts?parts[1]+parts[3].padStart(5,'0')+parts[4].padStart(4,'0'):null;
 }
 function ringValid(ring){
  if(!Array.isArray(ring)||ring.length<4||!ring.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90))return false;
  const [x,y]=ring[0],last=ring.at(-1);
  if(x!==last[0]||y!==last[1])return false;
  // Translate before evaluating the area to avoid cancellation at real longitudes.
  return Math.abs(ring.slice(1).reduce((sum,p,i)=>sum+(ring[i][0]-x)*(p[1]-y)-(p[0]-x)*(ring[i][1]-y),0))>0;
 }
 const validPolygon=g=>g?.type==='Polygon'?Array.isArray(g.coordinates)&&g.coordinates.length>0&&g.coordinates.every(ringValid):g?.type==='MultiPolygon'&&Array.isArray(g.coordinates)&&g.coordinates.length>0&&g.coordinates.every(p=>Array.isArray(p)&&p.length>0&&p.every(ringValid));
 const validParcel=f=>!!bbl(f?.properties?.BBL)&&validPolygon(f.geometry);
 const incomplete=data=>!Array.isArray(data?.features)||!!(data.exceededTransferLimit||data.properties?.exceededTransferLimit);
 function resolveParcel(data,requested=null){
  if(incomplete(data))throw Error('Incomplete MapPLUTO results. Try again or search by BBL.');
  const id=bbl(requested),unique=new Map();
  if(requested!=null&&!id)throw Error('Invalid BBL.');
  for(const f of data.features){
   if(!validParcel(f))continue;
   const key=bbl(f.properties.BBL);
   if(id&&key!==id)continue;
   if(unique.has(key)&&JSON.stringify(unique.get(key).geometry)!==JSON.stringify(f.geometry))throw Error('Conflicting geometries for this tax lot. Verify the boundary.');
   unique.set(key,f);
  }
  if(!unique.size)throw Error(id?'No exact MapPLUTO parcel found for this BBL.':'No mapped tax lot at this location.');
  if(unique.size!==1)throw Error('More than one tax lot here. Tap inside a lot or search by BBL.');
  return unique.values().next().value;
 }
 const buildingBBL=p=>bbl(p?.MAPPLUTO_BBL??p?.MPLUTO_BBL)||bbl(p?.BASE_BBL);
 // Display classes only. These breaks are unrelated to zoning height limits.
 const roofBands=[
  {label:'Under 40 ft',color:'#b8dcd6'},
  {label:'40 to <80 ft',color:'#60adaf'},
  {label:'80 to <150 ft',color:'#316b92'},
  {label:'150 ft and up',color:'#302d63'},
  {label:'Unavailable',color:'#a5a3aa'}
 ];
 function roofInfo(p={}){
  const code=Number(p.FEATURE_CODE??p.FEAT_CODE);
  const excluded=[1003,1005,5100].includes(code);
  const height=Number(p.HEIGHT_ROOF??p.HEIGHTROOF);
  const feet=!excluded&&Number.isFinite(height)&&height>0?height:null;
  const band=roofBands[feet===null?4:feet<40?0:feet<80?1:feet<150?2:3];
  return {feet,band,excluded};
 }
 function building(f){
  if(!validPolygon(f?.geometry))return null;
  const p=f.properties||{},code=Number(p.FEATURE_CODE??p.FEAT_CODE);
  // OTI code 1003 is a placeholder, 1005 temporary, 5100 under construction.
  const {feet,excluded}=roofInfo(p);
  if(excluded)return null;
  return {type:'Feature',geometry:f.geometry,properties:{id:p.DOITT_ID||p.OBJECTID||p.FID||f.id||null,low:0,high:feet===null?0:feet*.3048,heightFeet:feet,BASE_BBL:bbl(p.BASE_BBL),MAPPLUTO_BBL:bbl(p.MAPPLUTO_BBL??p.MPLUTO_BBL),featureCode:Number.isFinite(code)?code:null}};
 }
 function classifyBuildings(turf,lot,features){
  const members=new Set((lot.properties.MemberBBLs||[lot.properties.BBL]).map(bbl).filter(Boolean));
  const existing=[],neighbors=[],seen=new Set();let uncertain=0,spatial=0;
  for(const raw of features){
   const f=building(raw);if(!f)continue;
   const p=f.properties,key=p.id!=null?'id:'+p.id:JSON.stringify(f.geometry);
   if(seen.has(key))continue;seen.add(key);
   let overlap=0,total=0;
   try{total=turf.area(f);const intersection=turf.intersect(turf.featureCollection([lot,f]));overlap=intersection?turf.area(intersection):0}catch{/* Invalid or non-intersecting geometry is not a confirmed match. */}
   const id=buildingBBL(p);
   const matched=!!id&&members.has(id);
   // A billing BBL is authoritative for MapPLUTO association, but remote or
   // conflicting geometry must not inflate the selected parcel's roof height.
   if(matched&&overlap>0.1){existing.push(f);continue}
   if(!id&&total>0&&overlap/total>=.5){spatial++;existing.push({...f,properties:{...p,spatialEstimate:true}});continue}
   if(matched||overlap>0.1)uncertain++;
   neighbors.push(f);
  }
  return {existing,neighbors,uncertain,spatial,heights:existing.filter(f=>!f.properties.spatialEstimate).map(f=>f.properties.heightFeet).filter(h=>h!==null)};
 }
 function roofSummary({existing,heights},partial,members=[]){
  const tallest=heights.length?Math.max(...heights):null;
  const missing=existing.some(f=>!f.properties.spatialEstimate&&f.properties.heightFeet===null);
  // MapPLUTO buildings and OTI footprints need not correspond one-to-one.
  // Treat a shortfall as uncertainty, never as evidence of a specific height.
  const counts=new Map();
  for(const f of existing){
   if(f.properties.spatialEstimate)continue;
   const id=buildingBBL(f.properties);
   if(id)counts.set(id,(counts.get(id)||0)+1);
  }
  let shortfallLots=0;
  for(const {properties:p} of members){
   const count=Number(p.NumBldgs);
   const expected=Number.isInteger(count)&&count>0?count:
    Number(p.BldgArea)>0||Number(p.BuiltFAR)>0?1:0;
   if((counts.get(bbl(p.BBL))||0)<expected)shortfallLots++;
  }
  return {tallest,shortfallLots,comparable:partial||missing||shortfallLots>0?null:tallest};
 }
 function blockLot(value){
  const id=bbl(value);
  return id?Number(id.slice(1,6))+' / '+Number(id.slice(6)):null;
 }
 function linkedBBL(hash){
  return /^#bbl=[1-5]\d{9}$/.test(hash)?hash.slice(5):null;
 }
 return {roofBands,roofInfo,blockLot,linkedBBL,searchBBL,roofSummary,buildingsURL,buildingFields,bbl,validPolygon,validParcel,incomplete,resolveParcel,buildingBBL,building,classifyBuildings};
})();
if(typeof module!=='undefined')module.exports=HYGeo;

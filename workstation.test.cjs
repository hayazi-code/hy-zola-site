const test=require('node:test'),assert=require('node:assert/strict');
const t=require('./node_modules/@turf/turf/turf.min.js');
const z=global.HYZoning=require('./zoning'),ds=require('./district-studio');
function lot(x=0,w=50){
 const f=t.bboxPolygon([-74+x/276000,40.7,-74+(x+w)/276000,40.7+100/365000]);
 f.properties={LotArea:w*100,ZoneDist1:'R6A',UnitsRes:2};
 return {id:String(1000010001+x),whole:t.area(f),inside:t.area(f),f,hit:f,regulatory:{reason:''}};
}
// https://zr.planning.nyc.gov/article-ii/chapter-3/23-22 and 23-432
// General facilities §24-11, overlays §33-121, commercial §§33-122/123, 34-112.
test('standard, qualifying and separate use ceilings on 5,000 sf',()=>{
 for(const [d,o,eq,res,q,c,cf,base,roof] of [
 ['R6A','C2-4','R6A',15000,19500,10000,15000,65,75],
 ['R7A','','R7A',20000,25050,0,20000,75,85],
 ['C4-4D','','R8A',30100,36000,17000,32500,95,125]]){
 const l=z.districtLimits(d,o);
 assert.deepEqual([l.eq,...[l.residential,l.qualifying,l.commercial,l.facility].map(x=>Math.round(x*5000)),...l.standard],[eq,res,q,c,cf,base,roof]);
 }
});
test('§§23-342, 362, 433 attached interior lot thresholds',()=>{
 for(const [width,street,yard,step] of [[39,74,30,15],[40,75,20,10]]){
 const r=z.rules({type:'interior',width,street});assert.deepEqual([r.low,r.high,r.step,r.coverage],[yard,30,step,.8]);
 }
 assert.equal(z.rules({type:'corner'}).coverage,1);
 assert.equal(z.distanceBandLimits('R6','',.25).residential.toFixed(2),'2.40');
});
test('slivers rejected, fitted floors supported, no residual rooftop or gaps',()=>{
 const l=z.districtLimits('R7A','');
 assert.equal(z.sketchSite(t,lot(0,9).f,l,9000).length,0);
 const line=t.lineString([[-74.001,40.7-30/365000],[-73.999,40.7-30/365000]],{Street_NM:'Test',Feat_Type:'Mapped_St',Streetwidth:60});
 const fit=ds.fitSite(t,lot(),'R7A','',{strict:true},[{line,box:t.bbox(line)}]);
 assert.ok(fit.sf>0&&fit.sf<=20000,fit.status);
 let top=0,prior;
 for(const f of fit.mass){
 assert.equal(f.properties.low,top);top=f.properties.high;
 if(prior)assert.ok(t.area(t.difference(t.featureCollection([f,prior]))||t.featureCollection([]))<.001);
 prior=f;
 }
 assert.equal(ds.fitSite(t,{...lot(),split:true},'R7A','',{},[]).allowSketch,false);
});
test('exclusion retains zoning, selective assembly, history and reload',()=>{
 const rows=[0,50,100,150,200].map(x=>lot(x)),ids=rows.map(r=>r.id),data={rows};
 ds.change(data,[{kind:'lots',ids,zone:'R7A'}]);
 ds.change(data,data.studio.ops);
 Object.assign(data.studio,{groups:[ids.slice(0,3)],excluded:[ids[4]]});
 ds.derive(data,t);
 assert.equal(data.plans.size,5);assert.equal(ds.estimate(data).units,80);
 const restored=ds.restore({rows},ds.snapshot(data),t);
 const jobs=ds.jobs(restored,t);
 assert.equal(jobs.length,2);assert.equal(jobs.find(j=>j.members.length===3).r.f.properties.LotArea,15000);
 ds.history(data,false);ds.derive(data,t);assert.equal(ds.estimate(data).units,100);
 ds.history(data,true);ds.derive(data,t);assert.equal(ds.estimate(data).sf,80000);
});
test('vertex and segment snapping',()=>{
 const p=([x,y])=>({x,y}),f=t.bboxPolygon([0,0,60,60]);
 assert.deepEqual(ds.snap([2,3],p,[['Lot',f]]).point,[0,0]);
 assert.deepEqual(ds.snap([31,4],p,[['Proposal',f]]).point.map(n=>+n.toFixed(9)),[31,0]);
});
test('§23-431(b) short street wall reaches roof, fallback limited to unresolved frontage',()=>{
 const line=t.lineString([[-74.001,40.7-30/365000],[-73.999,40.7-30/365000]],{Street_NM:'Example',Feat_Type:'Mapped_St',Streetwidth:60});
 const r=lot(),fit=ds.fitSite(t,r,'R6A','',{strict:true},[{line,box:t.bbox(line)}]);
 assert.equal(fit.roof,30);assert.equal(fit.wall,fit.roof);
 assert.ok(ds.fitSite(t,r,'R6A','',{strict:true},[]).allowSketch);
 r.regulatory.reason='Split zoning';
 assert.equal(ds.fitSite(t,r,'R6A','',{strict:true},[]).allowSketch,false);
});
test('split portions use prorated area, superseding edits do not double-count',()=>{
 const row=lot(),data={rows:[row]},half=lot(0,25).f.geometry.coordinates[0].slice(0,-1);
 ds.change(data,[{kind:'lots',zone:'R6A',ids:[row.id]},{kind:'polygon',zone:'R7A',method:'exact',points:half}]);
 ds.derive(data,t);
 assert.equal(data.sites.length,2);
 assert.equal(Math.round(ds.estimate(data).sf),17500);
 assert.equal(ds.estimate(data).delta,null);
});
test('separate groups and mapped inclusion survive saved scenario',()=>{
 const rows=[0,50,100,150,200].map(x=>lot(x)),ids=rows.map(r=>r.id),data={rows};
 Object.assign(ds.state(data),{included:ids,groups:[ids.slice(0,2),ids.slice(2,4)]});
 ds.restore(data,ds.snapshot(data),t);
 assert.equal(data.faces.length,0);
 assert.deepEqual(ds.jobs(data,t).map(j=>j.members.length).sort(),[1,2,2]);
 assert.throws(()=>ds.restore(data,{...ds.snapshot(data),groups:[ids,ids]},t));
});

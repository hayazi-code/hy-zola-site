/* Neighborhood explorer and parcel design study. Source heights in feet, MapLibre heights in metres. */
(() => {
'use strict';
const {standardFAR,legacyQH,districtLimits}=HYZoning;
const gl='node_modules/maplibre-gl/dist/maplibre-gl';
const footprints=HYGeo.buildingsURL;
const scripts=new Map();
function loadScript(src){
 if(!scripts.has(src))scripts.set(src,new Promise((resolve,reject)=>{
  const tag=document.createElement('script');
  tag.src=src;tag.onload=resolve;
  tag.onerror=()=>{tag.remove();scripts.delete(src);reject(Error('3D libraries unavailable. Reload the page and try again.'))};
  document.head.append(tag);
 }));
 return scripts.get(src);
}
function dependencies(parcel){
 if(!document.getElementById('s-maplibre-css')){
  const css=document.createElement('link');
  css.id='s-maplibre-css';css.rel='stylesheet';css.href=gl+'.css';
  css.onerror=()=>css.remove();document.head.append(css);
 }
 const required=[loadScript(gl+'.js')];
 if(parcel)required.push(loadScript('node_modules/@turf/turf/turf.min.js'));
 return Promise.all(required);
}
const format=n=>Math.round(n).toLocaleString('en-US');
const dialog=document.createElement('dialog');
dialog.id='study';
dialog.setAttribute('aria-label','3D zoning comparison');
dialog.innerHTML=`
<div class="s-head"><div><small id="s-mode"></small><strong id="s-title"></strong></div><div class="s-head-actions"><button id="s-neighborhood-back" hidden>3D map</button><button id="s-focus" hidden aria-expanded="true" aria-controls="s-tools">Map focus</button><button id="s-close" autofocus>Back to 2D</button></div></div>
<div class="s-stage"><div id="s-map"></div>
<div id="s-reference-map" aria-label="Existing buildings, synchronized view" hidden></div>
<div id="s-reference-label" class="s-compare-label" hidden>Existing conditions</div>
<div id="s-proposal-label" class="s-compare-label" hidden>Hypothetical proposal · drag here to navigate both</div>
<div class="s-camera" id="s-parcel-camera" role="group" aria-label="Camera controls"><button id="s-study-block">Study area</button><button id="s-switch-lot" aria-pressed="false" disabled>Select lot</button><button id="s-home">Recenter</button><button id="s-plan">Top</button><button id="s-spin" aria-label="Rotate 45 degrees">↻ 45°</button><label>Tilt <input id="s-tilt" type="range" min="0" max="75" value="55"></label></div>
<div class="s-camera" id="s-neighborhood-camera" role="group" aria-label="Camera controls" hidden><button id="s-select-lot" aria-pressed="false" disabled>Select lot</button><button id="s-north">North up</button><button id="s-top">Top-down</button><button id="s-oblique">Oblique</button></div>
<div class="s-info"><div id="s-ground-hint" role="status" hidden></div><div id="s-pick" role="status" hidden></div><div id="s-status" role="status">Loading 3D…</div></div></div>
<div class="s-tools" id="s-tools">
<details id="s-assembly"><summary>Zoning lot assembly <span id="s-lot-count"></span></summary>
<div id="s-members"></div>
<label>Add adjacent tax lot by BBL<input id="s-add-bbl" type="text" inputmode="numeric" maxlength="10" placeholder="10-digit BBL"></label>
<div class="s-assembly-actions"><button id="s-add-lot">Add lot</button><button id="s-add-map">Pick on map</button></div>
<small id="s-assembly-status" role="status">Conceptual assembly only. Legal zoning lot status must be verified.</small>
<label>Legal zoning lot basis<select id="s-legal"><option value="unknown">Not verified</option><option value="fee">Single fee ownership · §12-10(c)</option><option value="declaration">Recorded declaration · §12-10(d)</option><option value="historical">Historical lot of record · §12-10(a)/(b)</option></select></label>
<small>Document title, parties in interest and recorded metes and bounds. Selection does not establish legal status.</small>
</details>
<label>Hypothetical zoning district<select id="s-scenario">
<option value="mapped">Select a district…</option>
<optgroup label="Residential">${Object.keys(standardFAR).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(d=>'<option value="'+d+'">'+d+'</option>').join('')}</optgroup>
${Array.from({length:8},(_,i)=>{
 const group='C'+(i+1);
 return '<optgroup label="'+group+' · Commercial">'+HYZoning.districts.filter(d=>d.startsWith(group)).map(d=>'<option value="'+d+'">'+d+'</option>').join('')+'</optgroup>';
}).join('')}
<optgroup label="Manufacturing · general FAR only">${Object.keys(HYZoning.manufacturingFAR).map(d=>'<option value="'+d+'">'+d+'</option>').join('')}</optgroup>
<option value="custom">Other district · manual</option>
</select></label>
<small>Illustrative scenario only. A selected district does not indicate planned or pending changes to this property.</small>
<div id="s-constraint-state" role="status" hidden></div>
<details id="s-assumptions" hidden><summary id="s-assumptions-title">Assumptions &amp; zoning review</summary><div id="s-assumptions-content"></div></details>
<label id="s-other" hidden>District name<input id="s-custom" maxlength="25" placeholder="Manual assumptions"></label>
<label id="s-overlay-label">Commercial overlay<select id="s-overlay"><option value="">None</option>${['C1','C2'].flatMap(c=>[1,2,3,4,5].map(i=>'<option>'+c+'-'+i+'</option>')).join('')}</select></label>
<small id="s-overlay-help"></small>
<div id="s-program">
<label>Building use<select id="s-use">
<option value="residential">Residential</option>
<option value="commercial">Commercial</option>
<option value="industrial">Manufacturing / industrial</option>
<option value="facility">Community facility</option>
<option value="mixed">Mixed-use development with housing</option>
</select></label>
<div id="s-mix" class="s-grid" hidden><label>Commercial floors<input type="number" min="0" max="99" id="s-shops"></label><label>Facility floors<input type="number" min="0" max="99" id="s-services"></label></div>
<label id="s-housing-label">Housing scenario<select id="s-housing">
<option value="standard">Standard residences</option>
<option value="qualifying">Qualifying affordable or senior housing</option>
<option value="quality">Quality Housing · historical FAR</option>
</select></label>
<label id="s-quality-label" hidden>Quality Housing FAR<input id="s-quality" type="number" min="0" max="100" step="any" placeholder="Enter verified FAR"></label>
<label id="s-r8-program-label" hidden>R8 enhanced qualifying program<select id="s-r8-program"><option value="">Ordinary qualifying limits</option><option value="uap">Universal Affordability Preference (verified)</option><option value="senior">Qualifying senior housing (verified)</option></select></label>
<div id="s-caps"></div>
<small id="s-basis"></small>
<label id="s-qualify-label" hidden><input type="checkbox" id="s-qualify"> Eligibility checked (optional; selection assumes eligibility)</label>
</div>
 <div id="s-views"><button id="s-before">Existing</button><button id="s-envelope">Envelope</button><button id="s-after">Proposed</button><button id="s-both">Overlay</button><button id="s-split" title="Show existing and proposed buildings at matching camera angles">Side by side</button></div>
<section id="s-compare" hidden>
<div class="compare-actions"><button id="s-pin">Pin proposal A</button><button id="s-unpin" hidden>Clear A</button></div>
<small id="s-compare-tip">Pin this design, then change the district or massing to compare a second proposal on the same site.</small>
<table id="s-deltas" hidden><thead><tr><th>Modeled</th><th>A</th><th>B</th><th>B − A</th></tr></thead><tbody></tbody></table>
</section>
<section id="s-capacity" hidden aria-label="Redevelopment capacity">
 <strong>Capacity comparison</strong>
 <label id="s-capacity-target">Target FAR<input id="s-far" type="number" min="0" max="100" step="any"></label>
 <div id="s-capacity-bars"></div>
 <small id="s-capacity-detail"></small>
 <small>Reported building area and conceptual gross floor plates are not verified zoning floor area.</small>
 </section>
 <div id="s-result" aria-live="polite"></div><p id="s-description" hidden></p>
<section id="s-bulk" hidden>
<strong>Height and setback regulations</strong>
<div>Minimum base height <b id="s-minbase"></b></div>
<div>Maximum base height <b id="s-maxbase"></b></div>
<div>Maximum building height <b id="s-maxheight"></b></div>
<small id="s-bulk-note"></small>
</section>

<section id="s-parkway" hidden>
<strong>Frontage review</strong>
<p id="s-parkway-text" role="status"></p>
<label id="s-segment-label">Eastern Parkway frontage
<select id="s-segment"><option value="">Segment not verified</option><option value="inside">Washington Ave to Rockaway Ave · Apply 30 ft</option><option value="outside">Outside this segment</option></select>
</label>
<a id="s-east-link" href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-442" target="_blank" rel="noopener">ZR §23-442</a>
<a id="s-op-link" href="https://zr.planning.nyc.gov/article-xi/chapter-3" target="_blank" rel="noopener">ZR Chapter 113</a>
</section>
<small id="s-summary"></small><small id="s-references"></small><small id="s-review" role="status"></small>
<details id="s-analysis" hidden><summary>Zoning Analysis</summary>
<p id="s-analysis-context"></p>
<p>Checks compare modeled dimensions and gross plates with encoded limits only. A result within a limit does not establish zoning compliance. Missing facts require verification. Unimplemented checks are marked “Not modeled”.</p>
<div class="s-review-scroll" role="region" aria-label="Regulatory comparisons" tabindex="0">
<table id="s-analysis-table"><thead><tr><th>Regulation</th><th>Applicable requirement</th><th>Modeled value</th><th>Review status</th><th>Zoning Resolution reference</th></tr></thead><tbody id="s-analysis-rows"></tbody></table></div>
</details>
<details id="s-site"><summary>Site &amp; street conditions</summary>
<label>Primary frontage (matched edges highlighted)<select id="s-edge"></select></label>
<small id="s-match"></small><small id="s-frontages"></small><small id="s-layout"></small>
<label><input type="checkbox" id="s-width-layer"> Show street widths &amp; 100-ft band</label>
<small id="s-width-legend" hidden>Gold: wide streets · Blue: narrow streets · Gold fill: mapped-line distance band · Gray fill: centerline estimate</small>
<small id="s-band-note"></small>
<label><input type="checkbox" id="s-site-confirm"> Mark site assumptions as checked (optional)</label>
<label id="s-lineup-label" hidden>Verified street-wall line-up · ft from street line<input type="number" id="s-lineup" min="0" max="15" step="any" placeholder="Confirm adjacent buildings"></label>
<small id="s-lineup-note"></small>
<label id="s-partial-label" hidden>Confirmed rear boundary adjoining rear lot line<select id="s-partial"><option value="">Not verified</option></select></label>
<details id="s-rear-detail"><summary>Identify actual rear lot lines</summary><p class="s-helper">Select every confirmed rear boundary to clip yards along those segments, rather than using a single estimated rear depth. Unchecked uses the automatic approximation. Not a legal determination.</p><div id="s-rear-edges"></div></details>
<label id="s-shallow-label" hidden><input type="checkbox" id="s-shallow"> Shallow through-lot depth unchanged since 12/15/1961 (§23-343)</label>
<div class="s-grid"><label>Street width · ft<input type="number" min="1" max="999" step="any" id="s-width" placeholder="Unknown"></label>
<label>Lot width · ft<input type="number" min="1" step="any" id="s-front" placeholder="Unknown"></label></div>
<label>Lot type<select id="s-type"><option value="unknown">Unknown · assume interior</option><option value="interior">Interior</option><option value="corner">Corner</option><option value="through">Through</option></select></label>
<label>Building form<select id="s-form"><option value="attached">Attached / semi-detached</option><option value="detached">Detached / zero lot line</option></select></label>
<label id="s-distance">100-ft wide-street distance<select id="s-near"><option value="unknown">Unknown · lower limits</option><option value="yes">Entire lot within band</option><option value="mixed">Lot crosses band</option><option value="no">Beyond band</option></select></label>
<label>Residential coverage basis<select id="s-siteclass"><option value="standard">Standard</option><option value="eligible">§23-434 eligible site</option><option value="large">§23-434 eligible large site</option></select></label>
<small>MapPLUTO frontage is a starting estimate. Confirm zoning lot dimensions and mapped street width. Site changes restore yard and setback defaults.</small>
</details>
<details id="s-regulatory"><summary>District boundaries &amp; special regulations</summary>
<label>Lower-density district boundary check<select id="s-transition-edge"><option value="">Not confirmed</option><option value="none">Confirmed no applicable boundary</option></select></label>
<label>Adjacent district<select id="s-transition-zone"><option value="R1">R1</option><option value="R2">R2</option><option value="R3">R3</option><option value="R4">R4</option><option value="R5">R5</option></select></label>
<label>Adjacent site status<select id="s-transition-status"><option value="">Unknown · no automatic transition</option><option value="standard">Non-qualifying residential site</option><option value="qualifying">Qualifying residential site</option></select></label>
<small id="s-transition-note"></small>
<small>Confirm mapped district boundary coincides with selected lot line and actual lot width. <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-443" target="_blank" rel="noopener">ZR §23-443(d)</a></small>
<label>Confirmed Limited Height District<select id="s-lh"><option value="">None / not verified</option><option value="LH-1">LH-1</option><option value="LH-1A">LH-1A</option><option value="LH-2">LH-2</option><option value="LH-3">LH-3</option></select></label>
<small id="s-special-note"></small>
<small><a href="https://zr.planning.nyc.gov/article-i/chapter-1/11-123" target="_blank" rel="noopener">Special district applicability</a> · <a href="https://zr.planning.nyc.gov/article-xi/chapter-3" target="_blank" rel="noopener">Ocean Parkway provisions</a></small>
</details>
<section id="s-massing" hidden>
 <label>Development alternative<select id="s-preset"><option value="balanced">Recommended · balanced</option><option value="yield">Maximum yield</option><option value="context">Context-sensitive</option><option value="coverage">Maximize lot coverage</option><option value="height">Maximize height</option><option value="tower">Tower · §23-435</option><option value="podium">Podium + upper wing</option><option value="manual">Manual story count</option></select></label>
 <label id="s-orientation-label" hidden>Massing orientation<select id="s-orientation"><option value="auto">Automatic · recommended</option><option value="distributed">Multiple frontages</option></select></label>
 <small id="s-rule-note"></small><small id="s-architecture"></small><small id="s-wall-report" hidden></small>
 <label id="s-elevated-label" hidden><input type="checkbox" id="s-elevated-yard"> Explore elevated residential rear yard</label>
 <small id="s-elevated-note" hidden>Conditional §35-53 concept; verify window orientation and lower-floor use. Retains a 20 ft rear yard below housing.</small>
 <small id="s-preset-info">Same FAR target and bulk limits; alternative floor counts and footprints.</small>
 <div id="s-space-legend" hidden><span><i class="s-yard-key"></i>Modeled rear yard</span><span><i class="s-unused-key"></i>Unused ground-level envelope</span><span><i class="s-shell-key"></i>Modeled 3D envelope</span></div>
 <small id="s-space-note"></small>
 </section>
<details id="s-guide"><summary>ⓘ Layers &amp; calculations</summary>
<p>Open the layer guide for sources and elevations. Colors and opacity affect appearance only. Small drawing gaps separate floors. Reported modeled heights use full floor dimensions above an assumed flat datum.</p>
<p>FAR is floor area divided by lot area. District references give separate ceilings for each use. The combined ceiling uses the highest participating limit. Gross plates include space that might be excluded from legal zoning floor area. Yards, setbacks, coverage, whole stories, use caps and the chosen alternative can leave part of the target unfitted.</p>
<p>Minimum and maximum base heights bound the setback level. The building height limit controls the roof above it. The model uses the last full floor before a setback unless alignment is feasible and applied. For a building without an upper setback, the base ends at the roof.</p>
<div id="s-layer-guide"></div></details>
<button id="s-export" hidden>Download conceptual study (SVG)</button>
<table id="s-stats"><thead><tr><th>Development</th><th>Existing</th><th>Modeled</th></tr></thead><tbody id="s-rows"></tbody></table>
<small>Illustrative dwelling units assume 80% residential net efficiency and 850 sf per unit; not a legal unit limit or apartment layout.</small>
<small id="s-existing-note"></small>
<small id="s-note"></small>
<details id="s-paint"><summary>Colors &amp; opacity</summary><div id="s-palette"></div><button id="s-defaults">Reset colors</button></details>
<details id="s-edit"><summary>Proposed development</summary>
<div class="s-grid" id="s-targets">
<label>Number of stories<input type="number" id="s-stories" min="1" max="100"></label>
<label>Selected zoning lot area · sf<input type="number" id="s-size" min="1" max="100000000" step="any" readonly></label>
</div>
<div class="s-grid">
<label>Base height · ft<input id="s-base" type="number" step="any" min="0" max="2000"></label>
<label>Building height · ft<input id="s-max" type="number" step="any" min="1" max="2000"></label>
<label>Setback depth · ft<input id="s-step" type="number" step="any" min="0" max="500" value="15"></label>
<label>Yard / equivalent depth · ft<input id="s-yard" type="number" step="any" min="0" max="500" value="20"></label>

<label>Floor-to-floor height · ft<input id="s-floor" type="number" step="any" min="6" max="40" value="10"></label>
</div>

<label><input type="checkbox" id="s-align"> Align the setback with the proposed base height</label>
<small>Enter the street wall height before the setback and the building height excluding rooftop bulkheads.</small>
<small id="s-fit" role="status"></small>
<p>Check frontage and dimensions. For standard R6–R12 rules, upper setbacks generally start at 10 ft on wide streets and 15 ft on narrow streets; §23-433 allows modifications. Rear yards and all dimensions require site-specific review.</p>
<button id="s-reset">Restore assumptions</button></details>
<details><summary>Method &amp; sources</summary>
<p id="s-data"></p>
<p><strong>How to read this view:</strong> Existing and surrounding buildings use reported roof heights. Proposed colored floors show a conceptual program. The translucent envelope shows modeled bulk limits, not an entitlement to fill that volume. Rear-yard shading is an assumption; unused ground-level envelope is not necessarily legally required open space. Color and opacity controls change appearance only.</p>
<p>Site controls · <a href="https://zr.planning.nyc.gov/article-i/chapter-2/12-10" target="_blank" rel="noopener">§12-10 street width</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-342" target="_blank" rel="noopener">§23-342 rear yards</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-343" target="_blank" rel="noopener">§23-343 through lots</a> · <a href="https://zr.planning.nyc.gov/article-ii/chapter-3/23-362" target="_blank" rel="noopener">§23-362 coverage</a>. MapPLUTO type and DCP street matches are estimates. Check the <a href="https://streets.planning.nyc.gov/" target="_blank" rel="noopener">City Map</a>. Assumes standard interior yard rules without shallow-lot relief. GIS can split a lot across the band. A whole-lot override replaces that calculation.</p>
<p>Matched street edges use separate setbacks; simple through lots use a central equivalent and verified small corner lots use corner relief. Complex lots use a conservative single rear cut. Flat ground. The model fits a common rear cut to spread area across the target floors within the entered heights. A shortfall means the selected stack did not fit the target. Other forms may fit more area. Floors use the smaller plate where a floor crosses the base height. Mixed-use stacks assume at least 14 ft for commercial and 12 ft for facility floors. Optional alignment adjusts residential floor heights above and below the setback while retaining the overall height. Every square foot counts. A floor crossing 75 ft uses the deeper applicable yard. Assumes full redevelopment.</p>
<p>Tax lots may differ from zoning lots. Ignores side yards, special district modifications, easements, bonuses and eligibility. Verify independently.</p>
<p>Mixed use assigns whole floors from the bottom up. The four FAR references are separate. Facility presets exclude special facility rules, including certain sleeping accommodations. Quality Housing compares historical FAR only. Heights remain illustrative. Where no historical preset is shown, supply the applicable FAR manually. Verify permitted uses, street rules and overlay depth.</p>
<a href="https://zoningresolution.planning.nyc.gov/sites/default/files/2020-06/Zoning%20Resolution%20Complete_22June2020_0.pdf#page=186" target="_blank" rel="noopener">2020 §23-153</a> · <a href="https://zoningresolution.planning.nyc.gov/article-ii/chapter-4/24-11" target="_blank" rel="noopener">§24-11</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-3/33-122" target="_blank" rel="noopener">§33-122</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-3/33-123" target="_blank" rel="noopener">§33-123</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-4/34-111" target="_blank" rel="noopener">§34-111</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-4/34-112" target="_blank" rel="noopener">§34-112</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-3/33-121" target="_blank" rel="noopener">§33-121</a> · <a href="https://zoningresolution.planning.nyc.gov/article-iii/chapter-5/35-31" target="_blank" rel="noopener">§35-31</a> · <a href="https://zoningresolution.planning.nyc.gov/article-ii/chapter-3/23-22" target="_blank" rel="noopener">ZR §23-22</a> · <a href="https://zoningresolution.planning.nyc.gov/article-ii/chapter-3/23-432" target="_blank" rel="noopener">ZR §23-432</a> · <a href="https://zoningresolution.planning.nyc.gov/node/22773" target="_blank" rel="noopener">§23-433</a>
<p>Drag to pan, scroll or pinch to zoom. Right-drag to rotate and tilt. On touch, twist or slide two fingers vertically.</p>
</details></div>`;
document.body.append(dialog);
const el=id=>dialog.querySelector('#s-'+id);
const fc=features=>({type:'FeatureCollection',features});

// Explanations are deliberately tied to model layers, not their editable colors.
const layerHelp={
 existing:['Existing building','NYC building footprint and reported roof height; not a survey or approved zoning envelope.'],
 'existing-flat':['Existing footprint','No usable roof height was returned; shown flat rather than inventing a height.'],
 city:['Surrounding building','Nearby NYC building footprint and reported roof height, for context.'],
 mass:['Proposed residential massing','Conceptual residential floor plate fitted within the modeled constraints; not an approved building.'],
 industrial:['Proposed manufacturing massing','Conceptual industrial floor plate. Use eligibility and dimensional regulations require review.'],
 retail:['Proposed commercial massing','Conceptual commercial floor plate. Permitted use and location require separate review.'],
 facility:['Proposed community facility massing','Conceptual community facility floor plate; use-specific bulk and eligibility require review.'],
 shell:['Modeled bulk envelope','Illustrates the modeled height, setback and yard limits. The entire volume is not necessarily buildable floor area; FAR and other rules constrain the building separately.'],
 rear:['Modeled rear yard','Assumed rear yard or rear yard equivalent; verify lot type, lot lines and applicable exceptions (ZR §§23-342–344).'],
 unused:['Unused ground-level envelope','Area inside the modeled ground-level envelope but outside the proposed ground floor. It is not necessarily required open space.'],
 lot:['Selected parcel / assembly boundary','MapPLUTO tax lot geometry, or conceptual assembly. Legal zoning lot boundaries must be verified (ZR §12-10).'],
 edge:['Modeled street frontage','Primary or matched frontage; confirm against mapped street lines and applicable street-wall rules.'],
 'width-lines':['Mapped street width candidate','DCP centerline width attribute; verify against the City Map. A wide street is generally at least 75 feet (ZR §12-10).'],
 'wide-band':['100-foot wide-street band','Modeled distance from matched mapped street lines. Certain FAR and height limits vary by lot portion (ZR §§23-22, 23-432).'],
 'member-boundaries':['Constituent tax lot line','Dashed lines distinguish the selected tax lots from their combined modeled boundary.'],
 'estimated-band':['Estimated wide-street band','Centerline-derived estimate only; not used to award higher regulatory limits.'],
 'neighborhood-buildings':['Existing building','NYC building footprint with reported roof height; select to investigate the parcel.'],
 'missing-roof-height':['Existing footprint','Roof height unavailable; shown flat.']
};
const controlHelp={
 scenario:'Hypothetical district applied to the selected lot; not a change to the official zoning map.',
 overlay:'C1/C2 commercial overlay on a supported residence district. Overlay depth and permitted uses require review.',
 use:'Select the modeled program; use-specific FARs and bulk rules differ.',
 housing:'Standard or conditionally qualifying housing; historical Quality Housing is a comparison, not current entitlement.',
 qualify:'Confirm qualifying housing eligibility separately; selecting this does not establish eligibility.',
 quality:'Historical FAR comparison only; verify the applicable historical rule.',
 shops:'Whole lower stories assigned to commercial use; not a verified use-location determination.',
 services:'Whole stories assigned to community facility use above commercial floors.',
 minbase:'Minimum height at which a required upper street-wall setback may begin (ZR §23-432).',
 maxbase:'Maximum height of the street wall before a required setback, subject to applicable modifications (ZR §23-432).',
 maxheight:'Applicable modeled roof-height cap, excluding permitted obstructions and subject to site-specific rules.',
 edge:'Select the primary street frontage; matched additional frontages can also constrain the envelope.',
 width:'Mapped street width, not pavement width. Generally 75 feet or more is wide (ZR §12-10).',
 front:'Zoning lot width; MapPLUTO frontage is only a starting estimate.',
 type:'Interior, corner or through status affects yard and coverage rules.',
 form:'Building form affects rear-yard rules, notably attached buildings on lots narrower than 40 feet.',
 near:'Distance from a wide street can alter FAR and height by lot portion. Mapped geometry is preferred.',
 'site-confirm':'Records your review of site assumptions; it is not a zoning certification.',
 siteclass:'Eligible-site coverage assumptions only; additional eligibility and height rules need independent review.',
 preset:'Chooses a conceptual massing alternative within the modeled limits; not an optimized or certified design.',
 orientation:'Chooses preferred frontage distribution where architectural candidates are available.',
 stories:'Target whole-story count, subject to height, geometry and FAR constraints.',
 size:'Reported or measured selected lot area; confirm legal zoning lot area.',
 base:'Proposed street-wall height before setback, distinct from the maximum base height.',
 max:'Proposed building height, distinct from the maximum permitted height.',
 step:'Modeled primary-frontage setback; standard R6–R12 rules generally require 10 feet on wide streets or 15 on narrow streets, with exceptions (ZR §23-433).',
 yard:'Modeled lower rear yard or rear yard equivalent. Upper portions may need a deeper yard.',
 far:'Target modeled floor area divided by lot area; not necessarily achievable within the envelope.',
 floor:'Assumed floor-to-floor height; actual floor heights may vary by use and alignment.',
 align:'Adjusts modeled floor heights to align a story boundary with the proposed setback height.',
 before:'Display existing reported building geometry.',
 envelope:'Display the modeled bulk envelope and ground-level yard indicators without proposed floors.',
 after:'Display the conceptual development inside its modeled envelope.',
 both:'Overlay existing and proposed geometry for comparison.',
 split:'Show existing and proposed geometry in two views with the same camera. Navigate on the proposed side.',
 export:'Export a conceptual SVG study, not a certified zoning drawing.',
 legal:'Legal zoning lot basis must be supported by applicable documents (ZR §12-10).',
 'transition-edge':'Confirm the lot boundary adjoining an applicable lower-density district before modeling transition rules.',
 'transition-zone':'Adjacent lower-density district used for the modeled transition.',
 'transition-status':'Adjacent site eligibility affects applicable transition provisions.',
 lh:'Apply selected Limited Height District assumption; verify applicability.',
 lineup:'Verified adjacent street-wall alignment for applicable contextual districts (ZR §23-431).',
 partial:'Confirmed rear boundary outside corner relief; other lot portions need review.',
 shallow:'Shallow through-lot relief requires the applicable historical condition (ZR §23-343).',
 'width-layer':'Show street width candidates and mapped or estimated 100-foot bands.',
 home:'Recenter the camera on the selected parcel.',plan:'View the parcel from directly above.',spin:'Rotate the camera by 45 degrees.',tilt:'Change the camera pitch.'
};
function explainControls(){
 for(const [id,help] of Object.entries(controlHelp)){
  const n=el(id);if(!n)continue;
  n.title=help;
  const label=n.closest('label');if(label)label.title=help;
 }
}
for(const [name,description] of Object.values(layerHelp)){
 const item=document.createElement('p'),heading=document.createElement('strong');
 heading.textContent=name+' · ';item.append(heading,description);el('layer-guide').append(item);
}
for(const [id,help] of Object.entries({
 result:'Gross area sums fitted plates. Whole stories, setbacks, yards, coverage, selected form and individual use limits can prevent fitting the target.',
 description:'Fitted elevations exclude rooftop bulkheads. Small visual gaps between floors are ignored.',
 architecture:'Candidate search samples forms and story counts. Wing depth is approximate.',
 'preset-info':'Alternative floor stacks may use different amounts of the same floor area budget.',
 'space-note':'Estimated polygon areas at grade. Open area can reflect both required cuts and the selected footprint.'
}))el(id).title=help;
function showAnalysis(data){
 const table=el('analysis-table');
 const labels=[...table.tHead.rows[0].cells].map(c=>c.textContent);
 const rows=HYReview.analysis(data);
 const r=data.result;
 el('analysis-context').textContent=data.district+(data.overlay?' / '+data.overlay:'')+' · '+data.kind+
  (data.historical?' · Historical FAR only':data.qualifying?' · Qualifying assumption':'')+
  ' · '+format(data.args.size)+' sf '+data.areaSource+' · '+(data.checked?'Site inputs checked by user':'Site inputs unverified')+
  (r?' · '+format(r.used)+' sf gross ÷ '+format(data.args.size)+' sf = '+(r.used/data.args.size).toFixed(3)+' FAR.':' · No fitted stack.')+
  (r&&r.budget-r.used>1?' Whole floors, site cuts, form and use limits can leave target area unfitted.':'');
 el('analysis-rows').replaceChildren(...rows.map(({name,requirement,value,status,refs})=>{
  const row=document.createElement('tr');
  for(const [i,v] of [name,requirement,value,status,''].entries()){
   const cell=document.createElement(i?'td':'th');
   if(!i)cell.scope='row';
   cell.dataset.label=labels[i];cell.textContent=v;row.append(cell);
  }
  row.cells[3].dataset.status=status;
  row.title=name+' · '+requirement+' · Modeled value '+value+' · '+status;
  for(const ref of refs){
   const link=document.createElement('a');
   link.textContent='§'+ref;link.href=HYReview.reference(ref);link.target='_blank';link.rel='noopener';
   row.cells[4].append(link,' ');
  }
  return row;
 }));
}
const rowHelp={
 District:'Existing mapped district versus hypothetical proposed district.',
 Overlay:'Existing mapped commercial overlay versus hypothetical full-lot overlay assumption.',
 'Lot area (sf)':'Reported or measured tax lot/assembly area; verify the legal zoning lot.',
 'Maximum FAR':'Use-specific regulatory reference or combined ceiling; subject to applicable eligibility and exceptions.',
 '2020 QH FAR':'Historical Quality Housing reference, not a current zoning right.',
 'Proposed FAR':'Target floor area ratio entered into the conceptual model.',
 'Reported / modeled area (sf)':'Existing MapPLUTO building area versus modeled gross floor plates. Neither is a verified zoning floor area calculation.',
 'Reported / modeled FAR':'Existing reported built FAR versus modeled gross floor plate area divided by assumed lot area.',
 Stories:'Reported existing stories and modeled whole floor plates.',
 'Base height (ft)':'Modeled street-wall height before setback, where applicable.',
 'Building height (ft)':'Tallest matched existing roof versus modeled height. ≥ indicates a lower bound from incomplete roof data. Datum and permitted obstructions require review.',
 'Lot coverage':'Modeled ground-floor plate divided by assumed lot area; not independently verified regulatory coverage.',
 'Illustrative dwelling units':'Residential area is rounded to 0.01 sf before applying 80% net efficiency and 850 sf per dwelling unit. This estimate is illustrative.',
 'Commercial (sf)':'Reported or modeled commercial area, not verified zoning floor area.',
 'Residential (sf)':'Reported or modeled residential area, not verified zoning floor area.',
 'Community facility (sf)':'Modeled community facility area, not verified zoning floor area.',
 'Industrial (sf)':'Modeled manufacturing area; use eligibility and zoning floor area are unverified.'
};
explainControls();

async function context(m,lot,signal,report,members){
 const [lon,lat]=turf.center(lot).geometry.coordinates;
 const [w,s,e,n]=turf.bbox(lot);
 const box=(xmin,ymin,xmax,ymax)=>JSON.stringify({xmin,ymin,xmax,ymax,spatialReference:{wkid:4326}});
 const fetchBox=(geometry,priority)=>request(footprints,{...gisParams(geometry,'esriGeometryEnvelope'),outFields:HYGeo.buildingFields,orderByFields:'OBJECTID',resultRecordCount:1500},signal,{priority});
 const isValid=data=>Array.isArray(data?.features);
 const partial=data=>!isValid(data)||HYGeo.incomplete(data)||data.features.length>=1500;
 // Separate the selected-site query from the wider viewport. A dense neighborhood
 // response must not crowd out the actual selected building footprints.
 const selected=fetchBox(box(w,s,e,n),2).catch(()=>null);
 const nearby=fetchBox(box(Math.min(w,lon-.002),Math.min(s,lat-.0016),Math.max(e,lon+.002),Math.max(n,lat+.0016)),0).catch(()=>null);
 const display=(site,context,loading=false)=>{
  if(signal.aborted)return;
  const {existing,neighbors,uncertain,spatial,heights}=HYGeo.classifyBuildings(turf,lot,[...(site?.features||[]),...(context?.features||[])]);
  m.getSource('existing').setData(fc(existing));
  m.getSource('city').setData(fc(neighbors.filter(f=>f.properties.high>0)));
  syncReference(m);
  const notes=[];
  if(!existing.length)notes.push('No matching footprint returned; absence is not proof of vacancy.');
  if(existing.some(f=>!f.properties.high))notes.push('Missing roof heights shown flat.');
  if(spatial)notes.push(spatial+' spatial-only matches; excluded from reported roof height.');
  if(uncertain)notes.push(uncertain+' conflicting footprint associations excluded from selected buildings.');
  if(partial(site))notes.push('Selected-site lookup incomplete or unavailable; reported heights may be incomplete.');
  const summary=HYGeo.roofSummary({existing,heights},partial(site),members);
  if(summary.shortfallLots)notes.push('Fewer matched footprints than MapPLUTO suggests on '+(members.length===1?'this lot':summary.shortfallLots+' of '+members.length+' lots')+'. Building and footprint counts can differ. Roof comparison withheld.');
  el('existing-note').textContent=notes.join(' ');
  report(summary);
  el('status').textContent=loading?'NYC OTI · selected site loaded; context pending':!isValid(context)?'NYC OTI · surrounding context unavailable':'NYC OTI · '+neighbors.length+' surrounding footprints'+(partial(context)?' · partial context':'');
 };
 const site=await selected;
 if(signal.aborted)return;
 if(isValid(site))display(site,null,true);
 const around=await nearby;
 if(signal.aborted)return;
 display(isValid(site)?site:null,isValid(around)?around:null);
}
// Each layer has an independent base color and opacity. View buttons only change visibility.
const paints={
 existing:['Existing','#1765c4',100],facility:['Facility','#b34286',100],mass:['Residential','#f47922',100],retail:['Commercial','#008579',100],industrial:['Industrial','#546d28',100],
 shell:['Envelope','#7846e4',14],rear:['Modeled rear yard','#249c83',65],unused:['Unused envelope at grade','#a28bd8',70],city:['Neighbors','#9caebf',72],lot:['Lot line','#b72050',100],
 edge:['Frontage','#ffbe19',100],paper:['Map tint','#eef2f5',100],street:['Street map','#ffffff',68]
};
function palette(m){
 const root=el('palette');
 root.replaceChildren();
 for(const [id,[label,color,opacity]] of Object.entries(paints)){
  const row=document.createElement('div');
  row.innerHTML='<label><input type="checkbox" checked>'+label+'</label><input type="color" aria-label="'+label+' color"><input type="range" min="0" max="100" aria-label="'+label+' opacity"><output></output>';
  const [visible,chip,alpha]=row.querySelectorAll('input');
  const explanation=layerHelp[id]?.[1]||'Adjust the appearance of this map layer; calculations are unchanged.';
  row.title=visible.title=explanation;chip.title=label+' color · appearance only';alpha.title=label+' opacity · appearance only';
  visible.id='s-'+id;chip.value=color;alpha.value=opacity;
  root.append(row);
  function update(){
   const a=Number(alpha.value)/100,c=chip.value;
   row.lastChild.textContent=alpha.value+'%';
   const key=dialog.querySelector('.s-'+(id==='rear'?'yard':id)+'-key');
   if(key){key.style.backgroundColor=c;key.style.opacity=visible.checked?a:0}
   visible.style.accentColor=c;
   const active=el('use').value;
   if(id==='existing')el('before').style.setProperty('--swatch',c);
   if(id===(active==='industrial'?'industrial':active==='commercial'?'retail':active==='facility'?'facility':'mass'))el('after').style.setProperty('--swatch',c);
   const layers=id==='existing'?[id,'existing-flat']:id==='street'?[id,'wash']:[id];
   for(const name of layers){
    const layer=m.getLayer(name);
    if(!layer)continue;
    m.setLayoutProperty(name,'visibility',visible.checked?'visible':'none');
    const type=layer.type;
    if(type!=='raster')m.setPaintProperty(name,type+'-color',id==='shell'?['case',['==',['get','amber'],true],'#efa333',c]:c);
    m.setPaintProperty(name,type+'-opacity',name==='wash'?(c==='#ffffff'?0:.27*a):a);
    const ref=session?.reference;
    if(ref?.getLayer(name)&&baselineLayers.has(name)){
     if(!['existing','existing-flat'].includes(name))ref.setLayoutProperty(name,'visibility',visible.checked?'visible':'none');
     if(type!=='raster')ref.setPaintProperty(name,type+'-color',c);
     ref.setPaintProperty(name,type+'-opacity',name==='wash'?(c==='#ffffff'?0:.27*a):a);
    }
   }
  }
  chip.oninput=alpha.oninput=visible.onchange=update;
  row.restore=()=>{chip.value=color;alpha.value=opacity;update()};
  update();
 }
 el('defaults').onclick=()=>Array.from(root.children).forEach(row=>row.restore());
}
function controls(m,lot){
 const {area,model,allocate,massingPreset,streetWallReport,architecturalMassing,studyDrawing,openSpace,streetBands,capacityComparison}=HYZoning.geometry(turf);

 const p=lot.properties,zone=p.ZoneDist1||'Unknown',measuredArea=area(lot),size=+p.LotArea>0?+p.LotArea:measuredArea;
 const areaReported=p.AreaBasis!=='measured'&&p.LotArea>0;
 const areaDifference=areaReported?Math.abs(measuredArea-size)/size:0;
 const areaWarning=areaDifference>.10?'Reported lot area differs from mapped polygon area by '+(areaDifference*100).toFixed(1)+'%. Verify legal zoning lot area before relying on capacity.':'';
 const scenario=el('scenario'),overlay=el('overlay'),select=el('edge');
 const overlayReport=p.OverlayCounts
  ?p.OverlayCounts.map(({code,lots})=>code+' ('+lots+' of '+p.MemberBBLs.length+' lots)').join(' / ')
  :HYZoning.overlayCodes(p).join(' / ');
 const unevenOverlays=p.OverlayCounts?.some(item=>item.lots<p.MemberBBLs.length);
 const complex=!!(p.ZoneDist2||p.ZoneDist3||p.ZoneDist4||p.SPDist1||p.SPDist2||p.SplitZone==='Y'||lot.geometry.type==='MultiPolygon');
 const keys=['stories','size','base','max','step','yard','far','floor'];
 const rings=lot.geometry.type==='Polygon'?[lot.geometry.coordinates[0]]:lot.geometry.coordinates.map(c=>c[0]);
 const edges=rings.flatMap(r=>r.slice(1).map((b,i)=>[r[i],b])).filter(([a,b])=>turf.distance(a,b,{units:'feet'})>.1);
 select.replaceChildren(...edges.map(([a,b],i)=>new Option('Edge '+(i+1)+' · '+format(turf.distance(a,b,{units:'feet'}))+' ft',i)));

 el('existing-note').textContent='';
 const edgeOptions=()=>edges.map(([a,b],i)=>new Option('Edge '+(i+1)+' · '+format(turf.distance(a,b,{units:'feet'}))+' ft',i));
 el('partial').replaceChildren(new Option('Not verified',''),...edgeOptions());
 el('rear-edges').replaceChildren(...edges.map((edge,i)=>{
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.value=String(i);label.append(box,document.createTextNode(' '+edgeOptions()[i].textContent));return label;
 }));
 el('transition-edge').replaceChildren(new Option('Not confirmed',''),new Option('Confirmed no applicable boundary','none'),...edgeOptions());
 el('qualify').checked=false;el('site-confirm').checked=false;el('lineup').value='';el('constraint-state').hidden=true;el('assumptions').open=false;el('assumptions').hidden=true;
 el('segment').value='';el('segment').onchange=()=>draw();
 el('transition-zone').value='R5';el('transition-status').value='';el('lh').value='';el('shallow').checked=false;el('legal').value='unknown';el('regulatory').open=false;
 el('custom').value='';
 el('edit').open=el('paint').open=false;
 el('data').textContent='MapPLUTO '+(p.Version||'')+' · '+(areaReported?'reported':'measured')+' lot area '+format(size)+' sf. Existing area and built FAR are reported building figures. Modeled floors count every square foot. These measures differ from legal zoning floor area. Polygon area: '+format(measuredArea)+' sf. '+areaWarning;
 palette(m);
 let currentProposal=null;
 function refreshComparison(){
  const a=session.pinned,b=currentProposal;
  el('compare').hidden=!a&&!b;
  el('pin').disabled=!b;
  el('pin').textContent=a?'Replace A with B':'Pin proposal A';
  el('unpin').hidden=!a;
  el('split').textContent=a?'A / B':'Side by side';
  el('split').title=a?'Compare pinned A with current B':'Compare existing and proposed buildings';
  el('reference-label').textContent=a?'A · '+a.name:'Existing conditions';
  el('reference-map').setAttribute('aria-label',a?'Pinned proposal A':'Existing buildings');
  el('proposal-label').textContent=a?'B · '+(b?.name||'No fit'):'Hypothetical proposal · drag here to navigate both';
  el('compare-tip').textContent=a?'A · '+a.detail+' | B · '+(b?.detail||'Choose a valid proposal')+'. Units assume 80% efficiency and 850 sf per unit. Changing lots clears A.':'Pin this design, then change the district or massing to compare a second proposal on the same site.';
  el('deltas').hidden=!a||!b;
  const body=el('deltas').tBodies[0];body.replaceChildren();
  if(!a||!b)return;
  const rows=[['far','Fitted FAR',2],['area','Gross sf',0],['height','Roof ft',1],['units','Est. units',0]];
  // A single shared use would just repeat the gross area row.
  const uses=[['residential','Residential sf',0],['commercial','Commercial sf',0],['facility','Community facility sf',0],['industrial','Industrial sf',0]]
   .filter(([key])=>a.metrics[key]>0||b.metrics[key]>0);
  if(uses.length>1)rows.push(...uses);
  for(const [key,label,digits] of rows){
   const x=a.metrics[key],y=b.metrics[key],row=body.insertRow();
   row.insertCell().textContent=label;
   for(const [i,v] of [x,y,x==null||y==null?null:y-x].entries()){
    const rounded=v==null?null:+v.toFixed(digits);
    row.insertCell().textContent=rounded==null?'—':rounded.toLocaleString('en-US',{maximumFractionDigits:digits,signDisplay:i===2?'exceptZero':'auto'});
   }
  }
 }
 el('pin').onclick=()=>{if(!currentProposal)return;stopSplit(m);session.pinned=structuredClone(currentProposal);refreshComparison();view('split',true);el('home').click()};
 el('unpin').onclick=()=>{stopSplit(m);session.pinned=null;refreshComparison();view(modelValid?'after':'before',true)};
 let currentHeight=null,knownRoof=null,viewMode='before',modelValid=false,envelopeValid=false;
 el('capacity').hidden=true;
 function view(mode,explicit=false){
  if(!explicit&&viewMode==='split'&&mode==='after'&&modelValid)mode='split';
  if(mode==='split'&&!modelValid)mode='after';
  if(mode!=='split')stopSplit(m);
  viewMode=mode;
  for(const id of ['existing','mass','retail','industrial','facility','shell','rear','unused']){
   el(id).checked=id==='existing'?(mode==='before'||mode==='both'||(mode==='after'&&!modelValid)||(mode==='envelope'&&!envelopeValid)):['shell','rear','unused'].includes(id)?mode!=='before'&&envelopeValid:(mode==='after'||mode==='both'||mode==='split')&&modelValid;
   el(id).onchange();
  }
  if(mode==='split'&&!startSplit(m)){viewMode='after';mode='after';}
  for(const key of ['before','envelope','after','both','split'])el(key).setAttribute('aria-pressed',String(key===mode));
 }
 for(const key of ['before','envelope','after','both','split'])el(key).onclick=()=>{view(key,true);if(key==='split'&&viewMode==='split')el('home').click()};
 const known=n=>n!==null&&n!==undefined&&n!==''&&Number.isFinite(+n)&&+n>=0;
 const num=n=>known(n)?format(n):'—';
 const use=el('use'),housing=el('housing');
 const info=HYZoning.lotInfo(p,lot);
 const number=id=>el(id).valueAsNumber||0;
 let matches=[],touched=false,bandAnalysis=null,manualBand=false,manualWidth=false;
 el('analysis').open=el('guide').open=false;
 const mixedOption=el('near').querySelector('[value=mixed]');
 mixedOption.disabled=true;
 el('near').disabled=false;el('width-layer').checked=false;el('width-legend').hidden=true;el('band-note').textContent='Checking mapped street lines…';
 el('width-layer').onchange=()=>{for(const id of ['width-lines','wide-band','estimated-band'])m.setLayoutProperty(id,'visibility',el('width-layer').checked?'visible':'none');el('width-legend').hidden=!el('width-layer').checked};
 el('orientation').replaceChildren(new Option('Automatic · recommended','auto'));
 let mapping={ready:false,specials:[],subdistricts:[],mih:false};
 const layout=()=>HYZoning.frontageLayout(turf,lot,edges,matches,+select.value);
 function site(){
  const type=el('type').value;
  const detected=layout(),supported=limits&&!limits.low&&['residential','mixed'].includes(use.value)&&!manualQuality;
  const sky=HYZoning.nonResidentialBulk(scenario.value,use.value,overlay.value);
  const skyThrough=sky?.throughRef&&detected.mode==='through'&&type==='through';
  const skyCorner=sky&&detected.mode==='corner'&&type==='corner';
  const auto=supported&&detected.mode===type&&['corner','through'].includes(type);
  const code=HYZoning.rules({type:auto?type:'interior',width:number('front')||1,
   detached:el('form').value==='detached',street:number('width'),near:el('near').value,
   site:el('siteclass').value,size:number('size')});
  if(sky){
   const yard=skyThrough?(detected.depth<110?0:40):skyCorner?0:20;
   return {...code,coverage:1,low:yard,high:yard,step:code.wide?15:20,layout:skyThrough||skyCorner?detected:{...detected,mode:'single'},sky};
  }
  if(auto&&type==='corner')return {...code,low:0,high:0,layout:detected};
  if(auto&&type==='through'){
   return {...code,...HYZoning.shallowThrough(detected.depth,el('shallow').checked,el('siteclass').value==='large'),layout:detected};
  }
  if(supported&&type==='corner'&&detected.mode==='partial-corner'&&el('partial').value!==''&&!matches[+el('partial').value])return {...code,layout:detected,partialRear:{edge:edges[+el('partial').value],corner:detected.corner}};
  return {...code,layout:{...detected,mode:'single'}};

 }
 function applySite(){
  const code=site();
  el('step').value=code.step;
  el('yard').value=code.low;
  if(limits?.variable&&(limits.band!==el('near').value||limits.r8Enhanced&&!el('site-confirm').checked))configure();
 }
 function pickStreet(){
  manualWidth=false;el('site-confirm').checked=false;
  const match=matches[+select.value];
  el('width').value=match?.width||'';
  el('match').textContent=match?match.name+' · DCP centerline estimate. Verify frontage.':'No verified street width. Enter mapped width manually.';
  applySite();draw();
 }
 async function lookupRegulatoryMaps(){
  const signal=session.controller.signal;
  try{
   const [w,s,e,n]=turf.bbox(lot);
   const bbox=JSON.stringify({xmin:w,ymin:s,xmax:e,ymax:n,spatialReference:{wkid:4326}});
   const query={...gisParams(bbox,'esriGeometryEnvelope'),outFields:'*',resultRecordCount:1000};
   const data=await Promise.all(['special','subdistrict','mih'].map(k=>request(apiLayer(k),query,signal,{timeout:9000,priority:2})));
   if(signal.aborted)return;
   if(data.some(x=>!Array.isArray(x.features)||x.exceededTransferLimit||x.properties?.exceededTransferLimit))throw Error('Incomplete overlay response');
   if(data.some(x=>x.features.some(f=>!f.geometry)))throw Error('Missing overlay geometry');
   const hit=x=>x.features.filter(f=>area(turf.intersect(fc([lot,f])))>1);
   const sp=hit(data[0]).map(f=>f.properties.SDLBL||f.properties.SDNAME||'Mapped special district');
   const sub=hit(data[1]).map(f=>[f.properties.SPLBL||f.properties.SPNAME,f.properties.SUBDIST,f.properties.SUBSUB].filter(Boolean).join(' / ')||'Mapped subdistrict');
   mapping={ready:true,specials:[...new Set([...sp,...sub])],subdistricts:sub,mih:hit(data[2]).length>0};
  }catch{if(!signal.aborted)mapping={ready:false,specials:[],subdistricts:[],mih:false}}
  if(!signal.aborted){if(scenario.value==='R8'&&el('r8-program').value)configure();draw()}
 }
 async function lookup(){
  const signal=session.controller.signal;
  try{
   const [w,s,e,n]=turf.bbox(lot);
   const bbox=JSON.stringify({xmin:w-.0025,ymin:s-.0025,xmax:e+.0025,ymax:n+.0025,spatialReference:{wkid:4326}});
   const url='https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services/DCM_Street_Center_Line/FeatureServer/0/query';
   const data=await request(url,{...gisParams(bbox,'esriGeometryEnvelope'),where:"Feat_Type = 'Mapped_St'",outFields:'Street_NM,Streetwidth,Feat_Type,Feat_status,Record_ST',returnZ:false,returnM:false},signal,{timeout:6500});
   if(signal.aborted)return;
   if(data.exceededTransferLimit||data.properties?.exceededTransferLimit||!Array.isArray(data.features))throw Error('Incomplete centerlines');
   matches=edges.map(edge=>HYZoning.streetMatch(turf,edge,data.features));
   const best=bestStreet();
   const names=[...new Set(matches.filter(Boolean).map(m=>m.name))];
   const orientation=el('orientation'),previous=orientation.value;
   orientation.replaceChildren(new Option('Automatic · recommended','auto'),...names.map(name=>new Option(name,name)),new Option('Multiple frontages','distributed'));
   const widths=[...new Set(matches.filter(Boolean).map(m=>m.width))];if(names.length>=2&&widths.length>=2)orientation.append(new Option('Main-street-led wings','main-led'));
   orientation.value=[...orientation.options].some(o=>o.value===previous)?previous:'auto';
   matches.forEach((match,i)=>{if(match)select.options[i].text+=' · '+match.name+' ('+match.width+' ft)'});
   if(best>=0&&!touched&&!manualWidth){select.value=best;const detected=layout();if(['corner','through','partial-corner'].includes(detected.mode))el('type').value=detected.mode==='partial-corner'?'corner':detected.mode;pickStreet()}else draw();
   let mapped=[];
   try{
    const dcm='https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/ArcGIS/rest/services/DCM_Digital_City_Map/FeatureServer/0/query';
    const response=await request(dcm,{...gisParams(bbox,'esriGeometryEnvelope'),where:"Feat_Type = 'Mapped_St'",outFields:'Feat_Type',returnZ:false,returnM:false,resultRecordCount:2000},signal,{timeout:9000});
    if(!response.exceededTransferLimit&&!response.properties?.exceededTransferLimit&&Array.isArray(response.features))mapped=response.features;
   }catch{/* Centerline estimate remains explicitly non-regulatory. */}
   if(signal.aborted)return;
   bandAnalysis=streetBands(lot,data.features,mapped);
   const b=bandAnalysis;b.hasData=!!(mapped.length&&b.lines.length&&!b.unknownWidths);
   mixedOption.disabled=!(b.fraction>0&&b.fraction<1);
   if(!manualBand){
    el('near').value=detectedBand();
    el('site-confirm').checked=false;
   }
   m.getSource('width-lines').setData(fc(b.lines));
   m.getSource('wide-band').setData(fc(b.near?[b.near]:[]));
   m.getSource('estimated-band').setData(fc(b.estimate?[b.near?turf.difference(fc([b.estimate,b.near])):b.estimate].filter(Boolean):[]));
   el('band-note').textContent=b.source+' · '+(b.fraction*100).toFixed(1)+'% of lot within matched 100-ft band'+(b.incomplete?' · additional estimated area or unresolved mapped widths require review.':'.');
   if(limits?.variable&&!manualBand)configure();draw();
  }catch{if(!signal.aborted)el('band-note').textContent='Street geometry unavailable. Check the selected distance assumption.'}
 }
 function detectedBand(){
  if(!bandAnalysis)return 'unknown';
  const {fraction,estimatedFraction,hasData}=bandAnalysis;
  return fraction===1?'yes':fraction>0?'mixed':estimatedFraction>0||!hasData?'unknown':'no';
 }
 function bestStreet(){
  return matches.reduce((best,m,i)=>m&&(best<0||m.width>matches[best].width||(m.width===matches[best].width&&turf.distance(...edges[i],{units:'feet'})>turf.distance(...edges[best],{units:'feet'})))?i:best,-1);
 }
 function readSite(){
  for(const [key,value] of Object.entries({partial:'',lineup:'','transition-edge':'','transition-zone':'R5','transition-status':'',lh:'',legal:'unknown',custom:''}))el(key).value=value;
  el('shallow').checked=false;
  el('rear-detail').open=el('regulatory').open=false;
  manualBand=manualWidth=false;el('site-confirm').checked=false;
  el('type').value=info.type;
  el('front').value=p.LotFront>0?p.LotFront:'';
  el('near').value=detectedBand();el('siteclass').value='standard';el('form').value='attached';
  el('site').open=false;
  el('shops').value=1;el('services').value=0;
  el('match').textContent='No verified street width. Enter mapped width manually.';
  select.value=Math.max(0,bestStreet());
  const detected=layout();if(['corner','through','partial-corner'].includes(detected.mode))el('type').value=detected.mode==='partial-corner'?'corner':detected.mode;
  el('width').value=matches[+select.value]?.width||'';
  if(matches[+select.value])el('match').textContent=matches[+select.value].name+' · DCP centerline estimate. Verify frontage.';
  touched=false;
 }
 let limits,cap,manualQuality,presetCache=null;
 function configure(countsOnly=false){
  const previous=cap;
  const d=scenario.value;
  const enhanced=d==='R8'&&housing.value==='qualifying'&&['residential','mixed'].includes(use.value);
  el('r8-program-label').hidden=!enhanced;
  const r8Options={outsideMIH:mapping.ready&&!mapping.mih,qualifyingProgram:enhanced?el('r8-program').value:'',verified:el('qualify').checked&&el('site-confirm').checked};
  limits=el('near').value==='mixed'&&bandAnalysis&&bandAnalysis.fraction>0&&bandAnalysis.fraction<1?HYZoning.distanceBandLimits(d,overlay.value,bandAnalysis.fraction,r8Options):districtLimits(d,overlay.value,el('near').value,r8Options);
  if(limits)limits.band=el('near').value;
  el('overlay-label').hidden=d.startsWith('C')||!!limits?.manufacturing;
  el('housing').querySelector('[value=qualifying]').disabled=!!limits?.low;
  if(limits?.low)housing.value='standard';
  const canTrade=!!limits?.commercial;
  for(const opt of use.options)opt.disabled=opt.value==='commercial'?!canTrade:opt.value==='industrial'?!limits?.industrial:opt.value==='facility'?limits?.facility==null:limits?.residential===null&&['mixed','residential'].includes(opt.value);
  if(use.selectedOptions[0]?.disabled)use.value=limits?.industrial?'industrial':canTrade?'commercial':'residential';
  el('mix').hidden=use.value!=='mixed';
  el('distance').hidden=!limits?.variable;
  el('shops').disabled=!canTrade;
  if(!canTrade){el('shops').value=0;if(!countsOnly&&!number('services'))el('services').value=1}
  const residential=use.value==='residential'||use.value==='mixed';
  const conditional=residential&&housing.value==='qualifying';
  manualQuality=residential&&housing.value==='quality';
  el('program').hidden=!limits;
  el('housing-label').hidden=!residential||!!limits?.low;
  el('quality-label').hidden=!manualQuality;
  el('far').disabled=manualQuality;
  if(!limits){cap=null;manualQuality=false;el('far').disabled=false;return}
  if(manualQuality&&!countsOnly)el('quality').value=legacyQH[d]??'';
  const res=conditional?limits.qualifying:limits.residential;
  cap=manualQuality?null:HYZoning.ceiling(limits,use.value,res,number('shops'),number('services'));
  let [base,roof]=conditional?limits.bonus:limits.standard;
  const floor=residential?10:use.value==='facility'?12:14;
  const sky=HYZoning.nonResidentialBulk(d,use.value,overlay.value);
  if(sky){base=Math.min(sky.wall,sky.stories*floor);roof=Math.max(roof,base+floor);}

  const defaults={base,max:roof,floor,stories:residential?Math.floor(roof/floor):Math.min(Math.floor(roof/floor),Math.ceil(cap/.65)),far:cap??''};
  if(!countsOnly){
   for(const [k,v] of Object.entries(defaults))if(k!=='stories'||el('preset').value!=='manual')el(k).value=v;
  }else if(!manualQuality&&number('far')===previous)el('far').value=cap;
  el('caps').replaceChildren();
  for(const [key,label] of [['residential','Residential'],['qualifying','Qualifying'],['commercial','Commercial'],['facility','Facility'],...(limits.manufacturing?[['industrial','Industrial']]:[])]){
   const cell=document.createElement('span');
   cell.textContent=label;
   cell.title=label+' FAR reference. '+(key==='facility'&&limits.facilityThreshold?'Mixed facility FAR is limited to 1.00 above '+limits.facilityThreshold+' total FAR. ':'')+'Use limits are not additive. Check eligibility and use restrictions.';
   const val=document.createElement('strong');
   val.textContent=limits[key]?.toFixed(2)??'—';
   cell.append(val);
   if((key===use.value&&key!=='residential')||residential&&!manualQuality&&key===(conditional?'qualifying':'residential')||use.value==='mixed'&&((key==='commercial'&&number('shops'))||(key==='facility'&&number('services'))))cell.className='active';
   el('caps').append(cell);
  }
  el('basis').textContent=(manualQuality?(legacyQH[d]?'June 2020 Quality Housing FAR, editable. Historical comparison only. Heights are illustrative.':'No verified historical preset here. Enter a Quality Housing FAR for comparison only.'):conditional?'Conditional on affordable or senior housing eligibility.':!residential?(sky?'General sky-exposure-plane option; editable study height is not a zoning maximum. Verify use and exceptions.':'General FAR only. Height and setbacks use illustrative geometry. Check use-specific rules.'):'Bulk regulations for standard residences.')+(use.value==='mixed'?' Commercial, then facility, then housing. FARs are not additive.':'')+(limits.handbookFAR?' R11A residential FAR reference: DCP guide; verify controlling text.':'')+(limits.mihMappingRequired?' MIH mapping prerequisite.':'')+(limits.manufacturing?' §43-12 / §43-122 general FAR; no special bonuses.':'');
 }
 function draw(){
  const d=scenario.value,proposed=d!=='mapped',edge=edges[+select.value];
  let preset=el('preset').value;
  el('massing').hidden=!proposed;
  let args=Object.fromEntries(keys.map(k=>[k,el(k).valueAsNumber]));
  args.alignBase=el('align').checked;
  const result=el('result');
  let r,commercial=0,attempted=false;
  if(manualQuality){args.far=el('quality').valueAsNumber;el('far').value=el('quality').value}
  const kind=limits?use.value:'residential';
  const c=kind==='mixed'?number('shops'):0,f=kind==='mixed'?number('services'):0;
  const code=site(),type=el('type').value,hasHousing=kind==='mixed'||kind==='residential';
  const guided=limits&&hasHousing&&!manualQuality&&!limits.low;
  const interior=type==='interior'||type==='unknown';
  args.layout=code.layout;
  const rearChoices=[...el('rear-edges').querySelectorAll('input')];
  for(const input of rearChoices){
   input.disabled=!!matches[+input.value]||+input.value===+select.value||code.layout.mode==='through';
   if(input.disabled)input.checked=false;
  }
  el('rear-detail').hidden=code.layout.mode==='through';
  const selectedRear=rearChoices.filter(input=>input.checked&&!input.disabled).map(input=>edges[+input.value]);
  args.rearEdges=selectedRear;
  if(selectedRear.length&&code.layout.mode==='corner'){code.low=Math.max(20,code.low);code.high=Math.max(20,code.high);}
  if(code.sky)args.skyPlane={...code.sky,streetWidth:number('width')||0};
  if(guided&&limits?.variable&&bandAnalysis?.near&&limits.fraction>0&&limits.fraction<1){
   const farH=housing.value==='qualifying'?limits.farBand.bonus:limits.farBand.standard;
   if(farH)args.distanceBand={near:bandAnalysis.near,farHeight:farH[1]};
  }
  args.layout={...args.layout,frontages:args.layout.frontages.map(f=>f.index===args.layout.primary?{...f,width:number('width')}:f)};
  const streetCount=new Set(args.layout.frontages.map(f=>f.name)).size;
  const podiumEligible=guided&&args.layout.mode!=='through';
  el('preset').querySelector('[value=podium]').disabled=!podiumEligible;
  if(preset==='podium'&&!podiumEligible){preset='balanced';el('preset').value=preset;}
  args.podium=preset==='podium';
  const orient=el('orientation');
  for(const opt of orient.options)if(['distributed','main-led'].includes(opt.value))opt.disabled=args.podium;
  if(orient.selectedOptions[0]?.disabled)orient.value='auto';
  const orientation=orient.value;
  const complexFrontages=streetCount>=3||streetCount>=2&&!['corner','through','partial-corner'].includes(args.layout.mode);
  el('orientation-label').hidden=!guided||streetCount<2;
  el('architecture').textContent='';
  args.partialRear=selectedRear.length?null:code.partialRear||null;
  el('partial-label').hidden=layout().mode!=='partial-corner';
  el('shallow-label').hidden=layout().mode!=='through'||layout().depth>=190||layout().depth<110;
  const boundary=el('transition-edge').value,adjacent=el('transition-status').value;
  args.transitions=guided&&boundary!==''&&boundary!=='none'&&adjacent&&edges[+boundary]&&!matches[+boundary]?HYZoning.transitionBands(limits.eq,el('transition-zone').value,adjacent==='qualifying',number('front')).map(b=>({...b,edge:edges[+boundary]})):[];
  el('transition-note').textContent=args.transitions.length?args.transitions.map(b=>b.distance.toFixed(1)+' ft band · '+b.height+' ft maximum').join('; '):'No verified transition modeled.';
  const specials=[...new Set([...(p.MemberSpecialDistricts||[p.SPDist1,p.SPDist2].filter(Boolean)),...mapping.specials])];
  const oceanParkway=specials.some(s=>/^OP(?:\s|\/|$)|OCEAN PARKWAY/i.test(s));
  const opSubdistrict=oceanParkway&&mapping.subdistricts.some(s=>/^OP(?:\s|\/|$)|OCEAN PARKWAY/i.test(s));
  const corridor=HYZoning.parkwayReview(p,args.layout.frontages,oceanParkway,el('segment').value,proposed?d:zone);
  args.frontYards=corridor.yards;
  args.easternReview=corridor.eastern;
  el('parkway').hidden=!corridor.notes.length;
  el('segment-label').hidden=el('east-link').hidden=!corridor.eastern;
  el('op-link').hidden=!oceanParkway&&!corridor.ocean&&!corridor.notes.some(note=>note.includes('113-13'));
  el('parkway-text').textContent=corridor.notes.join(' ')+(proposed?'':' Existing buildings are unchanged. Cuts apply to proposed models only.');
  const lh={'LH-1':50,'LH-1A':60,'LH-2':70,'LH-3':100}[el('lh').value];
  
  el('special-note').textContent=(specials.length?'Mapped special district: '+specials.join(', ')+'. Underlying model only except explicitly applied provisions. ':'No special district reported by MapPLUTO. ')+(guided&&lh&&housing.value==='standard'?'§23-443(c): '+lh+' ft height cap applied. ':'');
  args.high=guided?Math.max(args.yard,code.high):args.yard;
  const facilityType=type==='corner'&&layout().mode==='corner'&&el('site-confirm').checked?'corner':'interior';
  const facilityCoverage=kind==='facility'?HYZoning.facilityCoverage(d,overlay.value,facilityType):null;
  args.coverage=guided?code.coverage:facilityCoverage??1;
  args.facilityCoverage=facilityCoverage;
  const qualifying=hasHousing&&!!limits&&housing.value==='qualifying',lineup=guided&&['R6B','R7B','R8B'].includes(limits.eq)&&d.startsWith('R')&&!overlay.value;
  const lineupConfirmed=!lineup||(el('lineup').value!==''&&el('lineup').validity.valid&&args.layout.mode==='single'&&layout().frontages.length<=1);
  el('lineup-label').hidden=!lineup;
  el('lineup-note').textContent=lineup?'§23-431(a): verify adjacent eligible street walls, then enter a compliant distance. Multiple-frontage line-up is not yet modeled.':'Standard percentage-based street-wall path: street-line walls, no optional recesses.';
  el('qualify-label').hidden=!qualifying;
  const shopRule=!!(overlay.value||/^C[123](?:-|A|$)/.test(d))&&(kind==='commercial'||kind==='mixed'&&c>0);
  if(shopRule&&kind==='commercial')args.storyLimit=2;
  const opRule=oceanParkway&&(kind==='facility'||f>0)?HYZoning.opFacilityRule(limits?.eq,opSubdistrict):null;
  const opLimit=opRule==='residential'&&limits.residential!=null?Math.min(limits.residential,limits.facility):null;
  if(opRule)args.opRule=opRule;
  if(opLimit!=null)args.opLimit=opLimit;
  const effectiveCap=opLimit!=null?(kind==='facility'?opLimit:manualQuality?null:Math.max(qualifying?limits.qualifying:limits.residential,c?limits.commercial:0,opLimit)):opSubdistrict&&hasHousing&&!manualQuality&&Number.isFinite(cap)?Math.min(cap,1.5):cap;
  const bounds=guided?HYZoning.regulatoryBounds({limits,cap:effectiveCap,code,qualifying,limitedHeight:!qualifying?lh:0,size,streetOffset:lineup?number('lineup'):0}):null;
  const towerAllowed=!corridor.eastern&&!corridor.ocean&&!!bounds&&HYZoning.towerEligible(limits.eq)&&!lh&&!specials.length&&mapping.ready&&!complex&&type==='interior'&&!info.irregular&&streetCount===1&&!!matches[+select.value]&&args.layout.mode==='single'&&!args.distanceBand&&el('near').value!=='mixed'&&(!limits.variable||['yes','no'].includes(el('near').value))&&(!d.startsWith('C')||kind==='mixed'&&/^C[12456]-/.test(d));
  el('preset').querySelector('[value=tower]').disabled=!towerAllowed;
  if(preset==='tower'&&!towerAllowed)el('preset').value=preset='balanced';
  if(preset==='tower'){
   args.towerBase=bounds.maxBase;
   bounds.maxHeight=1000;
  }
  el('rule-note').textContent=[shopRule?'§32-421 · Assumes Use Groups VI–X, up to two commercial floors below housing. Verify use and environmental requirements.':'',
   opRule?'§113-11 · '+(opRule==='residential'?'Underlying standard residential FAR applied to facility space. Verify dimensional rules and certification.':opRule==='facility'?'Letter-suffix R6/R7 exception. Check Chapter 4.':'Separate subdistrict or site review required.'):'',
   preset==='tower'?'§23-435 · Above '+args.towerBase+' ft, coverage ≤65% through 300 ft and ≤50% above. Edit study height under Proposed development. 1,000 ft is a software limit.':guided&&HYZoning.towerEligible(limits.eq)&&!towerAllowed?'Tower study needs a mapped, regular interior site, a single matched frontage, resolved distance band and no special or limited-height district.':''].filter(Boolean).join(' ');
  const setRange=(key,min,max)=>{el(key).min=String(min);el(key).max=String(max)};
  setRange('far',0,bounds?.far??effectiveCap??100);setRange('max',1,bounds?.maxHeight??2000);
  setRange('base',bounds?Math.min(bounds.minBase,args.max||bounds.maxBase):0,bounds?.maxBase??(code.sky?Math.min(code.sky.wall,code.sky.stories*args.floor,args.max):2000));
  setRange('step',bounds?.minSetback??(code.sky?code.step:0),500);setRange('yard',bounds?.minYard??(code.sky?code.low:0),500);
  if(code.sky&&Number.isFinite(args.floor)&&Number.isFinite(args.max)){
   args.base=Math.min(args.base,code.sky.wall,code.sky.stories*args.floor,args.max);
   args.step=Math.max(args.step,code.step);args.yard=Math.max(args.yard,code.low);args.high=args.yard;
   args.alignBase=false;
   for(const k of ['base','step','yard'])if(Number.isFinite(args[k]))el(k).value=args[k];
  }
  if(bounds){
   const requestedStories=args.stories;
   args=HYZoning.enforceBounds(args,bounds);
   if(preset==='manual')args.stories=requestedStories;
   setRange('base',Math.min(bounds.minBase,args.max),Math.min(bounds.maxBase,args.max));
   for(const key of ['size','far','max','base','step','yard','stories'])if(Number.isFinite(args[key]))el(key).value=args[key];
  }
  const yardEligible=guided&&kind==='mixed'&&c===1&&f===0&&(/^(C[1-6])/.test(d)||/^C[12]/.test(overlay.value))&&type==='interior'&&args.layout.mode==='single'&&streetCount===1&&matches[+select.value]&&!complex&&number('width')>0&&number('front')>0&&Math.max(...turf.coordAll(lot).map(q=>turf.pointToLineDistance(q,turf.lineString(edge),{units:'feet'})))<=100&&!info.irregular&&!p.MemberBBLs&&!specials.length&&mapping.ready&&!selectedRear.length&&el('site-confirm').checked&&args.yard>20;
  el('elevated-label').hidden=el('elevated-note').hidden=!yardEligible;
  if(!yardEligible)el('elevated-yard').checked=false;
  if(yardEligible&&el('elevated-yard').checked)args.mixedYard={height:c*Math.max(14,args.floor),depth:20};
  if(!bounds&&Number.isFinite(effectiveCap)&&Number.isFinite(args.far)){args.far=Math.max(0,Math.min(effectiveCap,args.far));el('far').value=args.far}
  const blockers=proposed?HYZoning.regulatoryBlockers({limits,kind,manualQuality,specials,mappedReady:mapping.ready,mih:mapping.mih,qualifying,qualified:el('qualify').checked,siteType:type,layoutMode:args.layout.mode,streetVerified:!!el('site-confirm').checked&&number('width')>0,lotWidth:number('front'),assembly:!!p.MemberBBLs,legal:el('legal').value!=='unknown',siteClass:el('siteclass').value,lineup,lineupConfirmed,transitionConfirmed:boundary==='none'||(args.transitions.length>0&&!!adjacent),overlay:!!overlay.value}):[];
  if(proposed&&!bounds&&!blockers.length)blockers.push('No verified dimensional rule set is available.');
  if(proposed&&guided&&limits.variable&&el('near').value==='unknown')blockers.push('Confirm the applicable 100-foot wide-street distance band.');
  if(proposed&&guided&&limits.variable&&el('near').value==='mixed')blockers.push('Area-weighted FAR and portion-specific roof caps modeled under §§23-22 and 23-432. Lower common base-height maximum used conservatively. Floor-area distribution under §77-22 and separate street-wall rules require review.');
  if(proposed&&bandAnalysis?.incomplete)blockers.push('Some wide-street distance geometry is estimated; additional estimated area does not receive higher limits.');
  if(proposed&&info.irregular&&args.layout.mode==='single')blockers.push('Irregular interior lot geometry needs further boundary and street-wall analysis.');
  if(args.mixedYard)blockers.push('Conditional §35-53 elevated housing rear yard; retains 20 ft below housing under §33-26. Verify use and window conditions.');
  if(args.towerBase!=null)blockers.push('Tower study. Confirm district eligibility, street walls, setbacks and site-specific restrictions.');
  if(opRule)blockers.push('§113-11 requires a separate check of facility bulk, exceptions and certification.');
  if(proposed&&kind==='mixed')blockers.push('Mixed-use ground-floor and vertical use-location requirements need additional verification.');
  if(proposed&&complexFrontages)blockers.push('Multi-frontage preview: unmatched boundaries conservatively treated as rear lines; §23-344 lot portions and street-wall compliance require review.');
  if(opSubdistrict)blockers.push('§113-51–523: OP Subdistrict substitutes R4-1 use/bulk rules; 1.50 FAR standard cap applied, special dimensional rules not represented. This is not an as-of-right model.');
  if(proposed)blockers.push(...corridor.notes);

  if(proposed&&unevenOverlays)blockers.push('MapPLUTO overlay records differ across lots. '+overlayReport+'. Lot counts do not establish mapped extent. Verify overlay boundaries.'+(overlay.value?' The proposed '+overlay.value+' assumes full-site coverage.':''));
  if(proposed&&areaWarning)blockers.push(areaWarning);
  if(proposed&&code.sky)blockers.push('General §'+code.sky.ref+' sky exposure plane modeled as stepped floor plates; study target height is not a legal maximum. Alternate front setbacks, towers, permitted obstructions, adjacent districts and curb-level variation are not modeled.');
  if(proposed&&selectedRear.length)blockers.push('User-identified rear lot lines: verify that every legally required rear line was selected. Segment-buffer yard cuts include conservative rounded ends.');
  const preview=HYZoning.previewStatus({bounds,issues:blockers,specials,mappedReady:mapping.ready,subdistrict:opSubdistrict});
  const state=el('constraint-state');state.hidden=!proposed;
  state.dataset.blocked='false';state.dataset.unresolved=String(preview.unresolved);
  state.textContent=preview.title+(preview.specialLabel?' · '+preview.specialLabel:'');
  el('assumptions').hidden=!proposed||!blockers.length;
  el('assumptions-title').textContent='Assumptions & zoning review ('+blockers.length+')';
  el('assumptions-content').replaceChildren(...blockers.map(reason=>{const item=document.createElement('p');item.textContent=reason;return item}));
  const issues=[];
  if(number('width')<=0)issues.push('Street width unknown. Assumes narrow.');
  if(number('front')<=0&&interior)issues.push('Lot width unknown: assumes narrow-lot yard requirements.');
  if(type==='unknown')issues.push('Lot type unknown. Assumes interior.');
  if(info.irregular)issues.push('Irregular lot. Check each boundary.');
  if(!interior&&args.layout.mode==='single')issues.push('Complex or unverified '+type+' site: conservative single-rear-cut approximation; verify all lot portions.');
  if(args.layout.mode==='through'&&code.low>0&&args.layout.depth<190&&!el('shallow').checked)issues.push('Shallow through-lot relief not assumed; verify historical eligibility.');
  if(p.MemberBBLs)issues.push('Assembly: '+el('legal').selectedOptions[0].textContent+' (user assumption only); verify title, recorded documents and district boundaries.');
  if(args.partialRear)issues.push('One user-confirmed rear boundary modeled outside corner relief; 80% overall coverage retained conservatively. Verify other boundaries and portions.');
  if(specials.length)issues.push('Special district rules not comprehensively encoded: '+specials.join(', ')+'.');
  if(args.transitions.length)issues.push('§23-443(d) transition applied using confirmed boundary and adjacent site status.');
  if(lh)issues.push('Limited Height District selection requires verification; eligible-site height bonuses not modeled.');
  if(complex)issues.push('Check split zoning or special rules.');
  if(limits?.low)issues.push('Standard residential FAR only. Confirm low-density lot eligibility and enter verified heights.');
  if(limits?.handbookFAR)issues.push('R11A FAR based on DCP district guide, not a separate §23-22 row. Verify controlling text.');
  if(limits?.eq==='R8')issues.push(limits.r8Enhanced?'Conditional R8 UAP/senior increase: verified eligibility and outside-MIH mapping assumed; near-band only (§23-22, §23-432).':el('r8-program').value&&d==='R8'?'Enhanced R8 limits not applied: confirm program eligibility, site conditions and mapped outside-MIH wide-street band.':'Ordinary R8 limits; special qualifying wide-street increase excluded unless eligibility and site conditions confirmed.');
  if(limits?.variable&&hasHousing&&el('near').value==='unknown')issues.push('Wide-street distance not established from mapped street lines. Using the beyond-100-ft limits.');
  if(el('siteclass').value!=='standard')issues.push('Verify eligible site status. Height modifications excluded.');
  el('bulk').hidden=!guided&&!code.sky;
  if(guided){
   const h=housing.value==='qualifying'?limits.bonus:limits.standard;
   el('minbase').textContent=limits.minBase+' ft';
   el('maxbase').textContent=(bounds?.maxBase??h[0])+' ft';
   el('maxheight').textContent=(bounds?.maxHeight??h[1])+' ft';
   el('bulk-note').textContent=(args.distanceBand?'Beyond band: '+args.distanceBand.farHeight+' ft roof cap. Within band: up to '+(bounds?.maxHeight??args.max)+' ft. FAR weighted by lot portions. ':'')+'ZR §23-432 · '+limits.eq+(d!==limits.eq?' equivalent':'')+
    (housing.value==='qualifying'?' · Qualifying housing':' · Standard residences')+
    '. Verify site-specific modifications.';
   if(args.towerBase!=null){el('maxheight').textContent='Tower study';el('bulk-note').textContent='§23-435 · Tower coverage bands applied. Entered height is a study target.'}
   if(args.base<limits.minBase&&args.max>args.base&&args.step>0)issues.push('The proposed setback is below the minimum base height.');
   if(args.step<code.step||args.yard<code.low||args.base>h[0]||args.max>h[1])issues.push('Manual dimensions outside reference limits.');
  }else if(code.sky){
   el('minbase').textContent='Not applicable';
   el('maxbase').textContent=code.sky.wall+' ft / '+code.sky.stories+' stories';
   el('maxheight').textContent='Sky exposure plane';
   el('bulk-note').textContent='§'+code.sky.ref+' · '+code.step+' ft initial setback; slope '+(code.wide?code.sky.wide:code.sky.narrow)+':1 (vertical:horizontal). Maximum wall is the lesser of the height or story count; upper floor plates reduce as height increases. Study roof target only.';
   issues.push('General nonresidential sky exposure plane and yard depth modeled. Unverified lot portions, use eligibility and exceptions require review.');
  }else issues.push('Illustrative geometry. Residential coverage and stepped yards disabled.'+(facilityCoverage!==null?' §24-11 general facility coverage cap '+Math.round(facilityCoverage*100)+'% applied.':''));
  if(kind==='mixed'&&f&&limits.facilityThreshold)issues.push('Facility FAR limited to 1.00 above '+limits.facilityThreshold+' total FAR (§'+(overlay.value?'35-33':'24-162')+').');
  if(kind==='mixed')issues.push('Verify use locations and permitted stories. '+(args.mixedYard?'Conditional elevated rear yard modeled.':'Residential envelope applied throughout.'));
  if(guided&&limits.variable&&code.wide&&el('near').value==='no')issues.push('Confirm the modeled portion is beyond 100 ft.');
  if(guided&&type==='corner')issues.push('Verify the extent of the corner portion.');
  el('review').hidden=true;
  if(proposed&&issues.length){el('assumptions').hidden=false;const extra=document.createElement('p');extra.textContent=issues.join(' ');el('assumptions-content').append(extra);el('assumptions-title').textContent='Assumptions & zoning review'}
  el('references').hidden=!proposed;
  el('references').textContent=manualQuality?'Historical FAR · §23-153 (2020)':!limits?'Manual inputs':[
   hasHousing?(limits.low?'Housing §23-21':'Housing §23-22'):'',kind==='industrial'||limits.manufacturing&&kind==='commercial'?'Manufacturing / commercial §43-12':kind==='commercial'||c?(overlay.value?'Commercial §33-121':'Commercial §33-122'):'',
   kind==='facility'||f?(limits.manufacturing?'Facility §43-122':d.startsWith('C')?'Facility §33-123':overlay.value?'Facility §33-121':'Facility §24-11'):'',
   kind==='mixed'?'Combined §'+(overlay.value||d.startsWith('C')?'35-31':limits.facilityThreshold?'24-162':'24-161'):'',guided?'Heights §23-432 · Setback §23-433 · Coverage §23-362':'',
   guided&&interior?'Yard §23-342':'',code.sky?'Sky plane §'+code.sky.ref+' · Yard §'+code.sky.yardRef:''].filter(Boolean).join(' · ');
  el('summary').textContent=proposed?[(code.wide?'Wide':'Narrow')+' primary street · '+args.step+' ft setback',args.yard+(args.high!==args.yard?' / '+args.high:'')+' ft '+(args.layout.mode==='through'?'rear yard equivalent':'rear yard'),code.sky?'Sky-exposure plane · target height only':guided||facilityCoverage!==null?Math.round(args.coverage*100)+'% coverage cap':'Manual envelope'].join(' · '):'';
  el('frontages').textContent=args.layout.frontages.length?'Matched: '+[...new Set(args.layout.frontages.map(f=>f.name+' · '+f.width+' ft'))].join('; '):'No verified street matches yet.';
  el('layout').textContent=selectedRear.length?selectedRear.length+' user-identified rear lot line(s) · verify all legal rear boundaries.':streetCount>=3?'Multiple frontages. Unmatched edges are provisional rear lines.':args.layout.mode==='partial-corner'?'Partial corner: selected rear boundary clipped outside 100-ft intersection relief.':args.layout.mode==='corner'?'Corner relief modeled within 100 ft of the matched intersection.':args.layout.mode==='through'?'Central rear yard equivalent between opposing street frontages.':'Single rear-cut model; unverified or complex conditions require review.';
  const swatch=kind==='industrial'?'industrial':kind==='facility'?'facility':kind==='commercial'?'retail':'mass';
  el('after').style.setProperty('--swatch',el(swatch).style.accentColor);
  m.getSource('edge').setData(proposed?fc([turf.lineString(edge,{name:matches[+select.value]?.name||'Selected frontage',width:number('width')||null}),...args.layout.frontages.filter(f=>f.index!==+select.value).map(f=>turf.lineString(f.edge,{name:f.name,width:f.width}))]):fc([]));
  if(!proposed)result.textContent='Choose a district to model redevelopment.';
  else if(manualQuality&&!el('quality').value)result.textContent='Enter a Quality Housing FAR to model this comparison.';
  else if(manualQuality&&!el('quality').validity.valid)result.textContent='Check the historical FAR input.';
  else if(lineup&&!el('lineup').validity.valid)result.textContent='Check the street-wall line-up in Site & street conditions.';
  else if(['front','width'].some(k=>!el(k).validity.valid))result.textContent='Check widths in Site & street conditions.';
  else if(kind==='mixed'&&['shops','services'].some(k=>!el(k).value||!el(k).validity.valid))result.textContent='Enter whole, nonnegative floor counts.';
  else if(shopRule&&(c>2||kind==='commercial'&&preset==='manual'&&args.stories>2))result.textContent='§32-421 · Select at most two commercial floors for assumed Use Groups VI–X.';
  else if(kind==='mixed'&&c+f===0)result.textContent='Select at least one commercial or facility floor, or choose residential use.';
  else if(cap!=null&&args.far>cap)result.textContent='Target exceeds '+cap.toFixed(2)+' FAR. Lower it in Proposed development.';
  else if(keys.some(k=>!el(k).value||!el(k).validity.valid)||args.base>args.max){
   const bad=keys.find(k=>!el(k).value||!el(k).validity.valid);
   result.textContent=bad?'Check '+el(bad).parentElement.textContent.trim()+'. '+(el(bad).validationMessage||'Enter a value.'):'Base height cannot exceed building height.';
  }else{
   try{
    attempted=true;
    if(kind==='mixed')args.useCaps={commercialFloors:c,facilityFloors:f,commercial:limits.commercial||0,facility:opLimit??(limits.facility||0),facilityThreshold:limits.facilityThreshold,residential:manualQuality?args.far:housing.value==='qualifying'?limits.qualifying:limits.residential};
     if(guided&&streetCount>=2&&matches[+select.value]){
     const {stories,...fixed}=args;
     const key=JSON.stringify([edge,fixed,preset,orientation,preset==='manual'?stories:null]);
     if(presetCache?.key===key)r=presetCache.result;
     else{
      try{r=architecturalMassing(lot,edge,args,args.size,{orientation,preference:preset,unmatched:edges.filter((e,i)=>!matches[i])})}catch(error){console.warn('HY Zoning architectural geometry could not be processed.');r=null;}
      if(r)presetCache={key,result:r};
     }
    }
    if(!r&&guided&&streetCount>=2&&preset!=='podium'&&preset!=='manual'){
     // Retry with the same hard limits and all matched frontages, using
     // the lower, single-rear-cut site approximation rather than crashing.
     // Three-frontage sites must not drop their rear-line constraints.
     if(complexFrontages){result.textContent='No reliable multi-frontage stack fits the current modeled constraints.';}
     else el('architecture').textContent='Simplified geometry preview; architectural alternatives unavailable.';
    }
    if(!r&&guided&&(complexFrontages||['podium','manual'].includes(preset)&&streetCount>=2)){/* Do not substitute a different envelope. */}
    else if(!r&&preset==='manual')r=model(lot,edge,args,args.size);
    else if(!r){
     const {stories,...fixed}=args;
     const key=JSON.stringify([edge,fixed,preset]);
     if(presetCache?.key===key)r=presetCache.result;
     else{r=massingPreset(lot,edge,args,args.size,preset);presetCache={key,result:r}}
     if(r?.count>0){args.stories=r.count;el('stories').value=r.count}
    }
    if(r&&preset==='manual'&&r.count!==args.stories)r=null;
    if(r?.architectural){if(preset!=='manual')args.stories=r.count;el('stories').value=r.count;el('architecture').textContent=r.form+' · '+r.orientation+' · '+r.alternatives+' feasible candidates evaluated. Approx. wing depth '+Math.round(r.depth)+' ft.'+(r.upperProfile?.length?' Uppermost plate near frontages (overlapping 65-ft strips): '+r.upperProfile.map(p=>p.name+' '+Math.round(p.share*100)+'%').join(' · ')+'.':'')+(r.fallback?' Simplified form within the same envelope.':'')+(r.failedCandidates?' Some candidates could not be processed.':'')}
    if(r?.podium&&!r.architectural)el('architecture').textContent='Podium with narrower upper volume · conceptual form, not a legal tower option.';
    if(!HYZoning.validBase(r,args)){r=null;result.textContent=preset==='manual'?'The requested story count does not fit. Check the height and floor dimensions.':preset==='podium'?'No feasible podium and upper wing under these inputs. Try a different height, floor size or alternative.':guided&&complexFrontages?'No reliable multi-frontage stack fits the current modeled constraints.':'No valid street-wall/base-height stack fits. Adjust floor height or stories.';}
    else result.textContent=format(r.used)+' sf modeled · '+r.count+' floors'+(r.budget-r.used>1?' · '+((r.budget-r.used)/args.size).toFixed(2)+' unrealized FAR ('+format(r.budget-r.used)+' sf)':'')+(r.count<args.stories?' · Below requested story count':'');
   }catch(e){r=null;console.warn('HY Zoning geometry could not be processed.');result.textContent='Geometry processing failed. Existing building retained.'}
  }

  let facility=0;
  if(r&&!r.count){result.textContent='No floor fits. Check frontage, depth and height.';r=null;}
  if(r&&kind==='mixed'){
   const resLimit=manualQuality?args.far:housing.value==='qualifying'?limits.qualifying:limits.residential;
   const allocation=allocate(r,c,f,args.size,limits,resLimit);
   if(!allocation){
    r=null;result.textContent='No valid mixed-use stack fits the selected floor counts and use-specific FAR limits. Adjust the program or frontage.';
   }else ({commercial,facility}=allocation);
  }
  if(!r)el('architecture').textContent='';
  const walls=r?streetWallReport(r,args.layout.frontages):[];
  const wallReport=el('wall-report');
  wallReport.hidden=!walls.length;
  wallReport.textContent=walls.length?'Top base plate within 8 ft of matched lot edges · '+
   walls.map(w=>w.name+' '+Math.round(100*w.share)+'%').join(' · ')+
   (walls.length>1&&Number.isFinite(r.continuity)?' · Overall '+Math.round(100*r.continuity)+'%':'')+
   '. Design estimate only. Verify street lines and wall requirements.':'';
  if(r&&args.towerBase!=null)el('architecture').textContent=r.height>args.towerBase?'Tower coverage applied to upper floors.':'Fitted roof stays within the base height.';
  const amber=!r&&attempted?HYZoning.sketchSite(turf,lot,{standard:[args.base,args.max]},args.far*args.size):[];
  if(!r&&attempted&&args.far>0)result.textContent+=' · '+args.far.toFixed(2)+' unrealized FAR';
  const envelope=r?.envelope||amber;
  if(r&&kind==='commercial')commercial=r.used;
  if(r&&kind==='facility')facility=r.used;
  el('analysis').hidden=!proposed;
  if(proposed)showAnalysis({
   district:d,overlay:overlay.value,kind,shops:c,services:f,limits,bounds,cap:effectiveCap,qualifying,qualified:el('qualify').checked,
   historical:manualQuality,code,args,result:r,commercial,facility,ground:r?area(r.mass[0]):null,
   siteType:type,checked:el('site-confirm').checked,width:number('width'),lotWidth:number('front'),
   widthSource:manualWidth?'User input':'GIS estimate',areaSource:areaReported?'MapPLUTO':'GIS estimate',
   band:el('near').value,bandSource:(manualBand?'User input · ':'GIS · ')+el('near').selectedOptions[0].textContent+
    (args.distanceBand?' · '+(limits.fraction*100).toFixed(1)+'% within':''),
   irregular:info.irregular,mapping,specials,legal:'User selection · '+el('legal').selectedOptions[0].textContent,
   transition:boundary,siteClass:el('siteclass').value,opSubdistrict,limitedHeight:lh
  });
  const measure=n=>Number(n.toFixed(2)).toLocaleString("en-US",{maximumFractionDigits:2});
  const fit=el('fit');
  fit.hidden=!proposed;
  fit.textContent=!r?result.textContent:r.mixedSchedule?'Mixed stack uses at least 14 ft for commercial and 12 ft for facility floors; no uniform setback alignment. '+result.textContent:r.architectural?(kind==='mixed'?'Architectural stack uses at least 14 ft for commercial and 12 ft for facility floors. ':'')+result.textContent:r.aligned?
   'Floor-to-floor heights average '+measure(r.below)+' ft for the first '+r.split+' stories and '+measure(r.above)+' ft above the setback. '+result.textContent:
   args.alignBase?'Cannot align this setback. Using uniform floor heights. '+result.textContent:r.rounded?
   'Using '+r.floor.toFixed(4)+' ft per floor to fit the '+args.max+' ft building height. '+result.textContent:
   r.count<args.stories&&args.stories*args.floor>args.max?
   'Target needs '+Number((args.stories*args.floor).toFixed(3))+' ft. '+result.textContent:result.textContent;
  const description=el('description');
  description.hidden=!r?.count;
  if(r?.count){
   const top=r.height??r.count*r.floor;
   const wall=Math.min(top,r.wall);
   const setback=wall>0&&wall<top&&args.step>0;
   const program=kind==='mixed'?'mixed-use':kind==='facility'?'community facility':kind;
   description.textContent='The modeled '+r.count+'-story '+(limits?program+' ':'')+'building would '+
    (setback?'rise to a base height of '+measure(wall)+' feet, apply modeled upper setbacks (primary input '+measure(args.step)+' feet; other frontages may differ) and ':'')+
    'reach a height of '+measure(top)+' feet, excluding any bulkhead.'+
    (setback&&Math.abs(wall-args.base)>.005?' The setback occurs at the last full floor below the entered base height of '+measure(args.base)+' feet.':'');
  }
  const mass=r?.mass||[];
  el('export').hidden=!r?.count;
  el('export').onclick=r?.count?()=>{
   const svg=studyDrawing(lot,r,{address:p.Address||'Selected zoning lot',existing:[p.ZoneDist1,p.ZoneDist2].filter(Boolean).join(' / '),proposed:d+(overlay.value?' / '+overlay.value:''),size:args.size,frontage:matches[+select.value]?.name});
   const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
   const a=document.createElement('a');a.href=url;a.download='HY-ZoLa-'+'concept'+'.svg';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }:null;
  let spaces={rear:null,unused:null};
  if(r&&envelope.length){try{spaces=openSpace(lot,edge,args,envelope,mass);if(r?.approximateRear){spaces.rear=r.rearShape;const ground=envelope.find(f=>f.properties.low===0);spaces.unused=ground&&mass[0]?turf.difference(fc([ground,mass[0]])):null}}catch{/* Do not display unreliable ground polygons. */}}
  m.getSource('rear').setData(fc(spaces.rear?[spaces.rear]:[]));
  m.getSource('unused').setData(fc(spaces.unused?[spaces.unused]:[]));
  el('space-legend').hidden=!r||!envelope.length;
  el('space-note').textContent=amber.length?'Amber envelope · approximate inset.':r?.approximateRear?'Multi-frontage envelope: coverage cap applied to building footprint. Shaded strips are provisional rear-yard assumptions, not a verified legal boundary.':envelope.length?'Modeled '+(args.layout.mode==='through'?'rear yard equivalent ':'rear yard ')+format(area(spaces.rear))+' sf · unused ground-level envelope '+format(area(spaces.unused))+' sf. Yard and coverage geometry are assumptions, not a certified zoning boundary. Other open areas may reflect coverage limits.':'';
  el('preset-info').textContent=r?.podium?'Uppermost plate is '+Math.round(100*area(mass.at(-1))/area(mass[0]))+'% of ground plate. Conceptual shape; not a legal tower option.':r?.architectural?'Ranked within a common modeled envelope; known height, yard, coverage and FAR constraints unchanged.':preset==='manual'?'Edit the number of stories under Proposed development.':r?'Selected '+r.count+' stories · '+(100*area(mass[0])/args.size).toFixed(1)+'% modeled ground coverage. FAR target and bulk controls unchanged.':'No feasible stack under the current assumptions.';
  m.getSource('shell').setData(fc(envelope.map(f=>amber.length?{...f,properties:{...f.properties,amber:true}}:f)));
  m.getSource('mass').setData(fc(kind==='mixed'?mass.slice(c+f):kind==='residential'?mass:[]));
  m.getSource('retail').setData(fc(kind==='commercial'?mass:kind==='mixed'?mass.slice(0,c):[]));
  m.getSource('industrial').setData(fc(kind==='industrial'?mass:[]));
  m.getSource('facility').setData(fc(kind==='facility'?mass:kind==='mixed'?mass.slice(c,c+f):[]));
  const valid=!!r?.count,hasEnvelope=envelope.length>0;
  const name=(d==='custom'?el('custom').value||'Manual':d)+(overlay.value?' / '+overlay.value:'');
  const residential=!valid||!limits?null:hasHousing?r.used-commercial-facility:0;
  currentProposal=valid?{name,detail:[name,kind,hasHousing?housing.value:'',el('preset').selectedOptions[0].textContent,preview.unresolved?'review needed':''].filter(Boolean).join(' · '),
   metrics:{...HYZoning.scenarioMetrics(r,args.size,residential),
    ...(limits?{residential,commercial,facility,industrial:kind==='industrial'?r.used:0}:{})},
   layers:{mass:kind==='mixed'?mass.slice(c+f):kind==='residential'?mass:[],retail:kind==='commercial'?mass:kind==='mixed'?mass.slice(0,c):[],industrial:kind==='industrial'?mass:[],facility:kind==='facility'?mass:kind==='mixed'?mass.slice(c,c+f):[]}}:null;
  refreshComparison();
  el('split').disabled=!valid;
  if(valid!==modelValid||hasEnvelope!==envelopeValid){modelValid=valid;envelopeValid=hasEnvelope;view(viewMode)}
  const hint=el('pick');hint.hidden=!proposed;
  hint.textContent=!proposed?'':valid?result.textContent+(preview.unresolved?' · Preview':''):result.textContent;
  hint.dataset.warning=String(proposed&&!valid);
  const comparison=capacityComparison({size:args.size,referenceFar:manualQuality?null:effectiveCap,targetFar:proposed?args.far:null,used:r?.used,existingArea:p.BldgArea,existingFar:p.BuiltFAR,existingHeight:currentHeight,modeledHeight:r?(r.height??r.count*r.floor):null});
  el('capacity').hidden=!proposed;
  el('capacity-target').hidden=manualQuality;
  const values=[['Existing reported',comparison.prior,'existing'],['FAR reference budget',comparison.reference,'reference'],['Requested target',comparison.budget,'target'],['Fitted gross area',comparison.fit,'fit']];
  const scale=Math.max(1,...values.map(v=>v[1]??0));
  el('capacity-bars').replaceChildren(...values.map(([name,value,kind])=>{
   const row=document.createElement('div');row.className='s-cap-row';
   const label=document.createElement('span');label.textContent=name;
   const amount=document.createElement('b');amount.textContent=value===null?'Unknown':format(value)+' sf';
   const track=document.createElement('div');track.className='s-cap-track';
   const bar=document.createElement('i');bar.className='s-cap-'+kind;bar.style.width=(value===null?0:100*value/scale)+'%';
   track.append(bar);row.append(label,amount,track);return row;
  }));
  const signed=n=>(n>0?'+':n<0?'−':'')+format(Math.abs(n));
  const notes=[];
  if(comparison.fitFar!==null)notes.push('Fitted FAR '+comparison.fitFar.toFixed(2));
  if(comparison.utilization!==null)notes.push((100*comparison.utilization).toFixed(1)+'% of target fitted');
  if(comparison.shortfall!==null)notes.push(format(comparison.shortfall)+' sf unfitted');
  if(comparison.areaChange!==null)notes.push(signed(comparison.areaChange)+' sf vs reported existing');
  const lowerBound=knownRoof!==null&&currentHeight===null;
  if(lowerBound)notes.push('Incomplete roof data. Height difference unavailable.');
  if(comparison.heightChange!==null)notes.push(signed(comparison.heightChange)+' ft roof difference');
  el('capacity-detail').textContent=notes.join(' · ')||'A valid stack is needed to calculate fit.';
  const rows=[
   ['District',[zone,p.ZoneDist2,p.ZoneDist3,p.ZoneDist4].filter(Boolean).join(' / '),!proposed?'—':d==='custom'?el('custom').value||'Manual':d],
   ['Overlay',overlayReport||'—',overlay.value||'—'],
   ['Lot area (sf)',num(size),proposed?num(args.size):'—'],
   [manualQuality?'2020 QH FAR':'Maximum FAR','—',manualQuality?(legacyQH[d]?.toFixed(2)??'—'):effectiveCap!=null?effectiveCap.toFixed(2):proposed?'Manual':'—'],
   ['Proposed FAR','—',proposed&&known(args.far)?args.far.toFixed(2):'—'],
   ['Reported / modeled area (sf)',num(p.BldgArea),num(r?.used)],
   ['Reported / modeled FAR',known(p.BuiltFAR)?Number(p.BuiltFAR).toFixed(2):'—',r?(r.used/args.size).toFixed(2):'—'],
   ['Stories',known(p.NumFloors)?p.NumFloors:'—',r?.count??'—'],
   ['Base height (ft)','—',r?measure(Math.min(r.wall,r.height??r.count*r.floor)):'—'],
   ['Building height (ft)',lowerBound?'≥ '+num(Math.floor(knownRoof)):num(currentHeight),r?measure(r.height??r.count*r.floor):'—']
  ];
  if(r&&limits){
   rows.push(['Lot coverage','—',(100*area(r.mass[0])/args.size).toFixed(1)+'%']);
   if(kind==='industrial')rows.push(['Industrial (sf)','—',num(r.used)]);
   if(kind==='mixed'||kind==='commercial')rows.push(['Commercial (sf)',num(p.ComArea),num(commercial)]);
   if(kind==='mixed'||kind==='residential'){
    rows.push(['Residential (sf)',num(p.ResArea),num(residential)]);
    rows.push(['Illustrative dwelling units',num(p.UnitsRes),num(currentProposal.metrics.units)]);
   }
   if(kind==='facility'||f)rows.push(['Community facility (sf)','—',num(f?facility:r.used)]);
  }
  el('rows').replaceChildren(...rows.map(values=>{
   const row=document.createElement('tr');
   for(const value of values)row.insertCell().textContent=value;
   const help=rowHelp[values[0]];
   if(help){
    row.title=help;
    const button=document.createElement('button'),note=document.createElement('small');
    button.type='button';button.className='s-row-info';button.textContent='ⓘ';
    button.setAttribute('aria-label','Explain '+values[0]);button.setAttribute('aria-expanded','false');
    note.textContent=help;note.hidden=true;
    button.onclick=()=>{note.hidden=!note.hidden;button.setAttribute('aria-expanded',String(!note.hidden))};
    row.cells[0].append(' ',button,note);
   }
   return row;
  }));
 }
 function updateOverlay(){
  el('overlay-help').textContent=limits?.manufacturing?'Conventional manufacturing district: general FAR only. No D-suffix, A-suffix or paired-district provisions modeled.':scenario.value.startsWith('C')?
   (limits.eq?'Residential equivalent · '+limits.eq+(scenario.value==='C3A'?' (§34-03)':' (§34-112)'):'No residential equivalent. Commercial and facility scenarios only.'):overlay.disabled?(scenario.value==='mapped'?'Select a residential district to try an overlay.':'Overlays require a supported residential district.'):overlay.value?'Proposed commercial overlay. Assumes full-lot coverage; verify depth and special rules.':'Choose an overlay to add commercial floors.';
  draw();
 }
 function changeUse(){configure();applySite();updateOverlay();view('after');el('home').click()}
 overlay.onchange=()=>{
  if(!overlay.value&&use.value==='mixed'&&!number('services'))use.value='residential';
  if(overlay.value&&use.value==='residential'){use.value='mixed';el('shops').value=1;el('services').value=0};changeUse()};
 use.onchange=housing.onchange=changeUse;
 el('align').onchange=draw;
 el('quality').oninput=draw;
 for(const key of ['transition-edge','transition-zone','transition-status','lh','legal'])el(key).onchange=draw;
 for(const key of ['partial','shallow'])el(key).onchange=()=>{applySite();draw()};
 for(const box of el('rear-edges').querySelectorAll('input'))box.onchange=()=>{presetCache=null;draw()};
 el('elevated-yard').onchange=()=>{presetCache=null;draw()};
 el('preset').onchange=el('orientation').onchange=()=>{
  if(el('preset').value==='tower')el('max').value=Math.max(number('max'),360);
  draw();view('after');el('home').click()};
 for(const key of [...keys,'custom'])el(key).onchange=()=>{touched=true;if(key==='stories')el('preset').value='manual';draw()};
 el('lineup').onchange=draw;
 for(const key of ['site-confirm','qualify','r8-program'])el(key).onchange=()=>{if(scenario.value==='R8'&&el('r8-program').value||key==='r8-program')configure();draw()};
 for(const key of ['shops','services'])el(key).onchange=()=>{configure(true);draw()};
 for(const key of ['width','front','type','form','near','siteclass'])el(key).oninput=()=>{
  touched=true;
  el('site-confirm').checked=false;
  if(key==='near')manualBand=el('near').value!=='mixed';
  if(key==='width')manualWidth=true;
  if(key==='width')el('match').textContent='Manual width. Verify against the City Map.';
  applySite();draw();
 };
 select.onchange=()=>{touched=true;pickStreet()};
 function reset(restoreSite=true){
  const d=scenario.value,mapped=d==='mapped',manual=d==='custom';
  const defaults=[8,size,60,80,15,20,'',10];
  el('qualify').checked=false;el('r8-program').value='';el('assumptions').open=false;
  keys.forEach((k,i)=>el(k).value=defaults[i]);
  if(restoreSite){readSite();for(const box of el('rear-edges').querySelectorAll('input'))box.checked=false;}
  el('align').checked=false;
  el('elevated-yard').checked=false;el('preset').value=manual?'manual':'balanced';el('orientation').value='auto';
  presetCache=null;
  el('shops').value=1;el('services').value=0;
  el('other').hidden=!manual;
  el('edit').hidden=mapped;el('edit').open=manual;
  overlay.value='';overlay.disabled=!Object.hasOwn(standardFAR,d);
  el('after').disabled=el('both').disabled=el('envelope').disabled=mapped;el('split').disabled=true;
  el('note').textContent=(complex?'Complex parcel. Check district boundaries and special rules. ':'')+(mapped?'Existing area and stories from MapPLUTO. Height is the tallest matched NYC OTI roof.':(manual?'Manual inputs only. ':'')+'Check frontage and yards. Illustrative dimensions only.');
  use.value='residential';housing.value='standard';el('quality').value='';
  configure();applySite();view(mapped?'before':'after');updateOverlay();if(session.pinned&&modelValid)view('split',true);
 }
 el('reset').onclick=()=>reset(true);
 el('analysis').ontoggle=()=>m.resize();
 scenario.onchange=()=>{reset(false);el('home').click()};
 scenario.value='mapped';reset();lookup();lookupRegulatoryMaps();
 return ({tallest,comparable})=>{knownRoof=tallest;currentHeight=comparable;draw()};
}
let session;
function finish(returnToMap=true){
 if(!session)return;
 el('analysis').ontoggle=null;
 const {controller,map,onReturn}=session;
 if(map)stopSplit(map);
 session=null;
 controller.abort();
 const center=map?.getCenter().toArray();
 const zoom=map?.getZoom();
 map?.remove();
 dialog.querySelectorAll('input,select,button:not(#s-close)').forEach(n=>n.onclick=n.oninput=n.onchange=null);
 if(returnToMap&&center)onReturn?.({center,zoom});
}
function close(){dialog.close();finish()}
el('close').onclick=close;
dialog.addEventListener('cancel',e=>{e.preventDefault();close()});
dialog.addEventListener('close',()=>{if(!dialog.open)finish()});
function open(mode,title,replaceView=false){
 if(dialog.open&&!replaceView)return;
 finish(!replaceView);
 const parcel=mode==='parcel';
 const controller=new AbortController();
 session={controller};
 dialog.dataset.mode=mode;
 dialog.classList.remove('s-map-focus');
 el('focus').hidden=!parcel;
 el('focus').setAttribute('aria-expanded','true');
 el('focus').textContent='Map focus';
 el('focus').onclick=()=>{
  const focused=dialog.classList.toggle('s-map-focus');
  el('focus').setAttribute('aria-expanded',String(!focused));
  el('focus').textContent=focused?'Controls':'Map focus';
  requestAnimationFrame(()=>{if(session?.controller===controller){session.map?.resize();session.reference?.resize()}});
 };
 dialog.setAttribute('aria-label',parcel?'3D zoning comparison':'3D neighborhood explorer');
 el('mode').textContent=parcel?'3D ZONING STUDY':'3D NEIGHBORHOOD';
 el('title').textContent=title;
 el('status').textContent='Loading 3D…';
 el('parcel-camera').hidden=!parcel;
 el('neighborhood-camera').hidden=parcel;
 dialog.querySelector('.s-tools').hidden=true;
 el('neighborhood-back').hidden=true;
 el('ground-hint').hidden=true;
 const selector=el(parcel?'switch-lot':'select-lot');
 selector.disabled=true;selector.textContent='Select lot';selector.setAttribute('aria-pressed','false');
 el('add-map').disabled=el('add-lot').disabled=false;
 el('pick').hidden=parcel;
 el('pick').dataset.warning='false';
 el('pick').textContent=parcel?'':'Tap a building or tax lot to model zoning.';
 if(!dialog.open)dialog.showModal();
 return controller.signal;
}
const baselineLayers=new Set(['paper','street','wash','member-boundaries','lot','city','existing','existing-flat']);
const baselineGeoSources=['members','lot','city','existing'];
function cameraState(m){
 return {center:m.getCenter(),zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing(),padding:m.getPadding()};
}
function syncReference(m){
 const ref=session?.reference;
 if(!ref||session.map!==m)return;
 for(const id of baselineGeoSources){
  const source=m.getSource(id),copy=ref.getSource(id);
  if(source&&copy)copy.setData(source.serialize().data);
 }
}
// Keep the existing pane passive: only the primary map accepts navigation.
// This avoids recursive camera feedback and gives both panes identical scale.
function stopSplit(m){
 if(session?.map!==m)return;
 const ref=session.reference;
 if(ref){
  m.off('move',session.syncCamera);
  m.off('resize',session.syncSize);
  ref.remove();session.reference=null;session.syncCamera=null;session.syncSize=null;
 }
 const stage=el('map').parentElement;
 const wasSplit=stage.classList.contains('s-split-active');
 stage.classList.remove('s-split-active');
 for(const id of ['reference-map','reference-label','proposal-label'])el(id).hidden=true;
 if(wasSplit)m.resize();
}
function startSplit(m){
 if(session?.map!==m)return false;
 if(session.reference)return true;
 const stage=el('map').parentElement;
 try{
  const style=JSON.parse(JSON.stringify(m.getStyle()));
  const pin=session.pinned;
  style.layers=style.layers.filter(l=>pin?(baselineLayers.has(l.id)&&!['existing','existing-flat'].includes(l.id)||Object.hasOwn(pin.layers,l.id)):baselineLayers.has(l.id));
  if(pin)for(const layer of style.layers)if(Object.hasOwn(pin.layers,layer.id)){
   style.sources[layer.source].data=fc(pin.layers[layer.id]);
   layer.layout={...layer.layout,visibility:'visible'};
  }
  const sources=new Set(style.layers.map(l=>l.source).filter(Boolean));
  for(const id of Object.keys(style.sources))if(!sources.has(id))delete style.sources[id];
  for(const layer of style.layers)if(['existing','existing-flat'].includes(layer.id))layer.layout={...layer.layout,visibility:'visible'};
  stage.classList.add('s-split-active');
  for(const id of ['reference-map','reference-label','proposal-label'])el(id).hidden=false;
  m.resize();
  const ref=new maplibregl.Map({container:el('reference-map'),...cameraState(m),style,interactive:false,maxPitch:75,maxZoom:22});
  session.reference=ref;
  let pending=false;
  const sync=()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;if(session?.reference===ref)ref.jumpTo(cameraState(m));});};
  const resize=()=>{if(session?.reference===ref){ref.resize();sync()}};
  session.syncCamera=sync;session.syncSize=resize;
  m.on('move',sync);m.on('resize',resize);
  ref.once('style.load',()=>{if(session?.reference===ref){syncReference(m);sync();}});
  ref.on('error',()=>{if(session?.reference===ref)el('status').textContent='Comparison view has unavailable map data.';});
  sync();return true;
 }catch(error){
  stopSplit(m);el('status').textContent='Side-by-side visualization unavailable. Use the single-map views.';return false;
 }
}
function createMap(camera,options={}){
 const m=new maplibregl.Map({container:el('map'),...camera,maxPitch:75,maxZoom:22,...options,
  style:{version:8,sources:{street:{type:'raster',tiles:['https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'],tileSize:256,maxzoom:16,attribution:'USGS The National Map'}},
  layers:[{id:'paper',type:'background',paint:{'background-color':'#edeff3'}},{id:'street',type:'raster',source:'street',paint:{'raster-saturation':-.78,'raster-opacity':.72}}]}});
 session.map=m;
 const canvas=m.getCanvas();
 canvas.addEventListener('webglcontextlost',()=>{if(session?.map===m)el('status').textContent='3D graphics interrupted. Return to 2D if the view does not recover.';});
 canvas.addEventListener('webglcontextrestored',()=>{if(session?.map===m)el('status').textContent='3D graphics restored. Recenter if needed.';});
 m.addControl(new maplibregl.NavigationControl({visualizePitch:true}),'top-right');
 return m;
}
function extrusion(m,id,color,opacity,filter,source=id){
 const layer={id,type:'fill-extrusion',source,paint:{'fill-extrusion-color':color,'fill-extrusion-base':['get','low'],'fill-extrusion-height':['get','high'],'fill-extrusion-opacity':opacity}};
 if(filter)layer.filter=filter;
 m.addLayer(layer);
}
window.openStudy=async (lot,origin=null,members=[lot],replaceView=false,previousScenario=null)=>{
 if(!HYGeo.validParcel(lot)){
  notice('Select a tax lot or search a BBL first.','warn');return;
 }
 const p=lot.properties;
 const signal=open('parcel',[p.Address,[p.ZoneDist1,p.ZoneDist2,p.ZoneDist3,p.ZoneDist4].filter(Boolean).join(' / '),p.MemberBBLs?p.MemberBBLs.length+' tax lots':'BBL '+p.BBL].filter(Boolean).join(' · '),!!origin||replaceView);
 if(!signal)return;
 if(origin){
  el('neighborhood-back').hidden=false;
  el('neighborhood-back').onclick=()=>window.openNeighborhood(origin.view,origin.returnToMap,true);
  // A direct 2D selection has no prior 3D camera. Keep its Leaflet view intact.
  if(origin.view.camera)session.onReturn=()=>origin.returnToMap({center:origin.view.camera.center,zoom:origin.view.camera.zoom-origin.view.zoomOffset});
  highlightParcel(members[0]);
 }
 try{
  await dependencies(true);
  if(signal.aborted)return;
  const bounds=turf.bbox(lot);
  const span=turf.distance(bounds.slice(0,2),bounds.slice(2),{units:'feet'});
  el('study-block').onclick=()=>window.openNeighborhood({camera:{center:turf.center(lot).geometry.coordinates,zoom:16.8,pitch:40},zoomOffset:-1,area:true},()=>{},true);
  const camera={center:turf.center(lot).geometry.coordinates,zoom:18,pitch:55,bearing:-28};
  function frame(){
   const view=el('map');
   // The synchronized panes share one zoom. Include A's fitted roof only
   // while its geometry is visible, even if B has a much lower limit.
   const pinnedRoof=session?.reference?session.pinned?.metrics.height:0;
   const height=Math.max(+el('max').value||80,pinnedRoof??0);
   const pixelsPerFoot=Math.min(view.clientWidth*.72/span,view.clientHeight*.57/(height+span*.55));
   return {...camera,zoom:Math.min(19.6,Math.log2(194500*pixelsPerFoot)),padding:{top:Math.round(view.clientHeight*.2),bottom:0,left:0,right:0}};
  }
  const m=createMap(camera);
  el('home').onclick=()=>m.easeTo(frame());
  el('plan').onclick=()=>m.easeTo({pitch:0,bearing:0});
  el('spin').onclick=()=>m.rotateTo(m.getBearing()+45);
  el('tilt').oninput=()=>m.setPitch(+el('tilt').value);
  el('tilt').value=camera.pitch;
  m.on('pitch',()=>el('tilt').value=m.getPitch());
  m.on('error',()=>{if(!signal.aborted)el('status').textContent='Some 3D map data could not load.'});
  m.once('style.load',()=>{
   if(signal.aborted)return;
   for(const id of ['members','lot','edge','city','mass','shell','existing','retail','industrial','facility','rear','unused','width-lines','wide-band','estimated-band'])m.addSource(id,{type:'geojson',data:id==='lot'?lot:id==='members'&&members.length>1?fc(members):fc([]),maxzoom:21,tolerance:0});
   if(m.getLayer('street'))m.addLayer({id:'wash',type:'background',paint:{'background-opacity':0}});
   for(const [id,color,opacity] of [['rear','#249c83',.65],['unused','#a28bd8',.7]])m.addLayer({id,type:'fill',source:id,paint:{'fill-color':color,'fill-opacity':opacity}});
    for(const [id,color] of [['estimated-band','#808080'],['wide-band','#d5a233']])m.addLayer({id,type:'fill',source:id,layout:{visibility:'none'},paint:{'fill-color':color,'fill-opacity':.3}});
   m.addLayer({id:'width-lines',type:'line',source:'width-lines',layout:{visibility:'none'},paint:{'line-color':['case',['get','wide'],'#c38b27','#4b83b5'],'line-width':4}});
    m.addLayer({id:'member-boundaries',type:'line',source:'members',paint:{'line-color':'#8968ac','line-width':2,'line-dasharray':[2,2]}});
   for(const [id,color,width] of [['lot','#361952',3],['edge','#ffbd00',7]]){
    m.addLayer({id,type:'line',source:id,paint:{'line-color':color,'line-width':width}});
   }
   for(const [id,color,opacity] of [['city','#a2b1c2',.72],['existing','#1962cf',1],['facility','#b34286',1],['retail','#008579',1],['industrial','#546d28',1],['mass','#fa7924',1],['shell','#7632ed',.15]])extrusion(m,id,color,opacity);
   m.addLayer({id:'existing-flat',type:'fill',source:'existing',filter:['==',['get','high'],0],paint:{'fill-color':'#1962cf'}});
   try{
    const report=controls(m,lot);

    bindGroundPicker(m,signal,el('switch-lot'),next=>{
     inspect(next);
     window.openStudy(next,origin,[next],true);
    },true);
    bindAssembly(m,members,origin,signal);
    if(previousScenario&&previousScenario.district!=='mapped'){
     el('scenario').value=previousScenario.district;el('scenario').onchange();
     if(!el('overlay').disabled){el('overlay').value=previousScenario.overlay;el('overlay').onchange()}
     const validUse=[...el('use').options].some(o=>o.value===previousScenario.use&&!o.disabled);
     if(validUse){el('use').value=previousScenario.use;el('shops').value=previousScenario.shops;el('services').value=previousScenario.services;el('use').onchange()}
     if(previousScenario.housing==='qualifying'&&!el('housing').querySelector('[value=qualifying]').disabled){el('housing').value='qualifying';el('housing').onchange()}
     if(previousScenario.preset!=='manual'&&previousScenario.district!=='custom'){el('preset').value=previousScenario.preset;el('preset').onchange()}
     el('assembly').open=true;
     el('assembly-status').textContent='Assembly updated. District and supported program retained; target FAR, dimensions, frontage and eligibility reset for review. Dashed lines are individual lots.';
    }
    dialog.querySelector('.s-tools').hidden=false;
    dialog.querySelector('.s-tools').scrollTop=0;
    m.resize();m.jumpTo(frame());
    el('status').textContent='Loading surrounding buildings…';
    context(m,lot,signal,report,members);
   }catch(e){el('status').textContent='Comparison unavailable for this parcel. '+e.message}
  });
 }catch(e){if(!signal.aborted)el('status').textContent='Unable to start 3D. Check WebGL and network access. '+e.message}
};

// Add and remove actual MapPLUTO polygons. Rebuild the study after assembly changes.
function bindAssembly(m,members,origin,signal){
 const status=el('assembly-status'),root=el('members'),input=el('add-bbl');
 const {assembleLots}=HYZoning.geometry(turf);
 let picking=false,busy=false;
 el('assembly').open=members.length>1;
 el('lot-count').textContent='('+members.length+')';
 status.textContent='Conceptual assembly only. Legal zoning lot status must be verified.'+(members.length>1?' Dashed lines: constituent tax lots. Solid line: assembled site.':'');
 input.value='';root.replaceChildren();el('add-map').textContent='Pick on map';
 function apply(next){
  const lot=assembleLots(next);
  const proposal={district:el('scenario').value,overlay:el('overlay').value,use:el('use').value,housing:el('housing').value,shops:el('shops').value,services:el('services').value,preset:el('preset').value};
  window.openStudy(lot,origin,next,true,proposal);
 }
 for(const member of members){
  const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');
  const area=Number(member.properties.LotArea);
  label.textContent=(member.properties.Address||'Tax lot')+' · '+member.properties.BBL+(area>0?' · '+format(area)+' sf':' · area unknown');
  if(members.length>1)label.textContent+=' · '+(HYZoning.overlayCodes(member.properties).join(' / ')||'No overlay reported');
  button.textContent='Remove';button.disabled=members.length===1;
  button.onclick=()=>{try{apply(members.filter(f=>f!==member))}catch(e){status.textContent=e.message}};
  row.append(label,button);root.append(row);
 }
 async function add(resolve){
  if(busy||signal.aborted)return;
  busy=true;el('switch-lot').disabled=true;status.textContent='Looking up MapPLUTO tax lot…';
  try{
   const lot=await resolve();
   if(signal.aborted||!lot)return;
   apply([...members,lot]);
  }catch(e){if(!signal.aborted){status.textContent=e.message||'Unable to add tax lot.';el('pick').hidden=false;el('pick').textContent=status.textContent;el('pick').dataset.warning='true'}}
  finally{busy=false;if(!signal.aborted)el('switch-lot').disabled=false}
 }
 el('add-lot').onclick=()=>{
  const id=selectionBBL({MPLUTO_BBL:input.value});
  if(!id){status.textContent='Enter a valid 10-digit NYC BBL.';return}
  add(()=>resolveNeighborhoodLot({properties:{MPLUTO_BBL:id}},null,signal));
 };
 el('add-map').onclick=()=>{
  picking=!picking;el('switch-lot').disabled=picking;el('add-map').textContent=picking?'Cancel map pick':'Pick on map';
  m.getCanvas().style.cursor=picking?'crosshair':'';
  el('pick').hidden=false;el('pick').dataset.warning='false';el('pick').textContent=picking?'Tap an adjacent building or open tax lot.':'Map pick canceled.';
 };
 m.on('click',e=>{
  if(!picking||busy)return;
  picking=false;el('add-map').textContent='Pick on map';m.getCanvas().style.cursor='';
  const hit=m.queryRenderedFeatures(e.point,{layers:['city']})[0];
  const feature=hit?{type:'Feature',geometry:hit.geometry,properties:hit.properties}:null;
  add(()=>resolveNeighborhoodLot(feature,e.lngLat,signal));
 });
}
// Stable cells let the shared GIS LRU reuse overlap across pans and zooms.
const CELL_WIDTH=.004,CELL_HEIGHT=.003,MAX_CELLS=12,MAX_CELL_FEATURES=350,MAX_FEATURES=3600;
const NYC_BOUNDS=[-74.28,40.48,-73.68,40.94];
function neighborhoodCells(bounds,center,zoom){
 const [west,south,east,north]=NYC_BOUNDS;
 // Use smaller queries at close zoom to improve coverage in dense blocks.
 const scale=zoom>=17 ? .5 : 1;
 const width=CELL_WIDTH*scale,height=CELL_HEIGHT*scale;
 const minX=Math.floor(Math.max(west,bounds.getWest())/width);
 const maxX=Math.floor(Math.min(east,bounds.getEast())/width);
 const minY=Math.floor(Math.max(south,bounds.getSouth())/height);
 const maxY=Math.floor(Math.min(north,bounds.getNorth())/height);
 if(minX>maxX||minY>maxY)return [];
 // Only enumerate cells close enough to be among the nearest MAX_CELLS.
 const cx=center.lng/width,cy=center.lat/height;
 const x0=Math.max(minX,Math.min(maxX,Math.floor(cx)));
 const y0=Math.max(minY,Math.min(maxY,Math.floor(cy)));
 const cells=[];
 for(let x=Math.max(minX,x0-MAX_CELLS);x<=Math.min(maxX,x0+MAX_CELLS);x++){
  for(let y=Math.max(minY,y0-MAX_CELLS);y<=Math.min(maxY,y0+MAX_CELLS);y++){
   cells.push({x,y,width,height,key:`${scale}:${x},${y}`,distance:(x+.5-cx)**2+(y+.5-cy)**2});
  }
 }
 return cells.sort((a,b)=>a.distance-b.distance).slice(0,MAX_CELLS+1);
}
async function loadCell({x,y,width,height},signal){
 const geometry=JSON.stringify({xmin:x*width,ymin:y*height,xmax:(x+1)*width,ymax:(y+1)*height,spatialReference:{wkid:4326}});
 const data=await request(footprints,{
  ...gisParams(geometry,'esriGeometryEnvelope'),outFields:HYGeo.buildingFields,
  orderByFields:'OBJECTID',resultRecordCount:MAX_CELL_FEATURES+1
 },signal,{timeout:8000});
 if(!Array.isArray(data.features))throw Error('Invalid building footprint response');
 return data;
}
function zoneView(m,signal){
 const button=document.createElement('button');button.textContent='Zoning';button.id='s-zones';
 el('neighborhood-camera').append(button);
 let on=flags.zoning,controller,timer,labels=[];
 m.addSource('plan-zoning',{type:'geojson',data:fc([])});
 m.addLayer({id:'plan-zone-fill',type:'fill',source:'plan-zoning',paint:{'fill-color':['get','ink'],'fill-opacity':.29}},'missing-roof-height');
 m.addLayer({id:'plan-zone-edge',type:'line',source:'plan-zoning',paint:{'line-color':'#6e486c','line-width':1.4}},'missing-roof-height');
 function wipe(){controller?.abort();for(const l of labels)l.remove();labels=[]}
 async function update(){
  wipe();button.setAttribute('aria-pressed',String(on));button.textContent='Zoning';
  if(!on||m.getZoom()<13){m.getSource('plan-zoning').setData(fc([]));if(on)button.textContent='Zoning · zoom in';return}
  const ac=controller=new AbortController(),b=m.getBounds();
  const box=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
  const [xmin,ymin,xmax,ymax]=box;
  try{
   const data=await request(apiLayer('zoning'),{...gisParams(JSON.stringify({xmin,ymin,xmax,ymax,spatialReference:{wkid:4326}}),'esriGeometryEnvelope'),outFields:'ZONEDIST'},ac.signal);
   if(signal.aborted||ac.signal.aborted)return;
   const features=data.features.map(f=>turf.feature(f.geometry,{ink:zoneColor(f.properties.ZONEDIST),name:f.properties.ZONEDIST}));
   m.getSource('plan-zoning').setData(fc(features));
   const used=[];
   for(const f of features){
    if(labels.length>=15)break;
    try{
     const cut=turf.bboxClip(f,box);if(turf.area(cut)<60)continue;
     const pt=turf.pointOnFeature(cut).geometry.coordinates,q=m.project(pt);
     if(q.x<40||q.y<95||used.some(x=>x.dist(q)<104))continue;
     used.push(q);const tag=document.createElement('span');tag.className='plan-maplabel';tag.textContent=f.properties.name;
     labels.push(new maplibregl.Marker({element:tag}).setLngLat(pt).addTo(m));
    }catch{}
   }
  }catch{if(!ac.signal.aborted){button.textContent='Zoning unavailable';m.getSource('plan-zoning')?.setData(fc([]))}}
 }
 const move=()=>{clearTimeout(timer);timer=setTimeout(update,140)};
 button.onclick=()=>{on=!on;update()};m.on('moveend',move);update();
 signal.addEventListener('abort',()=>{m.off('moveend',move);clearTimeout(timer);wipe();button.remove()},{once:true});
}
function landUseView(m,signal){
 const button=document.createElement('button'),legend=document.createElement('details');
 button.textContent='Land use';button.id='s-land-use';button.setAttribute('aria-pressed','false');
 legend.className='ds-land-key';legend.hidden=true;
 const title=document.createElement('summary');title.textContent='Existing lot use';legend.append(title);
 for(const [code,name] of Object.entries(LOT_USES).sort(([a],[b])=>Number(a)-Number(b))){
  const line=document.createElement('div'),dot=document.createElement('i');dot.style.background=LOT_COLORS[code];line.append(dot,name);legend.append(line);
 }
 const note=document.createElement('small');legend.append(note);
 el('neighborhood-camera').append(button);m.getContainer().parentElement.append(legend);
 let on=false,buildings=[],revision=0,pending;
 const cache=new Map();
 function color(){
  const groups=new Map();let n=0;
  for(const f of buildings){
   const id=HYGeo.buildingBBL(f.properties),code=cache.get(id);
   if(!LOT_COLORS[code])continue;
   n++;if(!groups.has(code))groups.set(code,new Set());groups.get(code).add(id);
  }
  const expression=['match',['to-string',['coalesce',['get','MAPPLUTO_BBL'],['get','BASE_BBL'],'']]];
  for(const [code,ids] of groups)expression.push([...ids],LOT_COLORS[code]);
  expression.push('#a5b2bd');
  const paint=groups.size?expression:'#a5b2bd';
  m.setPaintProperty('neighborhood-buildings','fill-extrusion-color',on?paint:'#8ca4bc');
  m.setPaintProperty('missing-roof-height','fill-color',on?paint:'#8069a0');
  note.textContent=n+' of '+buildings.length+' footprints matched. Gray = unknown. Proposals keep district colors.';
 }
 async function update(){
  const rev=++revision;pending?.abort();if(!on){color();return}
  const ac=pending=new AbortController();
  for(const r of window.areaWorkspace?.current?.rows||[])if(r.f.properties.LandUse)cache.set(String(r.id),String(r.f.properties.LandUse).padStart(2,'0'));
  color();
  const ids=[...new Set(buildings.map(f=>HYGeo.buildingBBL(f.properties)).filter(id=>id&&!cache.has(id)))];
  if(!ids.length)return;
  note.textContent='Matching existing buildings to MapPLUTO…';
  let misses=false;
  const batches=[];for(let i=0;i<ids.length;i+=140)batches.push(ids.slice(i,i+140));
  async function worker(){
   while(batches.length&&!ac.signal.aborted){
    const batch=batches.shift();
    try{
     const result=await request(apiLayer('lots'),{f:'json',where:'BBL IN ('+batch.join(',')+')',outFields:'BBL,LandUse',returnGeometry:false},ac.signal);
     if(!Array.isArray(result.features))throw Error();
     for(const f of result.features){const p=f.attributes;cache.set(HYGeo.bbl(p.BBL),String(p.LandUse??'').padStart(2,'0'))}
    }catch{misses=true}
   }
  }
  await Promise.all([worker(),worker(),worker()]);
  if(signal.aborted||rev!==revision)return;color();if(misses)note.textContent+=' Some requests failed.';
 }
 m.useFootprints=features=>{buildings=features;if(on)update()};
 button.onclick=()=>{on=!on;button.setAttribute('aria-pressed',String(on));legend.hidden=!on;legend.open=on;update()};
 if(flags.landuse){button.click();legend.open=false}
 signal.addEventListener('abort',()=>{pending?.abort();button.remove();legend.remove()},{once:true});
}

function watchNeighborhood(m,signal){
 const source=m.getSource('neighborhood-buildings');
 const status=el('status');
 let timer,pending,renderedKey,renderedMessage;
 function cancel(){clearTimeout(timer);pending?.abort()}
 async function refresh(){
  const zoom=m.getZoom();
  const cells=zoom>=12?neighborhoodCells(m.getBounds(),m.getCenter(),zoom):[];
  if(!cells.length){
   source.setData(fc([]));m.useFootprints([]);renderedKey=undefined;
   status.textContent=zoom<12?'Zoom in to load NYC buildings.':'Outside NYC building footprint coverage.';
   return;
  }
  const selected=cells.slice(0,MAX_CELLS);
  const areaLimited=cells.length>selected.length;
  const key=JSON.stringify([areaLimited,selected.map(cell=>cell.key).sort()]);
  if(key===renderedKey){status.textContent=renderedMessage;return}
  pending=new AbortController();
  const query=pending.signal;
  status.textContent='Loading NYC building footprints…';
  const results=await Promise.allSettled(selected.map(cell=>loadCell(cell,query)));
  if(query.aborted||signal.aborted)return;
  const buildings=new Map();
  let failures=0,limited=areaLimited;
  for(const result of results){
   if(result.status==='rejected'){failures++;continue}
   const {features,exceededTransferLimit,properties}=result.value;
   limited||=Boolean(exceededTransferLimit||properties?.exceededTransferLimit||features.length>MAX_CELL_FEATURES);
   for(const feature of features.slice(0,MAX_CELL_FEATURES)){
    const normalized=HYGeo.building(feature);
    const id=normalized?.properties.id;
    if(id==null||buildings.has(id))continue;
    if(buildings.size>=MAX_FEATURES){limited=true;break}
    buildings.set(id,normalized);
   }
  }
  const features=[...buildings.values()];
  source.setData(fc(features));m.useFootprints(features);
  const missing=features.filter(f=>!f.properties.high).length;
  const messages=[features.length?`NYC OTI · ${format(features.length-missing)} buildings with roof heights`:
   failures===selected.length?'NYC building footprints unavailable. Move the map to retry.':'No NYC building footprints returned here.'];
  if(missing)messages.push(`${format(missing)} without roof heights (shown flat)`);
  if(limited&&failures<selected.length)messages.push('Partial coverage. Zoom in for more detail.');
  if(failures&&failures<selected.length)messages.push('Some areas failed to load.');
  renderedKey=failures?undefined:key;
  status.textContent=renderedMessage=messages.join(' · ');
 }
 function schedule(){cancel();timer=setTimeout(refresh,220)}
 m.on('movestart',cancel);
 m.on('moveend',schedule);
 signal.addEventListener('abort',cancel,{once:true});
 schedule();
}
// Resolve roof clicks using the footprint BBL, not the displaced ground coordinate.
function selectionBBL(properties={}){return HYGeo.buildingBBL(properties)}
async function resolveNeighborhoodLot(feature,point,signal){
 const bbl=feature?selectionBBL(feature.properties):null;
 let query={f:'geojson',outFields:'*',returnGeometry:true,outSR:4326,resultRecordCount:10};
 if(bbl)query.where='BBL = '+Number(bbl);
 else{
  if(feature){
   await dependencies(true);
   if(signal.aborted)return null;
   const [lng,lat]=turf.pointOnFeature(feature).geometry.coordinates;
   point={lng,lat};
  }
  const geometry=JSON.stringify({x:point.lng,y:point.lat,spatialReference:{wkid:4326}});
  query={...query,...gisParams(geometry,'esriGeometryPoint')};
 }
 const data=await request(apiLayer('lots'),query,signal,{priority:2});
 if(signal.aborted)return null;
 return HYGeo.resolveParcel(data,bbl);
}
// Tax-lot geometry is independent of OTI footprints. Outlines are a visual
// guide only. Resolve clicks against full MapPLUTO geometry even if a viewport
// response is clipped, unavailable or still in flight.
function bindGroundPicker(m,signal,button,select,study=false){
 const hint=el('ground-hint'),id='pick-boundaries';
 let active=false,extentRequest,timer,selection;
 m.addSource(id,{type:'geojson',data:fc([]),tolerance:0,maxzoom:20});
 m.addLayer({id,type:'line',source:id,paint:{'line-color':'#075d80','line-width':1.8,'line-opacity':.94}});
 const instruction=study?'Tap inside a lot to start a new study. This replaces the current scenario.':'Tap inside any tax lot, including vacant land.';
 function cancelExtent(){clearTimeout(timer);extentRequest?.abort()}
 async function draw(){
  if(!active||signal.aborted)return;
  const bounds=m.getBounds();
  const geometry=JSON.stringify({xmin:bounds.getWest(),ymin:bounds.getSouth(),xmax:bounds.getEast(),ymax:bounds.getNorth(),spatialReference:{wkid:4326}});
  const controller=extentRequest=new AbortController();
  try{
   const data=await request(apiLayer('lots'),{...gisParams(geometry,'esriGeometryEnvelope'),outFields:'BBL',resultRecordCount:1500},controller.signal);
   if(controller.signal.aborted)return;
   if(!Array.isArray(data.features))throw Error();
   const lots=data.features.filter(HYGeo.validParcel);
   m.getSource(id).setData(fc(lots));
   if(!selection)hint.textContent=instruction+(HYGeo.incomplete(data)||data.features.length>=1500||lots.length<data.features.length?' Partial outlines. Zoom in for detail.':'');
  }catch{
   if(!controller.signal.aborted&&!selection)hint.textContent='Outlines unavailable. '+instruction;
  }
 }
 function schedule(){
  if(!active||signal.aborted)return;
  cancelExtent();
  if(m.getZoom()<15){
   m.getSource(id).setData(fc([]));
   if(!selection)hint.textContent='Zoom in for lot outlines. '+instruction;
  }else{
   if(!selection)hint.textContent=instruction;
   timer=setTimeout(draw,160);
  }
 }
 function toggle(on){
  active=on;
  selection?.abort();selection=null;
  cancelExtent();
  button.setAttribute('aria-pressed',String(on));
  button.textContent=on?'Cancel selection':'Select lot';
  hint.hidden=!on;
  m.getCanvas().style.cursor=on?'crosshair':'';
  if(study)for(const action of ['add-map','add-lot'])el(action).disabled=on;
  if(on){
   hint.textContent=instruction;
   if(m.getZoom()<15)m.easeTo({zoom:16,duration:350});
   else schedule();
  }else m.getSource(id).setData(fc([]));
 }
 button.disabled=false;
 button.onclick=()=>toggle(!active);
 m.on('movestart',cancelExtent);
 m.on('moveend',schedule);
 signal.addEventListener('abort',()=>{cancelExtent();selection?.abort()},{once:true});
 m.on('click',async e=>{
  if(!active||signal.aborted)return;
  selection?.abort();
  const controller=selection=new AbortController();
  hint.textContent='Checking the tax lot at ground level…';
  try{
   const lot=await resolveNeighborhoodLot(null,e.lngLat,controller.signal);
   if(lot&&!controller.signal.aborted&&!signal.aborted)select(lot);
  }catch(error){
   if(!controller.signal.aborted&&!signal.aborted)hint.textContent=error.message+' Tap inside another lot to retry.';
  }
 });
 return ()=>active;
}
function enableNeighborhoodSelection(m,signal,view,returnToMap,zoomOffset){
 const hint=el('pick');
 let pending;
 const cancel=()=>pending?.abort();
 function select(lot){
   inspect(lot);
   const camera={center:m.getCenter().toArray(),zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing()};
   window.openStudy(lot,{view:{...view,camera,zoomOffset},returnToMap});
 }
 const ground=bindGroundPicker(m,signal,el('select-lot'),select);
 el('select-lot').addEventListener('click',()=>{
  cancel();hint.hidden=ground();
  hint.textContent='Tap a building or tax lot to model zoning.';
 },{signal});
 signal.addEventListener('abort',cancel,{once:true});
 m.on('click',async e=>{
  if(signal.aborted||ground()||m.areaActive)return;
  cancel();
  const controller=new AbortController();
  pending=controller;
  hint.textContent='Looking up the selected tax lot…';
  try{
   const hit=m.queryRenderedFeatures(e.point,{layers:['neighborhood-buildings','missing-roof-height']})[0];
   const feature=hit?{type:'Feature',geometry:hit.geometry,properties:hit.properties}:null;
   const lot=await resolveNeighborhoodLot(feature,e.lngLat,controller.signal);
   if(!lot||controller.signal.aborted||signal.aborted||m.areaActive)return;
   select(lot);
  }catch(e){
   if(!controller.signal.aborted&&!signal.aborted)hint.textContent=e.message||'Unable to select this tax lot. Tap to retry.';
  }
 });
 m.on('mouseenter','neighborhood-buildings',()=>{if(!ground()&&!m.areaActive)m.getCanvas().style.cursor='pointer'});
 m.on('mouseleave','neighborhood-buildings',()=>{if(!ground()&&!m.areaActive)m.getCanvas().style.cursor=''});
}
// Share the 2D editor's exact clipped lots and public GIS review. No second inventory.
function areaEditor(m,signal,view){
 const bridge=window.areaWorkspace;
 if(!bridge)return;
 const trigger=document.createElement('button'),panel=document.createElement('section');
 trigger.id='az-open';trigger.textContent='District studio';trigger.setAttribute('aria-pressed','false');
 el('neighborhood-camera').prepend(trigger);
 panel.className='az-panel ds-3d-panel';panel.hidden=true;panel.setAttribute('aria-label','Neighborhood district studio');
 panel.innerHTML=`
 <div class="az-row"><strong>Neighborhood plan</strong><button id="az-present" hidden aria-pressed="false">Present</button><button id="az-new" hidden>New study</button><button id="az-close" aria-label="Close district studio">×</button></div>
 <div id="az-draw">
 <div class="ds-start" id="az-start"></div>
 <output id="az-count"></output>
 <div class="az-row"><button id="az-undo">Undo</button><button id="az-clear">Clear</button><button id="az-find" class="az-primary">Apply</button></div>
 <button id="az-reuse">Use current study</button>
 </div>
 <div id="az-tools" hidden>
 <div class="az-row ds-compare"><button id="az-before">Existing</button><button id="az-after">Proposed</button></div>
 <div class="az-alpha"><label>Existing<input type="range" min="0" max="100" value="94" data-volume="neighborhood-buildings"></label><label>Proposed<input type="range" min="0" max="100" value="96" data-volume="az-volumes"></label><label>Amber<input type="range" min="0" max="100" value="28" data-volume="az-amber"></label></div>
 <div id="az-inventory"></div>
 <output id="az-report" aria-live="polite"></output><details id="az-errors" hidden><summary>Review exceptions</summary><small></small></details>
 <div id="az-studio"></div><section id="az-notes" hidden></section>

 <details><summary>3D model limitations</summary><small>Capacity study. Exact mode counts assigned portions. Split portions require separate zoning review. Frontage-matched residential fits use encoded FAR, height, setback and yard rules; unresolved sites can show an amber envelope. Verify each fit separately. Existing footprints may overlap if BBLs do not match. The 3D budget is capped to 350 modeled sites per view; the district plan and exports include all assigned lots.</small></details>
 </div>`;
 el('map').parentElement.append(panel);
 const ui=id=>panel.querySelector('#az-'+id),picker=el('select-lot');
 const src=(id,features)=>m.getSource(id)?.setData(fc(features));
 for(const id of ['az-choice','az-outline','az-draft','az-points','az-parcels','az-shapes','az-volumes','az-transit'])m.addSource(id,{type:'geojson',data:fc([]),tolerance:0,maxzoom:20});
 m.addLayer({id:'az-ring',type:'line',source:'az-transit',filter:['==','$type','Polygon'],paint:{'line-color':'#254ac2','line-width':3,'line-dasharray':[3,2]}});
 m.addLayer({id:'az-stop',type:'circle',source:'az-transit',filter:['==','$type','Point'],paint:{'circle-color':'#12429b','circle-radius':7,'circle-stroke-color':'white','circle-stroke-width':2}});
 m.addLayer({id:'az-land',type:'fill',source:'az-parcels',paint:{'fill-color':['get','ink'],'fill-opacity':.40}});
 m.addLayer({id:'az-edges',type:'line',source:'az-parcels',paint:{'line-color':['get','edge'],'line-width':['case',['get','overlay'],2.6,1.3]}});
 m.addLayer({id:'az-outline',type:'line',source:'az-outline',paint:{'line-color':'#103d65','line-width':3}});
 m.addLayer({id:'az-shapes',type:'line',source:'az-shapes',paint:{'line-color':['get','ink'],'line-width':2.5,'line-dasharray':[2,2]}});
 extrusion(m,'az-volumes',['get','ink'],.96,['!=',['get','sketch'],true]);
 extrusion(m,'az-amber','#efa333',.28,['==',['get','sketch'],true],'az-volumes');
 m.addLayer({id:'az-choice',type:'line',source:'az-choice',paint:{'line-color':['get','color'],'line-width':4}});
 m.addLayer({id:'az-draft',type:'line',source:'az-draft',paint:{'line-color':'#143e7c','line-width':3,'line-dasharray':[2,1]}});
 m.addLayer({id:'az-points',type:'circle',source:'az-points',paint:{'circle-radius':5,'circle-color':'#fff','circle-stroke-color':'#103d65','circle-stroke-width':2}});
 for(const slider of panel.querySelectorAll('[data-volume]'))slider.oninput=()=>m.setPaintProperty(slider.dataset.volume,'fill-extrusion-opacity',slider.valueAsNumber/100);
 let points=[],study,drawing=false,busy=false,version=0,lookup,after=false,cache=new Map(),studio,studioClick,markers=[],pan=false;
 function present(on){
  if(on){
   studio?.pause();panel.scrollTop=0;
   const s=HYDistrictStudio.state(study);
   ui('notes').textContent='Concept study · '+s.unit.toLocaleString('en-US')+' sf per unit · '+(s.groups.length?'Hypothetical assemblages':'Individual lots')+(s.tod?' · TOD '+s.radius+' mi to '+s.target:'')+'. Potential and net assume full redevelopment. 3D counts fitted sites only. Amber envelopes are excluded.'+(study.partial||study.skipped?' Incomplete inventory.':'');
   ui('errors').open=false;
  }
  panel.classList.toggle('presenting',on);ui('notes').hidden=!on;
  ui('present').setAttribute('aria-pressed',String(on));ui('present').textContent=on?'Edit plan':'Present';
 }
 ui('present').onclick=()=>present(!panel.classList.contains('presenting'));
 const first=HYDistrictStudio.starter(ui('start'),bridge.seed,v=>{pan=v;if(drawing)m.getCanvas().style.cursor=v?'grab':'crosshair'});
 dialog.addEventListener('keydown',e=>{if(drawing&&!e.target.closest('input,select,textarea')&&['h','d'].includes(e.key.toLowerCase()))first.setPan(e.key.toLowerCase()==='h')},{signal});
 const fmt=n=>Math.round(n).toLocaleString('en-US');
 function original(exclude=[]){
  for(const [id,op] of [['neighborhood-buildings','>'],['missing-roof-height','==']]){
   const height=[op,['get','high'],0];
   m.setFilter(id,exclude.length?['all',height,['!',['in',['to-string',['coalesce',['get','MAPPLUTO_BBL'],['get','BASE_BBL'],'']],['literal',exclude]]]]:height);
  }
 }
 function clearMarkers(){for(const marker of markers)marker.remove();markers=[]}
 function clear(){
  version++;original();clearMarkers();
  for(const id of ['az-choice','az-outline','az-draft','az-points','az-parcels','az-shapes','az-volumes','az-transit'])src(id,[]);
 }
 function outline(){
  src('az-points',points.map(coordinates=>({type:'Feature',properties:{},geometry:{type:'Point',coordinates}})));
  src('az-outline',points.length<2?[]:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points.length>2?[...points,points[0]]:points}}]);
  ui('count').textContent=points.length+' corners · '+(points.length<3?'Add at least three':'Ready to find lots');
  ui('clear').disabled=busy||!points.length;ui('find').disabled=points.length<3||busy;ui('undo').disabled=!points.length||busy;
 }
 function draw(){
  present(false);ui('present').hidden=true;studio?.destroy();studio=null;clear();points=[];drawing=true;ui('new').hidden=true;ui('draw').hidden=false;ui('tools').hidden=true;m.getCanvas().style.cursor='crosshair';
  ui('reuse').hidden=!bridge.current;first.sync();outline();
 }
 function frame(data){
  const wide=m.getContainer().clientWidth>820;
  const [w,s,e,n]=turf.bbox(turf.featureCollection([data.poly,...data.sites.map(r=>r.f)])),dx=(e-w)*.15,dy=(n-s)*.18;
  m.fitBounds([w-dx,s-dy,e+dx,n+dy],{duration:0,pitch:42,maxZoom:18.8,padding:{left:40,top:105,right:wide?420:48,bottom:wide?60:Math.round(m.getContainer().clientHeight*.43)}});
 }
 const project=p=>m.project(p),guide=HYDistrictStudio.guide(m.getCanvasContainer(),project);
 m.on('mousemove',e=>{if(drawing&&!pan&&m.areaActive)guide(e.originalEvent.altKey?null:HYDistrictStudio.snap(e.lngLat.toArray(),project,bridge.visible()))});
 function show(data){
  guide(null);studio?.destroy();clear();study=data;cache=new Map();drawing=false;
  present(false);ui('present').hidden=false;ui('new').hidden=false;ui('draw').hidden=true;ui('tools').hidden=false;m.getCanvas().style.cursor='';
  src('az-outline',[data.poly]);
  ui('inventory').hidden=true;
  const adapter={
   project,guide,surface:m.getCanvasContainer(),coord(e){const rect=m.getCanvas().getBoundingClientRect();return m.unproject([e.clientX-rect.left,e.clientY-rect.top]).toArray()},
   attach(fn){studioClick=fn},detach(){studioClick=null;clearMarkers()},
   mode(next){if(signal.aborted)return;if(next&&next!=='select'&&!after)render(true);m.getCanvas().style.cursor=next?'crosshair':'grab';if(next==='paint')m.dragPan.disable();else m.dragPan.enable()},
   draft(points,move){clearMarkers();src('az-draft',points.length<2?[]:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:points.length>2?[...points,points[0]]:points}}]);
    for(const [i,p] of points.entries()){const corner=document.createElement('div');corner.className='ds-corner';const marker=new maplibregl.Marker({element:corner,draggable:true}).setLngLat(p).addTo(m);marker.on('dragend',()=>move(i,marker.getLngLat().toArray()));markers.push(marker)}
   },
   highlight(data){
    src('az-choice',[...new Set([...data.selected,...data.excluded,...data.studio.included])].map(id=>turf.feature(data.index.get(id).f.geometry,{color:data.selected.has(id)?'#00bcea':data.excluded.has(id)?'#a82c31':'#167754'})));
   },
   plans(data){
    src('az-shapes',data.studio.ops.filter(op=>op.points).map(op=>turf.polygon([[...op.points,op.points[0]]],{ink:data.colors.get(op.zone)||'#52697e'})));
    src('az-transit',data.rings);src('az-outline',[data.study]);
    const faces=data.faces.map(r=>{const d=data.plans.get(r.id),ink=data.colors.get(d),overlay=data.overlays.has(r.id);return turf.feature(r.f.geometry,{lot:r.id,ink,overlay,edge:overlay?'#e02174':ink})});
    for(const r of data.rows)if(!data.assigned.has(r.id))faces.push(turf.feature(r.f.geometry,{lot:r.id,ink:'#97aabd',edge:'#52697e',overlay:false}));
    src('az-parcels',faces);
   }
  };
  let repaint;
  studio=HYDistrictStudio.mount({host:ui('studio'),data,t:turf,adapter,onChange:()=>{
   clearTimeout(repaint);const owner=studio;version++;
   repaint=setTimeout(()=>{if(!signal.aborted&&owner===studio)render(true)},60);
  },onSave:()=>bridge.save()});
  frame(data);render(true);
 }
 function start(){
  if(picker.getAttribute('aria-pressed')==='true')picker.click();
  picker.disabled=true;m.areaActive=true;trigger.setAttribute('aria-pressed','true');panel.hidden=false;
  el('pick').hidden=true;m.doubleClickZoom.disable();
  if(bridge.current)show(bridge.current);else{draw();points=bridge.initial;outline()}
 }
 function stop(){
  lookup?.abort();busy=false;drawing=false;studio?.destroy();studio=null;clear();panel.hidden=true;m.areaActive=false;
  trigger.setAttribute('aria-pressed','false');picker.disabled=false;el('pick').hidden=false;m.doubleClickZoom.enable();m.getCanvas().style.cursor='';
 }
 trigger.onclick=()=>panel.hidden?start():stop();
 ui('close').onclick=stop;ui('new').onclick=()=>{if(confirm('Start a new study? Applying the next boundary replaces this plan.'))draw()};ui('clear').onclick=()=>{if(points.length&&!confirm('Clear draft corners?'))return;points=[];outline()};ui('undo').onclick=()=>{points.pop();outline()};
 ui('reuse').onclick=()=>show(bridge.current);
 ui('find').onclick=async()=>{
  if(busy||points.length<3)return;
  busy=true;outline();ui('reuse').hidden=true;
  ui('count').textContent='Checking tax lots and mapped zoning…';
  const ac=lookup=new AbortController();
  const data=await bridge.lookup(points,ac.signal);
  if(signal.aborted||ac.signal.aborted)return;
  busy=false;
  if(data)show(data);
  else{outline();ui('count').textContent=document.getElementById('area-message').textContent}
 };
 dialog.addEventListener('keydown',e=>{if(m.areaActive&&drawing&&e.key==='Enter'&&points.length>=3&&!busy){e.preventDefault();ui('find').click()}},{signal});
 ui('before').onclick=()=>{studio?.pause();render(false)};
 ui('after').onclick=()=>render(true);
 m.on('click',e=>{
  if(!m.areaActive||busy||panel.classList.contains('presenting'))return;
  if(drawing){
   if(pan)return;
   if(points.length>=3&&m.project(points[0]).dist(e.point)<10){ui('find').click();return}if(!points.some(pt=>m.project(pt).dist(e.point)<4)){const p=e.lngLat.toArray();points.push((!e.originalEvent.altKey&&HYDistrictStudio.snap(p,project,bridge.visible())?.point)||p);outline()}
  }else{
   const hit=m.queryRenderedFeatures(e.point,{layers:['az-volumes','az-amber']})[0];
   studioClick?.(e.lngLat.toArray(),hit?.properties.sourceLot,e.originalEvent);
  }
 });
 async function render(proposed){
  const rev=++version,data=study,t=window.turf;
  after=proposed;ui('errors').hidden=true;
  for(const name of ['az-land','az-edges','az-shapes','az-ring','az-stop'])m.setLayoutProperty(name,'visibility',proposed?'visible':'none');
  for(const key of ['before','after'])ui(key).setAttribute('aria-pressed',String((key==='after')===after));
  panel.classList.toggle('baseline',!proposed);
  if(!proposed||!data.sites.length){
   original();src('az-volumes',[]);
   ui('report').textContent=proposed?'No development sites. Select lots to include or draw a proposal.':'Existing buildings · reported roof heights';
   return;
  }
  const stale=()=>signal.aborted||rev!==version;
  ui('report').textContent='Matching streets and fitting buildings…';
  if(cache.size>2400)cache.clear();
  data.streets??=studyStreets(t,t.bbox(t.featureCollection(data.rows.map(r=>r.f)))).catch(()=>[]);
  const streets=await data.streets;if(stale())return;
  const features=[],ids=[],audit=new Map(),settings=HYDistrictStudio.state(data),jobs=HYDistrictStudio.jobs(data,t);
  let sf=0,unrealized=0,lotSF=0,failed=0,n=0,omitted=0,sketches=0,assembled=0,modeled=0;
  for(const {r,d,o,members} of jobs){
   if(++n>350){for(const row of members)audit.set(row.id,{status:"350-site display limit"});omitted+=members.length;continue}
   if(n%6===0){
    ui('report').textContent='Fitting site '+n+' of '+Math.min(350,jobs.length)+'…';
    await new Promise(resolve=>setTimeout(resolve,0));if(stale())return;
   }
   const key=[r.id,JSON.stringify(r.f.geometry.coordinates),r.f.properties.LotArea,d,o,settings.form,settings.strict,r.regulatory?.reason].join('|');
   const size=r.f.properties.LotArea>0?r.f.properties.LotArea:r.whole*10.763910417;
   const limits=HYZoning.districtLimits(d,o,'no');
   try{
    if(!cache.has(key))cache.set(key,HYDistrictStudio.fitSite(t,r,d,o,settings,streets));
    let {mass,...record}=cache.get(key);
    if(record.budget!=null){unrealized+=record.unrealized;lotSF+=size}
    if(record.allowSketch&&settings.concept&&limits&&!limits.low&&record.budget>0){
     mass=HYZoning.sketchSite(t,r.f,limits,record.budget);
     if(mass.length){
      record={...record,status:'Amber envelope · '+record.status,sketch:true,roof:mass.at(-1).properties.high/.3048,envelopeSF:mass.reduce((sum,v)=>sum+v.properties.sf,0)};
      sketches++;
     }
    }
    for(const row of members){
     const share=members.length===1?1:(row.f.properties.LotArea||row.whole*10.76391)/r.f.properties.LotArea;
     audit.set(row.id,{...record,combinedSF:record.sf,site:members.length>1?r.id:'',sf:record.sf==null?null:record.sf*share,
      unrealized:record.unrealized==null?null:record.unrealized*share,envelopeSF:record.envelopeSF==null?null:record.envelopeSF*share});
    }
    if(!mass.length){failed+=members.length;continue}
    if(!record.sketch){sf+=record.sf;modeled++}
    if(members.length>1)assembled++;
    for(const row of members)ids.push(String(row.source));
    // Combine identical consecutive floor plates to keep drawing responsive.
    let prior=null,last='';
    for(const layer of mass){
     const signature=JSON.stringify(layer.geometry.coordinates);
     if(prior&&signature===last&&Math.abs(prior.properties.high-layer.properties.low)<1e-6)prior.properties.high=layer.properties.high;
     else{prior=t.feature(layer.geometry,{...layer.properties,ink:data.colors.get(d),sketch:!!record.sketch,sourceLot:String(members[0].source),lot:r.id,district:d});features.push(prior);last=signature}
    }
   }catch{for(const row of members)audit.set(row.id,{status:'Geometry error'});failed+=members.length}
  }
  if(stale())return;
  if(failed||sketches){
   const counts=new Map();
   for(const a of audit.values())if(!a.sf||a.sketch)counts.set(a.status,(counts.get(a.status)||0)+1);
   ui('errors').querySelector('small').textContent=[...counts].map(([label,count])=>count+' × '+label).join(' · ');
   ui('errors').hidden=false;
  }
  data.audit=audit;original([...new Set(ids)]);src('az-volumes',features);studio?.metrics();
  ui('report').textContent=fmt(sf)+' gross sf · '+modeled+' fitted sites'+(assembled?' · '+assembled+' assembled':'')+(lotSF?' · '+(unrealized/lotSF).toFixed(2)+' unrealized FAR across evaluated sites ('+fmt(unrealized)+' sf)':'')+(sketches?' · '+sketches+(sketches===1?' amber envelope':' amber envelopes'):'')+(failed?' · '+failed+' unresolved':'')+(omitted?' · '+omitted+' omitted (3D limit)':'');
 }
 signal.addEventListener('abort',()=>{lookup?.abort();if(drawing&&!bridge.current)bridge.takeDraft(points);studio?.stash();studio?.destroy();clearMarkers();panel.remove();trigger.remove()},{once:true});
 if(view.area)start();
}
function showBuildout(m,scenario,signal){
 const {features,ids,bounds,label}=scenario;
 m.fitBounds(bounds,{padding:60,maxZoom:18.5,duration:0,pitch:48});
 m.addSource('buildout',{type:'geojson',data:fc(features),maxzoom:20});
 extrusion(m,'buildout',['case',['==',['get','matched'],true],'#903ed1','#de9227'],.97);
 const popup=new maplibregl.Popup({maxWidth:'260px'});
 m.on('click','buildout',event=>{
  const p=event.features[0].properties;
  const message=p.matched?
   p.street+' · '+p.width+' ft · '+p.type+' · '+p.stories+' stories. Primary setback '+p.step+' ft above '+p.base+' ft. '+
   (p.type==='through'?'Central gap ':'Rear yard ')+p.yard+' ft'+(p.upperYard!==p.yard?', '+p.upperYard+' ft above 75 ft':'')+'. Illustrative assumptions.':
   'Generic inset sketch. Frontage or bulk unresolved. Review this lot individually.';
  const fitted='Illustrative fit · '+Math.round(p.roof)+' ft roof · '+Math.round(p.fit).toLocaleString('en-US')+
   ' gross sf modeled / '+Math.round(p.ceiling).toLocaleString('en-US')+' sf ZFA ceiling · '+p.homes+' theoretical homes before fit. ';
  popup.setLngLat(event.lngLat).setText(fitted+message).addTo(m);
 });
 const toggle=document.createElement('button');
 toggle.id='s-buildout';
 el('select-lot').hidden=true;
 el('neighborhood-camera').prepend(toggle);
 signal.addEventListener('abort',()=>{toggle.remove();el('select-lot').hidden=false},{once:true});
 const keep=['!', ['in',['coalesce',['get','MAPPLUTO_BBL'],['get','BASE_BBL'],''],['literal',ids]]];
 function update(after){
  popup.remove();
  toggle.textContent=after?'Show existing':'Show proposed';
  el('pick').textContent=after?label+' · Unmatched footprints may overlap.':'Existing buildings · Reported heights';
  m.setLayoutProperty('buildout','visibility',after?'visible':'none');
  for(const [layer,op] of [['neighborhood-buildings','>'],['missing-roof-height','==']]){
   const height=[op,['get','high'],0];
   m.setFilter(layer,after?['all',height,keep]:height);
  }
  toggle.onclick=()=>update(!after);
 }
 update(true);
}
window.openNeighborhood=async(view,returnToMap,replaceView=false)=>{
 const signal=open('neighborhood',view.scenario?.title||'NYC building footprints',replaceView);
 if(!signal)return;
 try{
  await dependencies(true);
  if(signal.aborted)return;
  const canvas=el('map');
  // Match approximate ground area across the two viewport sizes. Leaflet uses
  // a 256px world tile at zoom 0 while MapLibre uses 512px.
  const zoomOffset=view.zoomOffset??(Math.log2(Math.sqrt(canvas.clientWidth*canvas.clientHeight/(view.width*view.height)))-1);
  const m=createMap(view.camera||{center:view.center,zoom:view.zoom+zoomOffset,pitch:45},{renderWorldCopies:false});
  session.onReturn=({center,zoom})=>returnToMap({center,zoom:zoom-zoomOffset});
  el('north').onclick=()=>m.easeTo({bearing:0});
  el('top').onclick=()=>m.easeTo({pitch:0});
  el('oblique').onclick=()=>m.easeTo({pitch:55});
  m.once('style.load',()=>{
   if(signal.aborted)return;
   const id='neighborhood-buildings';
   m.addSource(id,{type:'geojson',data:fc([]),maxzoom:19});
   m.addLayer({id:'missing-roof-height',type:'fill',source:id,filter:['==',['get','high'],0],
    paint:{'fill-color':'#8069a0','fill-opacity':.45}});
   extrusion(m,id,'#8ca4bc',.94,['>',['get','high'],0]);

   landUseView(m,signal);zoneView(m,signal);watchNeighborhood(m,signal);
   if(view.scenario)showBuildout(m,view.scenario,signal);
   else {
    enableNeighborhoodSelection(m,signal,view,returnToMap,zoomOffset);
    areaEditor(m,signal,view);
   }
  });
 }catch(e){if(!signal.aborted)el('status').textContent='Unable to start 3D. Check WebGL and network access. '+e.message}
};
})();

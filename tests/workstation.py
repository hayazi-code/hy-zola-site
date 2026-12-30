"""Run with Playwright and Chromium against python -m http.server 8080. Synthetic GIS only."""
from playwright.sync_api import sync_playwright
import shutil
pw=sync_playwright().start()
browser=pw.chromium.launch(executable_path=shutil.which('chromium'),args=['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
p=browser.new_page(viewport={'width':1440,'height':960})
p.set_default_timeout(15000)
errors=[]
p.on('pageerror',lambda e: (errors.append(str(e)),print('ERROR',e,e.stack[:330])))
p.on('dialog',lambda d:d.accept())
def pt(x,y):return [-73.957+x/276000,40.674+y/365000]
def poly(x,y,w,h,**props):
 return dict(type='Feature',geometry=dict(type='Polygon',coordinates=[[pt(x,y),pt(x+w,y),pt(x+w,y+h),pt(x,y+h),pt(x,y)]]),properties=props)
lots=[poly(i*50,0,50,100,BBL=str(1000010001+i),LotArea=5000,ZoneDist1='R6A',UnitsRes=2,BldgArea=2000,LandUse='01') for i in range(6)]
def route(r):
 u=r.request.url
 if 'localhost' in u:return r.continue_()
 fs=[]
 if 'MAPPLUTO' in u:fs=lots
 elif '/nyzd/' in u:fs=[poly(-500,-500,2000,2000,ZONEDIST='R6A',OBJECTID=1)]
 elif 'Street_Center' in u:fs=[dict(type='Feature',geometry=dict(type='LineString',coordinates=[pt(-100,-30),pt(500,-30)]),properties=dict(Street_NM='Example',Streetwidth=60,Feat_Type='Mapped_St'))]
 elif 'query' not in u:return r.abort()
 r.fulfill(json=dict(type='FeatureCollection',features=fs),headers={'Access-Control-Allow-Origin':'*'})
p.route('**/*',route)
p.goto('http://localhost:8080/?studio')
p.wait_for_function('areaWorkspace.visible().length>=6')
def click(x,y,offset=0):
 a,b=p.evaluate('p=>{let q=map.latLngToContainerPoint([p[1],p[0]]),r=map.getContainer().getBoundingClientRect();return [q.x+r.left,q.y+r.top]}',pt(x,y))
 p.mouse.move(a+offset,b+offset)
 p.mouse.click(a+offset,b+offset)
def button(name):
 p.locator(('#az-studio' if p.locator('dialog[open]').count() else '#area-results')+' [data-action='+name+']').click()
def show():
 print(p.locator('#area-panel').inner_text()[:450],flush=True)
p.click('#area-start [data-work=study]')
for xy in [(0,0),(300,0),(300,100),(0,100)]:click(*xy,2)
assert p.evaluate('areaWorkspace.initial')==[pt(0,0),pt(300,0),pt(300,100),pt(0,100)]
p.click('#area-finish')
p.wait_for_selector('#area-results .ds-studio')
assert p.evaluate('HYDistrictStudio.estimate(areaWorkspace.current).units')==90
button('boundary')
p.keyboard.press('Escape')
assert p.evaluate('areaWorkspace.current.sites.length')==6
p.screenshot(path='/tmp/view.png')
def draw(x,end,d):
 p.click('#area-results [data-work=map]')
 p.select_option('#area-results .ds-zone',d)
 button('draw')
 for xy in [(x,0),(end,0),(end,100),(x,100)]:click(*xy)
 button('finish')
 p.wait_for_timeout(300)
draw(0,200,'R7A')
draw(200,300,'R6A')
show()
button('select')
click(225,50)
button('exclude')
button('clear')
for x in (25,75,125):click(x,50)
button('join')
show()
def summary():
 print(p.evaluate('''()=>{const d=areaWorkspace.current;return [d.studio.groups,d.studio.excluded,d.studio.ops.map(o=>o.zone),HYDistrictStudio.estimate(d).sf,HYDistrictStudio.estimate(d).units]}'''),flush=True)
summary()
assert p.evaluate('HYDistrictStudio.estimate(areaWorkspace.current).units')==95
assert p.evaluate('HYDistrictStudio.jobs(areaWorkspace.current,turf).map(j=>j.members.length).sort()')==[1,1,3]
button('dissolve')
assert p.evaluate('areaWorkspace.current.studio.groups.length')==0
button('undo')
p.click('#area3-launch')
p.wait_for_function("areaWorkspace.current.audit?.size===5 && document.getElementById('az-report').textContent.includes('3 fitted sites')")
p.wait_for_timeout(1000)
print(p.locator('#study').inner_text()[:800])
p.screenshot(path='/tmp/view3.png')
assert not errors
assert p.evaluate('areaWorkspace.current.audit.size')==5
print(p.evaluate('[...areaWorkspace.current.audit.values()].map(a=>a.status)'))
button('clear')
p.mouse.click(330,460)
assert 'Combined site' in p.locator('#az-studio .ds-inspect').inner_text()
slider=p.locator('[data-volume="az-volumes"]')
slider.press('Home')
slider.press('ArrowRight')
assert slider.input_value()=='1'
p.wait_for_timeout(650)
p.screenshot(path='/tmp/faded.png')
summary()
p.click('#az-studio [data-work=map]')
p.select_option('#az-studio .ds-zone','R8A')
button('last')
p.wait_for_timeout(1000)
summary()
assert p.evaluate('HYDistrictStudio.estimate(areaWorkspace.current).sf')==110100
button('undo')
assert p.evaluate('HYDistrictStudio.estimate(areaWorkspace.current).sf')==95000
p.click('#s-close')
p.wait_for_timeout(500)
summary()
button('reset')
assert p.evaluate('areaWorkspace.current.sites.length')==0
p.click('#area-clear')
for xy in [(0,0),(100,0),(100,100),(0,100)]:click(*xy)
assert len(p.evaluate('areaWorkspace.initial'))==4
assert p.evaluate('!areaWorkspace.current')
assert not errors
print('PASS')
browser.close()

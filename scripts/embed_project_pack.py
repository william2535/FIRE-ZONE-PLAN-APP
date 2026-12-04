"""Embed checked-in Project Pack source in Zone Sketch's four standalone editor entry points."""
from pathlib import Path

root = Path(__file__).resolve().parents[1]
assets = root / 'app/src/main/assets'
p = assets / 'index.html'
s = p.read_text()
for begin, end in [('<!-- zone-pack-css:begin -->','<!-- zone-pack-css:end -->'),
                   ('<!-- zone-pack-ui:begin -->','<!-- zone-pack-ui:end -->'),
                   ('/* zone-pack-js:begin */','/* zone-pack-js:end */'),
                   ('<!-- zone-radius-ui:begin -->','<!-- zone-radius-ui:end -->')]:
    if begin in s:
        start = s.index(begin)
        finish = s.index(end, start) + len(end)
        s = s[:start] + s[finish:]
base = '<button id="homeBtn">Home / Projects</button>'
items = '<button id="zsPackOpen" type="button">Project Pack</button><button id="zsPackCoverage" type="button">Coverage</button><button id="zsPackHelpOpen" type="button">Help &amp; feedback</button>'
if items not in s:
    assert s.count(base) == 1
    s = s.replace(base, base + items)
floorkeys = "'scaleCalibration','isBlank','gridVisible'"
if "'coverageAreas','coverageSettings'" not in s:
    assert s.count(floorkeys) == 1
    s = s.replace(floorkeys,"'scaleCalibration','coverageAreas','coverageSettings','isBlank','gridVisible'")
hook = 'globalThis.zsPackPaint?.(ctx,map);'
point = "if(!surveyMode&&!isAdditionalWork()&&state.layers.zones!==false){const zonePaint="
if hook not in s:
    assert s.count(point) == 1
    s = s.replace(point,hook+'\n'+point)
# Drawing undo must not remove document records. Issue exports exclude internal paperwork.
rest = 'next={...next,issuedAsFits:'
restnew = 'next={...next,projectPack:state.projectPack??next.projectPack,issuedAsFits:'
if restnew not in s:
    assert s.count(rest) == 1
    s = s.replace(rest,restnew)
issued = 'delete project.issuedAsFits;project.meta={...project.meta,revision};'
issuednew = 'delete project.issuedAsFits;const baseline=project.projectPack?.approvedDesign;delete project.projectPack;if(baseline)project.projectPack={version:1,approvedDesign:baseline};project.meta={...project.meta,revision};'
if issuednew not in s:
    assert s.count(issued) == 1
    s = s.replace(issued,issuednew)
style = '\n'.join((assets / name).read_text() for name in ('project-pack.css','cctv-network-builder.css'))
html = """<dialog id="zsPackDialog" aria-labelledby="zsPackTitle"><header><h2 id="zsPackTitle">Project Pack</h2><button type="button" id="zsPackClose">Close</button></header>
<nav aria-label="Project Pack sections"><button type="button" data-zs-pack-tab="spec">Specification</button><button type="button" data-zs-pack-tab="quote">Quote</button><button type="button" data-zs-pack-tab="coverage">Coverage</button><button type="button" data-zs-pack-tab="fit">As-Fit</button><button type="button" data-zs-pack-tab="jobs">Jobs / certificates</button><button type="button" data-zs-pack-tab="help">Help &amp; feedback</button></nav>
<div id="zsPackBody"></div><p id="zsPackStatus" role="status"></p></dialog>
<div id="zsPackDrawBar" hidden><span id="zsPackDrawHint" role="status"></span><button type="button" id="zsPackCancelArea">Cancel</button></div>"""
code = '\n'.join((assets / name).read_text() for name in ('project-pack-core.js','coverage-check-core.js','project-pack-ui.js','cctv-network-builder.js'))
assert '</script' not in code.lower()
s = s.replace('</head>','<!-- zone-pack-css:begin --><style>\n'+style+'</style><!-- zone-pack-css:end --></head>',1)
canvas_label = '<h4>Canvas</h4>'
radius_action = '<div class="menuRow"><button type="button" id="zsRadiusOpen" aria-controls="zsRadiusDrawer" aria-expanded="false" hidden>Detector radius guides</button></div>'
if radius_action not in s:
    assert s.count(canvas_label) == 1
    s = s.replace(canvas_label, canvas_label + radius_action, 1)
radius = '<aside id="zsRadiusDrawer" aria-labelledby="zsRadiusTitle" hidden><div class="zsRadiusHeader"><strong id="zsRadiusTitle">Detector radius guides</strong><button id="zsRadiusClose" type="button" aria-label="Close radius guides">×</button></div><div id="zsRadiusControls"></div><p id="zsRadiusStatus" role="status" hidden></p></aside>'
canvas_end = '<canvas id="canvas"></canvas>'
assert s.count(canvas_end)==1
s = s.replace(canvas_end,canvas_end+'<!-- zone-radius-ui:begin -->'+radius+'<!-- zone-radius-ui:end -->',1)

dom = '<script src="vendor/pdf.min.js"></script>'
startup = "document.querySelector('.app').inert=true;\nensureUiState();"
assert dom in s and startup in s
s = s.replace(dom,'<!-- zone-pack-ui:begin -->'+html+'<!-- zone-pack-ui:end -->'+dom,1)
s = s.replace(startup,'/* zone-pack-js:begin */\n'+code+'\n/* zone-pack-js:end */'+startup,1)
for target in (p, root/'index.html', root/'ZoneSketch.html', root/'Zone-Sketch-by-Will.html'):
    target.write_text(s)

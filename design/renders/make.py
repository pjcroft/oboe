# Static mockups only; run `python3 make.py` to rewrite the HTML.
icon = open('../../app/assets/icon.svg').read().replace('#26364f', '#2e3849').replace('width="1024" height="1024"', 'class="logo"').replace('viewBox="0 0 1024 1024"', 'viewBox="100 100 824 824"')
css = """
@font-face{font-family:Plex;font-weight:400;src:url(../../app/renderer/fonts/ibm-plex-sans-latin-400-normal.woff2)}
@font-face{font-family:Plex;font-weight:600;src:url(../../app/renderer/fonts/ibm-plex-sans-latin-600-normal.woff2)}
*{box-sizing:border-box;margin:0;padding:0}
body{width:1280px;height:820px;display:flex;font:14px/1.55 Plex,sans-serif;background:var(--paper);color:#2a2823;--paper:#ded6c0;--head:#e6dfcb;--card:#f3e7c6;--soft:#cac1a9;--line:#c6bc9f;--muted:#575042;--blue:#26364f;--red:#b8431f;--dot:#d9552f;--cream:#f4efe2}
.a{--side:#2e3849;--sideline:#465062;--sideon:#3f4a5e;--sidemuted:#aeb4bf;--btn:#2e3849;--blue:#2e3849}
.b{--side:#3b3a36;--sideline:#55534d;--sideon:#4a4943;--sidemuted:#b9b5aa;--btn:#35507a}
nav{width:232px;background:var(--side);color:var(--cream);display:flex;flex-direction:column;padding:12px 10px;gap:8px}
.lights{display:flex;gap:8px;padding:2px 4px 10px}.lights i{width:12px;height:12px;border-radius:6px;background:#ff5f57}.lights i+i{background:#febc2e}.lights i+i+i{background:#28c840}
.brand{display:flex;gap:10px;align-items:center;padding:0 4px 6px}.logo{width:30px;height:30px;border-radius:7px;box-shadow:0 0 0 1px #ffffff2e}
.brand b{display:block;font-size:16px;line-height:1.1}.brand small,.lab{font-size:10px;letter-spacing:.14em;font-weight:600;color:var(--sidemuted)}
.field{border:1px solid var(--sideline);border-radius:6px;padding:7px 10px;color:var(--sidemuted);background:#0000001f}
.new{border-radius:6px;padding:8px;text-align:center;font-weight:600;background:var(--cream);color:var(--blue)}.b .new{background:var(--btn);color:var(--cream)}
.item{padding:6px 10px;border-radius:6px;display:flex;justify-content:space-between;white-space:nowrap}.on{background:var(--sideon);font-weight:600}
.sub{margin-left:14px;padding-left:8px;border-left:1px solid var(--sideline);font-size:13px}
.lab{padding:12px 10px 2px}.badge{background:var(--dot);color:#1c130f;border-radius:9px;padding:0 7px;font-size:11px;font-weight:600}
.grow{flex:1}.foot{border:1px solid var(--sideline);border-radius:6px;text-align:center;padding:7px;font-weight:600}
main{flex:1;display:flex;flex-direction:column;min-width:0}
header{height:56px;flex:none;border-bottom:1px solid var(--line);background:var(--head);display:flex;align-items:center;justify-content:space-between;padding:0 22px;color:var(--muted)}
.btn{display:inline-block;border-radius:6px;padding:6px 14px;font-weight:600;border:1px solid var(--line);background:var(--head);color:#2a2823}.btn.p{background:var(--btn);border-color:var(--btn);color:var(--cream)}
.body{flex:1;display:flex;min-height:0}
.doc{flex:1;display:flex;flex-direction:column;padding:26px 30px 18px;gap:16px}
h1{font-size:28px;line-height:1.2;letter-spacing:-.02em}
.meta{display:flex;gap:10px;align-items:center;color:var(--muted);font-size:13px}.chip{background:var(--soft);border-radius:12px;padding:2px 11px;color:#2a2823;font-weight:600}
.tabs{display:flex;gap:4px}.tabs span{padding:5px 14px;border-radius:6px;color:var(--muted);font-weight:600}.tabs .on{background:var(--blue);color:var(--cream)}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:18px 20px}
h3{font-size:14px;margin:0 0 6px}ul{padding-left:18px;margin-bottom:14px}ul:last-child{margin:0}
aside{width:310px;border-left:1px solid var(--line);padding:20px;display:flex;flex-direction:column;gap:10px}
.cap{font-size:10px;letter-spacing:.14em;font-weight:600;color:var(--muted)}
.say{border-radius:8px;padding:9px 12px;font-size:13px;background:var(--card);border:1px solid var(--line)}.say.me{background:var(--soft);margin-left:28px}.say b{display:block;font-size:11px;color:var(--muted)}.say.me b{color:var(--red)}
.rec{background:var(--soft);border-radius:8px;padding:10px 12px;display:flex;align-items:center;gap:12px}.rec .t{font-size:20px;font-weight:600;flex:1}
.dot{width:10px;height:10px;border-radius:5px;background:var(--dot)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.task{display:flex;gap:11px;padding:11px 0;border-top:1px solid var(--line)}.task i{width:16px;height:16px;border:1.5px solid var(--muted);border-radius:4px;margin-top:3px;flex:none}.task small{display:block;color:var(--muted)}.task em{font-style:normal;color:var(--red);font-weight:600}
.done{color:var(--muted);text-decoration:line-through}.done i{background:var(--blue);border-color:var(--blue)}
"""
def side(sel):
    on = lambda k: ' on' if k == sel else ''
    return f"""<nav><div class="lights"><i></i><i></i><i></i></div>
<div class="brand">{icon}<div><b>Oboe</b><small>RECORD · NOTES · RECALL</small></div></div>
<div class="field">Ask your meetings…</div><div class="new">+ New meeting</div>
<div class="item{on('c')}"><span>Commitments</span><span class="badge">3</span></div><div class="item">Briefs</div>
<div class="lab">CUSTOMERS</div><div class="item">▾ Acme Fabrication</div>
<div class="sub"><div class="item{on('m')}">Install planning</div><div class="item">Site walkthrough</div></div>
<div class="item">▸ Northside Metal</div><div class="item">▸ Internal</div>
<div class="grow"></div><div class="foot">Settings</div></nav>"""
meeting = side('m') + """<main><header><span>Acme Fabrication / Install planning</span><span><span class="btn">Prepare brief</span> <span class="btn">Copy notes</span></span></header>
<div class="body"><section class="doc"><div><h1>Install planning</h1><div class="meta"><span class="chip">Acme Fabrication</span>Tuesday, December 22 · 42 min</div></div>
<div class="tabs"><span>My notes</span><span class="on">AI notes</span></div>
<div class="card"><h3>Summary</h3><ul><li>Install date confirmed for January 14.</li><li>Power drop still needs an electrician before rigging.</li></ul>
<h3>Decisions</h3><ul><li>Rigging is booked only after the electrician visit is scheduled.</li></ul>
<h3>Action items</h3><ul><li>Sam: send the site checklist by Friday.</li><li>Me: book the rigging crew.</li></ul></div>
<div class="grow"></div><div class="rec"><span class="dot"></span><span class="t">00:00</span><span class="btn p">Start recording</span></div></section>
<aside><div class="cap">TRANSCRIPT</div><div class="say me"><b>Me</b>Are we still good for the fourteenth?</div><div class="say"><b>Them</b>Yes. The only open item is the power drop, we need an electrician out first.</div><div class="say me"><b>Me</b>I'll book the rigging crew once that's scheduled.</div><div class="say"><b>Them</b>Great, I'll send the site checklist by Friday.</div></aside></div></main>"""
def task(t, s, cls=''): return f'<div class="task {cls}"><i></i><div>{t}<small>{s}</small></div></div>'
commit = side('c') + f"""<main><header><span>Commitments</span><span><span class="btn">All customers ▾</span></span></header>
<section class="doc"><div><h1>Commitments</h1><div class="meta">3 open · 1 overdue · pulled from your meeting notes</div></div>
<div class="cols"><div class="card"><div class="cap">MINE</div>{task('Book the rigging crew','Acme Fabrication · Install planning, Dec 22')}{task('Send revised floor layout','Northside Metal · Weekly check-in, Dec 15 · <em>Overdue, due Dec 18</em>')}{task('Confirm delivery window','Acme Fabrication · Site walkthrough, Dec 9','done')}</div>
<div class="card"><div class="cap">THEIRS</div>{task('Sam: send the site checklist','Acme Fabrication · Install planning, Dec 22 · due Dec 25')}</div></div></section></main>"""
for name, cls, body in [('a-blue','a',meeting),('b-gray','b',meeting),('c-commitments','a',commit)]:
    open(name+'.html','w').write(f'<!doctype html><meta charset="utf-8"><style>{css}</style><body class="{cls}">{body}</body>')

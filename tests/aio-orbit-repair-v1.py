#!/usr/bin/env python3
"""Static regression gate: execute at the root of the actual AIO checkout."""
from pathlib import Path
import re, subprocess
root=Path(__file__).resolve().parents[1]
version='20261204-orbit-complete-v3'
asset=re.compile(r'(?:href|src)=["\'](/assets/(?:css/aio-orbit(?:-[a-z0-9-]+)?\.css|js/aio-orbit(?:-[a-z0-9-]+)?\.(?:js|mjs)))(?:\?v=([^"\'\s<>]*))?["\']')
server=['functions/_owner_hub_markup.js','functions/owner-safety.js','functions/owner-security-guide.js','functions/owner-block-search.js','functions/aio-account-cleanup.js']
count=refs=0
for p in sorted(root.glob('*.html'))+[root/x for x in server]:
    s=p.read_text(encoding='utf-8')
    if 'data-orbit-family=' not in s: continue
    matches=asset.findall(s)
    assert len(matches)>=3,p
    for a,v in matches:
        assert v==version,(p,a,v)
        assert (root/a.lstrip('/')).is_file(),(p,a)
        refs+=1
    count+=1
assert count>=90,count
js=(root/'assets/js/aio-orbit.js').read_text()
css=(root/'assets/css/aio-orbit.css').read_text()
assert 'if (inside) main.prepend(bar);' in js
assert "main.parentElement?.id === 'oh-app'" in js
assert "if (!embeddedOwner) { addRail(); addRouteBar(); }" in js
assert css.index('@layer ao-repair, ao-chrome, ao-home, ao-overrides;')<css.index('@layer ao-chrome {')
assert 'grid-area:auto!important' in css
assert '#oh-app > .oh-main {grid-column:2!important;grid-row:1!important;}' in css
assert 'background:var(--surface,#2b2638)!important' in css
assert 'aio-mascot-mobile-nudge {display:none!important;}' in css
# The server-side gate must stay intact. These are presence checks, not authorization tests.
owner=(root/'functions/owner-hub.js').read_text()
assert 'requireAdmin(request,env,true)' in owner
assert "'Cache-Control':'private, no-store'" in owner
print(f'OK: {count} szablonów, {refs} odwołań do zasobów, kontrola geometrii i bramki owner.')

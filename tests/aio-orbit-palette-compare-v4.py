#!/usr/bin/env python3
"""Compare rendered V4 candidate counts with the actual V3 CI report.
Candidate counts are diagnostic, capped per view, not a proof of defect count.
"""
from pathlib import Path
from collections import Counter
import json,os
root=Path(__file__).resolve().parents[1]
out=Path(os.environ.get('RUNNER_TEMP',str(root)))/'aio-orbit-audit-report'
before=json.loads((root/'tests/fixtures/aio-orbit-palette-v3-baseline.json').read_text())
after=json.loads((out/'report.json').read_text())
assert not after['fatal'],'Full audit has fatal errors'
assert len(after['browser'])>=404,'Full audit did not render the expected minimum of 404 views'
old={(r['page'],r['width']):r['count'] for r in before['views']};new={(r['page'],r['width']):len(r['legacy_blue']) for r in after['browser']}
# New or removed pages should not make this historical comparison a permanent CI blocker.
new_keys=set(new)-set(old);removed_keys=set(old)-set(new)
oldpages=Counter();newpages=Counter()
for (page,w),n in old.items():oldpages[page]+=n
for (page,w),n in new.items():newpages[page]+=n
remaining=Counter(x['element'] for r in after['browser'] for x in r['legacy_blue'])
# Only report unknown semantic/branding/dynamic cases. Strict source and real layout
# checks are separate; do not make a blue warning a reason to block all releases.
lines=['# Orbit Palette V4 — porównanie z V3','',f'Baza: {before["commit"]}',f'Widoki: {len(old)} → {len(new)} (nowe: {len(new_keys)}, usunięte: {len(removed_keys)})',f'Kandydaci (liczniki ograniczone do 40 na widok): {sum(old.values())} → {sum(new.values())}',f'Szablony z kandydatami: {sum(v>0 for v in oldpages.values())} → {sum(v>0 for v in newpages.values())}','','| Szablon | V3 | V4 | Różnica |','|---|---:|---:|---:|']
for p in sorted(oldpages.keys()|newpages.keys(),key=lambda p:(-newpages[p],p)):
    if oldpages[p] or newpages[p]:lines.append(f'| {p} | {oldpages[p]} | {newpages[p]} | {newpages[p]-oldpages[p]:+} |')
lines+=['','## Pozostałe oznaczenia elementów (diagnostyka)','', '| Element | Wystąpienia |','|---|---:|']
for k,v in remaining.most_common():lines.append(f'| `{k.replace("|","/")}` | {v} |')
lines+=['','Kolory funkcjonalne i obrazy mogą być celowe. Licznik nie mierzy wszystkich kolorów tekstu, gradientów i stanów dynamicznych.']
(out/'PALETTE-V4-COMPARISON.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print(f'Palette comparison: {sum(old.values())} -> {sum(new.values())} candidate occurrences, {sum(v>0 for v in oldpages.values())} -> {sum(v>0 for v in newpages.values())} templates. See PALETTE-V4-COMPARISON.md.')

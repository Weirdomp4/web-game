#!/usr/bin/env python3
"""Sync obj_bus joint parents in strmeta.ts with the original MDL0 hierarchy.

The STR geometry is baked in bind-pose world space while CHR0 tracks contain
joint-local transforms.  Three.js therefore needs the exact NW4R parent array;
using the old hand-transcribed array skews every descendant (most visibly the
wheels) even though the individual local transforms are correct.
"""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import mdl0

SOURCE = ROOT / 'tools/str/source/obj_bus.brres'
META = ROOT / 'src/assets/str/strmeta.ts'

mdl0.load(SOURCE.read_bytes())
models = dict(mdl0.find_models())
model = mdl0.parse(models['obj_bus'])
parents = [joint['parent'] for joint in model['joints']]

text = META.read_text()
start = text.index('{"atlas"')
meta = json.loads(text[start:text.rindex('}') + 1])
bus = next(item for item in meta['models'] if item['name'] == 'obj_bus')
if bus['joints']['names'] != [joint['name'] for joint in model['joints']]:
    raise SystemExit('obj_bus joint order differs from the source MDL0')
old = bus['joints']['parents']
if old == parents:
    print('obj_bus hierarchy already matches the MDL0')
else:
    bus['joints']['parents'] = parents
    META.write_text(text[:start] + json.dumps(meta, separators=(',', ':')) + ';\n')
    print('old parents:', old)
    print('new parents:', parents)

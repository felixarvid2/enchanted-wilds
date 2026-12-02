#!/usr/bin/env python3
"""Author the ObjectSculptSpec for each hero asset on top of the img2threejs starter spec.

For every asset this script (all through tools/img2threejs/forge scripts):
  1. probe_image.py                       -> evidence/probe.json
  2. new_pre_spec_assessment.py           -> pre-spec-assessment.json
  3. new_sculpt_spec.py --assessment      -> object-sculpt-spec.json (starter)
  4. fills the starter with the components / materials / pivots / sockets defined below
  5. extract_pbr_evidence.py --spec --in-place for every material crop (reference-pixel PBR evidence)
  6. validate_sculpt_spec.py --strict-quality

Usage: python3 scripts/assets/author_specs.py [asset-id ...]
"""
import copy, json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from spec_lib import *  # noqa
import assets_def  # component / material definitions

ASSETS = assets_def.ASSETS


def author(aid):
    A = ASSETS[aid]
    d = os.path.join(ROOT, 'assets-src', aid)
    ref = os.path.join(d, 'reference.png')
    spec_path = os.path.join(d, 'object-sculpt-spec.json')
    os.makedirs(os.path.join(d, 'evidence'), exist_ok=True)
    os.makedirs(os.path.join(d, 'materials'), exist_ok=True)
    probe = run(['forge/stage1_intake/probe_image.py', ref]).stdout
    open(os.path.join(d, 'evidence', 'probe.json'), 'w').write(probe)
    run(['forge/stage2_spec/new_pre_spec_assessment.py', A['name'], '--image', ref, '--complexity', A['complexity'], '--out', os.path.join(d, 'pre-spec-assessment.json'), '--force'])
    run(['forge/stage2_spec/new_sculpt_spec.py', A['name'], '--image', ref, '--assessment', os.path.join(d, 'pre-spec-assessment.json'), '--out', spec_path, '--force'] + (['--character'] if A.get('character') else []))
    spec = json.load(open(spec_path))
    base_comp, base_mat = copy.deepcopy(spec['componentTree'][0]), copy.deepcopy(spec['materials'][0])
    # ---- assessment
    pa = spec['preSpecAssessment']
    pa['objectClass'].update(A['objectClass'])
    pa['complexity']['reasoning'] = A['reasoning']
    pa['unknownsToResolveBeforeImplementation'] = []  # each unknown is resolved below as an explicit assumption
    if A.get('anatomy'):
        pa['anatomy'].update(A['anatomy'])
    comps = A['components'](base_comp)
    mats = [material(base_mat, **m) for m in A['materials']]
    spec['componentTree'] = comps
    spec['materials'] = mats
    macro = [c['id'] for c in comps if c['level'] == 'macro']
    meso = [c['id'] for c in comps if c['level'] == 'meso']
    micro = [c['id'] for c in comps if c['level'] == 'micro']
    spec['buildPasses'][0]['componentRefs'] = macro
    for bp in spec['buildPasses']:
        if bp['id'] == 'structural-pass': bp['componentRefs'] = macro + meso
        elif bp['id'] != 'blockout': bp['componentRefs'] = macro + meso + micro
    spec['featureReviewTargets'] = A['features']
    spec['qualityTargets']['reviewViewpoints'] = ['front', 'three-quarter', 'side', 'back'] + (['top'] if A['complexity'] != 'moderate' else [])
    spec['silhouette'] = A['silhouette']
    spec['viewEvidence'][0]['observations'] = A['observations']
    spec['assumptions'] = A['assumptions'] + ['resolved-by-assumption: ' + u for u in A['unknowns']]
    spec['risks'] = A['risks']
    spec['lightingFromPhoto'] = A['lighting']
    spec['repetitionSystems'] = A.get('repetition', [])
    spec['performanceBudget']['targetTriangles'] = A['tris']
    spec['coordinateFrame'] = dict(front='+Z (game forward)', up='+Y', scaleReference='1 unit = 1 metre; ' + A['scale'])
    spec['animationAnchors'] = A['anchors']
    pa['detailInventory']['details'] = [dict(id=i, kind=k, zone=z, description=t, mapsTo=dict(ref=r)) for i, k, z, t, r in A['details']]
    spec['gameIntegration'] = A['integration']
    json.dump(spec, open(spec_path, 'w'), indent=2)
    # ---- reference-pixel PBR evidence per material (script patches the spec in place)
    sys.path.insert(0, os.path.dirname(__file__))
    import make_references as mr
    w, h, px = mr.read_png(ref)
    for m in A['materials']:
        x0, y0, x1, y1 = m['crop'][1]
        cp = os.path.join(d, 'materials', m['mid'] + '.png')
        for attempt in range(4):       # if evidence confidence < 0.7, widen the crop (logged) and retry
            bx0, by0, bx1, by1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
            k = max(1, 192 // max(1, min(bx1 - bx0, by1 - by0)))
            mr.write_png(cp, mr.crop_scale(px, bx0, by0, bx1, by1, k))
            r = run(['forge/stage1_intake/extract_pbr_evidence.py', cp, '--out-dir', os.path.join(d, 'pbr', m['mid']), '--material-id', m['mid'], '--target-threshold', '0.7', '--spec', spec_path, '--in-place'], check=False)
            if r.returncode == 0:
                break
            px_w, px_h = (x1 - x0) * 0.25, (y1 - y0) * 0.25
            x0, y0, x1, y1 = int(x0 - px_w), int(y0 - px_h), int(x1 + px_w), int(y1 + px_h)
        print(f'  [{aid}] pbr {m["mid"]}: rc={r.returncode} crop=({bx0},{by0},{bx1},{by1}) attempts={attempt + 1}', r.stderr.strip()[:120])
        if r.returncode == 0:
            sp = json.load(open(spec_path))
            for mm in sp['materials']:
                if mm['id'] == m['mid']:
                    mm['cropRegion'] = dict(image=m['crop'][0], box=[bx0, by0, bx1, by1], attempts=attempt + 1)
            json.dump(sp, open(spec_path, 'w'), indent=2)
    txt = open(spec_path).read().replace(ROOT + '/', '')
    open(spec_path, 'w').write(txt)
    # also make spec-referenced paths repo-relative inside pbr/ report files
    for dp, _, fs in os.walk(os.path.join(d, 'pbr')):
        for f in fs:
            if f.endswith('.json'):
                p = os.path.join(dp, f); open(p, 'w').write(open(p).read().replace(ROOT + '/', ''))
    v = run(['forge/stage2_spec/validate_sculpt_spec.py', spec_path.replace(ROOT, '..' if False else ROOT), '--strict-quality'], check=False)
    print(f'[{aid}] strict-quality:', 'PASS' if v.returncode == 0 else 'FAIL')
    if v.returncode:
        print(v.stdout[-3500:], v.stderr[-500:])
    return v.returncode


if __name__ == '__main__':
    ids = sys.argv[1:] or list(ASSETS)
    rc = 0
    for a in ids:
        rc |= author(a)
    sys.exit(rc)

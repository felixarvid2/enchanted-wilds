"""Helpers for authoring ObjectSculptSpec JSON on top of the starter spec that
tools/img2threejs/forge/stage2_spec/new_sculpt_spec.py emits.  Authoring knowledge (components,
pivots, sockets, materials, review targets) lives in author_specs.py; this file is plumbing."""
import copy, json, os, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FORGE = os.path.join(ROOT, 'tools', 'img2threejs')
PY = sys.executable


def run(args, check=True, cwd=ROOT):
    args = [os.path.join(FORGE, args[0]) if args[0].startswith('forge/') else args[0]] + args[1:]
    r = subprocess.run([PY] + args, cwd=cwd, capture_output=True, text=True)
    if check and r.returncode != 0:
        raise SystemExit(f'FAILED: {" ".join(args)}\n{r.stdout}\n{r.stderr}')
    return r


def rgba(hexc, a=1.0, k=1.0):
    h = hexc.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    f = lambda v: max(0, min(255, int(v * k)))
    return f'rgba({f(r)}, {f(g)}, {f(b)}, {a})'


def material(base, mid, name, color, secondary, rough, metal, mclass, wear, dirt, overrides, crop, emissive=None, extra=None):
    m = copy.deepcopy(base)
    m.update(id=mid, name=name, baseColor=color, color=color)
    m['albedo'] = dict(dominant=color, secondary=secondary, samplingNotes=f'sampled from {crop[0]} crop {crop[1]}')
    m['colorVariation'] = dict(palette=[color] + secondary, pattern='mottled', amplitude=0.12, heightCorrelation=0.3)
    m['roughness'] = dict(base=rough, variation=0.12, map='independent-procedural-field', localResponse='rougher in recesses, smoother on worn edges')
    m['metalness'] = dict(base=metal, variation=0.05)
    m['wear'] = dict(edgeWear=wear, scratches=['fine edge scratches'], chips=['small chips on corners'])
    m['dirt'] = dict(amount=dirt, cavityBias=0.6, color='#2F2A22')
    m['localOverrides'] = overrides
    m['cropRegion'] = dict(image=crop[0], box=crop[1])
    m['classHint'] = mclass
    if emissive:
        m['emissive'] = dict(color=emissive[0], intensity=emissive[1])
    if extra:
        m.update(extra)
    return m


def component(base, cid, name, level, role, prim, parent, pos, dims, mat, mclass, rot=(0, 0, 0), att=None,
              sockets=None, pivot=None, features=None, importance=0.6, anim='static', topo='assembled-solid',
              why='', desc=None, secondary=None, collider='box', ev='full-object'):
    # Frame contract: forward +Z, so the character's LEFT is +X and RIGHT is -X.
    sx = 1 if (cid.endswith('-l')) else -1 if cid.endswith('-r') else 0
    def fix(v):
        v = list(v); v[0] = sx * abs(v[0]) if sx else v[0]; return v
    pos = fix(pos)
    if att:
        att = dict(att); att['localStart'] = fix(att['localStart']); att['localEnd'] = fix(att['localEnd'])
    c = copy.deepcopy(base)
    if role == 'hair':
        c['standProud'] = dict(againstComponentId=parent, clearance=0.008, maxPush=0.06)
    c.update(id=cid, name=name, level=level, role=role, primitive=prim, parent=parent, importance=importance,
             confidence=0.7, topologyClass=topo, topologyRationale=why or f'{role}: {topo} form chosen from reference silhouette',
             material=mat, materialLayers=[mat], fidelityTier='blockout', evidenceRefs=[ev])
    c['dimensions'] = dict(width=dims[0], height=dims[1], depth=dims[2], units='metres', confidence=0.7)
    # NOTE: no transform.scale on purpose: generate_threejs_factory.scale_vector() would prefer it over dimensions
    c['transform'] = dict(position=list(pos), rotation=list(rot))
    c['attachment'] = att
    ap = c['actionProfile']
    ap['animationRole'] = anim
    ap['pivot'] = dict(mode='joint' if pivot else 'center', localPosition=list(pivot or (0, 0, 0)), axis=[1, 0, 0] if pivot else [0, 1, 0], confidence=0.7)
    ap['sockets'] = sockets or []
    ap['collider'] = dict(type=collider, offset=[0, 0, 0], scale=[1, 1, 1], isTrigger=False, notes='proxy')
    ap['destruction'] = dict(breakable=False, fractureGroup=cid, seamRefs=[], detachableFragments=[], breakImpulse=0.0, debrisMaterial=mat)
    c['localFeatures'] = [dict(id=f, kind='detail', description=d) for f, d in (features or [])]
    c['colorMaterialRecipe'] = dict(dominantAlbedo=secondary and secondary[0] or 'rgba(128, 128, 128, 1.0)', secondaryAlbedo=secondary and secondary[1] or 'rgba(90, 90, 90, 1.0)', materialClass=mclass, materialClassConfidence=0.75)
    return c


def limb_att(parent, socket, start, end, r0, r1, contact='socket', ev='full-object'):
    return dict(parentId=parent, parentSocket=socket, localStart=list(start), localEnd=list(end), baseRadius=r0, endRadius=r1,
                embedDepth=0.02, overlap=0.02, contactType=contact, gapTolerance=0.01, evidenceRefs=[ev])

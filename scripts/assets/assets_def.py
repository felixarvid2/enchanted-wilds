"""Authoring data for the img2threejs specs (what the agent 'saw' in each reference image)."""
from spec_lib import component, limb_att, rgba

ASSETS = {}
LIGHT = [
    'key light: warm directional sun, 3200 lux equivalent, from upper-left-front (matches inventory-panel spotlight)',
    'fill light: cool sky hemisphere (#9fc4ff over #5a7a4a ground bounce) at 0.45 intensity',
    'rim light: cool blue back-left rim to separate silhouette from the dark backdrop',
    'exposure 1.0 with ACESFilmic tone mapping; stylised saturation kept high',
    'contact shadow: soft ambient-occlusion blob under the object, shadow-map castShadow on main meshes',
]


def _mk(name):
    return lambda **k: k


# ============================================================================ treasure chest
def chest_components(B):
    C = lambda *a, **k: component(B, *a, **k)
    wood, iron, gold = ('rgba(150, 96, 52, 1.0)', 'rgba(104, 64, 34, 1.0)'), ('rgba(88, 92, 104, 1.0)', 'rgba(60, 64, 76, 1.0)'), ('rgba(240, 196, 70, 1.0)', 'rgba(180, 140, 40, 1.0)')
    return [
        C('root', 'Chest Body', 'macro', 'body', 'box', None, (0, 0.25, 0), (1.1, 0.5, 0.7), 'wood', 'wood', secondary=wood, importance=1.0,
          features=[('plank-grain', 'vertical plank seams with grain streaks'), ('base-trim', 'darker trim board around the foot')], why='rectangular board-built carcass'),
        C('lid-hinge', 'Lid Hinge Pivot', 'macro', 'hinge', 'box', 'root', (0, 0.25, -0.35), (1.14, 0.06, 0.06), 'iron', 'metal', secondary=iron, anim='hinge', pivot=(0, 0, 0),
          sockets=[dict(id='lid-hinge', localPosition=[0, 0, 0], localRotation=[0, 0, 0], purpose='rotate lid.rotation.x negative to open')], importance=0.9,
          att=dict(parentId='root', parentSocket='back-top-edge', localStart=[0, 0.25, -0.35], localEnd=[0, 0.25, -0.35], contactType='hinge', embedDepth=0.02, overlap=0.02, gapTolerance=0.005, evidenceRefs=['full-object']),
          why='hinge barrel along X at the back top edge; the lid is parented to this pivot'),
        C('chest-lid', 'Chest Lid', 'macro', 'lid', 'box', 'lid-hinge', (0, 0.11, 0.35), (1.1, 0.22, 0.7), 'wood', 'wood', secondary=wood, importance=0.95, anim='lid', topo='assembled-solid',
          features=[('lid-dome', 'barrel-vaulted lid cross-section (hand-refined: half cylinder)')], why='lid body; hand refinement replaces the box with a barrel vault',
          att=dict(parentId='lid-hinge', parentSocket='lid-hinge', localStart=[0, 0.11, 0.35], localEnd=[0, 0.11, 0.35], contactType='hinge', embedDepth=0.01, overlap=0.01, gapTolerance=0.005, evidenceRefs=['full-object'])),
        C('band-left', 'Body Band Left', 'meso', 'band', 'box', 'root', (-0.36, 0.0, 0.0), (0.1, 0.52, 0.72), 'iron', 'metal', secondary=iron, features=[('band-left-rivets', 'flat iron strap wrapping the carcass')]),
        C('band-right', 'Body Band Right', 'meso', 'band', 'box', 'root', (0.36, 0.0, 0.0), (0.1, 0.52, 0.72), 'iron', 'metal', secondary=iron),
        C('lid-band-left', 'Lid Band Left', 'meso', 'band', 'box', 'chest-lid', (-0.36, 0.01, 0.0), (0.1, 0.24, 0.72), 'iron', 'metal', secondary=iron),
        C('lid-band-right', 'Lid Band Right', 'meso', 'band', 'box', 'chest-lid', (0.36, 0.01, 0.0), (0.1, 0.24, 0.72), 'iron', 'metal', secondary=iron),
        C('lock-plate', 'Lock Plate', 'meso', 'lock', 'box', 'root', (0, 0.18, 0.36), (0.18, 0.2, 0.04), 'gold', 'metal', secondary=gold, importance=0.8,
          features=[('keyhole', 'dark keyhole slot centred on the lock plate')]),
        C('corner-caps', 'Corner Caps', 'meso', 'trim', 'box', 'root', (0, -0.22, 0.0), (1.14, 0.06, 0.74), 'iron', 'metal', secondary=iron),
        C('stud-row', 'Rivet Stud Row', 'micro', 'fastener', 'sphere', 'root', (-0.15, 0.0, 0.365), (0.04, 0.04, 0.04), 'iron', 'metal', secondary=iron,
          features=[('rivet-studs', 'domed iron rivets in a row along the front face')]),
    ]


_chest_crop = lambda n, box: ('assets-src/treasure_chest/reference.png', box)
ASSETS['treasure_chest'] = dict(
    name='Treasure Chest', complexity='moderate',
    objectClass=dict(primaryType='hinged storage prop', primaryDomain='object', formLanguage=['rectilinear carcass', 'barrel-vaulted lid', 'strapped bands'],
                     structureKind=['box carcass', 'hinged lid', 'metal reinforcement'], motionPotential=['lid hinge rotation about X', 'shake', 'glow burst on open'],
                     materialFamilies=['painted wood', 'forged iron', 'brass'], notes='Concept sketch (no chest exists in docs/reference); stylised wood/iron/royal tiers are derived in hand-refinement.'),
    reasoning=['Single hinge DOF, two macro volumes, repeated straps/rivets: moderate.', 'Reference is a flat concept sketch drawn by scripts/assets/make_references.py because the art set has no chest.'],
    unknowns=['rear and underside are not shown (assumed plain boards)', 'tier variants (iron/royal) are not in the reference'],
    components=chest_components,
    materials=[
        dict(mid='wood', name='Painted oak boards', color='#966034', secondary=['#68402A', '#B07A45'], rough=0.78, metal=0.0, mclass='wood', wear=0.25, dirt=0.15, crop=_chest_crop('wood', (80, 196, 170, 300)),
             overrides=[dict(id='plank-seams', kind='groove', description='dark vertical seams every ~0.18 m')]),
        dict(mid='iron', name='Forged iron straps', color='#585C68', secondary=['#3C404C', '#8A90A0'], rough=0.45, metal=0.8, mclass='metal', wear=0.4, dirt=0.2, crop=_chest_crop('iron', (176, 140, 196, 310)),
             overrides=[dict(id='iron-edge-wear', kind='scratch', description='bright worn edges on straps', roughness=0.3)]),
        dict(mid='gold', name='Brass lock plate', color='#F0C446', secondary=['#B48C28', '#FFE08A'], rough=0.3, metal=0.9, mclass='metal', wear=0.2, dirt=0.1, crop=_chest_crop('gold', (224, 172, 256, 216)),
             overrides=[dict(id='lock-sheen', kind='gloss', description='polished brass sheen', roughness=0.25)]),
    ],
    features=[
        dict(id='overall-silhouette', name='Chest silhouette: wide low carcass with vaulted lid', tier='critical', passIds=['blockout'], minimumScore=0.7, mustPass=True, componentRefs=['root', 'chest-lid'], evidenceRefs=['full-object']),
        dict(id='lid-hinge-pivot', name='Back-edge lid hinge pivot (animatable)', tier='critical', passIds=['blockout', 'structural-pass'], minimumScore=0.7, mustPass=True, componentRefs=['lid-hinge', 'chest-lid'], evidenceRefs=['full-object']),
        dict(id='iron-banding', name='Four vertical iron straps wrapping body and lid', tier='important', passIds=['structural-pass'], minimumScore=0.65, mustPass=False, componentRefs=['band-left', 'band-right', 'lid-band-left', 'lid-band-right'], evidenceRefs=['full-object']),
        dict(id='lock-plate-read', name='Brass lock plate with keyhole on the front centre', tier='important', passIds=['structural-pass'], minimumScore=0.65, mustPass=False, componentRefs=['lock-plate'], evidenceRefs=['full-object']),
    ],
    silhouette=dict(boundingShape='box carcass topped by a half-cylinder vault', aspectRatios=['width:height:depth = 1.1:0.62:0.7'], symmetry='bilateral about X=0', dominantCurves=['lid barrel vault'], negativeSpaces=['none'], landmarks=['lock plate', 'strap/seam lines']),
    observations=['four iron straps at +-0.36 m', 'brass lock plate centred', 'row of studs on the front face', 'dome-topped lid'],
    assumptions=['lid hinge sits on the back top edge', 'depth 0.7 m from game contract (Interactables chest footprint)'],
    risks=['single flat sketch: tier colour variants must come from hand refinement'],
    lighting=LIGHT, tris=3000, scale='1.1 m wide, 0.72 m tall closed',
    anchors=['lid-hinge socket: rotate X negative to open (Interactables.ts uses lid.rotation.x = -openT*1.9)', 'root pivot supports whole-chest shake'],
    details=[
        ('d1', 'groove', 'body', 'vertical plank seams', 'plank-seams'), ('d2', 'fastener', 'front', 'domed rivet studs along the front', 'rivet-studs'),
        ('d3', 'contour', 'lid', 'barrel-vault lid profile', 'lid-dome'), ('d4', 'gloss', 'lock', 'polished brass lock plate', 'lock-sheen'),
        ('d5', 'scratch', 'bands', 'worn iron strap edges', 'iron-edge-wear'), ('d6', 'groove', 'lock', 'dark keyhole slot', 'keyhole'),
    ],
    integration=dict(factory='src/assets/models/chest.ts', generated='src/assets/generated/treasure_chest.ts', refinement='barrel-vault lid, tiered materials (wood/iron/royal), rivets, hinge pivot group `lid`'),
)


# ============================================================================ sword (weapon family base)
def sword_components(B):
    C = lambda *a, **k: component(B, *a, **k)
    gold, blue, leather = ('rgba(190, 130, 70, 1.0)', 'rgba(120, 80, 40, 1.0)'), ('rgba(120, 190, 255, 1.0)', 'rgba(220, 245, 255, 1.0)'), ('rgba(110, 70, 40, 1.0)', 'rgba(70, 45, 28, 1.0)')
    return [
        C('root', 'Grip', 'macro', 'grip', 'box', None, (0, 0, 0), (0.035, 0.2, 0.035), 'leather', 'fabric', secondary=leather, importance=1.0, anim='weapon-root',
          sockets=[dict(id='grip-socket', localPosition=[0, 0, 0], localRotation=[0, 0, 0], purpose='origin at grip: attach to CharacterModel.handSocket, blade points +Y')],
          features=[('grip-wrap', 'diagonal leather wrap bands along the grip')], why='handle held in the hero\'s right hand; model origin'),
        C('crossguard', 'Crossguard', 'macro', 'guard', 'box', 'root', (0, 0.115, 0), (0.24, 0.035, 0.05), 'bronze', 'metal', secondary=gold, importance=0.9,
          features=[('guard-quillons', 'slightly down-curved quillons ending in round knobs')], why='bronze cross guard, the strongest silhouette cue after the blade'),
        C('blade', 'Blade', 'macro', 'blade', 'box', 'root', (0, 0.62, 0), (0.07, 0.9, 0.018), 'crystal-steel', 'metal', secondary=blue, importance=1.0, anim='weapon-blade',
          features=[('fuller', 'central fuller groove with brighter core')], why='long straight double-edged blade; 0.9 m'),
        C('pommel', 'Pommel', 'meso', 'pommel', 'sphere', 'root', (0, -0.115, 0), (0.06, 0.06, 0.06), 'bronze', 'metal', secondary=gold),
        C('guard-knob-l', 'Guard Knob L', 'meso', 'knob', 'sphere', 'crossguard', (-0.125, -0.01, 0), (0.045, 0.045, 0.045), 'bronze', 'metal', secondary=gold),
        C('guard-knob-r', 'Guard Knob R', 'meso', 'knob', 'sphere', 'crossguard', (0.125, -0.01, 0), (0.045, 0.045, 0.045), 'bronze', 'metal', secondary=gold),
        C('blade-tip', 'Blade Tip', 'meso', 'tip', 'box', 'blade', (0, 0.47, 0), (0.05, 0.05, 0.016), 'crystal-steel', 'metal', secondary=blue, rot=(0, 0, 0.785),
          features=[('tip-point', 'diamond-shaped point (box rotated 45 degrees)')]),
        C('edge-glow', 'Edge Glow Core', 'meso', 'glow', 'box', 'blade', (0, 0, 0.0), (0.02, 0.86, 0.022), 'crystal-steel', 'glass', secondary=blue,
          features=[('glow-core', 'emissive white-blue core lines the centre of the blade')]),
        C('gem', 'Guard Gem', 'micro', 'gem', 'sphere', 'crossguard', (0, 0.0, 0.03), (0.03, 0.03, 0.02), 'crystal-steel', 'glass', secondary=blue,
          features=[('guard-gem', 'small glowing gem set in the guard centre')]),
    ]


_sw = lambda box: ('assets-src/sword/reference.png', box)
ASSETS['sword'] = dict(
    name='Glowing Sword', complexity='moderate',
    objectClass=dict(primaryType='one-handed arming sword', primaryDomain='object', formLanguage=['long tapering blade', 'cross guard', 'round pommel'],
                     structureKind=['grip', 'guard', 'blade'], motionPotential=['swing arcs', 'emissive pulse', 'whole-weapon attach to hand socket'],
                     materialFamilies=['emissive crystal steel', 'bronze fittings', 'leather wrap'], notes='Crop of the hero\'s glowing blue sword in docs/reference/inventory_ui.png (low-res, partially occluded hilt).'),
    reasoning=['Three silhouette volumes plus glow core and fittings: moderate.'], unknowns=['blade thickness/profile hidden (assumed flat diamond 18 mm)', 'rear of hilt hidden (assumed symmetric)'],
    components=sword_components,
    materials=[
        dict(mid='crystal-steel', name='Glowing crystal steel', color='#7CC4FF', secondary=['#DFF4FF', '#2F7BE0'], rough=0.2, metal=0.4, mclass='metal', wear=0.1, dirt=0.0, crop=_sw((250, 220, 330, 300)),
             overrides=[dict(id='blade-glow', kind='emissive', description='emissive blue-white falloff towards edge', roughness=0.15)], emissive=('#4aa8ff', 1.2)),
        dict(mid='bronze', name='Aged bronze fittings', color='#BE8246', secondary=['#784628', '#E6B070'], rough=0.4, metal=0.85, mclass='metal', wear=0.3, dirt=0.15, crop=_sw((355, 70, 425, 150)),
             overrides=[dict(id='bronze-patina', kind='stain', description='darker patina in the recesses of the guard', roughness=0.5)]),
        dict(mid='leather', name='Wrapped leather grip', color='#6E4628', secondary=['#46301C', '#8C5C34'], rough=0.8, metal=0.0, mclass='fabric', wear=0.2, dirt=0.2, crop=_sw((385, 100, 425, 150)),
             overrides=[dict(id='grip-wear', kind='scratch', description='lighter worn ridges on wrap bands')]),
    ],
    features=[
        dict(id='blade-silhouette', name='Long straight tapering blade with pointed tip', tier='critical', passIds=['blockout'], minimumScore=0.7, mustPass=True, componentRefs=['blade'], evidenceRefs=['full-object']),
        dict(id='crossguard-read', name='Bronze crossguard with knobs', tier='critical', passIds=['blockout', 'structural-pass'], minimumScore=0.7, mustPass=True, componentRefs=['crossguard'], evidenceRefs=['full-object']),
        dict(id='blade-glow-core', name='Emissive blue-white core lining the blade', tier='important', passIds=['structural-pass'], minimumScore=0.65, mustPass=False, componentRefs=['edge-glow'], evidenceRefs=['full-object']),
        dict(id='grip-origin-socket', name='Grip origin and +Y blade axis match handSocket contract', tier='important', passIds=['blockout'], minimumScore=0.7, mustPass=False, componentRefs=['root'], evidenceRefs=['full-object']),
    ],
    silhouette=dict(boundingShape='long thin diamond blade + T-shaped hilt', aspectRatios=['length:guard width = 1.2:0.24'], symmetry='bilateral', dominantCurves=['slight blade taper'], negativeSpaces=['none'], landmarks=['guard', 'tip', 'pommel']),
    observations=['glow concentrated in blade core', 'bronze cross with round knobs', 'blade ~4x the hilt length'],
    assumptions=['total length 1.2 m (grip 0.2, blade 0.9)'], risks=['hilt partially covered by the hand in the crop'],
    lighting=LIGHT, tris=1500, scale='1.2 m long, origin at grip centre',
    anchors=['grip-socket at the root origin (weapon attach point)', 'blade node can pulse emissive intensity'],
    details=[('d1', 'emissive', 'blade', 'blue-white emissive core line', 'glow-core'), ('d2', 'ridge', 'blade', 'central fuller groove', 'fuller'), ('d3', 'contour', 'tip', 'diamond point', 'tip-point'),
             ('d4', 'contour', 'guard', 'quillons ending in knobs', 'guard-quillons'), ('d5', 'stitch', 'grip', 'wrapped leather bands', 'grip-wrap'), ('d6', 'gloss', 'blade', 'polished emissive blade surface', 'blade-glow')],
    integration=dict(factory='src/assets/models/weapons.ts', generated='src/assets/generated/sword.ts', refinement='five weapon variants share the generated structure (grip origin, +Y blade): wooden/iron/briar/crystal/sunfire'),
)


# ============================================================================ villager (NPC family base)
def villager_components(B):
    C = lambda *a, **k: component(B, *a, **k)
    robe, skin, hair, gold, boot = ('rgba(47, 95, 168, 1.0)', 'rgba(30, 66, 120, 1.0)'), ('rgba(233, 185, 143, 1.0)', 'rgba(200, 150, 110, 1.0)'), ('rgba(90, 60, 40, 1.0)', 'rgba(60, 40, 26, 1.0)'), ('rgba(255, 216, 77, 1.0)', 'rgba(200, 160, 40, 1.0)'), ('rgba(70, 50, 40, 1.0)', 'rgba(40, 28, 22, 1.0)')
    A_ = lambda p, s, a, b, r0, r1: limb_att(p, s, a, b, r0, r1)
    return [
        C('root', 'Torso', 'macro', 'torso', 'ellipsoid', None, (0, 1.1, 0), (0.4, 0.5, 0.26), 'robe', 'fabric', secondary=robe, importance=1.0, topo='continuous-sculpt',
          features=[('robe-folds', 'vertical cloth folds down the robe front')], why='soft robed torso'),
        C('robe-skirt', 'Robe Skirt', 'macro', 'skirt', 'cylinder', 'root', (0, -0.15, 0), (0.9, 1.0, 0.9), 'robe', 'fabric', secondary=robe, importance=0.9, why='A-line robe flares from waist to hem (wide end at the bottom)',
          att=A_('root', 'waist', (0, -1.07, 0), (0, -0.12, 0), 0.46, 0.2), topo='assembled-solid', anim='cloth-sway'),
        C('head', 'Head', 'macro', 'head', 'sphere', 'root', (0, 0.5, 0.01), (0.36, 0.38, 0.35), 'skin', 'skin', secondary=skin, importance=1.0, topo='continuous-sculpt', anim='head',
          features=[('face', 'two dark eyes and small mouth on a large round head')]),
        C('arm-l', 'Left Arm', 'macro', 'arm', 'cylinder', 'root', (0, 0, 0), (0.1, 0.5, 0.1), 'robe', 'fabric', secondary=robe, importance=0.7, anim='arm',
          att=A_('root', 'shoulder-l', (-0.22, 0.17, 0), (-0.3, -0.25, 0.08), 0.06, 0.05)),
        C('arm-r', 'Right Arm', 'macro', 'arm', 'cylinder', 'root', (0, 0, 0), (0.1, 0.5, 0.1), 'robe', 'fabric', secondary=robe, importance=0.7, anim='arm',
          att=A_('root', 'shoulder-r', (0.22, 0.17, 0), (0.3, -0.25, 0.08), 0.06, 0.05)),
        C('hair', 'Hair Cap', 'meso', 'hair', 'sphere', 'head', (0, 0.05, -0.02), (0.38, 0.34, 0.37), 'hair', 'fabric', secondary=hair, topo='continuous-sculpt', features=[('hair-silhouette', 'hair volume covers crown and sides, varied per NPC')]),
        C('hood', 'Hood / Hat Slot', 'meso', 'hat', 'cone', 'head', (0, 0.0, 0), (0.4, 0.3, 0.4), 'robe', 'fabric', secondary=robe, att=A_('head', 'crown', (0, 0.12, 0), (0, 0.4, 0), 0.22, 0.01),
          features=[('hat-variants', 'hood / wide-brim / none selected from NpcDef.look.hat')]),
        C('sash', 'Waist Sash', 'meso', 'sash', 'box', 'root', (0, -0.2, 0.0), (0.44, 0.08, 0.3), 'gold', 'fabric', secondary=gold, features=[('sash-accent', 'accent-coloured sash from NpcDef.look.accent')]),
        C('hand-l', 'Left Hand', 'meso', 'hand', 'sphere', 'root', (-0.31, -0.3, 0.09), (0.09, 0.09, 0.09), 'skin', 'skin', secondary=skin),
        C('hand-r', 'Right Hand', 'meso', 'hand', 'sphere', 'root', (0.31, -0.3, 0.09), (0.09, 0.09, 0.09), 'skin', 'skin', secondary=skin,
          sockets=[dict(id='handSocket', localPosition=[0, -0.02, 0], localRotation=[0, 0, 0], purpose='held props (rare)')]),
        C('shoe-l', 'Left Shoe', 'meso', 'shoe', 'box', 'root', (-0.1, -1.05, 0.05), (0.13, 0.08, 0.22), 'boot', 'rubber', secondary=boot),
        C('shoe-r', 'Right Shoe', 'meso', 'shoe', 'box', 'root', (0.1, -1.05, 0.05), (0.13, 0.08, 0.22), 'boot', 'rubber', secondary=boot),
        C('beard', 'Beard Slot', 'micro', 'beard', 'ellipsoid', 'head', (0, -0.1, 0.12), (0.22, 0.2, 0.12), 'hair', 'fabric', secondary=hair, features=[('beard-variant', 'optional beard from NpcDef.look.beard')]),
        C('apron', 'Apron Slot', 'micro', 'apron', 'box', 'root', (0, -0.3, 0.14), (0.3, 0.5, 0.03), 'boot', 'fabric', secondary=boot, features=[('apron-variant', 'optional leather apron from NpcDef.look.apron')]),
    ]


_vl = lambda box: ('assets-src/villager/reference.png', box)
ASSETS['villager'] = dict(
    name='Villager', complexity='moderate',
    objectClass=dict(primaryType='stylised humanoid NPC', primaryDomain='object', formLanguage=['A-line robe', 'oversized round head', 'short arms'],
                     structureKind=['torso', 'robe skirt', 'head', 'arms', 'hats/hair slots'], motionPotential=['idle breathing', 'talk gesture', 'cloth sway'],
                     materialFamilies=['dyed wool robe', 'skin', 'hair', 'leather'], notes='No villager in docs/reference; the concept sketch (scripts/assets/make_references.py) fixes proportions and slots. Variation per NpcDef.look is hand-implemented.'),
    reasoning=['Family base with variant slots (hat/beard/apron): moderate.'], unknowns=['back view and hands are not drawn (assumed symmetric, mitten hands)'],
    components=villager_components,
    materials=[
        dict(mid='robe', name='Dyed wool robe', color='#2F5FA8', secondary=['#1E4278', '#4A7AC8'], rough=0.9, metal=0.0, mclass='fabric', wear=0.15, dirt=0.1, crop=_vl((110, 330, 250, 430)),
             overrides=[dict(id='hem-dirt', kind='stain', description='darker dirt band along the hem')]),
        dict(mid='skin', name='Skin', color='#E9B98F', secondary=['#C8966E', '#F5D2B0'], rough=0.7, metal=0.0, mclass='skin', wear=0.0, dirt=0.05, crop=_vl((140, 90, 220, 160)),
             overrides=[dict(id='cheek-blush', kind='stain', description='slight warm blush on the cheeks')]),
        dict(mid='hair', name='Hair', color='#5A3C28', secondary=['#3C281A', '#7A5238'], rough=0.7, metal=0.0, mclass='fabric', wear=0.0, dirt=0.0, crop=_vl((130, 60, 230, 100)),
             overrides=[dict(id='hair-streaks', kind='ridge', description='lighter streaks following the lock direction')]),
        dict(mid='gold', name='Accent sash', color='#FFD84D', secondary=['#C8A028', '#FFE88A'], rough=0.6, metal=0.1, mclass='fabric', wear=0.1, dirt=0.05, crop=_vl((110, 298, 250, 314)),
             overrides=[dict(id='sash-fray', kind='scratch', description='frayed light edge on the sash')]),
        dict(mid='boot', name='Worn leather', color='#463228', secondary=['#281C16', '#5A4030'], rough=0.8, metal=0.0, mclass='rubber', wear=0.3, dirt=0.3, crop=_vl((145, 440, 215, 458)),
             overrides=[dict(id='boot-scuffs', kind='scratch', description='scuffed toe caps')]),
    ],
    features=[
        dict(id='villager-silhouette', name='Bell-shaped robe under an oversized round head', tier='critical', passIds=['blockout'], minimumScore=0.7, mustPass=True, componentRefs=['root', 'robe-skirt', 'head'], evidenceRefs=['full-object']),
        dict(id='arm-attachments', name='Arms attach at the shoulders with hands near the hips', tier='important', passIds=['blockout'], minimumScore=0.65, mustPass=False, componentRefs=['arm-l', 'arm-r'], evidenceRefs=['full-object']),
        dict(id='variant-slots', name='Hat / beard / apron slots for NpcDef.look', tier='important', passIds=['structural-pass'], minimumScore=0.65, mustPass=False, componentRefs=['hood', 'beard', 'apron'], evidenceRefs=['full-object']),
    ],
    silhouette=dict(boundingShape='cone-skirt under sphere head', aspectRatios=['height 1.6 m : hem width 0.9 m'], symmetry='bilateral', dominantCurves=['robe flare'], negativeSpaces=['gap between arm and robe'], landmarks=['sash', 'head', 'hem']),
    observations=['large head, ~4.5 heads tall', 'gold sash at waist', 'short sleeves ending in round hands'],
    assumptions=['height 1.6 m (shorter than the 1.8 m hero)'], risks=['concept sketch, not painted art: face/hair detail is added in hand refinement'],
    lighting=LIGHT, tris=4000, scale='1.6 m tall',
    anchors=['head node nods for talk', 'arm nodes swing from shoulder pivots', 'robe-skirt sways'],
    details=[('d1', 'seam', 'robe', 'vertical robe folds', 'robe-folds'), ('d2', 'contour', 'head', 'two dark eyes and a small mouth', 'face'), ('d3', 'contour', 'hair', 'hair volume silhouette', 'hair-silhouette'),
             ('d4', 'linework', 'sash', 'accent sash band', 'sash-accent'), ('d5', 'stain', 'hem', 'dirt band at the hem', 'hem-dirt'), ('d6', 'scratch', 'shoes', 'scuffed shoes', 'boot-scuffs')],
    integration=dict(factory='src/assets/models/npc.ts', generated='src/assets/generated/villager.ts', refinement='joint hierarchy, per-look palette, hat/beard/apron variants, talk gestures'),
)


# ============================================================================ hero
def hero_components(B):
    C = lambda *a, **k: component(B, *a, **k)
    S = lambda a, b: (a, b)
    skin, hair, cape, blue, leather, steel, gold, cloth = (
        ('rgba(240, 190, 150, 1.0)', 'rgba(200, 150, 115, 1.0)'), ('rgba(150, 95, 50, 1.0)', 'rgba(100, 62, 32, 1.0)'), ('rgba(205, 55, 35, 1.0)', 'rgba(140, 30, 20, 1.0)'),
        ('rgba(60, 90, 160, 1.0)', 'rgba(35, 55, 110, 1.0)'), ('rgba(130, 85, 45, 1.0)', 'rgba(85, 55, 30, 1.0)'), ('rgba(170, 175, 190, 1.0)', 'rgba(110, 115, 130, 1.0)'),
        ('rgba(210, 165, 70, 1.0)', 'rgba(150, 110, 40, 1.0)'), ('rgba(95, 95, 125, 1.0)', 'rgba(60, 60, 85, 1.0)'))
    A_ = lambda p, s, a, b, r0, r1: limb_att(p, s, a, b, r0, r1)
    return [
        # ---- macro
        C('root', 'Pelvis', 'macro', 'pelvis', 'ellipsoid', None, (0, 0.95, 0), (0.40, 0.26, 0.26), 'cloth', 'fabric', secondary=cloth, importance=1.0, topo='continuous-sculpt', anim='hips',
          features=[('tunic-skirt-tabs', 'gold-trimmed tunic tabs hang over the hips')], why='hips joint = animation root, ground contact is 0.95 m below'),
        C('torso', 'Torso', 'macro', 'torso', 'ellipsoid', 'root', (0, 0.27, 0), (0.46, 0.46, 0.28), 'armor-blue', 'fabric', secondary=blue, importance=1.0, topo='continuous-sculpt', anim='spine',
          features=[('chest-plate', 'blue cloth-and-leather chest piece with gold trim')]),
        C('head', 'Head', 'macro', 'head', 'sphere', 'torso', (0, 0.38, 0.01), (0.34, 0.36, 0.33), 'skin', 'skin', secondary=skin, importance=1.0, topo='continuous-sculpt', anim='head',
          features=[('face', 'large dark eyes, small nose and mouth: stylised young adventurer')]),
        C('cape', 'Cape', 'macro', 'cape', 'box', 'torso', (0, -0.22, -0.17), (0.55, 0.95, 0.03), 'cape', 'fabric', secondary=cape, importance=0.95, rot=(0.12, 0, 0), anim='cloth-sway',
          features=[('cape-hem', 'ragged flowing hem with darker underside')], why='red cape is the strongest colour cue'),
        C('arm-l', 'Left Arm', 'macro', 'arm', 'cylinder', 'torso', (0, 0, 0), (0.1, 0.5, 0.1), 'skin', 'skin', secondary=skin, importance=0.7, anim='arm',
          att=A_('torso', 'shoulder-l', (-0.27, 0.15, 0), (-0.34, -0.28, 0.05), 0.06, 0.05)),
        C('arm-r', 'Right Arm', 'macro', 'arm', 'cylinder', 'torso', (0, 0, 0), (0.1, 0.5, 0.1), 'skin', 'skin', secondary=skin, importance=0.7, anim='arm',
          att=A_('torso', 'shoulder-r', (0.27, 0.15, 0), (0.34, -0.28, 0.05), 0.06, 0.05)),
        C('leg-l', 'Left Leg', 'macro', 'leg', 'cylinder', 'root', (0, 0, 0), (0.1, 0.8, 0.1), 'cloth', 'fabric', secondary=cloth, importance=0.8, anim='leg',
          att=A_('root', 'hip-l', (-0.10, -0.04, 0), (-0.11, -0.86, 0), 0.095, 0.07)),
        C('leg-r', 'Right Leg', 'macro', 'leg', 'cylinder', 'root', (0, 0, 0), (0.1, 0.8, 0.1), 'cloth', 'fabric', secondary=cloth, importance=0.8, anim='leg',
          att=A_('root', 'hip-r', (0.10, -0.04, 0), (0.11, -0.86, 0), 0.095, 0.07)),
        # ---- meso
        C('hair-cap', 'Hair Cap', 'meso', 'hair', 'sphere', 'head', (0, 0.05, -0.02), (0.37, 0.32, 0.36), 'hair', 'fabric', secondary=hair, topo='continuous-sculpt', features=[('hair-tufts', 'spiky swept tufts on crown and brow, warm brown')]),
        C('hair-fringe', 'Hair Fringe', 'meso', 'hair', 'ellipsoid', 'head', (0, 0.12, 0.12), (0.30, 0.10, 0.10), 'hair', 'fabric', secondary=hair, topo='continuous-sculpt'),
        C('pauldron-l', 'Left Shoulder Guard', 'meso', 'pauldron', 'sphere', 'torso', (-0.29, 0.2, 0), (0.17, 0.12, 0.17), 'armor-blue', 'fabric', secondary=blue, features=[('pauldron-trim', 'gold-edged rounded shoulder cap')]),
        C('pauldron-r', 'Right Shoulder Guard', 'meso', 'pauldron', 'sphere', 'torso', (0.29, 0.2, 0), (0.17, 0.12, 0.17), 'armor-blue', 'fabric', secondary=blue),
        C('scarf', 'Red Scarf', 'meso', 'scarf', 'ellipsoid', 'torso', (0, 0.22, 0.02), (0.38, 0.12, 0.26), 'cape', 'fabric', secondary=cape, topo='continuous-sculpt', features=[('scarf-collar', 'red collar scarf joining into the cape')]),
        C('chest-strap', 'Cross Strap', 'meso', 'strap', 'box', 'torso', (0, 0.05, 0.13), (0.07, 0.55, 0.02), 'leather', 'fabric', secondary=leather, rot=(0, 0, 0.55), features=[('strap-cross', 'diagonal leather chest straps with gold buckle')]),
        C('belt', 'Belt', 'meso', 'belt', 'box', 'root', (0, 0.1, 0), (0.43, 0.08, 0.29), 'leather', 'fabric', secondary=leather, features=[('belt-pouches', 'wide leather belt with pouches'), ('belt-studs', 'ring of gold rivets (repetition system belt-studs)')]),
        C('bracer-l', 'Left Bracer', 'meso', 'bracer', 'ellipsoid', 'torso', (-0.33, -0.2, 0.04), (0.13, 0.17, 0.13), 'leather', 'fabric', secondary=leather, features=[('bracer-bands', 'buckled leather forearm guards with gold rims')]),
        C('bracer-r', 'Right Bracer', 'meso', 'bracer', 'ellipsoid', 'torso', (0.33, -0.2, 0.04), (0.13, 0.17, 0.13), 'leather', 'fabric', secondary=leather),
        C('hand-l', 'Left Hand', 'meso', 'hand', 'sphere', 'torso', (-0.35, -0.33, 0.06), (0.09, 0.09, 0.09), 'leather', 'fabric', secondary=leather),
        C('hand-r', 'Right Hand', 'meso', 'hand', 'sphere', 'torso', (0.35, -0.33, 0.06), (0.09, 0.09, 0.09), 'leather', 'fabric', secondary=leather,
          sockets=[dict(id='handSocket', localPosition=[0, -0.02, 0.0], localRotation=[0, 0, 0], purpose='weapon grip: blade along +Y of socket (CharacterModel.handSocket)')], importance=0.8, anim='hand'),
        C('knee-l', 'Left Knee Pad', 'meso', 'knee', 'sphere', 'root', (-0.11, -0.5, 0.06), (0.15, 0.15, 0.13), 'steel', 'metal', secondary=steel, features=[('knee-plates', 'rounded steel knee caps')]),
        C('knee-r', 'Right Knee Pad', 'meso', 'knee', 'sphere', 'root', (0.11, -0.5, 0.06), (0.15, 0.15, 0.13), 'steel', 'metal', secondary=steel),
        C('boot-l', 'Left Boot', 'meso', 'boot', 'box', 'root', (-0.11, -0.8, 0.03), (0.15, 0.30, 0.24), 'leather', 'fabric', secondary=leather, features=[('boot-cuffs', 'folded leather boot cuffs with gold buckle strap')]),
        C('boot-r', 'Right Boot', 'meso', 'boot', 'box', 'root', (0.11, -0.8, 0.03), (0.15, 0.30, 0.24), 'leather', 'fabric', secondary=leather),
        # ---- micro
        C('belt-buckle', 'Belt Buckle', 'micro', 'buckle', 'box', 'belt', (0, 0, 0.15), (0.07, 0.07, 0.02), 'gold', 'metal', secondary=gold, features=[('buckle-shine', 'polished gold buckle')]),
        C('eye-l', 'Left Eye', 'micro', 'eye', 'sphere', 'head', (-0.07, 0.01, 0.15), (0.06, 0.07, 0.03), 'hair', 'unknown', secondary=hair),
        C('eye-r', 'Right Eye', 'micro', 'eye', 'sphere', 'head', (0.07, 0.01, 0.15), (0.06, 0.07, 0.03), 'hair', 'unknown', secondary=hair),
        C('scabbard', 'Back Hilt', 'micro', 'hilt', 'box', 'torso', (0.12, 0.3, -0.18), (0.03, 0.3, 0.03), 'gold', 'metal', secondary=gold, rot=(0, 0, -0.5), features=[('back-hilt', 'second sword hilt visible over the right shoulder')]),
    ]


_hr = lambda box: ('assets-src/hero/reference.png', box)
ASSETS['hero'] = dict(
    name='Hero Adventurer', complexity='complex', character=False,
    objectClass=dict(primaryType='stylised young adventurer (fantasy RPG hero)', primaryDomain='character', formLanguage=['chibi-leaning proportions', 'rounded armour pieces', 'flowing cape'],
                     structureKind=['joint hierarchy', 'layered outfit', 'cloth cape'], motionPotential=['walk/run', 'sword combo', 'roll', 'cloth sway'],
                     materialFamilies=['skin', 'hair', 'wool/cloth', 'leather', 'steel', 'gold trim'], notes='Crop of the key-art hero (docs/reference/inventory_ui.png); front view, lit from the left; back and sides inferred from combat_gameplay.png.'),
    reasoning=['Many layered garment parts and a cape: complex.', 'Animation drives joints procedurally, so every limb has a pivot at the joint.'],
    unknowns=['rear view is only visible in combat_gameplay.png at low resolution (cape shape assumed from it)', 'hand shape hidden by the sword (assumed mitten fists with gloves)'],
    anatomy=dict(applies=True, styleHeads=5.2, proportions=dict(headUnit=0.36, torso=1.6, legs=2.4, shoulderWidth=0.6, hipWidth=0.4), pose=dict(type='relaxed A-pose, sword lowered in right hand', jointAngles={'arm-l': -8, 'arm-r': 12}),
                 faceLandmarks=dict(eyeLine=0.52, eyeSpacing=0.36, noseBase=0.38, mouthLine=0.28, hairline=0.82), features=['large brown eyes', 'spiky brown hair', 'small nose'], confidence=0.6),
    components=hero_components,
    materials=[
        dict(mid='skin', name='Skin', color='#F0BE96', secondary=['#C89673', '#F8D8B8'], rough=0.7, metal=0.0, mclass='skin', wear=0.0, dirt=0.03, crop=_hr((200, 195, 250, 235)),
             overrides=[dict(id='cheek-blush', kind='stain', description='warm blush on cheeks')]),
        dict(mid='hair', name='Brown hair', color='#965F32', secondary=['#643E20', '#C08A4E'], rough=0.65, metal=0.0, mclass='fabric', wear=0.0, dirt=0.0, crop=_hr((160, 110, 270, 160)),
             overrides=[dict(id='hair-highlights', kind='gloss', description='warm highlight streaks on tufts', roughness=0.4)]),
        dict(mid='cape', name='Red wool cape', color='#CD3723', secondary=['#8C1E14', '#F0623C'], rough=0.85, metal=0.0, mclass='fabric', wear=0.15, dirt=0.1, crop=_hr((150, 235, 300, 290)),
             overrides=[dict(id='cape-hem-fray', kind='scratch', description='frayed darker hem tears')]),
        dict(mid='armor-blue', name='Blue padded armour', color='#3C5AA0', secondary=['#23376E', '#6C8CD0'], rough=0.7, metal=0.1, mclass='fabric', wear=0.2, dirt=0.15, crop=_hr((290, 265, 350, 325)),
             overrides=[dict(id='armor-trim', kind='linework', description='gold trim lines along armour edges')]),
        dict(mid='leather', name='Brown leather', color='#82552D', secondary=['#55371E', '#A8743E'], rough=0.75, metal=0.0, mclass='fabric', wear=0.35, dirt=0.25, crop=_hr((100, 720, 190, 820)),
             overrides=[dict(id='leather-scuffs', kind='scratch', description='scuffed creases at boot folds')]),
        dict(mid='steel', name='Dull steel', color='#AAAFBE', secondary=['#6E7382', '#D0D4E0'], rough=0.4, metal=0.85, mclass='metal', wear=0.4, dirt=0.2, crop=_hr((255, 625, 335, 700)),
             overrides=[dict(id='steel-dents', kind='chip', description='dents and scratches on knee plates', roughness=0.3)]),
        dict(mid='gold', name='Gold trim', color='#D2A546', secondary=['#966E28', '#F0D078'], rough=0.35, metal=0.9, mclass='metal', wear=0.25, dirt=0.1, crop=_hr((150, 405, 250, 460)),
             overrides=[dict(id='gold-sheen', kind='gloss', description='polished buckle sheen', roughness=0.25)]),
        dict(mid='cloth', name='Grey-blue trousers', color='#5F5F7D', secondary=['#3C3C55', '#7C7C9C'], rough=0.9, metal=0.0, mclass='fabric', wear=0.1, dirt=0.15, crop=_hr((120, 520, 280, 620)),
             overrides=[dict(id='trouser-creases', kind='groove', description='soft creases behind the knees')]),
    ],
    repetition=[dict(id='belt-studs', level='micro', parent='belt', count=9, primitive='sphere', material='gold', instanceScale=[0.018, 0.018, 0.018], placement=dict(mode='radial', axis=[0, 1, 0], radius=0.36, startAngleDeg=20),
                     elementComponentIds=[], description='gold rivets ringing the belt')],
    features=[
        dict(id='anatomy-proportion', name='Chibi-leaning proportions: big head, ~5 heads tall', tier='critical', passIds=['blockout'], minimumScore=0.7, mustPass=True, componentRefs=['head', 'torso', 'leg-l', 'leg-r'], evidenceRefs=['full-object']),
        dict(id='face-landmark-placement', name='Large eyes low on the head, small nose/mouth', tier='critical', passIds=['blockout', 'structural-pass'], minimumScore=0.65, mustPass=True, componentRefs=['head', 'eye-l', 'eye-r'], evidenceRefs=['full-object']),
        dict(id='pose-silhouette', name='Joint pivots: hips, shoulders, hips-to-feet; handSocket in right hand', tier='critical', passIds=['blockout'], minimumScore=0.7, mustPass=True, componentRefs=['root', 'arm-r', 'hand-r'], evidenceRefs=['full-object']),
        dict(id='outfit-and-palette', name='Red cape, blue armour, brown leather, gold trim palette', tier='critical', passIds=['blockout', 'structural-pass'], minimumScore=0.7, mustPass=True, componentRefs=['cape', 'torso', 'belt'], evidenceRefs=['full-object']),
        dict(id='cape-silhouette', name='Red cape flowing behind the shoulders', tier='important', passIds=['blockout'], minimumScore=0.65, mustPass=False, componentRefs=['cape', 'scarf'], evidenceRefs=['full-object']),
    ],
    silhouette=dict(boundingShape='5-head humanoid with cape behind', aspectRatios=['height 1.8 m : shoulder width 0.6 m'], symmetry='bilateral except sword hand', dominantCurves=['cape sweep', 'spiky hair'], negativeSpaces=['between legs', 'between arm and torso'], landmarks=['hair tufts', 'scarf', 'belt buckle', 'knee plates', 'boot cuffs']),
    observations=['spiky brown hair', 'red scarf into cape', 'blue shoulder cops with gold edges', 'crossed leather straps', 'wide belt with gold buckle', 'steel knee pads', 'tall brown buckled boots'],
    assumptions=['total height 1.8 m', 'head about 0.36 m (5 head units)'], risks=['character likeness is stylised, not photographic'],
    lighting=LIGHT, tris=12000, scale='1.8 m tall, feet at y=0',
    anchors=['root(hips) pivot', 'torso(spine) pivot', 'head pivot', 'arm shoulder pivots', 'hand-r handSocket', 'leg hip pivots', 'cape pivot at the shoulders'],
    details=[('d1', 'contour', 'head', 'large eyes and small nose/mouth', 'face'), ('d2', 'contour', 'hair', 'spiky swept tufts', 'hair-tufts'), ('d3', 'seam', 'cape', 'ragged cape hem', 'cape-hem'),
             ('d4', 'linework', 'chest', 'crossed leather chest straps', 'strap-cross'), ('d5', 'fastener', 'belt', 'gold belt studs', 'belt-studs'), ('d6', 'gloss', 'belt', 'polished gold buckle', 'gold-sheen'),
             ('d7', 'chip', 'knees', 'dented steel knee pads', 'steel-dents'), ('d8', 'stitch', 'boots', 'folded boot cuffs with strap', 'boot-cuffs'), ('d9', 'linework', 'shoulders', 'gold-edged shoulder caps', 'pauldron-trim'),
             ('d10', 'seam', 'arms', 'buckled bracers', 'bracer-bands'), ('d11', 'linework', 'armour', 'gold trim lines', 'armor-trim')],
    integration=dict(factory='src/assets/models/player.ts', generated='src/assets/generated/hero.ts', refinement='procedural joint hierarchy, cape sway, animation clips, weapon + armour tint swap'),
)

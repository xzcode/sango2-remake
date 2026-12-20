#!/usr/bin/env python3
"""A3.2/3: reusable body, face, robe, equipment and attack variants.
Reuses the A3.1 human-v1 skeleton and independently serialized mesh library.
All geometry is authored by this script; no original game media or downloads.
"""
import argparse, copy, hashlib, json, math, shutil, zipfile
from pathlib import Path
import build_a3_modular as b

PI=math.pi
# Reshape cross-sections without moving the common bone/weapon bind anchors.
# Body/armor variants have independent serialized meshes, not scene scale hacks.
def reshape(part,name,width,depth):
    part.name=name
    axial={'root','pelvis','spine','chest','neck','head','cape_top','cape_mid','cape_end'}
    for mesh in part.meshes.values():
        out=[]
        for v,weights in zip(mesh.positions,mesh.weights):
            origin=[sum(b.RIG[j]['world'][i]*n for j,n in weights.items()) for i in range(3)]
            center=all(j in axial for j in weights)
            x0=0 if center else origin[0]
            z0=0 if center else origin[2]
            # Keep hand grips and soles registered to their joints.
            hands=any(j.startswith('hand_') for j in weights)
            feet=any(j.startswith('foot_') for j in weights)
            wx=1 if hands or feet else width
            dz=1 if hands or feet else depth
            out.append((x0+(v[0]-x0)*wx,v[1],z0+(v[2]-z0)*dz))
        mesh.positions=out
    return part

def face(name,style):
    p=b.Part(name);h=b.w('head')
    wide={'bearded':1.12,'commander':1.06,'scholar':.90}[style]
    b.loft(p,'skin',[(0,1.58,.012,.062*wide,.067,h),(0,1.635,.027,.085*wide,.094,h),
                     (0,1.70,.007,.102*wide,.104,h),(0,1.79,-.008,.106*wide,.107,h),
                     (0,1.86,-.014,.081*wide,.084,h),(0,1.90,-.018,.02,.02,h)],20)
    for s in (-1,1):
        b.ball(p,'skin',(s*.105*wide,1.71,.001),(.022,.043,.027),h,8,5)
        b.ball(p,'eye',(s*.041*wide,1.75,.103),(.022,.008,.009),h,8,4)
        b.block(p,'hair',(s*.042*wide,1.768,.105),(.045,.014,.011),h,yaw=s*.16)
        b.tube(p,'hair',[((s*.014,1.683,.126),.012,.011,h),((s*.045,1.675,.119),.012,.011,h),((s*.065,1.654,.10),.004,.005,h)],8)
    b.ball(p,'skin',(0,1.714,.111),(.025,.036,.032),h,10,5)
    if style=='bearded':
        b.loft(p,'hair',[(0,1.20,.155,.008,.009,h),(0,1.30,.153,.038,.035,h),
                         (0,1.44,.133,.065,.046,h),(0,1.57,.106,.086,.043,h),
                         (0,1.65,.084,.075,.035,h)],16)
        for s in (-1,1):
            b.tube(p,'hair',[((s*.075,1.67,.069),.034,.035,h),((s*.075,1.54,.104),.035,.03,h),
                             ((s*.035,1.37,.149),.018,.017,h),((s*.008,1.25,.16),.005,.006,h)],10)
    else:
        bottom=1.49 if style=='scholar' else 1.55
        b.loft(p,'hair',[(0,bottom,.127,.004,.006,h),(0,(bottom+1.64)/2,.122,.027,.022,h),
                         (0,1.64,.091,.050 if style=='commander' else .037,.037,h)],12)
    return p

def cap(name,kind):
    p=b.Part(name);h=b.w('head')
    b.ball(p,'hair',(0,1.785,-.043),(.112,.116,.101),h,16,7)
    if kind=='wrap':
        b.loft(p,'cloth',[(0,1.77,-.013,.121,.111,h),(0,1.82,-.017,.128,.114,h),
                          (0,1.94,-.03,.091,.083,h),(0,1.97,-.04,.027,.026,h)],16)
        b.loft(p,'bronze',[(0,1.775,-.01,.13,.119,h),(0,1.79,-.01,.13,.119,h)],16)
        for s in (-1,1):
            b.tube(p,'cloth',[((s*.073,1.83,-.09),.031,.012,h),((s*.13,1.69,-.18),.025,.01,h),((s*.16,1.55,-.20),.005,.006,h)],6)
    elif kind=='crown':
        b.loft(p,'steelDark',[(0,1.79,-.012,.109,.105,h),(0,1.84,-.015,.108,.10,h),
                              (0,1.98,-.032,.075,.074,h),(0,2.035,-.045,.052,.068,h)],12)
        b.loft(p,'bronze',[(0,1.798,-.011,.115,.111,h),(0,1.817,-.011,.115,.111,h)],12)
        b.block(p,'bronze',(0,1.913,.053),(.083,.145,.012),h)
        b.tube(p,'bronze',[((-.145,1.845,-.02),.009,.009,h),((.145,1.845,-.02),.009,.009,h)],8)
    elif kind=='scholar':
        b.loft(p,'steelDark',[(0,1.78,-.012,.115,.108,h),(0,1.82,-.016,.121,.119,h),
                              (0,1.96,-.045,.116,.115,h),(0,2.06,-.068,.083,.095,h)],18)
        b.loft(p,'bronze',[(0,1.782,-.012,.121,.112,h),(0,1.799,-.012,.121,.112,h)],18)
        for a in (-.65,-.32,0,.32,.65):
            b.tube(p,'bronze',[((.115*math.sin(a),1.818,.116*math.cos(a)-.016),.004,.004,h),
                               ((.116*math.sin(a),1.96,.115*math.cos(a)-.045),.004,.004,h),
                               ((.083*math.sin(a),2.055,.095*math.cos(a)-.068),.003,.003,h)],6)
        b.tube(p,'hair',[((0,1.82,-.10),.077,.037,h),((0,1.60,-.147),.066,.028,h),((0,1.43,-.14),.024,.018,h)],10)
    return p

def scholar_robe():
    p=b.Part('scholar-robes')
    b.loft(p,'ivory',[(0,.95,0,.16,.13,b.w('pelvis')),(0,1.15,0,.162,.128,b.blend('pelvis','spine')),
                     (0,1.40,0,.228,.148,b.w('chest')),(0,1.48,0,.193,.125,b.w('chest')),
                     (0,1.57,.003,.072,.069,b.blend('chest','neck'))],18)
    # Lapels as sloping bands; sleeve surfaces follow arm joints.
    for s in (-1,1):
        b.tube(p,'cloth',[((s*.069,1.53,.073),.025,.012,b.w('chest')),
                          ((s*.104,1.40,.151),.031,.013,b.w('chest')),
                          ((s*.045,1.19,.14),.029,.012,b.w('spine')),
                          ((s*.025,1.025,.149),.027,.011,b.w('pelvis'))],8)
    for side in ('R','L'):
        sh,el,ha=(b.RIG[x+'_'+side]['world'] for x in ('upper','lower','hand'))
        u,lo=('upper_'+side,'lower_'+side)
        b.tube(p,'ivory',[(sh,.104,.10,b.w(u)),(b.lerp(sh,el,.4),.14,.123,b.w(u)),
                           (el,.153,.137,b.blend(u,lo)),(b.lerp(el,ha,.75),.113,.108,b.w(lo)),
                           (b.lerp(el,ha,.94),.084,.077,b.w(lo))],14)
        b.tube(p,'cloth',[(b.lerp(el,ha,.89),.091,.085,b.w(lo)),(b.lerp(el,ha,.96),.086,.08,b.w(lo))],14)
    b.loft(p,'leather',[(0,.95,0,.173,.143,b.w('pelvis')),(0,1.025,0,.176,.143,b.w('pelvis'))],16)
    b.ball(p,'bronze',(0,.986,.15),(.044,.029,.014),b.w('pelvis'),10,5)
    return p

def scholar_skirt():
    p=b.Part('scholar-long-skirt')
    # Left/right panel weighting gradually follows each thigh. Preserve the common rig.
    for side,a0,a1 in [('L',-PI/2,PI/2),('R',PI/2,3*PI/2)]:
        rows=[(.14,.245,.202,0,b.blend('thigh_'+side,'shin_'+side,.26)),
              (.34,.238,.193,0,b.blend('pelvis','thigh_'+side,.72)),
              (.62,.206,.165,0,b.blend('pelvis','thigh_'+side,.42)),
              (.97,.167,.137,0,b.w('pelvis'))]
        b.panel(p,'ivory',rows,12,a0,a1)
    b.panel(p,'cloth',[(.16,.25,.208,0,b.blend('pelvis','thigh_R',.65)),
                       (.55,.228,.184,0,b.blend('pelvis','thigh_R',.45)),
                       (.98,.172,.142,0,b.w('pelvis'))],10,PI*.35,PI*.65)
    b.ball(p,'bronze',(0,.84,.157),(.022,.024,.012),b.w('pelvis'),10,5)
    return p

def sword():
    p=b.Part('jian-drawn');w=b.w('weapon_R');x,y,z=b.RIG['weapon_R']['world']
    b.tube(p,'leather',[((x,y-.115,z),.021,.020,w),((x,y+.112,z),.022,.02,w)],10)
    b.ball(p,'bronze',(x,y-.123,z),(.028,.022,.026),w,10,5)
    b.block(p,'bronze',(x,y+.121,z),(.146,.028,.047),w)
    # A straight, diamond-section double-edged blade with a single center axis.
    b.loft(p,'steel',[(x,y+.132,z,.033,.010,w),(x,y+.18,z,.042,.013,w),
                       (x,y+.66,z,.034,.01,w),(x,y+.91,z,.022,.006,w),
                       (x,y+1.02,z,.001,.001,w)],4)
    return p

def scabbard():
    p=b.Part('jian-empty-scabbard');w=b.w('pelvis')
    mouth=(.268,1.005,-.015);tip=(.395,.205,-.092)
    b.tube(p,'leather',[(mouth,.042,.016,w),(b.lerp(mouth,tip,.12),.042,.016,w),
                        (b.lerp(mouth,tip,.82),.033,.015,w),(tip,.027,.012,w)],8)
    for t in (0,.12,.9):
        b.tube(p,'bronze',[(b.lerp(mouth,tip,t),.046-.014*t,.019,w),
                           (b.lerp(mouth,tip,min(1,t+.045)),.046-.014*t,.019,w)],8)
    # Belt suspension represented by two explicit loop straps.
    for t in (.04,.18):
        q=b.lerp(mouth,tip,t)
        b.tube(p,'cloth',[((.16,1.015,.022),.015,.011,w),((.23,.96,.026),.014,.01,w),(q,.015,.01,w)],8)
    return p

def glaive():
    p=b.Part('glaive-curved');w=b.w('weapon_R');x,_,z=b.RIG['weapon_R']['world']
    b.tube(p,'wood',[((x,.04,z),.021,.021,w),((x,1.87,z),.021,.021,w)],12)
    for y in (.045,1.79,1.855):
        b.tube(p,'bronze',[((x,y,z),.031,.031,w),((x,y+.06,z),.029,.028,w)],12)
    # Curved swept blade on the pole axis; asymmetric cross-section rows,
    # triangulated actual thickness, not a flat weapon sprite.
    rows=[(1.86,0,.034,.022),(1.96,.024,.070,.026),(2.06,.045,.094,.026),
          (2.17,.058,.103,.023),(2.27,.093,.067,.016),(2.35,.151,.002,.002)]
    b.loft(p,'steel',[(x+cx,y,z,rx,rz,w) for y,cx,rx,rz in rows],8)
    b.ball(p,'bronze',(x,1.89,z),(.048,.053,.042),w,12,5)
    for i in range(5):
        t=2*PI*i/5
        b.tube(p,'cloth',[((x+.03*math.cos(t),1.84,z+.03*math.sin(t)),.012,.011,w),
                           ((x+.046*math.cos(t),1.67,z+.046*math.sin(t)),.013,.010,w),
                           ((x+.055*math.cos(t),1.59,z+.055*math.sin(t)),.003,.003,w)],6)
    return p

def fan():
    p=b.Part('feather-fan');w=b.w('weapon_R');x,y,z=b.RIG['weapon_R']['world']
    b.tube(p,'wood',[((x,y-.105,z),.015,.015,w),((x,y+.14,z),.02,.017,w)],10)
    b.ball(p,'bronze',(x,y+.115,z),(.055,.046,.026),w,12,6)
    # Separate feathers, all rigidly bound to the same hand socket.
    for i in range(9):
        angle=math.radians(-67+16.75*i)
        length=.39+.095*math.cos(angle)
        axis=(math.sin(angle),math.cos(angle),.10*math.cos(angle))
        start=(x+axis[0]*.052,y+.12+axis[1]*.052,z+.015)
        end=b.add(start,b.mul(axis,length))
        points=[(start,.012,.005,w),(b.lerp(start,end,.35),.039,.010,w),
                (b.lerp(start,end,.72),.035,.008,w),(end,.001,.001,w)]
        b.tube(p,'ivory',points,8)
        b.tube(p,'bronze',[(start,.004,.004,w),(b.lerp(start,end,.76),.003,.003,w)],5)
    return p

SLOTS={
 'body-broad':'body','body-compact':'body','body-slender':'body',
 'head-longbeard':'head','head-commander':'head','head-scholar':'head',
 'headwrap-green':'headgear','crown-commander':'headgear','cap-scholar':'headgear',
 'lamellar-broad':'armor','lamellar-commander':'armor','scholar-robes':'armor',
 'robe-skirt-broad':'skirt','scholar-long-skirt':'skirt','cape-wide':'cape',
 'glaive-curved':'weapon','jian-drawn':'weapon','feather-fan':'weapon',
 'jian-empty-scabbard':'waist'
}
def new_parts():
    return [reshape(b.body_parts(),'body-broad',1.15,1.10),
            reshape(b.body_parts(),'body-compact',1.07,1.14),
            reshape(b.body_parts(),'body-slender',.86,.88),
            face('head-longbeard','bearded'),face('head-commander','commander'),face('head-scholar','scholar'),
            cap('headwrap-green','wrap'),cap('crown-commander','crown'),cap('cap-scholar','scholar'),
            reshape(b.armor_part('lamellar-broad',True),'lamellar-broad',1.14,1.10),
            reshape(b.armor_part('lamellar-commander',True),'lamellar-commander',1.06,1.15),
            scholar_robe(),reshape(b.skirt_part(),'robe-skirt-broad',1.12,1.10),scholar_skirt(),
            reshape(b.cape_part(),'cape-wide',1.14,1.03),glaive(),sword(),fan(),scabbard()]

VARIANTS=[
 {'id':'guanyu-prototype','key':'model.general.385','file':'generals/guanyu-prototype.glb','height':2.27,
  'parts':['body-broad','head-longbeard','headwrap-green','robe-skirt-broad','lamellar-broad','forearm-shin-guards','cape-wide','glaive-curved'],
  'palette':{'cloth':[.10,.24,.13],'ivory':[.29,.37,.23],'steel':[.38,.43,.39],'bronze':[.62,.46,.22]},'attack':'GlaiveSweep'},
 {'id':'caocao-prototype','key':'model.general.220','file':'generals/caocao-prototype.glb','height':2.02,
  'parts':['body-compact','head-commander','crown-commander','robe-skirt','lamellar-commander','forearm-shin-guards','cape-wide','jian-drawn','jian-empty-scabbard'],
  'palette':{'cloth':[.34,.07,.062],'ivory':[.13,.105,.13],'steel':[.24,.27,.29],'steelDark':[.075,.09,.11],'bronze':[.66,.43,.19]},'attack':'SwordCut'},
 {'id':'zhugeliang-prototype','key':'model.general.347','file':'generals/zhugeliang-prototype.glb','height':1.96,
  'parts':['body-slender','head-scholar','cap-scholar','scholar-long-skirt','scholar-robes','feather-fan'],
  'palette':{'ivory':[.83,.80,.71],'cloth':[.12,.24,.24],'steelDark':[.07,.085,.09],'bronze':[.49,.36,.19]},'attack':'FanGesture'}
]

def motion(clip):
    # Shared idle/walk/hit/death; one distinct upper-body action per equipment type.
    # These are authored pose prototypes, not mocap or gameplay damage changes.
    if clip not in ('GlaiveSweep','SwordCut','FanGesture'):
        return b.motion(clip)
    if clip=='GlaiveSweep':
        return [0,.22,.45,.70,1.0],{
            'chest':[(0,0,0),(0,-24,0),(-5,34,0),(0,12,0),(0,0,0)],
            'upper_R':[(0,0,0),(-10,-20,-20),(-38,32,16),(-15,12,0),(0,0,0)],
            'lower_R':[(0,0,0),(-26,0,0),(-6,0,0),(-12,0,0),(0,0,0)],
            'hand_R':[(0,0,0),(35,-12,0),(87,25,-24),(28,8,0),(0,0,0)],
            'upper_L':[(0,0,0),(0,0,14),(-12,0,-10),(-4,0,0),(0,0,0)],
            'cape_mid':[(0,0,0),(-8,4,-12),(-12,-8,15),(-6,0,4),(0,0,0)]},None
    if clip=='SwordCut':
        return [0,.19,.34,.55,.83],{
            'chest':[(0,0,0),(0,-18,3),(-7,18,-3),(-2,9,0),(0,0,0)],
            'upper_R':[(0,0,0),(-34,-12,-30),(-72,20,9),(-20,8,0),(0,0,0)],
            'lower_R':[(0,0,0),(-38,0,-8),(14,0,0),(-15,0,0),(0,0,0)],
            'hand_R':[(0,0,0),(20,-8,-22),(70,15,19),(30,0,0),(0,0,0)],
            'upper_L':[(0,0,0),(8,0,5),(-6,0,-5),(0,0,0),(0,0,0)],
            'cape_mid':[(0,0,0),(-5,0,-5),(-10,0,10),(-3,0,2),(0,0,0)]},None
    return [0,.25,.56,.82,1.15],{
        'chest':[(0,0,0),(0,-8,0),(1,10,0),(0,5,0),(0,0,0)],
        'upper_R':[(0,0,0),(-13,0,-10),(-30,13,7),(-13,0,0),(0,0,0)],
        'lower_R':[(0,0,0),(-23,0,0),(-17,0,0),(-9,0,0),(0,0,0)],
        'hand_R':[(0,0,0),(8,12,-24),(18,-21,22),(6,0,10),(0,0,0)],
        'head':[(0,0,0),(0,-4,0),(0,7,0),(0,3,0),(0,0,0)]},None

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--library',type=Path,required=True,help='Existing A3.1 or expanded A3.2-3 library')
    parser.add_argument('--loadouts',type=Path,help='JSON array of custom compatible recipes; defaults to source recipes plus missing sample variants')
    parser.add_argument('--rebuild',action='store_true',help='Assemble from saved modules instead of copying unchanged validated GLBs')
    args=parser.parse_args()
    source=args.library;out=args.output
    rig=json.loads((source/'rig.json').read_text());materials=json.loads((source/'materials.json').read_text())
    expected={'format':'sango2-human-rig','version':1,'basis':'Y up, Z forward; export +X forward','bones':[{'name':n,'parent':p,'world':list(v)} for n,p,v in b.BONES]}
    if rig!=expected or materials!=b.MATERIALS:raise ValueError('A3.1 library rig/material mismatch')
    # Validate before touching the output directory.
    source_recipes=json.loads((source/'loadouts.json').read_text())
    source_report=json.loads((source/'report.json').read_text())['models']
    source_entries=json.loads((source/'model-pack/sango2-model-pack.json').read_text())['assets']
    base_names=set(b.MODULE_SLOTS)
    available={x.stem for x in (source/'parts').glob('*.json')}
    if not base_names.issubset(available):raise ValueError('base part missing')
    expanded=set(SLOTS).issubset(available)
    if not expanded and available.intersection(SLOTS):raise ValueError('partially expanded library')
    recipes=(json.loads(args.loadouts.read_text()) if args.loadouts else
             source_recipes+[copy.deepcopy(lo) for lo in VARIANTS if lo['key'] not in {r['key'] for r in source_recipes}])
    b.MODULE_SLOTS.update(SLOTS)
    b.check_loadouts(recipes)
    attack_by_weapon={'spear-straight':'SpearThrust','spear-low':'SpearThrust','glaive-curved':'GlaiveSweep','jian-drawn':'SwordCut','feather-fan':'FanGesture'}
    for lo in recipes:
        weapon=next(p for p in lo['parts'] if b.MODULE_SLOTS[p]=='weapon')
        if lo.get('attack','SpearThrust')!=attack_by_weapon[weapon]:raise ValueError('attack clip must match weapon module')
        if 'jian-empty-scabbard' in lo['parts'] and weapon!='jian-drawn':raise ValueError('empty sword scabbard requires sword loadout')
    out.mkdir(parents=True,exist_ok=False);lib=out/'parts';lib.mkdir();pack=out/'model-pack';pack.mkdir()
    for name in base_names| (set(SLOTS) if expanded else set()):
        shutil.copy2(source/'parts'/(name+'.json'),lib/(name+'.json'))
    if not expanded:
        for p in new_parts():b.write_json(lib/(p.name+'.json'),p.data())
    assert len(list(lib.glob('*.json')))==len(b.MODULE_SLOTS)
    entries=[];report=[];preserved=[]
    old={lo['key']:(lo,entry,row) for lo,entry,row in zip(source_recipes,source_entries,source_report)}
    for lo in recipes:
        clips={**b.CLIPS,'attack':lo.get('attack','SpearThrust')}
        if not args.rebuild and lo['key'] in old and old[lo['key']][0]==lo:
            _,entry,row=old[lo['key']]
            dst=pack/entry['file'];dst.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(source/'model-pack'/entry['file'],dst)
            assert hashlib.sha256(dst.read_bytes()).hexdigest()==row['sha256']
            entries.append(copy.deepcopy(entry));report.append(copy.deepcopy(row));preserved.append(lo['key']);continue
        row=b.assemble(lo,lib,pack/lo['file'],clips=clips,motion_fn=motion)
        assert row['triangles']<=15000 and row['joints']==22
        if 'attack' in lo:row['attack']=lo['attack']
        report.append(row)
        entries.append({'key':lo['key'],'file':lo['file'],'height':lo['height'],'yaw':180,'clips':clips})
    b.write_json(out/'rig.json',rig);b.write_json(out/'materials.json',materials);b.write_json(out/'loadouts.json',recipes)
    b.write_json(pack/'sango2-model-pack.json',{'format':'sango2-model-pack','version':1,'name':'A3.2-3 modular officer prototypes','assets':entries})
    b.write_json(out/'report.json',{'format':'sango2-a3-sample','version':1,'quality':'low-poly engineering/art prototypes; not final A4 art',
                  'modules':len(list(lib.glob('*.json'))),'models':report,'preserved_model_keys':preserved})
    with zipfile.ZipFile(out/'a3-modular-model-pack.zip','w',zipfile.ZIP_DEFLATED) as z:
        for f in sorted(pack.rglob('*')):
            if f.is_file():z.write(f,f.relative_to(pack))
    with zipfile.ZipFile(out/'a3-modular-model-pack.zip') as z:assert z.testzip() is None
    print(json.dumps({'modules':len(list(lib.glob('*.json'))),'models':[{k:r[k] for k in ('key','vertices','triangles','joints','materials','clips','bytes','sha256')} for r in report],
                      'old_models_preserved':len(preserved),'output':str(out)}))
if __name__=='__main__':main()

#!/usr/bin/env python3
"""A3.1 original modular low-poly character sample. Python stdlib, no source art.
Build independently stored, rig-bound mesh modules and assemble self-contained
GLB 2.0 loadouts for the existing Sango2 model-pack runtime. Authoring space:
metres, Y-up, Z-forward, X lateral. Export rotates +Z to game +X.
"""
import argparse
import hashlib
import json
import math as m
import struct
import zipfile
from collections import defaultdict
from pathlib import Path

PI=m.pi
def add(a,b):return tuple(x+y for x,y in zip(a,b))
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def mul(a,s):return tuple(x*s for x in a)
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def unit(v):
 n=m.sqrt(dot(v,v));return mul(v,1/n) if n>1e-10 else (0,1,0)
def lerp(a,b,t):return add(mul(a,1-t),mul(b,t))
def export_vec(p):return (p[2],p[1],-p[0])
def rotation(x=0,y=0,z=0):
 # Intrinsic XYZ Euler angles in degrees, normalized quaternion, export basis.
 x,y,z=(m.radians(a)*.5 for a in (x,y,z))
 sx,cx=m.sin(x),m.cos(x);sy,cy=m.sin(y),m.cos(y);sz,cz=m.sin(z),m.cos(z)
 q=(sx*cy*cz+cx*sy*sz,cx*sy*cz-sx*cy*sz,cx*cy*sz+sx*sy*cz,cx*cy*cz-sx*sy*sz)
 return (*export_vec(q[:3]),q[3])

# Ordered parent-relative joint positions, common to all modules/loadouts.
BONES=[
 ('root',None,(0,0,0)),('pelvis','root',(0,.94,0)),('spine','pelvis',(0,1.13,0)),
 ('chest','spine',(0,1.40,0)),('neck','chest',(0,1.57,.005)),('head','neck',(0,1.68,.005)),
 ('upper_R','chest',(-.225,1.46,0)),('lower_R','upper_R',(-.345,1.22,.04)),('hand_R','lower_R',(-.39,1.17,.275)),
 ('upper_L','chest',(.225,1.46,0)),('lower_L','upper_L',(.315,1.20,.015)),('hand_L','lower_L',(.29,.98,.085)),
 ('thigh_R','pelvis',(-.105,.92,0)),('shin_R','thigh_R',(-.12,.51,.025)),('foot_R','shin_R',(-.12,.105,0)),
 ('thigh_L','pelvis',(.105,.92,0)),('shin_L','thigh_L',(.12,.51,.025)),('foot_L','shin_L',(.12,.105,0)),
 ('cape_top','chest',(0,1.46,-.145)),('cape_mid','cape_top',(0,1.04,-.22)),('cape_end','cape_mid',(0,.58,-.25)),
 ('weapon_R','hand_R',(-.39,1.17,.275))
]
RIG={n:{'parent':p,'world':v} for n,p,v in BONES}
INDEX={n:i for i,(n,_,_) in enumerate(BONES)}
MATERIALS={
 'skin':{'rgb':[.63,.39,.25],'metal':0,'rough':.8},
 'hair':{'rgb':[.035,.027,.022],'metal':0,'rough':.8},
 'eye':{'rgb':[.055,.045,.035],'metal':0,'rough':.6},
 'ivory':{'rgb':[.76,.73,.62],'metal':0,'rough':.92},
 'cloth':{'rgb':[.09,.28,.33],'metal':0,'rough':.92},
 'steel':{'rgb':[.57,.63,.64],'metal':.38,'rough':.43},
 'steelDark':{'rgb':[.22,.28,.30],'metal':.28,'rough':.57},
 'bronze':{'rgb':[.66,.45,.22],'metal':.45,'rough':.49},
 'leather':{'rgb':[.105,.083,.065],'metal':0,'rough':.83},
 'wood':{'rgb':[.23,.145,.077],'metal':0,'rough':.82},
}
def w(b):return {b:1.0}
def blend(a,b,t=.5):return {a:1-t,b:t}
class Mesh:
 def __init__(self,material):
  self.material=material;self.positions=[];self.triangles=[];self.weights=[]
 def vertex(self,p,weights):
  i=len(self.positions);self.positions.append(tuple(p));self.weights.append(dict(weights));return i
 def tri(self,a,b,c):self.triangles.append((a,b,c))
 def quad(self,a,b,c,d):self.tri(a,b,c);self.tri(a,c,d)
 def join(self,other):
  o=len(self.positions);self.positions.extend(other.positions);self.weights.extend(other.weights)
  self.triangles.extend(tuple(i+o for i in f) for f in other.triangles)
 def data(self):return {'material':self.material,'positions':self.positions,'triangles':self.triangles,'weights':self.weights}
 @staticmethod
 def read(d):
  obj=Mesh(d['material']);obj.positions=[tuple(p) for p in d['positions']];obj.triangles=[tuple(t) for t in d['triangles']];obj.weights=d['weights'];return obj
 def normals(self):
  out=[(0,0,0) for _ in self.positions]
  for a,b,c in self.triangles:
   normal=cross(sub(self.positions[b],self.positions[a]),sub(self.positions[c],self.positions[a]))
   for i in (a,b,c):out[i]=add(out[i],normal)
  return [unit(v) for v in out]
class Part:
 def __init__(self,name):self.name=name;self.meshes={}
 def mesh(self,material):
  if material not in self.meshes:self.meshes[material]=Mesh(material)
  return self.meshes[material]
 def data(self):return {'format':'sango2-rig-part','version':1,'id':self.name,'rig':'human-v1','meshes':[m.data() for m in self.meshes.values()]}
def rings(mesh,rows,n=12,cap=True):
 """rows = (center, radii, local axes u/v, joint weights)"""
 ids=[]
 for center,(rx,rz),u,v,weight in rows:
  ids.append([mesh.vertex(add(center,add(mul(u,rx*m.cos(2*PI*i/n)),mul(v,rz*m.sin(2*PI*i/n)))),weight) for i in range(n)])
 for j in range(len(ids)-1):
  for i in range(n):
   k=(i+1)%n;mesh.quad(ids[j][i],ids[j+1][i],ids[j+1][k],ids[j][k])
 if cap:
  for j,rev in [(0,False),(len(rows)-1,True)]:
   c=mesh.vertex(rows[j][0],rows[j][4])
   for i in range(n):
    a,b=ids[j][i],ids[j][(i+1)%n];mesh.tri(c,b,a) if rev else mesh.tri(c,a,b)
def loft(part,material,rows,n=12):
 # horizontal elliptical rings, bottom to top.
 rings(part.mesh(material),[( (x,y,z),(rx,rz),(1,0,0),(0,0,1),weight) for x,y,z,rx,rz,weight in rows],n)
def tube(part,material,rows,n=10):
 # Use consistent cross-section frame with longitudinal axis; skinning bends the ring chain.
 axis=unit(sub(rows[-1][0],rows[0][0]));ref=(0,0,1) if abs(axis[2])<.85 else (1,0,0)
 u=unit(cross(axis,ref));v=cross(u,axis)
 rings(part.mesh(material),[(p,(r,depth),u,v,weight) for p,r,depth,weight in rows],n)
def ball(part,material,center,radii,weight,n=12,segments=6):
 x,y,z=center;rx,ry,rz=radii
 rows=[]
 for i in range(segments+1):
  t=-PI/2+PI*i/segments;c=max(.012,m.cos(t))
  rows.append((x,y+ry*m.sin(t),z,rx*c,rz*c,weight))
 loft(part,material,rows,n)
def block(part,mat,center,size,weight,yaw=0):
 # Small rigid armor plates with hard flat faces, bevel handled by layered shape.
 mesh=part.mesh(mat);x,y,z=center;rx,ry,rz=(v/2 for v in size);c,s=m.cos(yaw),m.sin(yaw)
 pts=[(x+xx*c+zz*s,y+yy,z-xx*s+zz*c) for yy in (-ry,ry) for xx,zz in [(-rx,-rz),(rx,-rz),(rx,rz),(-rx,rz)]]
 for f in [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]:
  ids=[mesh.vertex(pts[i],weight) for i in f];mesh.quad(*ids)
def panel(part,mat,rows,n,theta0,theta1):
 # Curved cloth/armor panel, no duplicated caps. Row order bottom-up.
 mesh=part.mesh(mat);ids=[]
 for y,rx,rz,zc,weight in rows:
  ids.append([mesh.vertex((rx*m.cos(theta0+(theta1-theta0)*i/n),y,zc+rz*m.sin(theta0+(theta1-theta0)*i/n)),weight) for i in range(n+1)])
 for j in range(len(ids)-1):
  for i in range(n):mesh.quad(ids[j][i],ids[j+1][i],ids[j+1][i+1],ids[j][i+1])
def body_parts():
 p=Part('body-underclothes')
 loft(p,'ivory',[(0,.81,0,.145,.10,w('pelvis')),(0,.94,0,.18,.12,w('pelvis')),(0,1.10,0,.155,.12,blend('pelvis','spine')),(0,1.25,0,.205,.135,blend('spine','chest')),(0,1.45,0,.235,.135,w('chest')),(0,1.53,.005,.145,.102,w('chest')),(0,1.56,.005,.076,.071,blend('chest','neck'))],16)
 ball(p,'skin',(0,1.60,.005),(.065,.10,.062),w('neck'))
 for side in ('R','L'):
  sh,el,ha=(RIG[x+'_'+side]['world'] for x in ('upper','lower','hand'))
  u,lo,h=('upper_'+side,'lower_'+side,'hand_'+side)
  tube(p,'ivory',[(sh,.097,.091,w(u)),(lerp(sh,el,.35),.093,.085,w(u)),(el,.079,.072,blend(u,lo)),(lerp(el,ha,.55),.075,.068,w(lo)),(ha,.049,.045,w(lo))],12)
  ball(p,'skin',add(ha,(0,-.022,.018)),(.057,.075,.046),w(h))
  # Visible thumb separate from palm, no separate fingers at game-scale.
  ball(p,'skin',add(ha,(.038 if side=='R' else -.038,.007,.049)),(.021,.042,.021),w(h),8,4)
  th,kn,ft=(RIG[x+'_'+side]['world'] for x in ('thigh','shin','foot'))
  a,b,c=('thigh_'+side,'shin_'+side,'foot_'+side)
  tube(p,'leather',[(th,.106,.105,w(a)),(lerp(th,kn,.48),.09,.088,w(a)),(kn,.073,.071,blend(a,b)),(lerp(kn,ft,.55),.064,.065,w(b)),(ft,.055,.052,blend(b,c))],12)
  ball(p,'leather',add(ft,(0,-.043,.085)),(.081,.062,.153),w(c),12,5)
  # Outsole reaches ground in the bind pose.
  block(p,'steelDark',add(ft,(0,-.093,.08)),(.154,.022,.27),w(c))
 return p
def face_part():
 p=Part('head-youth');head=w('head')
 loft(p,'skin',[(0,1.58,.012,.061,.068,head),(0,1.63,.027,.085,.093,head),(0,1.70,.007,.100,.104,head),(0,1.79,-.008,.105,.107,head),(0,1.86,-.014,.082,.084,head),(0,1.9,-.018,.02,.02,head)],20)
 for side in (-1,1):
  ball(p,'skin',(side*.104,1.71,.001),(.023,.043,.027),head,8,5)
  ball(p,'eye',(side*.041,1.753,.100),(.022,.009,.009),head,8,4)
  block(p,'hair',(side*.041,1.771,.10),(.046,.012,.010),head,yaw=side*.12)
 ball(p,'skin',(0,1.718,.106),(.023,.037,.029),head,10,5)
 ball(p,'leather',(0,1.665,.103),(.034,.006,.009),head,10,4)
 return p
def hair_part():
 p=Part('hair-topknot');h=w('head')
 # Back hair and upper cap leave face exposed.
 ball(p,'hair',(0,1.79,-.037),(.113,.122,.105),h,16,8)
 loft(p,'hair',[(0,1.815,-.011,.108,.105,h),(0,1.88,-.023,.088,.084,h),(0,1.922,-.03,.04,.04,h)],16)
 ball(p,'hair',(0,1.92,-.065),(.05,.069,.058),h,12,6)
 tube(p,'hair',[((0,1.90,-.08),.055,.051,h),((0,1.81,-.17),.055,.049,h),((0,1.65,-.20),.039,.032,h),((0,1.51,-.17),.014,.011,h)],12)
 loft(p,'bronze',[(0,1.865,-.055,.061,.059,h),(0,1.89,-.055,.061,.059,h),(0,1.94,-.055,.043,.04,h)],12)
 return p
def helmet_part():
 p=Part('helmet-spear');h=w('head')
 loft(p,'steelDark',[(0,1.775,-.015,.127,.119,h),(0,1.86,-.018,.125,.116,h),(0,1.93,-.021,.084,.077,h),(0,1.96,-.021,.025,.026,h)],16)
 loft(p,'bronze',[(0,1.773,-.015,.131,.124,h),(0,1.794,-.015,.131,.124,h)],16)
 tube(p,'cloth',[((0,1.95,-.022),.025,.023,h),((0,2.015,-.05),.021,.017,h),((0,2.03,-.13),.006,.006,h)],8)
 return p
def skirt_part():
 p=Part('robe-skirt')
 loft(p,'ivory',[(0,.39,0,.275,.21,blend('pelvis','thigh_R',.14)),(0,.57,0,.24,.18,w('pelvis')),(0,.75,0,.207,.15,w('pelvis')),(0,.96,0,.174,.127,w('pelvis'))],20)
 # Central blue tabard and border; panels remain distinct.
 panel(p,'cloth',[(.39,.286,.219,0,w('pelvis')),(.66,.237,.192,0,w('pelvis')),(.96,.183,.133,0,w('pelvis'))],8,PI*.32,PI*.68)
 return p
def armor_part(name,heavy):
 p=Part(name)
 loft(p,'steelDark',[(0,1.03,0,.17,.135,w('spine')),(0,1.24,0,.215,.154,blend('spine','chest')),(0,1.43,0,.245,.15,w('chest')),(0,1.49,0,.182,.136,w('chest'))],16)
 # Separate layered lamellar plates follow a curved chest instead of a cuboid torso.
 rows=5 if heavy else 4
 columns=14 if heavy else 10
 for row in range(rows):
  y=1.07+row*.075;rx=.184+min(row*.015,.048);rz=.151
  for j in range(columns):
   theta=2*PI*(j+(row%2)*.5)/columns;x,z=rx*m.sin(theta),rz*m.cos(theta);yaw=theta
   weight=blend('spine','chest',max(0,min(1,(y-1.15)/.22)))
   plate=.079 if heavy else .105
   block(p,'steel' if row%2==0 else 'steelDark',(x,y,z),(plate,.085,.028),weight,yaw)
   if heavy and j%2==0:ball(p,'bronze',(x+m.sin(theta)*.018,y+.023,z+m.cos(theta)*.018),(.007,.007,.007),weight,6,3)
 for side,s in [('R',-1),('L',1)]:
  upper=w('upper_'+side)
  ball(p,'steel',(s*.247,1.465,-.003),(.122 if heavy else .103,.086,.139),upper,12,5)
  for i in range(3 if heavy else 2):
   block(p,'steelDark' if i%2 else 'steel',(s*(.277+i*.011),1.405-i*.051,.013),(.115,.064,.235),upper)
  if heavy:ball(p,'bronze',(s*.25,1.487,.104),(.052,.039,.034),upper,10,5)
 # Waist and hanging armor flaps. Each side follows its upper leg.
 loft(p,'leather',[(0,.975,0,.19,.15,w('pelvis')),(0,1.04,0,.193,.15,w('pelvis'))],16)
 ball(p,'bronze',(0,1.008,.169),(.052,.041,.02),w('pelvis'),10,5)
 for side,s in [('R',-1),('L',1)]:
  for i in range(4 if heavy else 2):
   y=.90-i*.092;x=s*(.14+i*.012);z=.122+i*.012
   weight=blend('pelvis','thigh_'+side,.33+i*.12)
   block(p,'steel' if i%2==0 else 'steelDark',(x,y,z),(.16,.104,.04),weight,yaw=s*.33)
 return p
def guards_part():
 p=Part('forearm-shin-guards')
 for side in ('R','L'):
  lo,ha=(RIG[x+'_'+side]['world'] for x in ('lower','hand'))
  b=w('lower_'+side)
  tube(p,'steelDark',[(lerp(lo,ha,.10),.083,.079,b),(lerp(lo,ha,.3),.084,.076,b),(lerp(lo,ha,.8),.066,.064,b),(lerp(lo,ha,.93),.056,.053,b)],12)
  for t in (.15,.85):
   tube(p,'bronze',[(lerp(lo,ha,t),.086-.025*t,.081-.022*t,b),(lerp(lo,ha,t+.035),.086-.025*t,.081-.022*t,b)],12)
  k,ft=(RIG[x+'_'+side]['world'] for x in ('shin','foot'))
  b=w('shin_'+side)
  tube(p,'steelDark',[(lerp(k,ft,.14),.08,.078,b),(lerp(k,ft,.28),.077,.075,b),(lerp(k,ft,.8),.068,.068,b),(lerp(k,ft,.87),.062,.062,b)],12)
  ball(p,'steel',add(lerp(k,ft,.11),(0,0,.05)),(.073,.088,.044),b,10,5)
 return p
def cape_part():
 p=Part('cape-flow');mesh=p.mesh('cloth')
 levels=[(.43,.28,-.31,w('cape_end')),(.60,.29,-.29,blend('cape_mid','cape_end')),(.87,.285,-.24,w('cape_mid')),(1.10,.25,-.20,blend('cape_top','cape_mid')),(1.36,.21,-.17,w('cape_top')),(1.49,.19,-.14,w('cape_top'))]
 rows=[]
 for y,half,z,weight in levels:
  rows.append([mesh.vertex((half*t,y+(1-y/1.6)*.022*m.cos(t*PI*3),z-.055*(1-t*t)+.016*m.cos(t*PI*4)),weight) for t in [i/6-1 for i in range(13)]])
 for j in range(len(rows)-1):
  for i in range(12):mesh.quad(rows[j][i],rows[j][i+1],rows[j+1][i+1],rows[j+1][i])
 return p
def spear_part():
 p=Part('spear-straight');b=w('weapon_R');x,_,z=RIG['weapon_R']['world']
 # Shaft, two collars, forged head all use ONE exact vertical axis and one bone.
 tube(p,'wood',[((x,.04,z),.018,.018,b),((x,1.89,z),.018,.018,b)],12)
 for y in (.06,1.81,1.87):
  tube(p,'bronze',[((x,y,z),.025,.025,b),((x,y+.045,z),.025,.025,b)],12)
 loft(p,'steel',[(x,1.88,z,.025,.022,b),(x,1.94,z,.045,.016,b),(x,2.04,z,.036,.012,b),(x,2.18,z,.002,.003,b)],8)
 # Small short hanging tassels under ferrule, same weapon anchor.
 for i in range(5):
  t=2*PI*i/5
  tube(p,'cloth',[((x+.028*m.cos(t),1.84,z+.028*m.sin(t)),.014,.012,b),((x+.047*m.cos(t),1.70,z+.047*m.sin(t)),.014,.009,b),((x+.057*m.cos(t),1.61,z+.057*m.sin(t)),.004,.004,b)],6)
 return p

def low_parts():
 # A distinct low-detail infantry kit. Same rig and grips, fewer rings and
 # continuous simplified armor bands instead of individual riveted plates.
 p=Part('body-underclothes-low')
 loft(p,'ivory',[(0,.83,0,.145,.10,w('pelvis')),(0,1.04,0,.17,.12,blend('pelvis','spine')),(0,1.43,0,.23,.132,w('chest')),(0,1.56,.005,.075,.07,w('chest'))],8)
 for side in ('R','L'):
  sh,el,ha=(RIG[x+'_'+side]['world'] for x in ('upper','lower','hand'))
  u,lo,h=('upper_'+side,'lower_'+side,'hand_'+side)
  tube(p,'ivory',[(sh,.091,.085,w(u)),(el,.075,.067,blend(u,lo)),(ha,.049,.045,w(lo))],6)
  ball(p,'skin',add(ha,(0,-.022,.018)),(.055,.07,.044),w(h),6,3)
  th,kn,ft=(RIG[x+'_'+side]['world'] for x in ('thigh','shin','foot'))
  a,b,c=('thigh_'+side,'shin_'+side,'foot_'+side)
  tube(p,'leather',[(th,.102,.1,w(a)),(kn,.073,.071,blend(a,b)),(ft,.055,.052,blend(b,c))],6)
  loft(p,'leather',[(ft[0],.002,.08,.077,.139,w(c)),(ft[0],.075,.08,.078,.141,w(c)),(ft[0],.126,.025,.059,.077,w(c))],6)
 yield p
 p=Part('head-youth-low');h=w('head')
 loft(p,'skin',[(0,1.55,.009,.061,.067,w('neck')),(0,1.65,.025,.081,.09,h),(0,1.76,.006,.103,.106,h),(0,1.86,-.014,.08,.08,h),(0,1.9,-.018,.02,.02,h)],8)
 for side in (-1,1):block(p,'eye',(side*.041,1.75,.103),(.029,.015,.01),h)
 yield p
 p=Part('helmet-spear-low')
 loft(p,'steelDark',[(0,1.775,-.015,.127,.119,h),(0,1.875,-.018,.116,.107,h),(0,1.96,-.021,.025,.026,h)],8)
 loft(p,'bronze',[(0,1.773,-.015,.131,.124,h),(0,1.793,-.015,.131,.124,h)],8)
 tube(p,'cloth',[((0,1.95,-.022),.027,.024,h),((0,2.025,-.10),.005,.005,h)],6)
 yield p
 p=Part('lamellar-light-low')
 loft(p,'steelDark',[(0,1.02,0,.177,.137,w('spine')),(0,1.24,0,.214,.154,blend('spine','chest')),(0,1.47,0,.238,.151,w('chest'))],8)
 for i in range(3):
  y=1.06+i*.13;rx=.18+i*.029;weight=blend('spine','chest',i*.5)
  loft(p,'steel',[(0,y,0,rx+.008,.164,weight),(0,y+.032,0,rx+.006,.163,weight)],8)
 for side,s in [('R',-1),('L',1)]:
  ball(p,'steel',(s*.247,1.465,-.003),(.105,.078,.119),w('upper_'+side),6,3)
  block(p,'steelDark',(s*.15,.86,.127),(.15,.21,.035),blend('pelvis','thigh_'+side,.5),yaw=s*.3)
 loft(p,'leather',[(0,.97,0,.185,.149,w('pelvis')),(0,1.03,0,.19,.149,w('pelvis'))],8)
 yield p
 p=Part('guards-low')
 for side in ('R','L'):
  lo,ha=(RIG[x+'_'+side]['world'] for x in ('lower','hand'))
  b=w('lower_'+side);tube(p,'steelDark',[(lerp(lo,ha,.14),.082,.076,b),(lerp(lo,ha,.88),.057,.053,b)],6)
  k,ft=(RIG[x+'_'+side]['world'] for x in ('shin','foot'));b=w('shin_'+side)
  tube(p,'steelDark',[(lerp(k,ft,.15),.079,.074,b),(lerp(k,ft,.86),.063,.062,b)],6)
 yield p
 p=Part('spear-low');b=w('weapon_R');x,_,z=RIG['weapon_R']['world']
 tube(p,'wood',[((x,.04,z),.018,.018,b),((x,1.89,z),.018,.018,b)],6)
 loft(p,'steel',[(x,1.88,z,.025,.022,b),(x,1.98,z,.043,.014,b),(x,2.18,z,.002,.003,b)],6)
 yield p

def modules():
 return [body_parts(),face_part(),hair_part(),helmet_part(),skirt_part(),armor_part('lamellar-heavy',True),armor_part('lamellar-light',False),guards_part(),cape_part(),spear_part(),*low_parts()]
# A3 engineering/art sample, not A4 final historical likeness.
LOADOUTS=[
 {'id':'zhaoyun-prototype','key':'model.general.310','height':2.06,'file':'generals/zhaoyun-prototype.glb','parts':['body-underclothes','head-youth','hair-topknot','robe-skirt','lamellar-heavy','forearm-shin-guards','cape-flow','spear-straight'],'palette':{}},
 {'id':'spear-infantry-prototype','key':'model.troop.2','height':.94,'file':'troops/spear-infantry-prototype.glb','parts':['body-underclothes-low','head-youth-low','helmet-spear-low','lamellar-light-low','guards-low','spear-low'],'palette':{'ivory':[.36,.32,.24],'cloth':[.33,.39,.24],'steel':[.38,.43,.44],'bronze':[.46,.36,.21]}}
]
CLIPS={'idle':'Idle','move':'Walk','attack':'SpearThrust','pain':'Hit','dead':'Death'}
def motion(name):
 # named node tracks, local quaternion rotation (degrees), root translation only for death.
 if name=='Idle':
  return [0,.8,1.6],{'chest':[(0,0,0),(1.8,0,1),(0,0,0)],'head':[(0,0,0),(0,5,0),(0,0,0)],'cape_mid':[(0,0,0),(-5,0,3),(0,0,0)],'cape_end':[(0,0,0),(-7,0,-2),(0,0,0)],'upper_R':[(0,0,0),(-1.5,0,0),(0,0,0)]},None
 if name=='Walk':
  return [0,.2,.4,.6,.8],{'thigh_R':[(-25,0,0),(0,0,0),(25,0,0),(0,0,0),(-25,0,0)],'thigh_L':[(25,0,0),(0,0,0),(-25,0,0),(0,0,0),(25,0,0)],'shin_R':[(0,0,0),(18,0,0),(40,0,0),(5,0,0),(0,0,0)],'shin_L':[(40,0,0),(5,0,0),(0,0,0),(18,0,0),(40,0,0)],'upper_L':[(18,0,0),(0,0,0),(-18,0,0),(0,0,0),(18,0,0)],'chest':[(3,-3,0),(3,0,0),(3,3,0),(3,0,0),(3,-3,0)],'cape_mid':[(-8,0,2),(-12,0,0),(-8,0,-2),(-12,0,0),(-8,0,2)]},None
 if name=='SpearThrust':
  # Forward thrust; the weapon is rigidly weighted to the hand's child.
  return [0,.20,.37,.65,.85],{'chest':[(0,0,0),(0,-12,0),(-8,13,0),(-3,4,0),(0,0,0)],'upper_R':[(0,0,0),(19,-12,0),(-57,13,0),(-23,4,0),(0,0,0)],'lower_R':[(0,0,0),(-20,0,0),(-4,0,0),(-12,0,0),(0,0,0)],'hand_R':[(0,0,0),(20,0,0),(141,0,0),(75,0,0),(0,0,0)],'upper_L':[(0,0,0),(-12,0,-8),(13,0,-8),(7,0,0),(0,0,0)],'cape_mid':[(0,0,0),(-7,0,-4),(-13,0,6),(-5,0,2),(0,0,0)]},None
 if name=='Hit':
  return [0,.11,.35],{'chest':[(0,0,0),(13,-6,5),(0,0,0)],'head':[(0,0,0),(10,0,-5),(0,0,0)],'upper_R':[(0,0,0),(8,0,5),(0,0,0)]},None
 if name=='Death':
  return [0,.22,.65,1.1],{'root':[(0,0,0),(8,0,12),(55,0,30),(87,0,20)],'thigh_R':[(0,0,0),(-25,0,0),(-13,0,0),(0,0,0)],'thigh_L':[(0,0,0),(-15,0,0),(-6,0,0),(0,0,0)],'shin_R':[(0,0,0),(45,0,0),(23,0,0),(0,0,0)],'shin_L':[(0,0,0),(30,0,0),(10,0,0),(0,0,0)],'upper_R':[(0,0,0),(12,0,10),(16,0,22),(20,0,24)],'hand_R':[(0,0,0),(12,0,0),(18,0,0),(12,0,0)]},[(0,0,0),(0,-.07,0),(0,.10,0),(0,.20,0)]
 raise ValueError(name)
class GLB:
 def __init__(self):
  self.data=bytearray();self.views=[];self.accessors=[]
 def accessor(self,values,typ,component=5126,target=None,bounds=False):
  n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[typ];values=[(x,) if isinstance(x,(int,float)) else tuple(x) for x in values]
  assert values and all(len(x)==n for x in values)
  while len(self.data)%4:self.data.append(0)
  off=len(self.data);flat=[x for row in values for x in row]
  fmt={5126:'f',5123:'H',5125:'I'}[component]
  raw=struct.pack('<'+str(len(flat))+fmt,*flat);self.data.extend(raw)
  v={'buffer':0,'byteOffset':off,'byteLength':len(raw)}
  if target:v['target']=target
  i=len(self.views);self.views.append(v)
  a={'bufferView':i,'componentType':component,'count':len(values),'type':typ}
  if bounds:a['min']=[min(r[i] for r in values) for i in range(n)];a['max']=[max(r[i] for r in values) for i in range(n)]
  index=len(self.accessors);self.accessors.append(a);return index
 def write(self,path,doc):
  while len(self.data)%4:self.data.append(0)
  doc.update({'asset':{'version':'2.0','generator':'Sango2 A3 modular original mesh compiler v1'},'buffers':[{'byteLength':len(self.data)}],'bufferViews':self.views,'accessors':self.accessors})
  j=json.dumps(doc,separators=(',',':'),ensure_ascii=True).encode();j+=b' '*((-len(j))%4)
  total=12+8+len(j)+8+len(self.data);path.parent.mkdir(parents=True,exist_ok=True)
  path.write_bytes(struct.pack('<III',0x46546c67,2,total)+struct.pack('<II',len(j),0x4e4f534a)+j+struct.pack('<II',len(self.data),0x004e4942)+self.data)
def assemble(loadout,library,path,clips=None,motion_fn=None):
 clips=CLIPS if clips is None else clips
 motion_fn=motion if motion_fn is None else motion_fn
 glb=GLB();merged={};part_stats=[]
 # Read independently serialized modules from disk, not regenerated assembly geometry.
 for name in loadout['parts']:
  data=json.loads((library/(name+'.json')).read_text())
  assert data['rig']=='human-v1' and data['id']==name
  n,t=0,0
  for raw in data['meshes']:
   mesh=Mesh.read(raw);n+=len(mesh.positions);t+=len(mesh.triangles)
   if mesh.material not in merged:merged[mesh.material]=Mesh(mesh.material)
   merged[mesh.material].join(mesh)
  part_stats.append({'id':name,'vertices':n,'triangles':t})
 materials=[];primitives=[];used_bones=set()
 for name,mesh in merged.items():
  material=MATERIALS[name];rgb=loadout['palette'].get(name,material['rgb'])
  materials.append({'name':name,'doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[*rgb,1],'metallicFactor':material['metal'],'roughnessFactor':material['rough']}})
  pos=[export_vec(v) for v in mesh.positions];norm=[export_vec(v) for v in mesh.normals()];joints=[];weights=[]
  for ww in mesh.weights:
   items=list(ww.items());assert 1<=len(items)<=4 and abs(sum(ww.values())-1)<1e-6
   used_bones.update(b for b,x in items if x>0)
   joints.append(tuple([INDEX[b] for b,x in items]+[0]*(4-len(items))))
   weights.append(tuple([x for b,x in items]+[0.]*(4-len(items))))
  attrs={'POSITION':glb.accessor(pos,'VEC3',target=34962,bounds=True),'NORMAL':glb.accessor(norm,'VEC3',target=34962),'JOINTS_0':glb.accessor(joints,'VEC4',5123,34962),'WEIGHTS_0':glb.accessor(weights,'VEC4',target=34962)}
  indices=[i for tri in mesh.triangles for i in tri];assert len(mesh.positions)<65536
  primitives.append({'attributes':attrs,'indices':glb.accessor(indices,'SCALAR',5123,34963),'material':len(materials)-1,'mode':4})
 nodes=[]
 for name,parent,world in BONES:
  loc=sub(world,RIG[parent]['world']) if parent else world
  node={'name':name,'translation':export_vec(loc)}
  children=[INDEX[n] for n,p,_ in BONES if p==name]
  if children:node['children']=children
  nodes.append(node)
 inverse=[]
 for _,_,v in BONES:
  x,y,z=export_vec(v)
  inverse.append((1,0,0,0,0,1,0,0,0,0,1,0,-x,-y,-z,1))
 skin={'name':'human-v1','skeleton':0,'joints':list(range(len(BONES))),'inverseBindMatrices':glb.accessor(inverse,'MAT4')}
 nodes.append({'name':loadout['id']+'-skinned','mesh':0,'skin':0})
 animations=[]
 for clip in clips.values():
  times,tracks,translation=motion_fn(clip);time=glb.accessor(times,'SCALAR',bounds=True);samplers=[];channels=[]
  for bone,angles in tracks.items():
   q=[rotation(*a) for a in angles];assert len(q)==len(times)
   samplers.append({'input':time,'output':glb.accessor(q,'VEC4'),'interpolation':'LINEAR'})
   channels.append({'sampler':len(samplers)-1,'target':{'node':INDEX[bone],'path':'rotation'}})
  if translation:
   samplers.append({'input':time,'output':glb.accessor([export_vec(v) for v in translation],'VEC3'),'interpolation':'LINEAR'})
   channels.append({'sampler':len(samplers)-1,'target':{'node':INDEX['root'],'path':'translation'}})
  animations.append({'name':clip,'samplers':samplers,'channels':channels})
 doc={'scene':0,'scenes':[{'nodes':[0,len(BONES)]}],'nodes':nodes,'meshes':[{'name':loadout['id'],'primitives':primitives}],'skins':[skin],'animations':animations,'materials':materials}
 glb.write(path,doc)
 verts=sum(x['vertices'] for x in part_stats);tris=sum(x['triangles'] for x in part_stats)
 assert verts<12000 and tris<18000 and len(BONES)<48 and len(primitives)<=16
 return {'id':loadout['id'],'key':loadout['key'],'file':str(path.name),'vertices':verts,'triangles':tris,'joints':len(BONES),'weightedJoints':len(used_bones),'materials':len(materials),'clips':list(clips.values()),'parts':part_stats,'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}
def write_json(path,obj):
 path.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
# Assembly recipes may replace compatible parts without regenerating geometry.
MODULE_SLOTS={
 'body-underclothes':'body','body-underclothes-low':'body',
 'head-youth':'head','head-youth-low':'head',
 'hair-topknot':'headgear','helmet-spear':'headgear','helmet-spear-low':'headgear',
 'robe-skirt':'skirt',
 'lamellar-heavy':'armor','lamellar-light':'armor','lamellar-light-low':'armor',
 'forearm-shin-guards':'guards','guards-low':'guards',
 'cape-flow':'cape','spear-straight':'weapon','spear-low':'weapon'
}
def check_loadouts(loadouts):
 import re
 if not isinstance(loadouts,list) or not 1<=len(loadouts)<=64:raise ValueError('expected 1-64 assembly recipes')
 keys=set();files=set()
 for lo in loadouts:
  if not isinstance(lo,dict) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}',lo.get('id','')):raise ValueError('invalid recipe id')
  key=lo.get('key','');file=lo.get('file','')
  if not re.fullmatch(r'model\.(?:general\.[a-zA-Z0-9_-]{1,64}|troop\.(?:1|2|4|8|16|32|64|128|256|512|1024|2048|4096))',key) or key in keys:raise ValueError('invalid or duplicate model key')
  if not re.fullmatch(r'(?:[a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-]+\.glb',file) or file in files:raise ValueError('invalid or duplicate model path')
  keys.add(key);files.add(file)
  parts=lo.get('parts');palette=lo.get('palette',{})
  if not isinstance(parts,list) or not parts or any(p not in MODULE_SLOTS for p in parts):raise ValueError('unknown module')
  slots=[MODULE_SLOTS[p] for p in parts]
  if len(set(slots))!=len(slots) or not {'body','head','headgear','armor','weapon'}.issubset(slots):raise ValueError('incompatible or missing required slots')
  if not isinstance(palette,dict) or any(k not in MATERIALS or not isinstance(v,list) or len(v)!=3 or any(not isinstance(c,(int,float)) or not 0<=c<=1 for c in v) for k,v in palette.items()):raise ValueError('invalid palette')
  height=lo.get('height')
  if not isinstance(height,(int,float)) or not .2<=height<=(1.5 if key.startswith('model.troop.') else 3):raise ValueError('invalid height')
  lo.setdefault('palette',{})
 return loadouts
def main():
 import shutil
 parser=argparse.ArgumentParser();parser.add_argument('output',type=Path,help='new private output directory (must not exist)')
 parser.add_argument('--library',type=Path,help='reuse previously generated rig.json and parts/; no geometry regeneration')
 parser.add_argument('--loadouts',type=Path,help='JSON array of compatible assembly recipes')
 args=parser.parse_args()
 rig={'format':'sango2-human-rig','version':1,'basis':'Y up, Z forward; export +X forward','bones':[{'name':n,'parent':p,'world':list(v)} for n,p,v in BONES]}
 if args.library:
  if json.loads((args.library/'rig.json').read_text())!=rig:raise ValueError('library rig mismatch')
  if json.loads((args.library/'materials.json').read_text())!=MATERIALS:raise ValueError('library materials mismatch')
 recipes=check_loadouts(json.loads(args.loadouts.read_text()) if args.loadouts else json.loads((args.library/'loadouts.json').read_text()) if args.library else LOADOUTS)
 out=args.output;out.mkdir(parents=True,exist_ok=False);lib=out/'parts';lib.mkdir();pack=out/'model-pack';pack.mkdir()
 write_json(out/'rig.json',rig);write_json(out/'loadouts.json',recipes);write_json(out/'materials.json',MATERIALS)
 if args.library:
  for name in MODULE_SLOTS:shutil.copy2(args.library/'parts'/(name+'.json'),lib/(name+'.json'))
 else:
  for part in modules():write_json(lib/(part.name+'.json'),part.data())
 report=[assemble(lo,lib,pack/lo['file']) for lo in recipes]
 for lo,row in zip(recipes,report):
  if lo['key'].startswith('model.troop.') and (row['vertices']>12000 or row['triangles']>18000):raise ValueError('troop model budget exceeded')
 entries=[{'key':lo['key'],'file':lo['file'],'height':lo['height'],'yaw':180,'clips':CLIPS} for lo in recipes]
 write_json(pack/'sango2-model-pack.json',{'format':'sango2-model-pack','version':1,'name':'A3.1 modular human / spear prototype','assets':entries})
 write_json(out/'report.json',{'format':'sango2-a3-sample','version':1,'quality':'low-poly prototype, not final A4 art','modules':len(list(lib.glob('*.json'))),'models':report})
 with zipfile.ZipFile(out/'a3-modular-model-pack.zip','w',zipfile.ZIP_DEFLATED) as z:
  for f in sorted(pack.rglob('*')):
   if f.is_file():z.write(f,f.relative_to(pack))
 print(json.dumps({'modules':len(list(lib.glob('*.json'))),'models':[{k:v for k,v in r.items() if k!='parts'} for r in report],'output':str(out)},ensure_ascii=False))
if __name__=='__main__':main()

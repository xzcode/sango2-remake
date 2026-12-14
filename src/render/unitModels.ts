import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type {Scene} from '@babylonjs/core/scene';
import type {RenderEntity} from './contracts.ts';
import {troopArt,officerArt,type Pose,type WeaponArt} from './visualProfiles.ts';
import {entityColor} from './art.ts';

/** New low-poly unit poses, merged into one colored geometry per shared pose.
 * There is no runtime skeleton or source-media dependency. */
export function makeUnitPose(scene:Scene,e:RenderEntity,p:Pose):Mesh{
 const t=troopArt(e.forceMask),general=e.kind==='general',officer=e.officer??officerArt(e.id,70,50);
 const body=general?1.62:t.body,team=entityColor(e),accent=general?officer.accent:t.accent;
 const steel='#b9c9c5',wood='#917348',dark='#303d35',skin=general?officer.skin:'#cba786',hair=general?officer.hair:'#303a32';
 const parts:Mesh[]=[];
 const finish=(m:Mesh,x:number,y:number,z:number,color:string,rz=0,ry=0)=>{
  m.position.set(x*body,y*body,z*body);m.scaling.setAll(body);m.rotation.z=rz;m.rotation.y=ry;
  const c=Color3.FromHexString(color),a:number[]=[];for(let i=0;i<m.getTotalVertices();i++)a.push(c.r,c.g,c.b,1);
  m.setVerticesData(VertexBuffer.ColorKind,a,false);m.computeWorldMatrix(true);parts.push(m);return m;
 };
 const box=(w:number,h:number,d:number,x:number,y:number,z:number,c:string,rz=0,ry=0)=>finish(MeshBuilder.CreateBox('pose-part',{width:w,height:h,depth:d},scene),x,y,z,c,rz,ry);
 const ball=(d:number,x:number,y:number,z:number,c:string)=>finish(MeshBuilder.CreateSphere('pose-ball',{diameter:d,segments:6},scene),x,y,z,c);
 const cylinder=(d1:number,d2:number,h:number,x:number,y:number,z:number,c:string,rz=0,segments=6,ry=0)=>finish(MeshBuilder.CreateCylinder('pose-cylinder',{diameterTop:d1,diameterBottom:d2,height:h,tessellation:segments},scene),x,y,z,c,rz,ry);
 const armor=general?(officer.archetype==='strategist'?'cloth':'heavy'):t.armor,head=general?officer.head:t.head;
 const stride=p.stride*.10;
 // Facing +X; independently moving feet, shoulders and carried weapon.
 box(.135,.24,.135,stride,.12,-.083,dark,p.stride*.15);box(.135,.24,.135,-stride,.12,.083,dark,-p.stride*.15);
 box(.19,.075,.15,.035+stride,.035,-.083,'#242b25');box(.19,.075,.15,.035-stride,.035,.083,'#242b25');
 const lean=p.lean*.14,top=.36+p.lift;
 box(.22,.30,.28,lean,top,0,team,-p.lean*.35);
 if(armor==='heavy'||armor==='lamellar'){
  for(let i=0;i<3;i++)box(.035,.047,.275,.126+lean,top-.105+i*.07,0,i%2?steel:accent);
  for(const z of [-.181,.181])box(.225,.09,.12,lean,top+.11,z,accent);
  if(armor==='heavy')box(.075,.145,.29,.117+lean,top+.02,0,steel);
 }else if(armor==='woven')for(let i=0;i<4;i++)box(.04,.035,.28,.12+lean,top-.1+i*.065,0,accent);
 else box(.035,.24,.055,.125+lean,top,0,accent,-.28);
 box(.26,.065,.29,0,top-.12,0,'#574935');
 box(.035,.075,.09,.145,top-.12,0,accent);
 const swing=p.swing*.17;
 box(.105,.23,.105,.055+lean+swing,top,.19,dark,-p.swing);
 box(.105,.23,.105,.055+lean-swing*.55,top,-.19,dark,p.swing*.45);
 ball(.1,.11+lean+swing,top-.065,.2,skin);
 ball(.185,lean,.58+p.lift,0,skin);
 box(.17,.035,.18,lean,.666+p.lift,0,hair);
 if(head==='helmet'||head==='crest'){
  cylinder(.08,.21,.12,lean,.68+p.lift,0,dark,0,8);box(.23,.028,.22,lean+.035,.635+p.lift,0,accent);
  if(head==='crest')box(.065,.14,.035,lean,.785+p.lift,0,accent);
 }else if(head==='cap'){box(.21,.105,.205,lean,.685+p.lift,0,dark);box(.235,.028,.222,lean+.03,.632+p.lift,0,accent)}
 else if(head==='knot'){ball(.11,lean-.04,.747+p.lift,0,hair);box(.19,.032,.20,lean,.64+p.lift,0,accent)}
 else box(.2,.036,.20,lean,.627+p.lift,0,accent);
 if(general&&officer.beard)box(.06,officer.beard===3?.17:.085,.115,.103+lean,.52+p.lift,0,hair);
 const w:WeaponArt=general?(officer.archetype==='strategist'?'staff':officer.archetype==='warrior'?'glaive':'sabre'):t.weapon;
 // The grip is the pivot. Rotating a complete shaft and blade keeps equipment straight.
 const gx=.10+lean+swing,gy=top-.045,gz=.22,a=p.swing;
 const offset=(x:number,y:number)=>[gx+x*Math.cos(a)-y*Math.sin(a),gy+x*Math.sin(a)+y*Math.cos(a)] as const;
 const wb=(W:number,H:number,D:number,x:number,y:number,z:number,c:string,extra=0)=>{const [xx,yy]=offset(x,y);box(W,H,D,xx,yy,gz+z,c,a+extra)};
 const wc=(d1:number,d2:number,h:number,x:number,y:number,z:number,c:string,extra=0,segments=6)=>{const [xx,yy]=offset(x,y);cylinder(d1,d2,h,xx,yy,gz+z,c,a+extra,segments)};
 const shaft=(height=.68)=>wb(.036,height,.036,0,.09,0,wood);
 if(w==='sabre'||w==='swords'){
  wb(.055,.16,.052,0,-.07,0,accent);wb(.135,.035,.075,0,.045,0,accent);wb(.085,.40,.034,.018,.26,0,steel,-.10);
  if(w==='swords'){box(.065,.39,.035,.10-swing,top+.10,-.22,steel,.37-p.swing*.4)}
 }else if(w==='spear'||w==='glaive'||w==='staff'||w==='rattan'){
  shaft(w==='glaive'?.87:.75);
  if(w==='glaive'){wb(.16,.23,.045,.068,.49,0,steel,-.16);wc(0,.13,.15,.045,.65,0,steel,-.12,4)}
  else if(w==='spear'||w==='rattan')wc(0,.105,.16,0,.48,0,steel,0,4);
  else wc(.055,.055,.09,0,.46,0,accent);
 }else if(w==='bow'||w==='crossbow'){
  if(w==='bow'){
   for(let i=0;i<5;i++){const y=-.18+i*.09;wb(.045,.12,.045,.09+Math.sin(i*Math.PI/4)*.105,y,0,accent,-.55+i*.275)}
   wb(.018,.41,.018,.055,0,0,steel);wb(.34,.025,.022,.11,0,0,wood);
  }else{wb(.42,.05,.065,.09,0,0,wood);wb(.05,.26,.04,.21,0,0,accent);wb(.21,.02,.025,.22,.025,0,steel)}
 }else if(w==='hammer'||w==='axe'){
  shaft(.68);wb(w==='hammer'?.24:.19,w==='hammer'?.13:.25,.12,.065,.41,0,steel);
 }else if(w==='chain'){
  wb(.045,.29,.045,0,.035,0,wood);
  for(let i=0;i<4;i++)wc(.042,.042,.06,.034*i,.20+i*.056,0,steel,0,5);
  const [x,y]=offset(.135,.42);ball(.155,x,y,gz,steel);
 }else if(w==='knife'){wb(.055,.18,.035,.10,.12,0,steel,-.47);wb(.05,.15,.04,.16,.22,0,steel,-.47)}
 else if(w==='fist'){wb(.125,.105,.13,.06,.0,0,accent);box(.115,.11,.13,.13,top-.02,-.19,accent)}
 if(w==='rattan'||e.troopClass===2&&!['bow','crossbow','swords','fist'].includes(w)){
  cylinder(.28,.28,.055,.055,top,-.25,w==='rattan'?accent:steel,Math.PI/2,10,Math.PI/2);
  box(.045,.225,.045,.076,top,-.278,w==='rattan'?'#b49760':accent);
 }
 const mesh=Mesh.MergeMeshes(parts,true,true,undefined,false,false);if(!mesh)throw Error('unit-pose merge failed');
 mesh.name='unit-pose-template';
 // Geometry has local ground origin; fall is rendered as a rotation of the complete unit.
 if(p.fall){mesh.rotation.z=-Math.PI*.45;mesh.position.y=.13}
 mesh.isPickable=false;mesh.setEnabled(false);return mesh;
}

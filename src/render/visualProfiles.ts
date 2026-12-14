import type {RenderEntity,RenderEffect} from './contracts.ts';
export type WeaponArt='sabre'|'spear'|'glaive'|'bow'|'chain'|'knife'|'fist'|'axe'|'hammer'|'rattan'|'staff'|'crossbow'|'swords';
export type TroopArt=Readonly<{mask:number;alias:string;label:string;weapon:WeaponArt;armor:'cloth'|'lamellar'|'heavy'|'woven';head:'cap'|'helmet'|'crest'|'band'|'wrap'|'knot';accent:string;body:number}>;
const troop=(i:number,alias:string,label:string,weapon:WeaponArt,armor:TroopArt['armor'],head:TroopArt['head'],accent:string,body=1):TroopArt=>Object.freeze({mask:1<<i,alias,label,weapon,armor,head,accent,body});
// One-to-one mapping of the 13 recovered source masks. Equipment silhouettes
// and display names are original remake art choices, not recovered native sprites.
export const TROOP_ART=Object.freeze([
 troop(0,'刀','刀兵','sabre','lamellar','helmet','#c5a477'),
 troop(1,'槍','枪兵','spear','lamellar','crest','#b4bc9b'),
 troop(2,'關','关刀兵','glaive','heavy','crest','#d5af68',1.08),
 troop(3,'弓','弓兵','bow','cloth','cap','#bd9866',.91),
 troop(4,'鍊','链锤兵','chain','heavy','helmet','#a5b9b6',1.08),
 troop(5,'飛','飞刀兵','knife','cloth','wrap','#b79991',.86),
 troop(6,'武','武斗兵','fist','cloth','band','#c2a181',1.03),
 troop(7,'蠻','蛮兵','axe','cloth','knot','#9f8060',1.13),
 troop(8,'鐵','铁锤兵','hammer','heavy','helmet','#b0b5b9',1.17),
 troop(9,'籐','藤甲兵','rattan','woven','cap','#cead6a',1.04),
 troop(10,'賊','贼兵','staff','cloth','wrap','#d1ae64',.98),
 troop(11,'弩','弩兵','crossbow','lamellar','cap','#af9c76',.94),
 troop(12,'女','女兵','swords','lamellar','knot','#cb9fa8',.87),
]);
export const troopArt=(mask?:number)=>TROOP_ART.find(p=>p.mask===mask)??TROOP_ART[0];
export type OfficerArt=Readonly<{key:string;archetype:'commander'|'warrior'|'strategist';variant:number;accent:string;skin:string;hair:string;head:TroopArt['head'];beard:number}>;
export function artHash(key:string){let h=2166136261;for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
export function officerArt(key:string,str:number,int:number):OfficerArt{
 const h=artHash(key),variant=h%8,archetype=int>=str+15?'strategist':str>=int+12?'warrior':'commander';
 const accent=['#b59a61','#a66e52','#6f958d','#7585a5','#9c7c91','#a1a36a','#8f9ea0','#b39678'][variant];
 return {key,archetype,variant,accent,skin:['#c59872','#d8af87','#bd906f','#e0b996'][((h>>>5)%4)],hair:['#222a29','#3b302b','#49423a'][((h>>>9)%3)],head:archetype==='strategist'?'cap':variant%3===0?'helmet':'crest',beard:archetype==='warrior'?1+((h>>>12)%3):(h>>>12)%4};
}
export type UnitAction=NonNullable<RenderEntity['action']>;
export type Pose=Readonly<{action:UnitAction;frame:number;facing:1|-1;stride:number;lift:number;lean:number;swing:number;fall:number}>;
export const POSE_FRAMES:Readonly<Record<UnitAction,number>>=Object.freeze({idle:2,move:4,attack:3,pain:2,dead:1});
export function poseFor(action:UnitAction,frame:number,facing:1|-1):Pose{
 const f=((Math.floor(frame)%POSE_FRAMES[action])+POSE_FRAMES[action])%POSE_FRAMES[action];
 return {action,frame:f,facing,stride:action==='move'?[1,0,-1,0][f]:0,lift:action==='move'?[0,.025,0,.025][f]:action==='idle'?f*.012:0,lean:action==='attack'?[.08,.2,.04][f]:action==='pain'?-.1:0,swing:action==='attack'?[-.9,.62,.1][f]:0,fall:action==='dead'?1:0};
}
export function animationFrame(action:UnitAction,elapsedMs:number,phase=0){
 const cadence=action==='idle'?480:action==='move'?105:action==='attack'?100:action==='pain'?150:1;
 const f=Math.max(0,Math.floor((elapsedMs+(action==='idle'||action==='move'?phase:0))/cadence));
 return action==='attack'||action==='pain'?Math.min(POSE_FRAMES[action]-1,f):f%POSE_FRAMES[action];
}
export type SkillMotif='aura'|'blade'|'spring'|'arrow'|'summon'|'wheel'|'shock'|'fire'|'lightning'|'dragon'|'trap'|'tornado'|'quake'|'stone'|'ice'|'charge'|'orbit'|'wall'|'clone'|'combo'|'seal';
export type SkillArt=Readonly<{family:number;motif:SkillMotif;primary:string;secondary:string;count:number;scale:number;ground:boolean;spin:boolean}>;
const fx=(family:number,motif:SkillMotif,primary:string,secondary:string,count:number,scale:number,ground=false,spin=false):SkillArt=>Object.freeze({family,motif,primary,secondary,count,scale,ground,spin});
export const SKILL_ART=Object.freeze([
 fx(1,'aura','#75d6ac','#f3ffe0',6,2.1,true),fx(2,'blade','#e8d2a2','#fff8da',1,1.55),fx(3,'spring','#56bdd9','#e3f9ff',5,2.3,true),
 fx(4,'arrow','#eea950','#fff0b1',4,1.8),fx(5,'summon','#cbb76a','#f8efd0',5,2.25,true),fx(6,'wheel','#c59b69','#f6d49a',6,1.9,false,true),
 fx(7,'shock','#e0c899','#fef4cc',3,2.6,true),fx(8,'fire','#e2693c','#ffe19c',5,2.4),fx(9,'lightning','#9bcfff','#f9ffff',3,2.35),
 fx(10,'dragon','#f08e3b','#fff1bd',6,2.6),fx(11,'fire','#df4938','#ffb45e',4,2.75,true),fx(12,'trap','#a17a4f','#d9bf88',3,1.25,true),
 fx(13,'blade','#c2d5df','#ffffff',3,1.85),fx(14,'dragon','#e2bd64','#fff4c1',7,2.8),fx(15,'quake','#b89a70','#efcd91',6,3.2,true),
 fx(16,'lightning','#a5b8ff','#fffbe6',1,2.7),fx(17,'lightning','#758dff','#f8fcff',6,3.1),fx(18,'combo','#e39a70','#def6ff',6,3.4,true),
 fx(19,'arrow','#c8e0e4','#fff7cf',5,1.5),fx(20,'stone','#be9b71','#e7d2a7',5,2.3),fx(21,'stone','#9c9b86','#d3c3a0',4,2.6),
 fx(22,'blade','#cddfea','#ffffff',6,2.7,false,true),fx(23,'blade','#e4d3aa','#fff8db',2,2.2),fx(24,'tornado','#9bd4d2','#f1ffe7',5,2.5,false,true),
 fx(25,'orbit','#f18b4d','#ffe3a5',8,2.8,true,true),fx(26,'orbit','#e35d3f','#ffdb8d',6,2.6,true,true),fx(27,'aura','#dbd3bb','#fff7e2',2,3,true,true),
 fx(28,'ice','#77d9e9','#f6ffff',6,2.6,true),fx(29,'stone','#c4a27e','#f3d4a3',7,2.3,true),fx(30,'ice','#66bde7','#ebfeff',5,2.7),
 fx(31,'charge','#b99862','#f0c687',3,2.2),fx(32,'blade','#b4d6eb','#fffce8',5,2.6),fx(33,'wheel','#9f9480','#e5d8b8',3,2.4,false,true),
 fx(34,'dragon','#f4b85b','#fff8d4',5,2.45),fx(35,'charge','#d46b43','#ffe39f',5,2.65),fx(36,'seal','#8ebf9e','#e8f7cf',5,3,true,true),
 fx(37,'seal','#b5a7e0','#e9e7ff',8,3.2,true,true),fx(38,'blade','#e0a6b2','#fff6e8',4,2.9),fx(39,'orbit','#c0cce7','#ffffff',6,2.9,true,true),
 fx(40,'clone','#aacde7','#ffffff',3,2.8),fx(41,'wall','#e76838','#fff0b2',8,3.3),fx(42,'fire','#e98b50','#ffe9ac',7,3.1),
 fx(43,'clone','#d6b8e6','#fff3e6',5,3.1),fx(44,'combo','#e2aa63','#ebeeff',8,3.8,true,true)
]);
export function skillArt(e:RenderEffect):SkillArt{
 if(e.kind==='cast')return fx(0,'seal','#d3b47b','#fff6ce',6,1.65,true,true);
 if(e.kind==='freeze')return fx(28,'ice','#77d9e9','#f6ffff',6,2.6,true);
 const found=SKILL_ART.find(x=>x.family===e.family);if(found)return found;
 const fallback:Record<RenderEffect['kind'],number>={cast:1,heal:1,summon:5,projectile:2,freeze:28,area:3,sweep:10,trap:12,strike:14,volley:4,burst:8,combo:18,orbit:25,charge:31,hazard:41,duel:40};
 return SKILL_ART[fallback[e.kind]-1];
}
export function unitVisualKey(e:RenderEntity){
 return [e.kind,e.side,e.troopClass??0,e.forceMask??1,e.kind==='general'?e.officer?.key??e.id:''].join(':');
}

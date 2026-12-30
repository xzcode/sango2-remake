import type {RenderEntity} from './contracts.ts';
import type {TroopRigIdentity,OfficerWeaponStyle} from './officerRigCore.ts';
/** Explicit palette and troop class match. Never replace unrelated units. */
export function troopRigIdentity(e:RenderEntity):TroopRigIdentity|null{
 if(e.kind!=='soldier'||e.visible===false)return null;
 if((e.side===0||e.side===1)&&e.forceMask===1&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'sabre-2':'sabre-1';
 if((e.side===0||e.side===1)&&e.forceMask===2&&e.troopClass===2)return 'spear-2';
 if((e.side===0||e.side===1)&&e.forceMask===4&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'glaive-2':'glaive-1';
 if((e.side===0||e.side===1)&&e.forceMask===8&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'bow-2':'bow-1';
 if((e.side===0||e.side===1)&&e.forceMask===16&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'chain-2':'chain-1';
 if((e.side===0||e.side===1)&&e.forceMask===32&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'knife-2':'knife-1';
 if((e.side===0||e.side===1)&&e.forceMask===64&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'fist-2':'fist-1';
 if((e.side===0||e.side===1)&&e.forceMask===128&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'axe-2':'axe-1';
 if((e.side===0||e.side===1)&&e.forceMask===256&&(e.troopClass===1||e.troopClass===2))return e.troopClass===2?'hammer-2':'hammer-1';
 return null;
}
export function troopRigStyle(id:TroopRigIdentity):OfficerWeaponStyle{return id.startsWith('hammer')?'hammer-infantry':id.startsWith('axe')?'axe-infantry':id.startsWith('fist')?'fist':id.startsWith('knife')?'knife':id.startsWith('chain')?'chain':id.startsWith('bow')?'bow':id.startsWith('glaive')?'glaive-infantry':id==='spear-2'?'spear-shield':id==='sabre-2'?'sabre-shield':'sabre';}
export const troopRigWorldHeight=(id:TroopRigIdentity)=>id.startsWith('hammer')?(id.endsWith('-2')?1.09:1.055):id.startsWith('axe')?(id.endsWith('-2')?1.08:1.045):id.startsWith('fist')?(id.endsWith('-2')?1.025:1.0):id.startsWith('knife')?(id.endsWith('-2')?.99:.965):id.startsWith('chain')?(id.endsWith('-2')?1.055:1.02):id.startsWith('bow')?(id.endsWith('-2')?.99:.96):id.startsWith('glaive')?(id.endsWith('-2')?1.07:1.035):id.endsWith('-2')?1.015:.977;

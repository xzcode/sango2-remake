import type {CombatVisualCue} from './contracts.ts';
export const FEEDBACK_LIMIT=40;
export const FEEDBACK_RESERVE=8;
/** Actual skill hits and general impacts take precedence over mass infantry
 * feedback. This is a visual budget only, never a combat decision. */
export function feedbackPriority(c:CombatVisualCue){
 return c.kind==='skill-hit'?4:c.kind==='hit'&&c.target.kind==='general'?3:c.kind==='hit'?2:c.kind==='attack'?1:0;
}
export type FeedbackSlot={active:boolean;priority:number;presented:boolean;born:number};
export function feedbackSlot(slots:readonly FeedbackSlot[],priority:number){
 const active=slots.filter(s=>s.active),ordinary=active.filter(s=>s.priority<3).length;
 if(priority<3&&ordinary>=FEEDBACK_LIMIT-FEEDBACK_RESERVE){
  // Replace a presented lower-priority effect, not an equally important hit.
  return replacement(slots,priority);
 }
 const free=slots.findIndex(s=>!s.active);
 if(free>=0)return free;
 if(slots.length<FEEDBACK_LIMIT)return slots.length;
 return replacement(slots,priority);
}
function replacement(slots:readonly FeedbackSlot[],priority:number){
 let index=-1;
 for(let i=0;i<slots.length;i++){
  const s=slots[i];if(!s.active||s.priority>=priority||(!s.presented&&priority<3))continue;
  if(index<0||s.priority<slots[index].priority||s.priority===slots[index].priority&&s.born<slots[index].born)index=i;
 }
 return index;
}

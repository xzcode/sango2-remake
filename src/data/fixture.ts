import type {SourceCatalog} from '../domain/world.ts';
export const fixture:SourceCatalog=Object.freeze({
  scenarioId:'engineering-fixture-v1',fingerprint:'synthetic-fixture-v1',label:'工程演示 · 非原版剧本',
  kings:Object.freeze([Object.freeze({sourceId:'fixture:king:1',name:'甲势力',type:1}),Object.freeze({sourceId:'fixture:king:2',name:'乙势力',type:2})]),
  cities:Object.freeze([Object.freeze({sourceId:'fixture:city:1',name:'甲城',kingSourceId:'fixture:king:1',x:170,y:215}),Object.freeze({sourceId:'fixture:city:2',name:'乙城',kingSourceId:'fixture:king:2',x:510,y:315})]),
  generals:Object.freeze([Object.freeze({sourceId:'fixture:general:1',name:'演示武将甲',hp:100,flags:1,kingSourceId:'fixture:king:1',citySourceId:'fixture:city:1'}),Object.freeze({sourceId:'fixture:general:2',name:'演示武将乙',hp:90,flags:1,kingSourceId:'fixture:king:2',citySourceId:'fixture:city:2'})]),
  paths:Object.freeze([Object.freeze({sourceId:'fixture:path:1',from:'fixture:city:1',to:'fixture:city:2'})]),
});

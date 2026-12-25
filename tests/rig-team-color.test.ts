import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeRigSide,rigSide,teamClothFile,recolorTeamCloth} from '../src/render/rigTeamColor.ts';
test('faction cloth variants preserve alpha, neutral metal and original unselected art regions',()=>{
 assert.equal(nativeRigSide(1),1);assert.equal(nativeRigSide(2),0);assert.equal(rigSide({side:1}),1);
 for(const f of ['parts/clothBack.png','parts/near-skirt.png','parts/shield.png'])assert.ok(teamClothFile(f));
 for(const f of ['parts/head.png','parts/near-hand.png','parts/weapon.png','parts/spear_rigid.png','parts/near-shin.png'])assert.equal(teamClothFile(f),false);
 const source=new Uint8ClampedArray([80,95,112,255,144,144,144,255,90,60,45,0,18,18,18,255]);
 const red=source.slice(),blue=source.slice();assert.equal(recolorTeamCloth(red,1),1);assert.equal(recolorTeamCloth(blue,0),1);
 assert.ok(red[0]>red[2]);assert.ok(blue[2]>blue[0]);assert.deepEqual([...red.slice(4)],[...source.slice(4)]);assert.deepEqual([...blue.slice(4)],[...source.slice(4)]);assert.equal(red[3],255);
});

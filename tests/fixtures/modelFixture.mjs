// Original tiny GLB fixtures. No historical or third-party media.
export function fixtureGLB(skinned=true,mutate=(json)=>{}){
 const chunks=[],views=[],accessors=[];let offset=0;
 function view(data,target){
  const raw=Buffer.from(data.buffer,data.byteOffset,data.byteLength);const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad}
  const n=views.length;views.push({buffer:0,byteOffset:offset,byteLength:raw.length,...(target?{target}:{})});chunks.push(raw);offset+=raw.length;return n;
 }
 function acc(data,componentType,type,count,target,other={}){
  const n=accessors.length;accessors.push({bufferView:view(data,target),componentType,type,count,...other});return n;
 }
 const positions=new Float32Array([-.24,0,-.17,.24,0,-.17,.24,0,.17,-.24,0,.17,0,1,0]);
 const indices=new Uint16Array([0,1,4,1,2,4,2,3,4,3,0,4,3,2,1,3,1,0]);
 const p=acc(positions,5126,'VEC3',5,34962,{min:[-.24,0,-.17],max:[.24,1,.17]}),i=acc(indices,5123,'SCALAR',18,34963);
 const attrs={POSITION:p};
 if(skinned){
  attrs.JOINTS_0=acc(new Uint16Array([0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0]),5123,'VEC4',5,34962);
  attrs.WEIGHTS_0=acc(new Float32Array(Array.from({length:20},(_,i)=>i%4===0?1:0)),5126,'VEC4',5,34962);
 }
 const json={asset:{version:'2.0',generator:'Sango2 original synthetic fixture'},scene:0,scenes:[{nodes:skinned?[0,2]:[0]}],nodes:skinned?[{name:'root-bone',children:[1]},{name:'upper-bone',translation:[0,.4,0]},{name:'unit',mesh:0,skin:0}]:[{name:'static',mesh:0}],meshes:[{name:'original-pyramid',primitives:[{attributes:attrs,indices:i,material:0}]}],materials:[{name:'fixture-green',pbrMetallicRoughness:{baseColorFactor:[.25,.62,.31,1],metallicFactor:0,roughnessFactor:.8},doubleSided:true}],bufferViews:views,accessors};
 if(skinned){
  const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],upper=[...identity];upper[13]=-.4;
  const bind=acc(new Float32Array([...identity,...upper]),5126,'MAT4',2);
  const time=acc(new Float32Array([0,.5,1]),5126,'SCALAR',3,undefined,{min:[0],max:[1]});
  json.skins=[{name:'fixture-rig',skeleton:0,joints:[0,1],inverseBindMatrices:bind}];
  json.animations=['idle','walk','attack','pain','dead'].map((name,i)=>{
   const a=(i+1)*.11,rot=acc(new Float32Array([0,0,0,1,0,0,Math.sin(a),Math.cos(a),0,0,0,1]),5126,'VEC4',3);
   return {name,samplers:[{input:time,output:rot,interpolation:'LINEAR'}],channels:[{sampler:0,target:{node:1,path:'rotation'}}]};
  });
 }
 const pad=(4-offset%4)%4;if(pad){chunks.push(Buffer.alloc(pad));offset+=pad}
 json.buffers=[{byteLength:offset}];mutate(json);
 const raw=Buffer.from(JSON.stringify(json)),jsonPad=(4-raw.length%4)%4,jsonBytes=Buffer.concat([raw,Buffer.alloc(jsonPad,32)]),bin=Buffer.concat(chunks);
 const head=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);
 head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(12+8+jsonBytes.length+8+bin.length,8);
 jh.writeUInt32LE(jsonBytes.length,0);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([head,jh,jsonBytes,bh,bin]);
}

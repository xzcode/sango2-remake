export interface RigTriangles {file:string;vertices:number[];indices:number[]}
export interface RigCore {
 sampleClip(action:string,phase:number,mix?:number,edit?:Record<string,number>):unknown;
 mixPose(a:unknown,b:unknown,u:number,edit?:Record<string,number>):unknown;
 geometry(pose:unknown,phase:number):RigTriangles[];
}
export function createRigCore(data:unknown,dimensions:Record<string,[number,number]>):RigCore;

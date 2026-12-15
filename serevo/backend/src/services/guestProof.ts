import {createHash} from 'node:crypto';
export function proofHash(value: unknown, device:string, scope:'login'|'history'){
  if(typeof value!=='string'||!/^[-_A-Za-z0-9]{43}$/.test(value))return undefined;
  return createHash('sha256').update(JSON.stringify([scope,device,value])).digest('hex');
}

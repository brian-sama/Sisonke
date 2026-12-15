import fs from 'fs';
import path from 'path';
export const voiceDir=path.join(__dirname,'../../uploads');
export function voiceFile(url:string) {
  return /^(?:https?:\/\/[^/]+)?\/api\/upload\/(vn_[a-f0-9-]{36}\.(?:m4a|aac|mp3|ogg|wav|webm|mp4))$/i.exec(url)?.[1];
}
export function ownsVoice(user:string,url?:string){
  const file=voiceFile(url||'');
  return !!file && fs.existsSync(path.join(voiceDir,user,file));
}
export function allowedVoiceOwner(requester:string,staff:boolean,row:{sender:string|null,member:string|null,counselor:string|null}){
  if(!row.sender)return false;
  return (staff && requester===row.counselor && row.sender===row.member) ||
    (requester===row.member && row.sender===row.counselor);
}

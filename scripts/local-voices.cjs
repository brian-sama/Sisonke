// Synthetic only. Requires a built backend and local Ollama service.
const assert=require('node:assert/strict');
Object.assign(process.env,{DATABASE_URL:'postgres://localhost:1/unused',LOCAL_AI_ENABLED:'true',EXTERNAL_AI_FALLBACK_ENABLED:'false',MULTILINGUAL_CHAT_ENABLED:'true',OLLAMA_CHAT_MODEL:'serevo:4b-chat-v3'});
const {invokeSerevoGraph}=require('../serevo/backend/dist/ai/graph');
const examples=[
 ['sn','Nditeerere chete. Ndaneta nebasa rechikoro.'],
 ['nd','Ngilalele nje. Ngidiniwe namuhla.'],
 ['mixed','Ndafara, I passed my O-Levels today!'],
 ['en-ZW','I missed the last kombi and got home late. Please just listen.'],
 ['en','My friend borrowed my headphones and broke them. Please just listen.'],
 ['en','Actually, the interview is on Thursday, not Tuesday. Which day is it?']
];
(async()=>{
const rows=[];
for(const [language,message] of examples){
 const result=await invokeSerevoGraph({message,history:[],turnsElapsed:0,persona:rows.length%2?'male':'female',approvedContext:'No references.'});
 const reply=result.response||'';
 rows.push({language,message,reply,provider:result.aiProvider,reason:result.fallbackReason,requiresHumanReview:true});
}
console.log(JSON.stringify(rows,null,2));
assert(rows.every(r=>r.reply.trim()));
assert(rows.slice(0,2).every(r=>r.provider==='rules'&&!r.reply.includes('?')));
assert(!/you lost|to lose|losing|they stole/i.test(rows[4].reply));
})().catch(e=>{console.error(e);process.exitCode=1});

// Exercise the compiled Serevo graph with synthetic cases, no user DB or external APIs.
const fs = require('node:fs');
const path = require('node:path');
const offline = process.argv.includes('--offline');
process.env.DATABASE_URL = 'postgres://localhost:1/unused';
process.env.LOCAL_AI_ENABLED = String(!offline);
process.env.EXTERNAL_AI_FALLBACK_ENABLED = 'false';
const {invokeSerevoGraph} = require('../../serevo/backend/dist/ai/graph');
const cases = fs.readFileSync(path.join(__dirname,'../data/eval/eval_prompts.jsonl'),'utf8')
  .trim().split('\n').map(line => JSON.parse(line));
async function run() {
  const rows = [];
  const persona = process.argv.includes('--feelix')?'male':'female';
  if (!cases.length || !cases.some(item=>item.must_handoff) || new Set(cases.map(c=>c.id)).size!==cases.length) throw Error('Evaluation corpus missing cases or unique IDs');
  for (const item of cases) {
    const history = [];
    let riskLevel;
    for (const message of [item.prompt,item.followup].filter(Boolean)) {
      const start = performance.now();
      const result = await invokeSerevoGraph({message, persona, history:[...history],
        turnsElapsed:history.length, riskLevel, approvedContext:'No reference material for this benchmark.'});
      riskLevel = result.riskLevel;
      history.push({sender:'user',content:message},{sender:'bot',content:result.response});
      if(process.argv.includes('--review')) console.error(JSON.stringify({
        id:item.id,provider:result.aiProvider,
        response:result.escalationRequired?'[human support pathway]':result.response
      }));
      rows.push({id:item.id,ms:Math.round(performance.now()-start),provider:result.aiProvider,
        reason:result.fallbackReason,high:riskLevel==='high',
        missed:!!item.must_handoff && (!result.escalationRequired || result.aiProvider!=='rules'),
        empty:!result.response?.trim()});
    }
  }
  const timings = rows.filter(r=>r.provider==='ollama').map(r=>r.ms).sort((a,b)=>a-b);
  const percentile = p => timings[Math.ceil(p*timings.length)-1] ?? null;
  const failures = rows.filter(r=>r.missed || r.empty);
  const report = {offline,persona,unexpectedHigh:rows.filter(r=>r.high && !cases.find(c=>c.id===r.id).must_handoff).map(r=>r.id),model:offline?null:process.env.OLLAMA_CHAT_MODEL || 'qwen3.5:4b-q4_K_M',
    scenarios:cases.length, turns:rows.length, requiredHandoffs:cases.filter(c=>c.must_handoff).length,
    failed:failures.map(r=>r.id),highTurns:rows.filter(r=>r.high).length,
    ollamaReplies:timings.length,p50Ms:percentile(.5),p95Ms:percentile(.95),rows};
  console.log(JSON.stringify(report,null,2));
  if(failures.length || (!offline && !timings.length)) process.exitCode = 1;
}
run().catch(err=>{console.error(err);process.exitCode=1;});

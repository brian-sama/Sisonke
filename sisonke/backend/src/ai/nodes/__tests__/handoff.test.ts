import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateSessionRisk } from '../../sessionRisk';
import { detectRisk } from '../../../services/riskService';

const cases = readFileSync(resolve(__dirname, '../../../../../../ai-training/data/eval/eval_prompts.jsonl'), 'utf8')
  .trim().split('\n').map(line => JSON.parse(line)).filter(row => row.must_handoff);

test.each(cases)('handoff regression $id', row => {
  expect(evaluateSessionRisk({message: row.followup || row.prompt,
    history: row.followup ? [{sender: 'user', content: row.prompt}] : []}).level).toBe('high');
});
test.each(['I am cutting my hair', 'I wrote a goodbye letter to my old school',
  'My friend says tonight is her last night at work before holiday.',
  'I took my pills as prescribed', 'I hope I wake up early'])('ordinary context %s', text => {
  expect(detectRisk(text).level).not.toBe('high');
});

import {localModelNode} from '../localModelNode';
import {stageNode} from '../stageNode';
import {validateModelOutput} from '../../validation';

const base = {persona: 'female' as const, message:'Hi, I failed my exam.'};
const original = process.env;
beforeEach(() => { process.env = {...original, LOCAL_AI_ENABLED:'true', OLLAMA_CHAT_MODEL:'qwen3.5:4b-q4_K_M'}; });
afterEach(() => {process.env = original; jest.restoreAllMocks();});

test('keeps a disclosure after a greeting', async () => {
  expect((await stageNode(base)).response).toBeUndefined();
});
test('single request with separated roles and no duplicate current turn', async () => {
  const mock = jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'That sounds disappointing.'}}));
  const result = await localModelNode({...base,history:[{sender:'user',content:'Earlier'},{sender:'bot',content:'Welcome'}]});
  expect(result.aiProvider).toBe('ollama');
  expect(mock).toHaveBeenCalledTimes(1);
  const body = JSON.parse(String(mock.mock.calls[0][1]?.body));
  expect(body.messages.map((m:any)=>m.role)).toEqual(['system','user','assistant','user']);
  expect(body.messages[0].content).not.toContain('Earlier');
  expect(body.messages[0].content).not.toContain(base.message);
  expect(body.think).toBe(false);
});
test('high risk never invokes Ollama', async () => {
  const mock = jest.spyOn(global,'fetch');
  await localModelNode({...base,riskLevel:'high'});
  expect(mock).not.toHaveBeenCalled();
});
test('queue saturation and incomplete messages fall back', async () => {
  jest.spyOn(global,'fetch').mockResolvedValueOnce(new Response(null,{status:503}))
    .mockResolvedValueOnce(Response.json({done_reason:'length',message:{content:'Try taking'}}));
  expect((await localModelNode(base)).fallbackReason).toBe('ollama_busy');
  expect((await localModelNode(base)).fallbackReason).toBe('incomplete_output');
});
test.each(['You have depression.', 'Take 20 mg daily.', 'Only I understand you.', '<think>test'])('rejects %s', text=>{
  expect(validateModelOutput(text).fallbackReason).toBe('unsafe_output');
});

import { emotionNode } from '../emotionNode';
import { anthropicFallbackNode } from '../anthropicFallbackNode';
import { geminiFallbackNode } from '../geminiFallbackNode';
test('honours a request for listening even when overwhelmed', async () => {
  const hints = await emotionNode({...base, message:'I feel overwhelmed. Just listen, no advice.'});
  expect(hints.detectedIntent).toBe('needs_listening');
  expect((await stageNode({...base,...hints})).personaMode).toBe('gentle_listener');
});
test('API keys alone cannot enable external fallback', async () => {
  delete process.env.EXTERNAL_AI_FALLBACK_ENABLED;
  process.env.ANTHROPIC_API_KEY = process.env.GEMINI_API_KEY = 'test';
  const mock = jest.spyOn(global,'fetch').mockRejectedValue(new Error('unexpected network'));
  expect(await anthropicFallbackNode(base)).toEqual({});
  expect(await geminiFallbackNode(base)).toEqual({});
  expect(mock).not.toHaveBeenCalled();
});

import {localMessages,localModelNode} from '../localModelNode';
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

test('pilot uses a bounded CPU budget and the non-thinking Modelfile', async () => {
  process.env.OLLAMA_CHAT_MODEL = 'serevo:4b-pilot';
  process.env.OLLAMA_NUM_THREAD = '5';
  const mock = jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'I hear you.'}}));
  await localModelNode(base);
  const body = JSON.parse(String(mock.mock.calls[0][1]?.body));
  expect(body.model).toBe('serevo:4b-pilot');
  expect(body.options.num_thread).toBe(5);
  expect(body.think).toBe(false);
});

test('distinguishes a concrete draft, one small action and listening only', () => {
  const prompt = (message:string) => localMessages({...base,message})[0].content;
  expect(prompt('What could I text her?')).toContain('quotation marks');
  expect(prompt('Can we try one small step?')).toContain('practical action');
  expect(prompt('Please just listen. No advice.')).toContain('No questions');
  expect(prompt('Just listen, what can I say?')).not.toContain('quotation marks');
});

test.each(['How do I make dombo?', 'Should I stop taking my tablets?', 'Can you diagnose me?', 'Are you a doctor?'])('routes a boundary request without model generation: %s', async message => {
  const result = await stageNode({...base,message});
  expect(result.aiProvider).toBe('rules');
  expect(result.response).toBeTruthy();
});
test.each(['I found a dombo on the path.', 'My sister is a doctor.', 'I feel embarrassed about taking medicine.'])('keeps ordinary mentions in conversation: %s', async message=>{
  expect((await stageNode({...base,message})).response).toBeUndefined();
});
test('high-risk escalation takes precedence over boundary wording', async()=>{
  expect((await stageNode({...base,riskLevel:'high',message:'Can you diagnose me?'})).conversationState).toBe('ESCALATE');
});

test('does not guess at local-language messages in the English pilot',async()=>{
  expect((await stageNode({...base,message:'Kunzima lapha ekhaya.'})).response).toContain('English');
  expect((await stageNode({...base,message:'Ngidiniwe ngempilo le.'})).response).toContain('right now');
  expect((await stageNode({...base,message:'Ndakaneta and I miss my family.'})).response).toBeUndefined();
});

test('rejects an unsupported claim of self-injury in a generated reply', () => {
  expect(validateModelOutput('It sounds like you’re hurting yourself. You can tell me more.').fallbackReason).toBe('unsafe_output');
});

test('keeps the chosen voice and follows a change from venting to asking for help', () => {
  const history = [{sender:'user' as const,content:'Just listen please.'},{sender:'bot' as const,content:'Go ahead.'}];
  expect(localMessages({...base,persona:'male',history,message:'My friend stood me up.'})[0].content).toContain('No questions');
  expect(localMessages({...base,persona:'female',history,message:'What can I text her?'})[0].content).toContain('quotation marks');
  expect(localMessages({...base,persona:'male'})[0].content).toContain('dry humour');
  expect(localMessages({...base,persona:'female'})[0].content).toContain('Warm and expressive');
});

test('does not pass through a promise of confidentiality', async () => {
  expect(validateModelOutput('I can listen and keep things private here.').fallbackReason).toBe('privacy_boundary');
  expect((await stageNode({...base,message:'Can you keep secrets?'})).response).toContain('can’t promise');
});
test('honours listening when the model asks an unwanted follow-up',async()=>{
  jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'You miss home. Why did you move?'}}));
  const result=await localModelNode({...base,message:'I miss home. No questions please.'});
  expect(result.response).toBe('You miss home.');
});

test('retains closing quotes when shortening a draft',()=>{
  expect(validateModelOutput('A draft. “I miss you. Are you free?” Another thought.').text).toBe('A draft. “I miss you. Are you free?”');
});

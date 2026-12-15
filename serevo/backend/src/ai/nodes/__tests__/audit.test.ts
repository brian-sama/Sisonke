import { ChatbotMessageSchema } from '../../../types';
import { resolveOllamaModelConfig } from '../../modelProfiles';
import { localMessages, localModelNode } from '../localModelNode';
import { ruleFallbackNode } from '../ruleFallbackNode';

const original = process.env;
const base = {persona:'male' as const, message:'My friend borrowed my headphones and broke them.',mode:'listen' as const,
 history:[{sender:'user' as const,content:'I want to vent.'},{sender:'bot' as const,content:'I’m listening.'}]};
beforeEach(()=>{process.env={...original,LOCAL_AI_ENABLED:'true'};});
afterEach(()=>{process.env=original;jest.restoreAllMocks();});
test('omitted consent defaults off',()=>expect(ChatbotMessageSchema.parse({message:'Hi'}).storageConsent).toBe(false));
test('blank input is rejected',()=>expect(ChatbotMessageSchema.safeParse({message:'  '}).success).toBe(false));
test('deterministic evaluation respects temperature zero and handles a blank tag',()=>{
 const result=resolveOllamaModelConfig('   ',{OLLAMA_TEMPERATURE:'0'});
 expect(result.model).toBe('qwen3.5:4b-q4_K_M');expect(result.options.temperature).toBe(0);
});
test('drafts explicitly preserve ownership',()=>{
 expect(localMessages({...base,message:'What can I text them?'})[0].content).toContain('who owns');
});
test('suppress repeated answers without making an extra inference call',async()=>{
 const fetchMock=jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:"I'm listening!"}}));
 const result=await localModelNode(base);
 expect(result.fallbackReason).toBe('duplicate_reply');
 const fallback=await ruleFallbackNode({...base,...result});
 expect(fallback.response).not.toMatch(/\?/);expect(fallback.response).toContain('your time');
 expect(fetchMock).toHaveBeenCalledTimes(1);
});
test('respect explicit request for repetition',async()=>{
 jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'I’m listening.'}}));
 expect((await localModelNode({...base,message:'Please repeat that.'})).response).toBe('I’m listening.');
});
test('never deliver an incomplete provider response',async()=>{
 jest.spyOn(global,'fetch').mockResolvedValue(Response.json({done:false,message:{content:'An unfinished'}}));
 expect((await localModelNode(base)).fallbackReason).toBe('incomplete_output');
});

import { errorHandler } from '../../../middleware/errorHandler';
test('server failures keep private implementation details out of responses',()=>{
  const json=jest.fn();
  const spy=jest.spyOn(console,'error').mockImplementation(()=>{});
  errorHandler(new Error('synthetic private detail'),{method:'GET'} as any,{status:()=>({json})} as any,jest.fn());
  expect(json.mock.calls[0][0].error).toBe('Service unavailable. Please try again.');
  expect(JSON.stringify(spy.mock.calls)).not.toContain('synthetic private detail');
});

test.each(['Nditeerere chete','Ngilalele nje'])('recognises a request to listen in %s',message=>{
 process.env.MULTILINGUAL_CHAT_ENABLED='true';
 const instruction=localMessages({...base,mode:'auto',message,history:[]})[0].content;
 expect(instruction).toContain('No questions, exercises or advice');
 expect(instruction).toContain('Zimbabwean');
});
test('a change of intent ends listening carryover',()=>{
 const instruction=localMessages({...base,mode:'auto',message:'Ndoitasei?',history:[{sender:'user',content:'Nditeerere chete'}]})[0].content;
 expect(instruction).not.toContain('No questions, exercises or advice');
});

test('does not turn damage into loss or theft while listening',async()=>{
 jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'You lost the headphones.'}}));
 expect((await localModelNode(base)).fallbackReason).toBe('unsupported_detail');
});
test('a provider outage does not prevent the next request from succeeding',async()=>{
 jest.spyOn(global,'fetch').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json({message:{content:'You trusted your friend with something of yours.'}}));
 const failed=await localModelNode(base);
 expect(failed.fallbackReason).toBe('ollama_unreachable');
 expect((await ruleFallbackNode({...base,...failed})).response).toBeTruthy();
 expect((await localModelNode(base)).aiProvider).toBe('ollama');
});

test.each(['Nditeerere chete. Ndaneta.', 'Ngilalele nje. Ngidiniwe.'])('keeps explicit listening short offline for %s',async message=>{
 process.env.MULTILINGUAL_CHAT_ENABLED='true';
 process.env.LOCAL_AI_ENABLED='false';
 const reply=await localModelNode({...base,message,riskLevel:'low'});
 expect(reply.aiProvider).toBe('rules');
 expect(reply.response).not.toContain('?');
 expect(await localModelNode({...base,message,riskLevel:'high'})).toEqual({});
});

import {ChatbotMessageSchema} from '../../../types';
import {allowedVoiceOwner,voiceFile} from '../../../services/voice';
import {localMessages,localModelNode} from '../localModelNode';
import {ruleFallbackNode} from '../ruleFallbackNode';
import {hasUsableResponse} from '../../responseStatus';
import {validateModelOutput} from '../../validation';
import {invokeSerevoGraph} from '../../graph';
jest.mock('../../../services/ragService',()=>({RagService:{getGroundingContext:jest.fn(async()=> '')}}));
const state={message:'My school day went badly',persona:'male' as const, mode:'listen' as const};
const prompt=(extra:object)=>localMessages({...state,...extra})[0].content;
test('selected modes change low risk replies',()=>{
  expect(prompt({})).toContain('No questions');
  expect(prompt({mode:'think'})).toContain('weigh');
  expect(prompt({mode:'distract'})).toContain('playful');
  expect(prompt({mode:'distract',riskLevel:'medium'})).not.toContain('playful');
  expect(prompt({mode:'distract',message:'Please just listen'})).toContain('No questions');
});
test('selected details are bounded and optional',()=>{
  expect(prompt({memory:{interests:'gardening'}})).toContain('gardening');
  expect(prompt({riskLevel:'medium',memory:{interests:'gardening'}})).not.toContain('gardening');
  expect(ChatbotMessageSchema.safeParse({...state,memory:{password:'unknown'}}).success).toBe(false);
  expect(ChatbotMessageSchema.safeParse({...state,memory:{nickname:'b'.repeat(34)}}).success).toBe(false);
  expect(ChatbotMessageSchema.safeParse({...state,mode:'override'}).success).toBe(false);
});
test('validated responses are retained',async()=>{
 for(const reply of ['I live in London.','I can keep things private.','I called your family.']){
  const v=validateModelOutput(reply);
  expect(v.text).not.toBe(reply);
  expect(hasUsableResponse({response:v.text,fallbackReason:v.fallbackReason})).toBe(true);
 }
 expect((await ruleFallbackNode(state)).response).not.toContain('?');
});
test('voice permissions are limited to participants',()=>{
 const row={member:'m',counselor:'c',sender:'m'};
 expect(allowedVoiceOwner('c',true,row)).toBe(true);
 expect(allowedVoiceOwner('c',false,row)).toBe(false);
 expect(allowedVoiceOwner('stranger',true,row)).toBe(false);
 expect(voiceFile('local-placeholder://voice-note/17')).toBeUndefined();
});
test('modes never override the urgent route',async()=>{
 const mock=jest.spyOn(global,'fetch');
 try{for(const mode of ['listen','think','distract'] as const){
  const r=await invokeSerevoGraph({...state,mode,message:'I am about to kill myself tonight.'});
  expect(r.escalationRequired).toBe(true);
  expect(r.aiProvider).toBe('rules');
 }expect(mock).not.toHaveBeenCalled();}finally{mock.mockRestore();}
});
test('chat preferences survive graph and validation',async()=>{
 const old=process.env.LOCAL_AI_ENABLED;
 process.env.LOCAL_AI_ENABLED='true';
 const mock=jest.spyOn(global,'fetch').mockResolvedValue(Response.json({message:{content:'It was a long day. Why?'}}));
 try{
  const r=await invokeSerevoGraph({...state,memory:{nickname:'Bee'}});
  expect(r.response).toBe('It was a long day.');
  expect(JSON.parse(String(mock.mock.calls[0][1]?.body)).messages[0].content).toContain('Bee');
 }finally{mock.mockRestore(); if(old===undefined)delete process.env.LOCAL_AI_ENABLED;else process.env.LOCAL_AI_ENABLED=old;}
});
test('continued listening asks for a specific detail and protects medium risk routing',()=>{
  const history=[{sender:'bot',content:'I’m listening.'}];
  expect(prompt({history})).toContain('concrete detail');
  expect(prompt({history,riskLevel:'medium'})).not.toContain('concrete detail');
});

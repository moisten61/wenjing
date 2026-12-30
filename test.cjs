'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'aiwei-check-'))
process.env.AIWEI_CACHE=tmp
process.env.OPENROUTER_API_KEY='mock-for-tests'
require('./run.cjs')
const M=require('./model.cjs'),E=require('./engine.cjs'),cases=require('./MetaBench.json').cases,hist=require('./free-responses.json')
const a=require('./bench.cjs').audit()
assert.deepEqual(a,require('./校准结果.json'))
assert.equal(a.total,23);assert.equal(a.requests,69)
assert.equal(a.groupCount,17);assert.equal(a.low,10);assert.equal(a.high,13)
assert.equal(a.folds.flatMap(f=>f.excluded).length,23)
assert.deepEqual([...a.folds.flatMap(f=>f.excluded)].sort(),cases.map(c=>c.id).sort())
const B=require('./bench.cjs'),F=require('./features.cjs')
for(const fold of a.folds){
 assert.equal(fold.excluded.length+fold.included.length,23)
 assert.ok(fold.excluded.every(id=>cases.find(c=>c.id===id).group===fold.group))
 assert.ok(fold.included.every(id=>cases.find(c=>c.id===id).group!==fold.group))
 assert.deepEqual(B.train(B.prepare(hist).filter(r=>fold.included.includes(r.id)),fold.lambda),fold.coefficients)
}
const badCases=structuredClone(cases);badCases[1].text+='change'
assert.throws(()=>B.validateBench(badCases))
assert.throws(()=>B.validateBench([...cases,cases[0]]))
assert.throws(()=>B.prepare({}))
const first=M.prepare(cases[0].text)
assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(first.data.messages[1]))).sort(),['content','role'])
assert.ok(!first.data.messages[1].content.includes('target'))
for(const c of cases){
 const x=M.prepare(c.text)
 assert.equal(hist[x.id].length,3)
 const report=a.rows.find(r=>r.id===c.id)
 assert.deepEqual(E.replay(c.text).scores,report.scores)
 const fold=a.folds.find(f=>f.group===c.group)
 assert.deepEqual(hist[x.id].map(v=>F.predict(c.text,v,fold.coefficients)),report.heldScores)
}

assert.equal([0,19,20,79,80,100].map(E.band).join(','),'淡,淡,混合,混合,浓,浓')
assert.throws(()=>M.prepare('    '))
assert.equal(M.clean('- 甲\n  - 乙\r\n* 丙'),'甲\n乙\n丙')
assert.equal(M.clean('3.3 章节'),'3.3 章节')
const t=cases.at(-1).text,p=M.prepare(t)
assert.equal(p.id,M.prepare(t.replace(/^\s*- /gm,'')).id)
assert.equal(p.segments.length,5)
assert.equal(p.data.model,'particle-ai/particle-1:free')
assert.deepEqual(p.data.provider.max_price,{prompt:0,completion:0,request:0})
assert.equal(p.data.response_format.json_schema.schema.properties.evidence.items.maximum,5)
assert.equal(E.calculate(t,hist[p.id],'test').requests.length,3)
assert.throws(()=>E.calculate(t,hist[p.id].map(x=>({...x,cost:0.01})),'test'))
for(const c of cases){
 const id=M.prepare(c.text).id
 if(hist[id])E.calculate(c.text,hist[id],'test')
}
assert.equal(Object.keys(p.data).includes('target'),false)
assert.ok(p.data.provider.allow_fallbacks===false)
assert.throws(()=>E.calculate(t,hist[p.id].slice(1),'test'))
assert.throws(()=>M.validate({...hist[p.id][0],evidence:[1,100]},p.segments))
const {advice}=require('./advice.cjs')
const ref=E.replay(t)
for(const n of [0,19,20,21,79,80,100]){
 const tips=advice(t,n,ref,ref.breakdown)
 assert.equal(Object.hasOwn(tips,'suggestions'),n>20)
}
const noMatch='对象记录于表格。'
const empty={quotes:[noMatch],levels:Array(8).fill(0)}
assert.equal(advice(noMatch,21,empty,ref.breakdown).suggestions[0].quote,noMatch)
let count=0
for(const c of cases){
 const r=E.replay(c.text)
 assert.equal(Object.hasOwn(r,'suggestions'),r.AI味>20)
 if(r.suggestions){
  count++
  assert.ok(r.suggestions.length>=1&&r.suggestions.length<=3)
  assert.deepEqual(r.suggestions,E.replay(c.text).suggestions)
  for(const x of r.suggestions){
   assert.ok(x.issue&&x.action&&x.basis&&x.quote)
   assert.ok(Number.isInteger(x.start)&&c.text.startsWith(x.original||x.quote,x.start))
   assert.ok(M.clean(c.text).includes(x.quote))
   if(x.original)assert.equal(M.clean(x.original),x.quote)
  }
 }
}
assert.equal(count,13)
async function test(){
 let calls=0
 global.fetch=async(u,opt)=>{
  calls++
  assert.equal(u,'https://openrouter.ai/api/v1/chat/completions')
  const data=JSON.parse(opt.body)
  assert.deepEqual(data,M.prepare(t+'新例').data)
  const r=hist[p.id][0]
  const response={profile:r.profile,evidence:r.evidence,reason:r.reason,...Object.fromEntries(M.dims.map((d,i)=>[d,r.levels[i]]))}
  return {ok:true,json:async()=>({id:'test'+calls,provider:M.provider,model:M.model,usage:{cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify(response)}}]})}
 }
 for(const c of cases){
  const r=E.replay(c.text)
  assert.equal(r.mode,'Meta Bench 复算');assert.equal(r.AI味,a.rows.find(x=>x.id===c.id).AI味)
 }
 assert.equal((await E.evaluate(t)).mode,'Meta Bench 复算');assert.equal(calls,0)
 const L=require('./long.cjs')
 for(const x of ['好'.repeat(4000),'好'.repeat(4001),'中🌿'.repeat(4800),'一二三\r\n'.repeat(1700),'甲'.repeat(82001),'Hello there! '.repeat(1200)]){
  const parts=L.split(x)
  assert.equal(parts.length===1,Array.from(x).length<=4000)
  assert.equal(parts.map(q=>x.slice(q.start,q.end)).join(''),x)
  for(const part of parts){
   const piece=x.slice(part.start,part.end)
   assert.ok(Array.from(piece).length<=4000&&piece.length>0)
   assert.ok(!/[\uD800-\uDBFF]$/.test(piece)&&!piece.endsWith('\r'))
  }
 }
 let tries=0
 const delays=[]
 await assert.rejects(()=>L.retryLimited(async()=>{tries++;throw Error('HTTP 429')},()=>{},async ms=>delays.push(ms)),/429/)
 assert.equal(tries,4)
 assert.deepEqual(delays,[8000,20000,40000])
 const byId=id=>cases.find(c=>c.id===id).text
 const doc=byId('H08')+'\n'.repeat(6)+byId('A8B')
 const history=[]
 const long=await E.evaluate(doc,{onProgress:p=>history.push(p.current)})
 assert.deepEqual(history,[1,2])
 assert.deepEqual(long.chunks.map(c=>c.AI味),[0,100])
 assert.equal(long.highestChunk,2)
 assert.equal(long.AI味,55)
 assert.equal(long.AI味,Math.round(long.chunks[1].weight*100/long.totalWeight))
 assert.equal(long.chunks.map(c=>doc.slice(c.start,c.end)).join(''),doc)
 assert.ok(long.suggestions.length)
 for(const item of long.suggestions)assert.ok(doc.startsWith(item.original||item.quote,item.start))
 const huge=Array(32).fill(byId('H08')).join('\n'.repeat(8))
 assert.ok(huge.length>75000)
 const result=await E.evaluate(huge)
 assert.equal(result.chunkCount,32)
 assert.equal(result.AI味,0)
 assert.ok(!result.suggestions)
 assert.equal(calls,0)
 await assert.rejects(()=>L.assess(doc,async s=>{
  if(s.includes('虚假论文'))throw Error('测试中断')
  return E.replay(s)
 },E.band,E.version),/第 2 \/ 2 段评审中断/)
 console.log('长文切分、Unicode、跨段定位、加权得分、超过 75,000 字符的整篇复算与中断处理通过。')
 const input=t+'新例'
 const [live,reused]=await Promise.all([E.evaluate(input),E.evaluate(input)])
 assert.deepEqual(live.suggestions,reused.suggestions)
 assert.ok(live.suggestions.length)
 assert.deepEqual(live.suggestions,(await E.evaluate(input)).suggestions)
 assert.equal(calls,3)
 assert.equal((await E.evaluate(input)).mode,'本机缓存');assert.equal(calls,3)
 await E.evaluate(input,{fresh:true});assert.equal(calls,6)
 const okFetch=global.fetch;fs.unlinkSync(path.join(tmp,fs.readdirSync(tmp)[0]))
 let partial=0
 global.fetch=(...args)=>++partial===2?Promise.resolve({ok:false,status:429}):okFetch(...args)
 await assert.rejects(()=>E.evaluate(input),/429/)
 global.fetch=okFetch
 await E.evaluate(input)
 assert.equal(calls,9)
 global.fetch=async()=>({ok:false,status:402})
 await assert.rejects(()=>E.evaluate(input+'a'),/402/)
 assert.equal(fs.readdirSync(tmp).length,1)
 global.fetch=async()=>({ok:true,json:async()=>({id:'mismatch',provider:'Another',model:'openai/gpt-4.1'})})
 await assert.rejects(()=>E.evaluate(input+'a'),/未生成分数/)
 console.log('23 篇原文、17 组交叉验证、69 个唯一响应、权重复现、引文、并发、缓存、限流续评和模型锁定均通过。改进意见触发 13 篇，20 分与 21 分边界测试通过。')
}
test().finally(()=>{for(const f of fs.readdirSync(tmp))fs.unlinkSync(path.join(tmp,f));fs.rmdirSync(tmp)})

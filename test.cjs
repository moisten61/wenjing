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
 assert.equal(Object.hasOwn(r,'signals'),r.AI味>=20)
 if(r.signals){
  assert.equal(r.signals.structure.length/2,r.breakdown[4].value)
  for(const g of r.signals.words)for(const q of g.examples)assert.ok(M.clean(c.text).includes(q))
 }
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
 const input='本节是重点，需要写清四点。先核对任务，再逐项写出操作要求，以避免出现质疑。'
 let calls=0
 global.fetch=async(u,opt)=>{
  calls++
  assert.equal(u,'https://openrouter.ai/api/v1/chat/completions')
  const data=JSON.parse(opt.body)
  assert.deepEqual(data,M.prepare(input).data)
  const r=hist[p.id][0]
  const response={profile:r.profile,evidence:[1],reason:r.reason,...Object.fromEntries(M.dims.map((d,i)=>[d,r.levels[i]]))}
  return {ok:true,json:async()=>({id:'test'+calls,provider:M.provider,model:M.model,usage:{cost:0},choices:[{finish_reason:'stop',message:{content:JSON.stringify(response)}}]})}
 }
 for(const c of cases){
  const r=E.replay(c.text)
  assert.equal(r.mode,'Meta Bench 复算');assert.equal(r.AI味,a.rows.find(x=>x.id===c.id).AI味)
 }
 assert.equal(E.replay(t).mode,'Meta Bench 复算');assert.equal(calls,0)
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
 const realBlocks=L.split(doc).map(p=>E.replay(doc.slice(p.start,p.end)))
 assert.deepEqual(realBlocks.map(c=>c.AI味),[0,100])
 const long=await E.evaluate(doc,{stopAtMax:true})
 assert.deepEqual(long.chunks.filter(x=>x.kind==='长文分块').map(c=>c.AI味),[0,100])
 assert.equal(long.AI味,100)
 assert.equal(long.complete,false)
 assert.equal(long.passed,false)
 assert.ok(long.suggestions.length)
 for(const item of long.suggestions)assert.ok(doc.startsWith(item.original||item.quote,item.start))
 const huge=Array(32).fill(byId('H08')).join('\n'.repeat(8))
 assert.ok(huge.length>75000)
 const mock=n=>({AI味:n,scores:[n,n,n]})
 const result=await L.assess(huge,async()=>mock(0),E.band,E.version)
 assert.equal(result.chunks.filter(x=>x.kind==='长文分块').length,32)
 assert.equal(result.AI味,0)
 assert.ok(result.passed&&result.complete&&!result.suggestions)
 assert.equal(calls,0)
 const intro='起头🌿。',end='最后一行。'
 const short=[intro,'## 1　第一节','原句。','## 2　第二节',end].join('\r\n')
 assert.ok(short.length<4000)
 const parts=L.plan(short)
 assert.equal(parts.filter(x=>x.kind==='自然段').length,3)
 assert.equal(parts.find(x=>x.kind==='连续小节').startLine,2)
 const history=[]
 const strict=await L.assess(short,async s=>{
  if(s===end)return {...mock(95),suggestions:[{quote:'一行。',start:2}]}
  return mock(s.startsWith('## 1')?85:11)
 },E.band,E.version,p=>history.push(p.current))
 assert.equal(strict.wholeScore,11)
 assert.equal(strict.AI味,95)
 assert.ok(!strict.passed&&strict.complete)
 assert.equal(strict.highestChunk,parts.length)
 assert.equal(strict.highest.startLine,5)
 assert.equal(strict.suggestions[0].start,short.indexOf('一行。'))
 assert.equal(strict.suggestions[0].startLine,5)
 assert.deepEqual(strict.review.map(x=>x.AI味),[95,85,85])
 assert.deepEqual(history,parts.map(p=>p.number))
 const mix='甲。\n乙。'
 for(const high of [19,20,21,80,95,100]){
  const r=await L.assess(mix,async s=>mock(s==='乙。'?high:11),E.band,E.version)
  assert.equal(r.AI味,high)
  assert.equal(r.passed,high<20)
  assert.equal(r.review.length,Number(high>=20))
 }
 const tied=await L.assess(mix,async()=>mock(100),E.band,E.version)
 assert.equal(tied.highestChunk,2)
 assert.equal(tied.complete,true)
 assert.equal(tied.chunkCount,3)
 await assert.rejects(()=>L.assess(mix,async s=>{
  if(s==='乙。')throw Error('测试中断')
  return mock(11)
 },E.band,E.version),e=>e.partial.AI味===null&&!e.partial.passed&&!e.partial.complete&&e.partial.highestObserved===11&&e.partial.chunkCount===2)
 const neutral={levels:Array(8).fill(0)}
 assert.ok(F.features('点击。更多人进入页面。',neutral)[6]===0)
 assert.ok(F.features('点击. 更多人进入页面。',neutral)[6]===0)
 assert.equal(F.features('点击这里进入页面。',neutral)[6],-2)
 const item=advice('请写清采用的标准，以及附加项是否另计。',97,empty,ref.breakdown).suggestions[0]
 assert.match(item.action,/附加项是否另计/)
 console.log('长短文本、Unicode、全文最高分、行号定位、20 分界限、缓存和中断处理通过。')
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

'use strict'
const crypto=require('node:crypto')
const M=require('./model.cjs'),F=require('./features.cjs')
const meta=require('./MetaBench.json'),baseline=require('./baseline.json')
const candidates=[0.001,0.004,0.016,0.064]
const median=a=>a.slice().sort((a,b)=>a-b)[1]
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const round=x=>Number(x.toFixed(3))
const distance=(target,n)=>Math.max(0,target[0]-n,n-target[1])
const dimensions=F.labels.length+1
const score=(x,w)=>Math.round(100/(1+Math.exp(-F.dot(x,w))))
function validateBench(rows=meta.cases){
 const ids=new Set(),bodies=new Set()
 for(const c of rows){
  const digest=crypto.createHash('sha256').update(c.text).digest('hex')
  if(digest!==c.sha256||!c.id||!c.group||ids.has(c.id))throw Error('样本标识或正文校验失败 '+c.id)
  const id=M.prepare(c.text).id
  if(bodies.has(id))throw Error('检测到重复正文 '+c.id)
  ids.add(c.id);bodies.add(id)
  if(!['0,19','80,100'].includes(String(c.target)))throw Error('需要用户指定的高低区间 '+c.id)
 }
 return true
}
function prepare(records,rows=meta.cases){
 validateBench(rows)
 const ids=new Set()
 return rows.map(c=>{
  const p=M.prepare(c.text),runs=records[p.id]
  if(!Array.isArray(runs)||runs.length!==3)throw Error('三次有效响应尚未齐全 '+c.id)
  const vectors=runs.map(r=>{
   if(r.inputId!==p.id||r.returnedModel!==M.model||r.provider!==M.provider||r.cost!==0||
       !r.requestId||ids.has(r.requestId))throw Error('模型响应不匹配或重复 '+c.id)
   ids.add(r.requestId)
   return [1,...F.features(c.text,M.validate(r,p.segments))]
  })
  return {id:c.id,title:c.title,group:c.group,target:c.target,y:Number(c.target[0]===80),vectors}
 })
}
// Weighted logistic loss with nonnegative feature coefficients.
// One document contributes one unit across its three calls. Each class sums to 1/2.
function train(rows,lambda){
 const counts=[0,0];for(const r of rows)counts[r.y]++
 if(counts.includes(0))throw Error('训练折缺少一个分组')
 const samples=[]
 for(const r of rows)for(const x of r.vectors)samples.push({x,y:r.y,wt:.5/(counts[r.y]*3)})
 const L=lambda+samples.reduce((a,s)=>a+.25*s.wt*F.dot(s.x,s.x),0)
 let w=new Float64Array(dimensions), z=w.slice(),grad=w.slice(),next=w.slice(),t=1
 for(let iter=0;iter<900;iter++){
  grad[0]=0
  for(let k=1;k<dimensions;k++)grad[k]=lambda*z[k]
  for(const {x,y,wt} of samples){
   let v=0;for(let k=0;k<dimensions;k++)v+=x[k]*z[k]
   const e=wt*(1/(1+Math.exp(-v))-y)
   for(let k=0;k<dimensions;k++)grad[k]+=e*x[k]
  }
  const nt=(1+Math.sqrt(1+4*t*t))/2
  for(let k=0;k<dimensions;k++){
   const n=z[k]-grad[k]/L
   next[k]=k?Math.max(0,n):n
   z[k]=next[k]+(t-1)/nt*(next[k]-w[k])
  }
  const old=w;w=next;next=old;t=nt
  if(iter%100===99){t=1;z.set(w)}
 }
 return Array.from(w,x=>Number(x.toFixed(9)))
}
function values(row,w){return row.vectors.map(x=>score(x,w))}
function check(rows,field){
 const margins=rows.map(r=>distance(r.target,r[field]))
 return {total:rows.length,hits:margins.filter(x=>!x).length,misses:rows.filter((_,i)=>margins[i]>0).map(r=>r.id),
  meanDistance:round(mean(margins)),lowHits:rows.filter((r,i)=>!r.target[0]&&!margins[i]).length,
  highHits:rows.filter((r,i)=>r.target[0]&&!margins[i]).length}
}
function calibrate(source){
 const groups=[...new Set(source.map(c=>c.group))].sort()
 const cache=new Map()
 function get(wanted,lambda){
  const key=JSON.stringify([wanted,lambda])
  if(!cache.has(key))cache.set(key,train(source.filter(r=>wanted.includes(r.group)),lambda))
  return cache.get(key)
 }
 // Parameter selection only uses documents from groups in 'allowed'.
 function choose(allowed){
  const eligible=source.filter(r=>allowed.includes(r.group))
  const trials=candidates.map(lambda=>{
   const rows=eligible.map(r=>{
    const w=get(allowed.filter(g=>g!==r.group),lambda)
    return {...r,val:median(values(r,w))}
   })
   const {hits,meanDistance}=check(rows,'val')
   return {lambda,hits,meanDistance}
  }).sort((a,b)=>b.hits-a.hits||a.meanDistance-b.meanDistance||b.lambda-a.lambda)
  const best=trials[0].lambda
  return {lambda:best,coefficients:get(allowed,best),trials}
 }
 const full=choose(groups)
 const folds=groups.map(group=>{
  const allowed=groups.filter(g=>g!==group)
  const included=source.filter(r=>allowed.includes(r.group)).map(r=>r.id)
  const excluded=source.filter(r=>r.group===group).map(r=>r.id)
  return {group,included,excluded,...choose(allowed)}
 })
 const rows=source.map(r=>{
  const f=folds.find(x=>x.group===r.group)
  const scores=values(r,full.coefficients),out=values(r,f.coefficients)
  const n=median(scores),held=median(out)
  return {id:r.id,title:r.title,group:r.group,target:r.target,baseline:median(values(r,baseline)),
    scores,AI味:n,ok:!distance(r.target,n),heldScores:out,held,heldOK:!distance(r.target,held),
    deviation:distance(r.target,held),spread:Math.max(...scores)-Math.min(...scores)}
 })
 const low=rows.filter(c=>!c.target[0]),high=rows.filter(c=>c.target[0])
 const pairs=low.flatMap(a=>high.map(b=>Number(a.held<b.held)+.5*Number(a.held===b.held)))
 const ordered=rows.map(r=>r.spread).sort((a,b)=>a-b)
 return {version:'AI味 Judge 2.2.0',bench:meta.name+' '+meta.version,benchHash:M.hash(meta),model:M.model,provider:M.provider,
  total:rows.length,requests:rows.length*3,groupCount:groups.length,low:low.length,high:high.length,
  before:check(rows,'baseline'),fitted:check(rows,'AI味'),heldOut:check(rows,'held'),
  heldPairAccuracy:round(mean(pairs)),pairs:pairs.length,identical:ordered.filter(x=>x===0).length,
  medianSpread:ordered[Math.floor(ordered.length/2)],maxSpread:ordered.at(-1),full,rows,folds}
}
function audit(){
 const history=require('./free-responses.json')
 const a=calibrate(prepare(history))
 if(JSON.stringify(a.full.coefficients)!==JSON.stringify(require('./weights.json')))throw Error('权重未通过复算，请核对版本')
 return a
}
module.exports={meta,validateBench,prepare,calibrate,audit,check,train,values,median,distance}

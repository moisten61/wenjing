'use strict'
const fs=require('node:fs'),path=require('node:path')
const M=require('./model.cjs'), F=require('./features.cjs'),w=require('./weights.json')
const {advice}=require('./advice.cjs')
const Long=require('./long.cjs')
const version='AI味 Judge 2.5.0', scoringVersion='AI味 Judge 2.2.0'
const band=n=>n<20?'淡':n<80?'混合':'浓'
const index=()=>require('./free-responses.json')
const cache=path.resolve(process.env.AIWEI_CACHE||path.join(__dirname,'.cache',M.hash([scoringVersion,w]).slice(0,16)))
const pending=new Map()
function replay(text){
 const id=M.prepare(text).id
 return calculate(text,index()[id],'Meta Bench 复算')
}
function calculate(text,runs,source){
 const p=M.prepare(text),model=M.model,provider=M.provider
 if(!Array.isArray(runs)||runs.length!==3||new Set(runs.map(r=>r.requestId)).size!==3)throw Error('缺少三个独立的模型响应')
 const all=runs.map(r=>{
  if(r.inputId!==p.id||!r.requestId||r.provider!==provider||r.returnedModel!==model||r.cost!==0)throw Error('返回记录与固定请求不符')
  const a=M.validate(r,p.segments)
  return {...a,score:F.predict(text,a,w),requestId:r.requestId,returnedModel:r.returnedModel,created:r.created,cost:r.cost}
 })
 const scores=all.map(x=>x.score)
 const winner=[...all].sort((a,b)=>a.score-b.score)[1]
 const v=winner.score
 const values=F.features(text,winner)
 const breakdown=F.labels.map((name,i)=>({name,value:values[i],weight:w[i+1],effect:+(values[i]*w[i+1]).toFixed(4)}))
 return {version,model,provider,mode:source,inputId:p.id,AI味:v,band:band(v),scores,
  spread:Math.max(...scores)-Math.min(...scores),mixedBands:new Set(scores.map(band)).size>1,
  profile:winner.profile,levels:winner.levels,reason:winner.reason,quotes:winner.quotes,dimensions:M.dims,
  intercept:w[0],breakdown,...(v>=20?{signals:F.signals(text,breakdown)}:{}),...advice(text,v,winner,breakdown),requests:all}
}
async function invoke(text,fresh=false,retestDir=null){
 const prep=M.prepare(text)
 const storage=retestDir||cache
 const file=path.join(storage,prep.id+'.json')
 if(!fresh){
  if(!retestDir&&index()[prep.id])return calculate(text,index()[prep.id],'Meta Bench 复算')
  if(fs.existsSync(file))return calculate(text,JSON.parse(fs.readFileSync(file,'utf8')),'本机缓存')
 }
 const partial=file+'.partial'
 const runs=[]
 if(!fresh&&fs.existsSync(partial)){
  const prev=JSON.parse(fs.readFileSync(partial,'utf8'))
  if(!Array.isArray(prev)||prev.length>2)throw Error('续评记录无效')
  for(const a of prev){
   if(a.inputId!==prep.id||a.returnedModel!==M.model||a.provider!==M.provider||a.cost!==0||!a.requestId)throw Error('续评版本不匹配')
   M.validate(a,prep.segments)
   runs.push(a)
  }
 }
 for(let i=runs.length;i<3;i++){
  try{
   let r
   try{r=await M.request(prep)}
   catch(e){
    if(!/引文编号|无效等级|依据|行文类型/.test(e.message))throw e
    r=await M.request(prep)
   }
   runs.push(r)
   if(!fresh&&runs.length<3){
    fs.mkdirSync(storage,{recursive:true,mode:0o700})
    const tmp=partial+'.'+process.pid
    fs.writeFileSync(tmp,JSON.stringify(runs.map(({quotes,...r})=>r)),{mode:0o600})
    fs.renameSync(tmp,partial)
   }
  }
  catch(e){
   if(e.message.includes('402'))throw Error('OpenRouter 账户限制，HTTP 402。已停止，未切换到收费模型。')
   if(e.message.includes('429'))throw Error('免费线路限流，HTTP 429。请稍后再次评分，程序会复用已完成的响应。')
   if(e.message.includes('401'))throw Error('OpenRouter 鉴权失败，请检查密钥。')
   if(e.message.startsWith('OpenRouter')||e.message.startsWith('请配置'))throw e
   throw Error('第 '+(i+1)+' 次模型调用或格式校验失败，未生成分数。')
  }
 }
 const result=calculate(text,runs,'免费 API 实测')
 if(!fresh){
  fs.mkdirSync(storage,{recursive:true,mode:0o700})
  const tmp=file+'.'+process.pid+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(runs.map(({quotes,...r})=>r)),{mode:0o600})
  try{fs.linkSync(tmp,file)}catch(e){if(e.code!=='EEXIST')throw e}finally{fs.unlinkSync(tmp)}
  try{fs.unlinkSync(partial)}catch(e){if(e.code!=='ENOENT')throw e}
  if(JSON.parse(fs.readFileSync(file,'utf8'))[0].requestId!==runs[0].requestId)return calculate(text,JSON.parse(fs.readFileSync(file,'utf8')),'本机缓存')
 }
 return result
}
function one(text,fresh){
 const id=M.hash([text,fresh])
 if(!pending.has(id))pending.set(id,invoke(text,fresh).finally(()=>pending.delete(id)))
 return pending.get(id)
}
function cached(text){
 const id=M.prepare(text).id
 return Boolean(index()[id])||fs.existsSync(path.join(cache,id+'.json'))
}
function evaluate(text,{fresh=false,onProgress,stopAtMax=false}={}){
 return Long.assess(text,t=>one(t,fresh),band,version,onProgress,!fresh,{cached:fresh?null:cached,stopAtMax})
}
module.exports={version,band,calculate,evaluate,replay,invokeForRetest:(text,dir)=>{if(!dir)throw Error('缺少复测目录');return invoke(text,false,dir)}}

'use strict'
// Optional fresh run, kept apart from the released scoring record and weights.
const fs=require('node:fs'),path=require('node:path'),M=require('./model.cjs'),B=require('./bench.cjs')
async function retest(directory){
 if(!directory)throw Error('请给出本次复测专用的结果目录。使用同一目录可以续跑。')
 const root=path.resolve(directory)
 if(root===__dirname)throw Error('请将复测结果保存在其他目录。')
 const manifest=path.join(root,'retest.lock')
 const job=M.hash([B.meta,M.params,M.system,require('./weights.json')])
 if(!fs.existsSync(root))fs.mkdirSync(root,{recursive:true,mode:0o700})
 if(!fs.existsSync(manifest)){
  if(fs.readdirSync(root).length)throw Error('复测需要空目录或本版本的续跑目录。')
  fs.writeFileSync(manifest,job,{flag:'wx'})
 }else if(fs.readFileSync(manifest,'utf8')!==job)throw Error('该目录中的样本或模型版本不同。')
 const dir=path.join(root,'requests')
 const E=require('./engine.cjs'),w=require('./weights.json')
 const records={},tips={}
 for(const c of B.meta.cases){
  const r=await E.invokeForRetest(c.text,dir)
  if(r.suggestions)tips[c.id]=r.suggestions
  records[r.inputId]=r.requests.map(({score,quotes,...call})=>({...call,provider:r.provider,inputId:r.inputId}))
  console.log(c.id,r.scores.join('/'),r.AI味,r.mode)
 }
 const src=B.prepare(records)
 const repeat=B.calibrate(src)
 const summary=src.map(r=>({id:r.id,target:r.target,score:B.median(B.values(r,w)),suggestions:tips[r.id]}))
 const fixed=B.check(summary,'score')
 fs.writeFileSync(path.join(root,'模型响应.json'),JSON.stringify(records,null,2))
 fs.writeFileSync(path.join(root,'复测结果.json'),JSON.stringify({fixed,summary,recalibration:repeat},null,2))
 console.log('当前权重命中 '+fixed.hits+'/'+fixed.total+'，候选权重命中 '+repeat.fitted.hits+'/'+repeat.total+'，分组留出命中 '+repeat.heldOut.hits+'/'+repeat.total+'。')
}
module.exports={retest}

'use strict'
const M=require('./model.cjs')
const limit=4000
// Keep all source offsets in UTF-16, matching textarea.setSelectionRange.
function split(text){
 if(typeof text!=='string')throw Error('请输入正文')
 if(text.length<=limit)return [{start:0,end:text.length}]
 const offsets=[0]
 for(const c of text)offsets.push(offsets.at(-1)+c.length)
 const n=offsets.length-1
 const parts=[]
 let i=0
 while(i<n){
  const remaining=n-i
  let j=Math.min(i+limit,n)
  if(remaining>limit){
   const target=Math.round(remaining/Math.ceil(remaining/limit))
   const min=Math.max(1,Math.floor(target*0.60))
   const max=Math.min(limit,remaining-1000)
   const window=text.slice(offsets[i],offsets[i+max])
   let best=-Infinity
   // Prefer an intact paragraph near the balanced target, leaving room for the tail.
   for(const m of window.matchAll(/(?:\r\n|[\r\n])(?:[ \t]*(?:\r\n|[\r\n]))*|[。！？!?…]+[”’」』》）】"']*|\.(?=\s)|[；;，、,：:]|[ \t]+/gu)){
    const pos=offsets[i]+m.index+m[0].length
    let a=i,b=i+max
    while(a<b){const k=(a+b)>>1;if(offsets[k]<pos)a=k+1;else b=k}
    if(a-i<min)continue
    const lines=(m[0].match(/\r\n|[\r\n]/g)||[]).length
    const rank=lines>=3?Math.min(lines,8)+2:lines>=2?5:lines?4:/[。！？!?….]/.test(m[0])?3:/\s/.test(m[0])?1:2
    const merit=rank*limit-Math.abs(a-i-target)
    if(merit>best){best=merit;j=a}
   }
   if(best===-Infinity)j=i+target
   if(text[offsets[j]-1]==='\r'&&text[offsets[j]]==='\n')j--
  }
  const start=offsets[i],end=offsets[j]
  parts.push({start,end})
  i=j
 }
 return parts
}
async function retryLimited(run,announce,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 const delays=[8,20,40]
 for(let i=0;;i++){
  try{return await run()}
  catch(e){
   if(!e.message.includes('HTTP 429')||i>=delays.length)throw e
   announce(delays[i])
   await wait(delays[i]*1000)
   announce(0)
  }
 }
}
async function assess(text,one,band,version,progress,retry=true){
 const parts=split(text)
 if(parts.length===1)return one(text)
 const chunks=[],skipped=[]
 const ready=[]
 for(const p of parts){
  const body=text.slice(p.start,p.end)
  const clean=M.clean(body)
  if(!/[\p{L}\p{N}]/u.test(clean)){skipped.push(p);continue}
  ready.push({...p,preview:Array.from(clean).slice(0,48).join(''),weight:Array.from(clean.replace(/\s/gu,'')).length})
 }
 if(!ready.length)throw Error('请先输入正文')
 let total=0,weighted=0
 for(const [i,p] of ready.entries()){
  const number=i+1
  const announce=wait=>progress?.({current:number,total:ready.length,wait})
  announce(0)
  let result
  const run=()=>one(text.slice(p.start,p.end))
  try{result=await (retry?retryLimited(run,announce):run())}
  catch(e){throw Error('第 '+number+' / '+ready.length+' 段评审中断。'+e.message)}
  const chunk={number,...p,...result}
  if(result.suggestions)chunk.suggestions=result.suggestions.map(x=>({...x,chunk:number,...(x.start==null?{}:{start:p.start+x.start})}))
  chunks.push(chunk)
  weighted+=p.weight*chunk.AI味
  total+=p.weight
 }
 const score=Math.round(weighted/total)
 const sorted=chunks.slice().sort((a,b)=>b.AI味-a.AI味||a.number-b.number)
 const summary={version,model:M.model,provider:M.provider,mode:'分段评审',inputId:M.hash([version,text]),
  AI味:score,band:band(score),aggregation:'各段中位数按有效字符数加权平均，四舍五入',totalWeight:total,
  chunkCount:chunks.length,chunkLimit:limit,highestChunk:sorted[0].number,chunks}
 if(skipped.length)summary.skipped=skipped
 if(score>20)summary.suggestions=sorted.flatMap(c=>c.suggestions||[]).slice(0,3)
 return summary
}
module.exports={split,assess,limit,retryLimited}

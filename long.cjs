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
// Regions may overlap. Offsets refer to the original string, not to cleaned text.
function plan(text){
 const blocks=split(text)
 const lines=[]
 for(const m of text.matchAll(/[^\r\n]*(?:\r\n|\n|\r|$)/g)){
  if(!m[0])continue
  const s=m[0].trim(),start=m.index+m[0].length-m[0].trimStart().length
  lines.push({s,start,end:start+s.length,index:m.index})
 }
 const lineAt=offset=>{
  let a=0,b=lines.length
  while(a<b){const m=(a+b)>>1;if(lines[m].index<=offset)a=m+1;else b=m}
  return Math.max(1,a)
 }
 const units=[],seen=new Set()
 function add(start,end,kind){
  const raw=text.slice(start,end),trim=raw.trim()
  if(!trim)return
  start+=raw.length-raw.trimStart().length
  for(const p of split(trim)){
   const piece=trim.slice(p.start,p.end),body=piece.trim()
   const from=start+p.start+piece.length-piece.trimStart().length,to=from+body.length
   const key=from+'-'+to
   if(!body||seen.has(key))continue
   const clean=M.clean(body)
   if(!/[\p{L}\p{N}]/u.test(clean))continue
   seen.add(key)
   units.push({kind,start:from,end:to,startLine:lineAt(from),endLine:lineAt(to-1),
    weight:Array.from(clean.replace(/\s/gu,'')).length,preview:Array.from(clean).slice(0,48).join('')})
  }
 }
 for(const p of blocks)add(p.start,p.end,blocks.length===1?'全文':'长文分块')
 const heads=[]
 const paragraphs=[]
 for(const l of lines){
  if(!l.s)continue
  const md=l.s.match(/^(#{1,6})\s+(.+)/)
  const title=(md?md[2]:l.s).replace(/^\*\*|\*\*$/g,'').trim()
  const seq=title.match(/^(?:第([一二三四五六七八九十百\d]+)[章节篇部分]+|(\d+(?:\.\d+)*|[一二三四五六七八九十百]+)(?:[、.．）)](?!\d)|\s+))\s*(.+)$/u)
  const numbered=seq&&title.length<=48&&!/[。！？!?；;]|\t| {2,}/.test(title)
  if(md||numbered){
   heads.push({...l,level:md?md[1].length:seq[1]?1:2,series:numbered?seq[1]?'chapter':'number':'',order:numbered?(seq[1]||seq[2]):''})
  }else paragraphs.push(l)
 }
 // A run of numbered headings is itself a readable passage, even in a short document.
 const stack=[]
 function close(end,level){
  while(stack.length&&stack.at(-1).level>=level)stack.pop().stop=end
 }
 for(const h of heads){close(h.start,h.level);stack.push(h)}
 close(text.length,0)
 for(let i=0;i<heads.length;){
  const first=heads[i]
  let j=i+1
  if(first.series)while(j<heads.length&&heads[j].level===first.level&&heads[j].series===first.series&&!/^(1|一)$/.test(heads[j].order))j++
  if(j>i+1){
   add(first.start,heads[j-1].stop,'连续小节')
   if(i===0&&/[\r\n]/.test(text.slice(0,first.start).trim()))add(0,first.start,'前文')
  }
  i=j
 }
 for(const h of heads)add(h.start,h.stop,'章节')
 for(const p of paragraphs)add(p.start,p.end,'自然段')
 if(!units.length)throw Error('请先输入正文')
 return units.map((u,i)=>({number:i+1,...u}))
}
function rank(a,b){return b.AI味-a.AI味||a.weight-b.weight||a.start-b.start}
function summarize(text,parts,done,band,version){
 const chunks=done.slice().sort((a,b)=>a.number-b.number)
 const ranked=done.slice().sort(rank),top=ranked[0]
 const location=c=>({number:c.number,kind:c.kind,startLine:c.startLine,endLine:c.endLine,AI味:c.AI味,scores:c.scores})
 const complete=chunks.length===parts.length
 const exact=complete||top.AI味===100
 const score=exact?top.AI味:null
 const review=ranked.filter(c=>c.AI味>=20)
 const summary={version,model:top.model,provider:top.provider,mode:'严格评审',inputId:M.hash([version,text]),
  AI味:score,band:exact?band(score):'未完成',passed:complete&&score<20,complete,highestObserved:top.AI味,
  aggregation:'各检测范围取三次中位数，全文取最高值',chunkCount:chunks.length,planned:parts.length,
  chunkLimit:limit,highestChunk:top.number,highest:location(top),scores:top.scores,reason:top.reason,quotes:top.quotes,signals:top.signals,wholeScore:chunks.find(c=>c.kind==='全文')?.AI味,
  review:review.map(c=>({...location(c),firstSuggestion:c.suggestions?.[0]})),chunks}
 if(top.AI味>20){
  const selected=[],quotes=new Set()
  for(const c of [top,...ranked.filter(c=>c.kind==="自然段"),...ranked]){
   const x=c.suggestions?.find(s=>!quotes.has(s.quote))
   if(x){selected.push(x);quotes.add(x.quote)}
   if(selected.length===3)break
  }
  summary.suggestions=selected
 }
 return summary
}
async function assess(text,one,band,version,progress,retry=true,options={}){
 const parts=plan(text)
 if(parts.length===1){
  progress?.({current:1,total:1,wait:0,kind:parts[0].kind,startLine:parts[0].startLine,endLine:parts[0].endLine})
  const result=await one(text)
  return {...result,passed:result.AI味<20,complete:true}
 }
 const done=[],memo=new Map()
 let top=null
 const queue=parts.map(p=>({...p,cached:options.cached?.(text.slice(p.start,p.end))||false}))
 queue.sort((a,b)=>Number(b.cached)-Number(a.cached)||a.number-b.number)
 for(const p of queue){
  if(!p.cached&&options.stopAtMax&&top?.AI味===100)break
  const body=text.slice(p.start,p.end)
  const announce=wait=>progress?.({current:done.length+1,total:parts.length,wait,kind:p.kind,startLine:p.startLine,endLine:p.endLine,
   highest:top?.AI味,highestLine:top?.startLine,highestEndLine:top?.endLine})
  announce(0)
  const run=()=>one(body)
  let result=memo.get(body)
  if(!result){
   try{result=await (retry?retryLimited(run,announce):run())}
   catch(e){
    const error=Error('第 '+p.startLine+'–'+p.endLine+' 行评审中断，已完成 '+done.length+' / '+parts.length+' 项。'+e.message)
    if(done.length)error.partial=summarize(text,parts,done,band,version)
    throw error
   }
   memo.set(body,result)
  }
  const {cached,...pos}=p
  const chunk={...pos,...result,passed:result.AI味<20}
  if(result.suggestions)chunk.suggestions=result.suggestions.map(x=>{
   const item={...x,chunk:p.number,startLine:p.startLine,endLine:p.endLine}
   if(x.start!=null){
    item.start=p.start+x.start
    const breaks=s=>(s.match(/\r\n?|\n/g)||[]).length
    item.startLine+=breaks(body.slice(0,x.start))
    item.endLine=item.startLine+breaks(x.original||x.quote)
   }
   return item
  })
  done.push(chunk)
  if(!top||rank(chunk,top)<0)top=chunk
 }
 return summarize(text,parts,done,band,version)
}
module.exports={split,plan,assess,limit,retryLimited}

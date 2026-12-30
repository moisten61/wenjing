'use strict'
const M=require('./model.cjs')
const F=require('./features.cjs')

// Editorial patterns select passages only after the score is final.
// Each rule has one editing purpose, an optional matching model dimension and a priority.
const patterns=[
 [6,13,/^(?:可以|不妨)请.{1,10}先看.{1,20}是否都?(?:含|包括|包含)/,'核对条件前绕了一层转述','去掉转述，直接列出需要逐项核对的内容。'],
 [6,14,/(?:写清|写明|注明|标明)([^，。]{2,22})，以及(.{1,22})是否([^。]{1,12})。?$/,'同一句混写了两项要求','把引用的依据和待确认的条件分开列出。'],
 [1,11,/^试着把.{2,70}(?:发给|交给|拿给)/,'用模拟操作引出问题','删去开头的演示动作，直接提出对方看完材料后还想知道的问题。'],
 [2,10,/(?:两种方式|两种情况|两条路径)都(?:应|要|可以|能)/,'两种情形共用一句笼统的要求','把两种情形分别列出来，保留共同的验收条件，逐项记录实测结果。'],
 [1,10,/^例如.{1,30}，可以把/,'先举例再安排写法','把例子中的具体材料提到句首，直接写它们用来核对什么。'],
 [6,12,/((?:这是|这部分是|本节是)[^。！？]{1,32}[，,])?(?:需要|应当|应该|务必|要|请)(?:重点|分别)?(?:写清|写明|写出|讲清|交代清楚|列出)[^。！？]{0,18}(?:点|项|方面|部分|内容)[。！：:]?/, '写作提示混进了正文','删去写作提示，标题后直接写第一项的具体做法。保留后面的条件和数字。'],
 [5,12,/(?:以避免|为避免|为了避免|以回应|为回应)[^。！？]{1,55}(?:质疑|争议|误解|误读)/,'句尾转向回应预想的质疑','删去末尾的动机说明，保留前面的事实。若需说明依据，补上实际采用的核查步骤。'],
 [5,11,/(?:不能|不意味|不等于|不足以|无法|不代表|并非).{1,65}(?:不能|不意味|不等于|不足以|无法|不代表|并非)/,'一句话连续排除多种解读','把共同的限制合写一次。先写观察到的结果，再交代数据来源和适用范围，保留影响结论的条件。'],
 [1,10,/(?:这里有一个.{0,10}(?:区别|问题|细节)|(?:有一个|这里有).{0,12}容易被忽略的.{1,8}|(?:值得注意|需要强调|让我停下来想|值得一提|需要指出)的?是.{0,10}|原因并不复杂)[：:]/,'先提醒读者注意，再进入内容','去掉冒号前的提示语，直接从后面的判断或例子写起。'],
 [1,9,/首先理解[：:]|先来看看|我们先来看|让我们一起来|接下来我们将/,'标题或开头先安排阅读步骤','删去引导语，让后面的问题或主题直接作标题。'],
 [2,9,/既要.{1,60}又要|一方面.{1,65}另一方面|既是.{1,60}又是/,'两项内容被写成对称句式','直接说两项要求各自适用的场景。若两项必须同时满足，保留这层关系。'],
 [7,9,/^[^；]{8,}；[^；]{8,}；[^；]{8,}/,'多个分句用分号串在一起','在执行者或操作对象改变处断句。每句交代谁做什么，以及结果交给谁使用。'],
 [6,9,/先列出.{1,48}再问|(?:把|将).{1,40}拆成.{1,8}问题/,'先讲如何拆解问题，再列出问题','把后面的具体问题提到前面，删去引出问题的步骤说明。'],
 [4,8,/(?:首先|其次|第[一二三四五六七八九十]+)[，,].{0,26}(?:必须|应当|要善于|要真正)/,'分条开头先列通用要求','从本段已有的一个具体场景写起，交代当事人在这种情况下怎么做，再删去重复的要求。'],
 [3,8,/(?:提供了依据|提供了参考|具有重要意义|奠定了.{0,6}基础|发挥.{0,5}重要作用|更有吸引力|很有吸引力|变得更重要|值得我们.{1,12})[。！]?$/,'用笼统的评价概括材料','保留具体做法或数据，删去泛泛的价值判断。需要评价时，写清哪项选择会因此改变。'],
 [3,8,/^(?:这两项发现|这两类|这两种|两者|这组对照|这一差异|这两项研究).{0,50}(?:分别|对应|决定了|提供了|揭示了)/,'把前文材料再概括一遍','将每项发现的含义紧接在相应证据后。结尾只保留比较后新增的判断。'],
 [3,7,/^(?:若|如果|即使|也许|即便|一旦).{4,70}(?:就可能|可能|仍需|仍然|就要|也会|却让|却能)/,'用条件句推演后果','把条件紧接在对应结果前面。同一前提下有多种后果时，只写一次前提，保留原有的不确定性。'],
 [2,7,/^.{0,42}负责.{1,24}[：:，,]|.{1,25}负责.{1,40}[，；].{1,24}负责/,'用职责标签介绍具体操作','让执行者直接作主语，接上具体动作和对象。后文已交代操作时，省去重复的分工概括。'],
 [0,10,/^以.{1,34}为例[，,]/,'几段用同一句式引出例子','保留例子和来源，把例子里的对象直接提到句首。'],
 [1,7,/^(?:例如|比如|举例来说)[，,].{1,24}(?:假设|如果|可以|可能|会)/,'例子前叠加了引导语','把例子的主体和场景放在句首，保留能区分假设与事实的措辞。'],
 [7,6,/(?:先|逐一|依次|逐项|分别|随后).{1,55}(?:再[按将把让用给由做对查看]|随后|分别|逐一|依次|最后|合并|再决定)/,'一句里连续标记操作顺序','保留影响结果的先后关系。按操作对象分句，同一对象的连续动作只交代一次顺序。'],
 [1,6,/^(?:因此|所以|总而言之|归根结底|综上所述|换句话说|由此可见|总的来说|总之)[，,]/,'先用总结语提示结论','试着直接从结论写起。若因果关系依赖前文，点明支撑它的那项事实。'],
 [0,6,/(?:first and foremost|in today.s .{0,35}world|it is (?:important|worth|crucial) to (?:note|mention|remember)|in conclusion|to sum up|it is worth noting)/i,'开头用通用提示语引出观点','去掉开场提示，直接陈述后面的主张，保留原句的范围和语气。']
]
const steps=[
 '把这段最具体的事实移到开头，删去与相邻段落重复的引入或总结。',
 '保留实质问题，省去问题前的阅读提示，直接接上答案或例子。',
 '核对并列项各自增加的信息，合并重复部分，保留必要的比较条件。',
 '检查收尾句是否增加了新信息。若只重复前句，就让段落停在具体结果上。',
 '把抽象评价换成文中已有的动作、对象或可观察的变化。没有依据的评价可以删去。',
 '把限定条件放回对应结论旁边，同一条限制只说一次。',
 '将写作要求移到提纲，正文直接陈述已完成的工作和结果。',
 '补出动作的执行者和对象。操作对象改变时另起一句，保留原有术语。'
]
function advice(text,score,winner,breakdown){
 if(score<=20)return {}
 const clean=M.clean(text)
 const picks=[],seen=new Set()
 const rows=Array.from(clean.matchAll(/[^。！？\n]+[。！？]?/gu),m=>({s:m[0].trim().replace(/^[”’」』]+/u,''),at:m.index+m[0].length-m[0].trimStart().replace(/^[”’」』]+/u,'').length}))
 const candidates=[]
 const examples=rows.filter(r=>/^以.{1,34}为例[，,]/.test(r.s))
 const repeatedIf=rows.filter(r=>/^(?:若|如果|即使|也许|即便|一旦)/.test(r.s)).length>=2
 for(const row of rows){
  if(!row.s||row.s.length<5)continue
  const cited=winner.quotes.some(q=>q.includes(row.s))
  for(const [dim,rank,rx,issue,action] of patterns){
   const hit=rx.exec(row.s)
   if(!hit)continue
   if(issue.startsWith('几段')&&examples.length<2)continue
   if(issue.startsWith('用条件')&&!repeatedIf)continue
   if(issue.startsWith('一句里')&&row.s.length<25)continue
   const priority=rank+(cited?1:0)+winner.levels[dim]*0.5
   candidates.push({...row,cited,priority,dim,issue,action,focus:hit.index})
  }
 }
 candidates.sort((a,b)=>b.priority-a.priority||a.at-b.at)
 function add(row){
  let {s,at,issue,action,focus=0}=row
  const start=Math.max(0,focus-36)
  if(s.length>160){s=Array.from(s.slice(start)).slice(0,150).join('');at+=start}
  if(start&&/^[\uDC00-\uDFFF]/.test(s)){s=s.slice(1);at++}
  const item={quote:s,issue,action}
  let raw=text.indexOf(s)
  if(raw<0){
   // Keep the full excerpt when links or formatting interrupt its source range.
   for(const hit of text.matchAll(/[^。！？\r\n]+[。！？]?/gu)){
    if(M.clean(hit[0])!==s)continue
    raw=hit.index
    item.original=hit[0]
    break
   }
  }
  if(raw>=0)item.start=raw
  // Keep the model output fixed and mask this excerpt to identify associated positive text features.
  const mask=s.replace(/[A-Za-z]+|[\p{L}\p{N}]/gu,m=>/^[A-Za-z]/.test(m)?'x':'□'.repeat(m.length))
  const without=F.features(clean.slice(0,at)+mask+clean.slice(at+s.length),winner)
  const linked=[3,4].filter(i=>breakdown[i].effect>0&&breakdown[i].value-without[i]>1e-8).map(i=>breakdown[i].name)
  item.basis=linked.length?'原文统计 · '+linked.join('、'):row.cited?'模型引文 · 本地编辑规则':'本地编辑规则'
  picks.push(item)
 }
 for(const row of candidates){
  if(seen.has(row.issue)||picks.some(p=>row.s.includes(p.quote)))continue
  if(row.issue.startsWith('几段')){
   const topics=examples.slice(0,2).map(x=>x.s.match(/^以(.{1,34}?)为例/)[1].trim())
   row.action='“'+topics[0]+'”和“'+topics[1]+'”都用“以……为例”引入。保留来源，直接写各自的做法。'
  }
  if(row.issue.startsWith('句尾转向')&&/模型筛选|测试集|调参/.test(row.s)){
   const tasks=row.s.match(/\d+\s*个任务/)?.[0]
   row.action='删去回应质疑的尾句，保留'+(tasks?'“'+tasks+'”':'任务数量')+'。分别列明模型筛选和最终评估使用的任务，写清两者的重合范围。'
  }
  if(row.issue.startsWith('写作提示')&&row.s.includes('：')){
   const tail=row.s.split('：').at(-1)
   const next=rows.find(x=>x.at>row.at&&x.s.length<=110)
   if(tail&&next&&/写清|写明|讲清/.test(tail))row.action='删去标题后的写作提示，直接从分项内容写起。首句可用“'+next.s+'”'
  }
  if(row.issue.startsWith('一句里')&&row.s.includes('；')){
   const first=row.s.split('；')[1].split(/[，。]/)[0]
   if(first.length<=32)row.action='把分号改成句号，从“'+first+'”另起一句。保留原有的操作顺序和条件。'
  }
  if(row.issue.startsWith('用职责')&&row.s.includes('负责定位')&&row.s.includes('交给')){
   row.action='把“负责定位”改成“用……定位”，再把“交给”后面的执行者提到第二句开头，写明它判断什么。'
  }
  if(row.issue.startsWith('用职责')&&/负责.{1,24}：/.test(row.s)){
   const [name,rest]=row.s.split('负责')
   const body=rest.split('：')[1]
   if(name.length<32&&body?.startsWith('模型')&&body.length<110)row.action='把“'+name.trim()+'”直接接到操作前。可改为“'+name.trim()+' '+body.slice(2)+'”'
  }
  if(row.issue==='核对条件前绕了一层转述'){
   const m=row.s.match(/^.*?先看(.+?)是否(都?(?:含|包括|包含))([^。]+)。(?:$)/)
   if(m)row.action='把要核对的内容直接写成问题。可改为“'+m[1]+'是否'+m[2]+m[3]+'？”'
  }
  if(row.issue==='同一句混写了两项要求'){
   const m=row.s.match(/(?:写清|写明|注明|标明)([^，。]{2,22})，以及(.{1,22})是否([^。]{1,12})。?$/)
   if(m)row.action='分成两项填写。“'+m[1]+'”列实际名称，“'+m[2]+'是否'+m[3]+'”按核对结果填写。'
  }
  seen.add(row.issue);add(row)
  if(picks.length===3)break
 }
 if(!picks.length){
  const i=winner.levels.indexOf(Math.max(...winner.levels))
  const q=[...winner.quotes].sort((a,b)=>b.length-a.length)[0]||clean
  const s=q.split(/(?<=[。！？])|\n/).sort((a,b)=>b.length-a.length)[0]
  const row={s,at:clean.indexOf(s),cited:true}
  if(winner.levels[i]>0){
   row.issue='复核「'+M.dims[i]+'」的写法'
   row.action=steps[i]
  }else{
   row.issue='复核这处表述是否重复'
   row.action='对照上下文，保留本句独有的事实、条件和术语。若信息已经完整且没有重复，保留原句。'
  }
  add(row)
 }
 return {suggestions:picks}
}
module.exports={advice}

'use strict'
const M=require('./model.cjs')
// Marker families use only surface form. No document IDs, subjects or expected intervals.
const families=[
 ['写作要求',/写清|写出|给出|需要说明|交代清楚|说明.{0,8}如何|逐项|逐条|分别说明|从哪|应该如何|需要明确|应当指出|如何判断|怎样判断|分成.{1,4}步|拆成|首先理解/g],
 ['程序连接',/再[按将把让用给由做对查看]|随后|分别|逐一|依次|最后|首先|其次|进一步|同时|以下|合并|从而|基于|从.{1,7}到.{1,7}[，。]/g],
 ['条件推演',/若|如果|即使|倘若|一旦|即便|否则|是否|仍[需然能可有]|可能|就能|就要|可以先|才[会能有]|未必|假设|也许/g],
 ['边界限定',/不代表|不等于|不能|不意味|无法|不必然|尚未|仍需|仅供|不足以|以避免|不一定|取决于|值得注意|更准确|但这|关键/g],
 ['解释与归纳',/对应|意味着|说明了|表明|负责|从而|有助于|效果|作用|提供|带来|收益|结果|影响|改善|有效|避免|帮助|实现|对.{1,9}来说/g],
 ['选择与对比',/相比|同样|(?:一类|一是|一方面|一种)|二是|不[是仅只]|而[是且]|[也又]要|更[能加好]|或者|一共|以及|分为|而言/g],
 ['自然语气',/啦|呢|啊|哈|哇|嘛|吧|呀|呗|罢了|居然|那时候|这几年|前几天|上次|上一次|前阵子|当时|好在|原来|真是|说起|其实|到底|简直|当年|正好|反正|一下子|终于|搞[了个得定]|几乎|仿佛|何况/g],
 ['时体助词',/了|过了|着|而已|起来|下来|出去|回来|过去了/g],
 ['指向当事人',/他们|他[的在就]|她[的在就]|你们|自己|咱们|本人|朋友|大家|我[们上在跟把还才又]/g],
 ['操作指示',/单击|点击|菜单|入口|登录|权限|选项卡|请[联参点查]|按钮|界面|页面|打开|输入框|开关|复选框/g],
]
const tests=[
 ['强调后分条',s=>/(?:以下|下列|主要|必须|可以|需要|分成|分为|拆成|先|从|包括|如下|核心).{0,20}[一二三四五六七八九几\d]+(?:个|项|点|步|类|种|方面|件)/.test(s)],
 ['编辑性措辞',s=>/(?:写清|写明|梳理|先说|列出|拆成|讲清|交代清楚|核查步骤|先看|关键的区别|先理解|需要强调|值得注意|值得关注|值得一提|更准确|容易被忽略|说明了什么|需要提醒)/.test(s)],
 ['面向用户的指令',s=>/(?:如[果有]|若)[^。！？!?；;.\n]{0,35}请[^。！？!?；;.\n]{0,20}(?:确认|检查|联系|参考|访问|选择|单击)|(?:点击|单击|选项卡|菜单|按钮)[^。！？!?；;.\n]{0,22}(?:即可|打开|进入|选择|输入|设置|查看)|请参[考阅见]/.test(s)],
 ['连续条件推演',s=>(s.match(/(?:若|即使|一旦|如果|也许|假设|即便|当.{1,12}时)[^。？！\n]{3,65}(?:可能|还|仍|就|会|也|更|则|继续|需要|可以|却)/g)||[]).length>=2],
 ['分工归纳',s=>(s.match(/(?:负责|对应|分别|用于|作用|依次|各自|一方面|另一方面|前者|后者|用来|有助于|带来|转化为)/g)||[]).length>=2],
 ['多次段尾推论',s=>s.split('\n').filter(l=>/(?:可能|有助|同时|值得|影响|更|才|就能|从而|之所以|就要|仍|因此|决定|这也|提升|提供|需要|以便|以避免|也会|也让|方便)[^。！？]{1,55}。$/.test(l)).length>=3],
 ['演说式复现',s=>/(.{2,5})(?:[^，。]{1,28}，)\1[^，。]{1,28}，\1/u.test(s)&&/(?:呢|呀|嘛|罢了|大家|朋友|同志|有的人|好在|事情|人家|时候|你们|他们|他说|我说)/.test(s)],
 ['个性化语气',s=>(s.match(/(?:有意思|好玩|那时候|前阵子|讨厌|真是|有些人|一向|原来|想想|譬如|比方|倒是|顶多|这么|那个|真糟|只好|搞|仿佛|竟然|纵然|恰好|何况|很久|三更|忽然|无一例外|到底|随便|动不动|好在|反正|哈|呢|呀|呗|罢了|大概|说来|恐怕|究竟)/g)||[]).length>=2],
 ['口头问答',s=>(s.match(/[吗呢吧][？?！]|(?:有人|人们|很多人|有些人|都)说|说过|说道|谈到/g)||[]).length>=3],
 ['平衡式议论',s=>(s.match(/不仅|既要|一方面|另一方面|既是|又是|不只是|也要|必须|面对|一名|与此同时|尤其是|在于|以便|应当|有利于/g)||[]).length>=5],
 ['连续反限定',s=>(s.match(/不能|不意味|不等于|不能据此|不代表|无法|并非|仅仅|不足以|不一定|不能视为/g)||[]).length>=3],
]
const labels=['模型综合强度','模型设限和写作指令','行文类型','程序与解释用语','提纲和推论结构','自然语气与时体','操作或口述语境']
function features(t,r){
 const s=M.clean(t)
 const count=s.replace(/[A-Za-z]+/g,'a').replace(/\s/g,'').length
 const freq=families.map(([,rx])=>Math.min(2,Math.log1p((s.match(rx)||[]).length*100/(count+120))))
 const group=['自然叙述','原生论辩','实用说明','直接研究'].includes(r.profile)?-1:r.profile==='混合'?0:1
 const [intro,editor,manual,conditional,roles,endings,speech,tone,qa,balanced,bounds]=tests.map(([,test])=>Number(test(s)))
 const [requirements,steps,ifThen,limits,explain,compare,voice,aspect,person,ui]=freq
 const v=r.levels.slice().sort((a,b)=>b-a)
 return [(4*v[0]+3*v[1]+2*v[2]+v[3])/20,(r.levels[5]+r.levels[6]+r.levels[7])/4,group,
  (requirements+steps+ifThen+limits+explain+compare)/2,
  (intro+editor+conditional+roles+endings+balanced+bounds)/2,
  -(voice+aspect+person/2+ui/2),-(speech+tone+qa+2*manual)]
}
function dot(a,b){return a.reduce((s,x,i)=>s+x*b[i],0)}
function predict(t,r,coef){
 const f=features(t,r)
 return Math.round(100/(1+Math.exp(-dot([1,...f],coef))))
}
// Describe only markers that contribute to the two positive text features.
function signals(text,breakdown){
 const s=M.clean(text)
 const words=breakdown[3].effect>0?families.slice(0,6).flatMap(([name,rx])=>{
  const hits=s.match(rx)||[]
  return hits.length?[{name,count:hits.length,examples:[...new Set(hits)].slice(0,3)}]:[]
 }):[]
 const structure=breakdown[4].effect>0?tests.filter(([,check],i)=>(i<6||i>=9)&&check(s)).map(([name])=>name):[]
 return {words,structure}
}
module.exports={features,labels,predict,dot,signals}


#!/usr/bin/env node
'use strict'
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto')
const file=name=>path.join(__dirname,name)
function verify(){
 const files=JSON.parse(fs.readFileSync(file('version.lock'),'utf8'))
 for(const [name,sum] of Object.entries(files)){
  if(crypto.createHash('sha256').update(fs.readFileSync(file(name))).digest('hex')!==sum)
   throw Error('文件与锁定版本不符，请从原始压缩包恢复 '+name)
 }
}
verify()
const M=require('./model.cjs'),E=require('./engine.cjs')
function serve(open){
 const html=fs.readFileSync(file('AI味.html'))
 let busy=false,progress=null
 const server=http.createServer(async(req,res)=>{
  const origin='http://127.0.0.1:'+server.address().port
  function send(code,body,page=false){
   res.writeHead(code,{'Content-Type':(page?'text/html':'application/json')+'; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src data:; frame-ancestors 'none'; base-uri 'none'"})
   res.end(page?body:JSON.stringify(body))
  }
  if('http://'+req.headers.host!==origin)return send(403,{error:'无效主机'})
  if(req.method==='GET'&&req.url==='/')return send(200,html,true)
  if(req.method==='GET'&&req.url==='/guide.html')return send(200,fs.readFileSync(file('guide.html')),true)
  if(req.method==='GET'&&req.url==='/MetaBench.html')return send(200,fs.readFileSync(file('MetaBench.html')),true)
  if(req.method==='GET'&&req.url==='/status')return send(200,{version:E.version,model:M.model,provider:M.provider,progress})
  if(req.method!=='POST'||!['/judge','/case'].includes(req.url)||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{error:'无效请求'})
  if(busy)return send(429,{error:'请等上一条评审结束。'})
  busy=true
  try{
   let body='';req.setEncoding('utf8')
   for await(const chunk of req){body+=chunk;if(body.length>12000000)return send(413,{error:'请求超过网页容量，请改用命令行读取正文文件。'})}
   const obj=JSON.parse(body)
   if(req.url==='/case'){
    const c=require('./MetaBench.json').cases.find(t=>t.id===obj.id)
    if(!c)throw Error('样本编号无效')
    return send(200,{text:c.text,result:E.replay(c.text)})
   }
   if(Object.keys(obj).some(k=>k!=='text'))throw Error('只接受正文')
   send(200,await E.evaluate(obj.text,{onProgress:p=>{progress=p}}))
  }catch(e){send(400,{error:e.message,partial:e.partial})}finally{busy=false;progress=null}
 })
 server.listen(0,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port+'/'
  console.log(url)
  console.log('文镜 · '+E.version+' 已启动。按 Control+C 关闭本机服务。')
  if(open&&process.platform==='darwin')require('node:child_process').execFile('/usr/bin/open',[url])
 })
}
async function main(){
 const args=process.argv.slice(2)
 if(args[0]==='--serve'||args[0]==='--open')return serve(args[0]==='--open')
 const print=x=>console.log(JSON.stringify(x,null,2))
 if(args[0]==='--retest')return require('./retest.cjs').retest(args[1])
 if(args[0]==='--audit')return print(require('./bench.cjs').audit())
 if(args[0]==='--benchmark'||args[0]==='--calibrate'){
  const summary=require('./bench.cjs').audit()
  if(JSON.stringify(summary)!==JSON.stringify(require('./校准结果.json')))throw Error('复算与锁定报告不一致')
  console.table(summary.rows.map(r=>({编号:r.id,样本:r.title,目标:r.target.join('–'),校准前:r.baseline,校准后:r.AI味,分组留出:r.held,区间偏差:r.deviation})))
  console.log(summary.bench+' · '+summary.model+' · '+summary.requests+' 条响应')
  console.log('固定权重已复现。校准集命中 '+summary.fitted.hits+'/'+summary.total+'，分组留出命中 '+summary.heldOut.hits+'/'+summary.total+'。')
  return
 }
 if(args[0]==='--help'||(!args.length&&process.stdin.isTTY))return console.log('node run.cjs [--fresh] [--stop-at-max] 正文.txt\nnode run.cjs --case A11\nnode run.cjs --calibrate\nnode run.cjs --retest 复测目录\nnode run.cjs --serve\nnode run.cjs --audit')
 if(args[0]==='--case'||args[0]==='--replay'){
  const c=require('./MetaBench.json').cases.find(t=>t.id===args[1])
  if(!c)throw Error('样本编号无效')
  return print(E.replay(c.text))
 }
 const fresh=args.includes('--fresh'),stopAtMax=args.includes('--stop-at-max')
 for(const flag of ['--fresh','--stop-at-max'])if(args.includes(flag))args.splice(args.indexOf(flag),1)
 if(args[0]?.startsWith('--')||args.length>1)throw Error('仅接受正文文件或标准输入。用 --help 查看用法。')
 const text=fs.readFileSync(args[0]&&args[0]!=='-'?args[0]:0,'utf8')
 print(await E.evaluate(text,{fresh,stopAtMax,onProgress:({current,total,wait,kind,startLine,endLine,highest})=>{
  if(process.stderr.isTTY)console.error('正在评审第 '+current+' / '+total+' 项 · '+kind+' '+startLine+'–'+endLine+' 行'+(highest==null?'':' · 当前最高 '+highest)+(wait?'，限流后等待 '+wait+' 秒重试':''))
 }}))
}
if(require.main===module)main().catch(e=>{if(e.partial)console.log(JSON.stringify(e.partial,null,2));console.error(e.message);process.exitCode=1})

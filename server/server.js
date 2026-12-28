const http=require('http'),fs=require('fs'),path=require('path');
const PORT=8787,LMS='http://127.0.0.1:1234/v1/chat/completions';
const MAX=50,PARALLEL=+process.env.PARALLEL||1;
const crypto=require('crypto');
const KEY=fs.readFileSync(path.join(__dirname,'cle.txt'),'utf8').trim();
if(KEY.length<32)throw Error('cle.txt invalide');
const hash=s=>crypto.createHash('sha256').update(s).digest();
const authorized=req=>crypto.timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+KEY));
const file=n=>path.join(__dirname,n);
const SYSTEM=fs.readFileSync(file('system-prompt.txt'),'utf8');
const schema={type:'object',properties:{thought:{type:'string'},action:{type:'string',enum:['goto','click','type','scroll','back','read','new_tab','switch_tab','close_tab','note','wait','ask_user','handover','done']},
  url:{type:'string'},id:{type:'integer'},text:{type:'string'},submit:{type:'boolean'},direction:{type:'string'},offset:{type:'integer'},tab:{type:'integer'},seconds:{type:'integer'},question:{type:'string'},reason:{type:'string'},answer:{type:'string'}},required:['thought','action']};
let pending=0,active=0;const waiting=[];
async function slot(job){
  if(active>=PARALLEL)await new Promise(r=>waiting.push(r));else active++;
  try{return await job()}finally{const next=waiting.shift();next?next():active--}
}
async function generate(messages){
  const r=await fetch(LMS,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(300000),
    body:JSON.stringify({model:'orion',temperature:0.3,max_tokens:4000,stream:false,
      response_format:{type:'json_schema',json_schema:{name:'action',schema}},
      messages:[{role:'system',content:SYSTEM},...messages]})});
  const d=await r.json();
  if(!r.ok)throw Error(d.error?.message||d.error||'Erreur LM Studio');
  const m=d.choices[0].message;
  const raw=(m.content||m.reasoning_content||'').replace(/<think>[\s\S]*?<\/think>/g,'');
  return{content:raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1),tokens:d.usage?.total_tokens||0};
}
http.createServer(async(req,res)=>{
  const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,Authorization'});res.end(JSON.stringify(o))};
  try{
    if(req.method==='OPTIONS')return send(200,{});
    if(!authorized(req))return send(401,{error:'Clé refusée'});
    if(req.url!=='/v1/chat'||req.method!=='POST')return send(404,{error:'Introuvable'});
    if(pending>=MAX)return send(503,{error:'Serveur occupé'});
    pending++;
    try{
      let body='';
      for await(const c of req){body+=c;if(body.length>60000)return send(413,{error:'Requête trop grande'})}
      const messages=JSON.parse(body).messages.slice(-12).filter(m=>['user','assistant'].includes(m.role))
        .map(m=>({role:m.role,content:String(m.content)}));
      send(200,await slot(()=>res.destroyed?{}:generate(messages)));
    }finally{pending--}
  }catch(e){console.error(e.message);send(500,{error:'Erreur du serveur'})}
}).listen(PORT,'127.0.0.1',()=>console.log('API Orion prête. Laissez cette fenêtre ouverte.'));

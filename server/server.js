const http=require('http'),fs=require('fs'),path=require('path');
const PORT=8787,LMS='http://127.0.0.1:1234/v1/chat/completions';
const MAX=50,PARALLEL=+process.env.PARALLEL||1;
const crypto=require('crypto'),{execFile}=require('child_process');
const KEY=fs.readFileSync(path.join(__dirname,'cle.txt'),'utf8').trim();
if(KEY.length<32)throw Error('cle.txt invalide');
const hash=s=>crypto.createHash('sha256').update(s).digest();
const authorized=req=>crypto.timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+KEY));
const file=n=>path.join(__dirname,n);
const SYSTEM=fs.readFileSync(file('system-prompt.txt'),'utf8');
const act={type:'object',properties:{action:{type:'string',enum:['goto','click','type','scroll','back','read','inspect','new_tab','switch_tab','close_tab','note','forget','todo_add','todo_done','say','wait','ask_user','handover','done']},
  url:{type:'string'},id:{type:'integer'},text:{type:'string'},submit:{type:'boolean'},direction:{type:'string'},offset:{type:'integer'},tab:{type:'integer'},seconds:{type:'integer'},question:{type:'string'},reason:{type:'string'},answer:{type:'string'}},required:['action']};
const schema={type:'object',properties:{pensee:{type:'string',maxLength:300},actions:{type:'array',items:act,minItems:1,maxItems:5}},required:['pensee','actions']};

/* Limite : 50 000 millions de tokens par IP et par tranche de 5 h */
const LIMIT=50_000_000_000,SPAN=5*3600*1000;
let usage={};
try{usage=JSON.parse(fs.readFileSync(file('usage.json'),'utf8'))}catch{}
/* Tailscale Funnel transmet la vraie adresse dans X-Forwarded-For */
const ipOf=req=>String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').at(-1).trim();
function account(ip){
  for(const k in usage)if(!usage[k]?.start||Date.now()-usage[k].start>=SPAN)delete usage[k];
  return usage[ip]||={start:Date.now(),used:0};
}
const quota=u=>({used:u.used,limit:LIMIT,reset:u.start+SPAN});
let pending=0,active=0;const waiting=[];
async function slot(job){
  if(active>=PARALLEL)await new Promise(r=>waiting.push(r));else active++;
  try{return await job()}finally{const next=waiting.shift();next?next():active--}
}
async function generate(messages,ip){
  const r=await fetch(LMS,{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(300000),
    body:JSON.stringify({model:'orion',temperature:0.4,top_p:0.8,top_k:20,max_tokens:2500,stream:false,
      reasoning_effort:'none',chat_template_kwargs:{enable_thinking:false},
      response_format:{type:'json_schema',json_schema:{name:'action',schema}},
      messages:[{role:'system',content:SYSTEM},...messages]})});
  const d=await r.json();
  if(!r.ok)throw Error(d.error?.message||d.error||'Erreur LM Studio');
  const m=d.choices[0].message;
  const raw=(m.content||m.reasoning_content||'').replace(/<think>[\s\S]*?<\/think>/g,'');
  const u=account(ip);u.used+=d.usage?.total_tokens||0;fs.writeFileSync(file('usage.json'),JSON.stringify(usage));
  return{content:raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1),...quota(u)};
}
/* Synthèse vocale : edge-tts (le texte est envoyé au service vocal de Microsoft) */
const VOICE=process.env.VOICE||'fr-FR-DeniseNeural';
let speaking=0;
function tts(text){
  const out=file(`voix-${crypto.randomUUID()}.mp3`);
  return new Promise((ok,ko)=>execFile('python',['-m','edge_tts','--voice',VOICE,'--text='+text,'--write-media',out],{timeout:45000,windowsHide:true},
    e=>{try{if(e)throw e;ok(fs.readFileSync(out).toString('base64'))}catch(x){ko(x)}finally{fs.rm(out,{force:true},()=>{})}}));
}
http.createServer(async(req,res)=>{
  const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,Authorization'});res.end(JSON.stringify(o))};
  try{
    if(req.method==='OPTIONS')return send(200,{});
    if(!authorized(req))return send(401,{error:'Clé refusée'});
    if(req.url==='/v1/tts'&&req.method==='POST'){
      if(speaking>=3)return send(503,{error:'Voix occupée'});
      let body='';
      for await(const c of req){body+=c;if(body.length>10000)return send(413,{error:'Texte trop long'})}
      const text=String(JSON.parse(body).text||'').trim().slice(0,1000);
      if(!text)return send(400,{error:'Texte vide'});
      speaking++;
      try{return send(200,{audio:await tts(text)})}finally{speaking--}
    }
    if(req.url!=='/v1/chat'||req.method!=='POST')return send(404,{error:'Introuvable'});
    const ip=ipOf(req),u=account(ip);
    if(u.used>=LIMIT)return send(429,{error:'Limite de tokens atteinte',...quota(u)});
    if(pending>=MAX)return send(503,{error:'Serveur occupé'});
    pending++;
    try{
      let body='';
      for await(const c of req){body+=c;if(body.length>200000)return send(413,{error:'Requête trop grande'})}
      const messages=JSON.parse(body).messages.slice(-9).filter(m=>['user','assistant'].includes(m.role))
        .map(m=>({role:m.role,content:String(m.content)}));
      send(200,await slot(()=>res.destroyed?{}:generate(messages,ip)));
    }finally{pending--}
  }catch(e){console.error(e.message);send(500,{error:'Erreur du serveur'})}
}).listen(PORT,'127.0.0.1',()=>console.log('API Orion prête. Laissez cette fenêtre ouverte.'));

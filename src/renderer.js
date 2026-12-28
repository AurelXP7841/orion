const $=id=>document.getElementById(id);
const HOME='https://www.bing.com/';
const load=(k,d)=>{try{return JSON.parse(localStorage[k])??d}catch{return d}};
let tabs=[],active,nextId=1,history=[],steps=[],task='',current='',running=false,abort,answer,runId=0;
let notes=load('notes',[]),todos=load('todos',[]),chat=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
/* Mise en forme des réponses (gras, italique, code, titres, citations), sans innerHTML */
const MARK=/\*\*\*(?=\S)(.+?\S)\*\*\*|\*\*(?=\S)(.*?\S)\*\*|\*(?=[^\s*])([^*\n]*?[^\s*])\*|`([^`\n]+)`/g;
function rich(el,text){
  let last=0;
  for(const m of text.matchAll(MARK)){
    const node=document.createElement(m[1]?'strong':m[2]?'strong':m[3]?'em':'code');
    el.append(text.slice(last,m.index));
    if(m[4])node.textContent=m[4];
    else if(m[1]){const i=document.createElement('em');rich(i,m[1]);node.append(i)}
    else rich(node,m[2]||m[3]);
    el.append(node);last=m.index+m[0].length;
  }
  el.append(text.slice(last));
}
function format(el,text){
  const lines=text.split('\n');
  lines.forEach((line,i)=>{
    const m=line.match(/^(#{1,6}|>)\s+(.*)$/),box=m?document.createElement('span'):el;
    if(m){box.className=m[1]==='>'?'quote':'title';el.append(box)}
    rich(box,m?m[2]:line);
    if(!m&&i<lines.length-1)el.append('\n');
  });
}
/* Les étapes consécutives sont regroupées dans un bloc repliable */
function step(text){
  let box=$('log').lastElementChild;
  if(!box?.classList.contains('activity')){
    box=document.createElement('details');box.className='activity';box.count=0;
    box.append(document.createElement('summary'),document.createElement('ol'));$('log').append(box);
  }
  const [summary,ol]=box.children;let li=ol.lastElementChild;
  if(li?.dataset.text===text)li.textContent=`${text} × ${++li.dataset.n}`;
  else{li=document.createElement('li');li.dataset.text=text;li.dataset.n=1;li.textContent=text;ol.append(li)}
  box.count++;summary.textContent=`${box.count} étape${box.count>1?'s':''} · ${text}`;
}
function bubble(text,cls){
  if(cls==='step')step(text);
  else{const d=document.createElement('div');d.className=cls;cls==='bot'?format(d,text):d.textContent=text;$('log').append(d)}
  $('hero').hidden=true;$('scroll').scrollTop=$('scroll').scrollHeight;
}
function log(text,cls='step'){
  chat.push([cls,text]);if(chat.length>200)chat.shift();
  if(cls==='user'&&!conv.title){conv.title=text.replace(/\s+/g,' ').slice(0,60);$('heading').textContent=conv.title}
  conv.updated=Date.now();saveConvs();renderConvs();bubble(text,cls);
}

/* Conversations */
let convs=load('convs',[]),conv,editing,removing;
if(!convs.length){
  const old=load('chat',[]),m=load('mission',{});
  if(old.length)convs=[{id:Date.now(),title:(old.find(c=>c[0]==='user')?.[1]||'Discussion précédente').slice(0,60),updated:Date.now(),chat:old,...m}];
}
function saveConvs(){
  for(;;)try{localStorage.convs=JSON.stringify(convs);localStorage.conv=conv.id;return}
  catch{const old=[...convs].sort((a,b)=>a.updated-b.updated).find(c=>c!==conv);if(!old)return;convs=convs.filter(c=>c!==old)}
}
function openConv(c){
  if(running)stop();else if(held)resume();
  conv=c;chat=c.chat;task=c.task||'';current=c.current||'';steps=c.steps||[];history=c.history||[];
  $('log').textContent='';$('hero').hidden=!!chat.length;$('heading').textContent=c.title||'Nouvelle discussion';
  for(const [cls,text] of chat)bubble(text,cls);
  saveConvs();renderConvs();
}
function newConv(){
  let c=convs.find(x=>!x.chat.length);
  if(!c){c={id:Date.now(),title:'',updated:Date.now(),chat:[]};convs.push(c)}
  editing=removing=null;$('search').value='';openConv(c);$('task').focus();
}
function deleteConv(c){
  if(c===conv&&running)stop();
  convs=convs.filter(x=>x!==c);removing=null;
  if(c!==conv){saveConvs();renderConvs();return}
  const next=[...convs].sort((a,b)=>b.updated-a.updated)[0];
  next?openConv(next):newConv();
}
function age(t){
  const days=Math.round((new Date().setHours(0,0,0,0)-new Date(t).setHours(0,0,0,0))/864e5);
  return days<=0?'Aujourd’hui':days===1?'Hier':days<7?'7 derniers jours':'Plus ancien';
}
function button(label,title,fn,cls=''){const b=document.createElement('button');b.textContent=label;b.title=title;b.className=cls;b.onclick=fn;return b}
function renderConvs(){
  if(editing&&$('convs').querySelector('input'))return; /* ne pas interrompre un renommage */
  const q=$('search').value.trim().toLowerCase();let group='';
  $('convs').textContent='';
  for(const c of [...convs].sort((a,b)=>b.updated-a.updated)){
    if(q&&!`${c.title} ${c.chat.filter(m=>m[0]!=='step').map(m=>m[1]).join(' ')}`.toLowerCase().includes(q))continue;
    if(age(c.updated)!==group){group=age(c.updated);const h=document.createElement('h2');h.textContent=group;$('convs').append(h)}
    const row=document.createElement('div');row.className='conv'+(c===conv?' on':'');
    if(c===editing){
      const input=document.createElement('input');input.value=c.title;input.maxLength=60;
      const end=keep=>{if(editing!==c)return;editing=null;if(keep&&input.value.trim())c.title=input.value.trim();if(c===conv)$('heading').textContent=c.title||'Nouvelle discussion';saveConvs();renderConvs()};
      input.onkeydown=e=>{if(e.key==='Enter'){end(true)}else if(e.key==='Escape')end(false)};
      input.onblur=()=>end(true);
      row.append(input);$('convs').append(row);input.focus();input.select();continue;
    }
    row.append(button(c.title||'Nouvelle discussion',c.title,()=>{removing=null;if(c!==conv)openConv(c)},'name'));
    if(c===removing)row.append(button('Supprimer ?','Confirmer la suppression',()=>deleteConv(c),'confirm'),button('✕','Annuler',()=>{removing=null;renderConvs()},'tool show'));
    else row.append(button('✎','Renommer',()=>{editing=c;removing=null;$('convs').textContent='';renderConvs()},'tool'),button('✕','Supprimer',()=>{removing=c;renderConvs()},'tool'));
    $('convs').append(row);
  }
  if(!$('convs').children.length){const p=document.createElement('p');p.textContent=q?'Aucun résultat.':'';$('convs').append(p)}
}

/* Onglets */
function safeUrl(u){
  if(!/^https?:\/\//i.test(u))u='https://'+u;
  const h=new URL(u).hostname;
  if(/^(localhost$|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(h))throw Error('Adresse locale interdite');
  return u;
}
function newTab(url=HOME){
  const view=document.createElement('webview'),btn=document.createElement('button');
  const t={id:nextId++,view,btn,ready:false};
  view.setAttribute('partition','persist:web');view.setAttribute('allowpopups','');view.setAttribute('webpreferences','autoplayPolicy=no-user-gesture-required');view.src=safeUrl(url);
  view.addEventListener('dom-ready',()=>t.ready=true);
  view.addEventListener('page-title-updated',e=>btn.textContent=e.title);
  view.addEventListener('did-navigate',e=>{if(t===active)$('url').value=e.url});
  btn.textContent='Onglet '+t.id;btn.onclick=()=>show(t);btn.title='Clic milieu pour fermer';
  btn.onauxclick=()=>closeTab(t);
  $('tabs').append(btn);$('views').append(view);tabs.push(t);show(t);return t;
}
function show(t){active=t;tabs.forEach(x=>{x.view.classList.toggle('on',x===t);x.btn.classList.toggle('on',x===t)});$('url').value=t.ready?t.view.getURL():''}
function closeTab(t){if(!t||tabs.length<2)return;t.view.remove();t.btn.remove();tabs=tabs.filter(x=>x!==t);if(active===t)show(tabs.at(-1))}
async function settle(){
  await sleep(700);
  for(let i=0;i<60&&(!active.ready||active.view.isLoading());i++)await sleep(250);
}

/* La page convertie en texte : aucune image envoyée au modèle */
/* Le document et ses cadres lisibles (les webmails y affichent souvent les messages) */
function docs(d=document){const all=[d];for(const f of d.querySelectorAll('iframe,frame'))try{if(f.contentDocument?.body&&f.getBoundingClientRect().width)all.push(...docs(f.contentDocument))}catch{}return all}
function find(id){for(const d of docs()){const e=d.querySelector(`[data-orion="${+id}"]`);if(e)return e}}
const inPage=(fn,...a)=>active.view.executeJavaScript(`(()=>{${docs};${find};return(${fn})(...${JSON.stringify(a)})})()`,true);
function snapshot(offset,all){
  let n=0;const list=[],max=all?350:80,size=all?10000:5000,frames=docs();
  frames.forEach(d=>d.querySelectorAll('[data-orion]').forEach(e=>e.removeAttribute('data-orion')));
  for(const e of frames.flatMap(d=>[...d.querySelectorAll('tr[id],li[id],[role=row],[role=option],[tabindex="0"],a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[onclick],[contenteditable=true]')])){
    const r=e.getBoundingClientRect(),s=getComputedStyle(e);
    if(!r.width||!r.height||s.visibility==='hidden'||e.type==='hidden'||(!all&&(r.bottom<0||r.top>innerHeight*1.5)))continue;
    const label=(e.getAttribute('aria-label')||e.innerText||e.placeholder||e.name||e.title||(e.type==='password'?'':e.value)||'').replace(/\s+/g,' ').trim().slice(0,70);
    const href=all&&e.tagName==='A'?' -> '+e.href.slice(0,100):'';
    e.dataset.orion=++n;list.push(`[${n}] ${e.tagName.toLowerCase()}${e.type?':'+e.type:''} ${label}${href}`);
    if(n>=max)break;
  }
  const text=frames.map(d=>d.body?.innerText||'').join('\n').replace(/\n\s*\n+/g,'\n');
  return `Titre: ${document.title}\nURL: ${location.href}\nTexte (${offset}/${text.length}):\n${text.slice(offset,offset+size)}\nÉléments:\n${list.join('\n').slice(0,all?10000:6000)}`;
}
function info(id){const e=find(id);return e&&{href:e.closest('a[href]')?.href||'',type:e.type,name:[e.name,e.id,e.placeholder].join(' '),label:(e.innerText||e.value||e.getAttribute('aria-label')||'').slice(0,80),auto:e.autocomplete||''}}
/* Certains sites (webmails, menus) ignorent click() seul : on simule aussi l'appui et le relâchement */
function click(id){
  const e=find(id);e.scrollIntoView({block:'center'});
  const w=e.ownerDocument.defaultView;
  for(const k of['pointerdown','mousedown','pointerup','mouseup'])
    e.dispatchEvent(new(k[0]==='p'?w.PointerEvent:w.MouseEvent)(k,{bubbles:true,cancelable:true,view:w,button:0}));
  e.click();
}
function fill(id,v){
  const e=find(id);e.scrollIntoView({block:'center'});e.focus();
  if(e.isContentEditable){e.ownerDocument.execCommand('selectAll');e.ownerDocument.execCommand('insertText',false,v);return}
  const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value')?.set;
  set?set.call(e,v):e.value=v;
  for(const k of['input','change'])e.dispatchEvent(new Event(k,{bubbles:true}));
}

/* Voix : synthèse par le serveur (edge-tts) */
let player;
async function speak(text,meeting){
  const r=await fetch(ORION_URL+'/v1/tts',{method:'POST',signal:AbortSignal.timeout(60000),
    headers:{Authorization:'Bearer '+key(),'Content-Type':'application/json'},body:JSON.stringify({text:text.replace(/[*`#>]/g,'').replace(/https?:\/\/\S+/g,'').slice(0,1000)})});
  const d=await r.json();
  if(!r.ok)throw Error(d.error);
  const heard=meeting?await orion.speak(active.view.getWebContentsId(),d.audio):0;
  player?.pause();player=new Audio('data:audio/mpeg;base64,'+d.audio);player.play().catch(()=>{});
  return heard;
}
function voiceLabel(){$('voice').textContent='Lire les réponses : '+(localStorage.voice?'oui':'non')}

/* Actions */

const secret=i=>i.type==='password'||/cc-|password|one-time-code/.test(i.auto)||/mot de passe|password|cvv|cvc|num[ée]ro de carte|iban|code (de )?(v[ée]rification|s[ée]curit[ée]|secret)|otp/i.test(i.label+' '+i.name);
async function giveHand(why){log(why,'bot');hold(why);const me=runId;await human();if(me!==runId)throw Error('Mission arrêtée');return HANDED+await run({action:'read'})}
async function guard(id){
  const i=await inPage(info,id);
  if(!i)throw Error('Élément introuvable');
  return i;
}
async function run(a){
  let offset=0,all=false;
  switch(a.action){
    case'say':{const t=String(a.text||'').trim().slice(0,1000);if(!t)return'Rien à dire.';
      return await speak(t,true)?`Dit dans la réunion : « ${t} »`:`Lu sur les haut-parleurs seulement (le micro d’Orion n’est pas actif dans une réunion) : « ${t} »`}
    case'goto':await active.view.loadURL(safeUrl(a.url)).catch(e=>{if(e.code!=='ERR_ABORTED')throw e});break;
    case'click':{await guard(a.id);
      await inPage(click,a.id);break}
    case'type':{const i=await guard(a.id);
      if(secret(i))return giveHand('Saisissez cette information sensible directement dans la page, puis cliquez sur « J’ai terminé, reprends ».');}
      await inPage(fill,a.id,String(a.text));
      if(a.submit){
        active.view.focus();
        for(const [type,keyCode] of[['keyDown','Enter'],['char','\r'],['keyUp','Enter']])active.view.sendInputEvent({type,keyCode});
      }break;
    case'scroll':await inPage(d=>scrollBy(0,d*innerHeight*.8),a.direction==='up'?-1:1);break;
    case'back':active.view.goBack();break;
    case'read':offset=+a.offset||0;break;
    case'inspect':offset=+a.offset||0;all=true;break;
    case'new_tab':newTab(a.url||HOME);break;
    case'switch_tab':show(tabs.find(t=>t.id===+a.tab)||active);break;
    case'close_tab':closeTab(tabs.find(t=>t.id===+a.tab));break;
    case'note':{const t=String(a.text||'').trim();if(junk(t))return'Refusé : une note est une information durable et courte sur l’utilisateur, pas la demande en cours, une page ou un texte produit.';if(/mot de passe|password|\b\d{6,8}\b/i.test(t))return'Refusé : ne jamais noter de secret ou de code.';if(t&&!notes.some(n=>n.text===t))notes.push({id:Date.now()%1e7,text:t});notes=notes.slice(-80);saveMemory();return'Note enregistrée.'}
    case'forget':notes=notes.filter(n=>n.id!==+a.id);saveMemory();return'Note supprimée.';
    case'todo_add':todos.push({id:Date.now()%1e7,text:String(a.text||'').slice(0,300)});todos=todos.slice(-40);saveMemory();return'Tâche ajoutée.';
    case'todo_done':todos=todos.filter(n=>n.id!==+a.id);saveMemory();return'Tâche terminée.';
    case'wait':await sleep(Math.min(+a.seconds||5,300)*1000);break;
    default:return'Action inconnue.';
  }
  await settle();
  const page=await inPage(snapshot,offset,all);
  if(['goto','click','new_tab'].includes(a.action)&&/^\[\d+\] input:password/m.test(page))
    return giveHand('Page de connexion : identifiez-vous vous-même, puis cliquez sur « J’ai terminé, reprends ».');
  return`<page>\n${page}\n</page>`;
}

/* Mémoire : notes et tâches, conservées entre les discussions */
const junk=t=>t.length>200||/^(l['’]utilisateur (me |m['’])?(demande|a demandé|veut|souhaite|pose)|histoire|résumé|mission|(le|la) (site|page|ton|demande)\b)/i.test(t);
if(notes.some(n=>junk(n.text))){notes=notes.filter(n=>!junk(n.text));localStorage.notes=JSON.stringify(notes)}
function saveMemory(){localStorage.notes=JSON.stringify(notes);localStorage.todos=JSON.stringify(todos);renderMemory()}
function renderMemory(){
  for(const [box,list,empty] of[['notes',notes,'Rien pour le moment.'],['todos',todos,'Aucune tâche.']]){
    $(box).textContent=list.length?'':empty;
    for(const n of list){
      const row=document.createElement('div'),x=document.createElement('button');
      row.className='item';row.textContent=n.text;x.textContent='✕';x.title='Supprimer';
      x.onclick=()=>{notes=notes.filter(i=>i!==n);todos=todos.filter(i=>i!==n);saveMemory()};
      row.append(x);$(box).append(row);
    }
  }
}

/* Serveur */
let quota=load('quota',{used:0,limit:1e7,reset:0}),held=false,release;
const key=()=>ORION_KEY||localStorage.key||'';
const hour=t=>new Date(t).toLocaleTimeString('fr',{hour:'2-digit',minute:'2-digit'});
function count(d){
  if(d?.limit){quota={used:d.used,limit:d.limit,reset:d.reset};localStorage.quota=JSON.stringify(quota)}
  const live=Date.now()<quota.reset,used=live?quota.used:0;
  $('gauge').textContent=`${used.toLocaleString('fr')} / ${quota.limit.toLocaleString('fr')} tokens`+(live?`, remise à zéro à ${hour(quota.reset)}`:'');
  $('fill').style.width=Math.min(100,used/quota.limit*100)+'%';
}
async function api(body){
  const r=await fetch(ORION_URL+'/v1/chat',{method:'POST',signal:abort.signal,
    headers:{Authorization:'Bearer '+key(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();
  count(d);
  if(!r.ok)throw Object.assign(Error(d.error),{status:r.status,reset:d.reset});
  return d;
}

/* Contrôle : l'aperçu passe en plein écran pendant que l'utilisateur a la main */
function setBusy(){const stop=running&&!held&&!answer;$('send').textContent=stop?'■':'↑';$('send').title=stop?'Arrêter':'Envoyer';$('status').textContent=held?'En pause':running?'Orion travaille…':''}
function hold(reason){held=true;peekFull(false);$('why').textContent=reason;$('banner').hidden=false;$('stage').classList.add('full');new Notification('Orion vous attend',{body:reason,icon:'icon.png'});setBusy()}
function resume(){held=false;$('banner').hidden=true;$('stage').classList.remove('full');release?.();release=null;setBusy()}
const human=()=>held&&new Promise(r=>release=r);
const HANDED='L’utilisateur a pris la main puis te la rend. Page actuelle :\n';

/* Boucle de l'agent : continue jusqu'à done ou Arrêter */
const persist=()=>{Object.assign(conv,{task,current,steps,history:history.slice(-8)});saveConvs()};
const STAYS=['note','forget','todo_add','todo_done','type'];
const list=a=>a.map(n=>`#${n.id} ${n.text}`).join('\n')||'aucune';
/* Anti-boucle : compte les étapes qui n'apportent rien de nouveau */
const WARN=2,FORCE=4,GIVE_UP=6,MAX_STEPS=40;
function guardLoop(){
  const seen=new Set();let stuck=0,last='',same=0,total=0;
  return{
    get stuck(){return stuck},
    get total(){return total},
    check(sig,out){
      total++;
      same=sig===last?same+1:0;last=sig;
      /* les chiffres (heures, compteurs) ne comptent pas comme un changement */
      const page=out.replace(/\d+/g,'');
      const old=seen.has(page);seen.add(page);
      stuck=old||same>=3?stuck+1:0;
      return stuck;
    }
  };
}
async function agent(){
  const me=++runId,alive=()=>running&&me===runId;
  running=true;abort=new AbortController();setBusy();
  let errors=0,loop=guardLoop(),topic=current;
  while(alive()){
    if(topic!==current){topic=current;loop=guardLoop()}
    if(loop.stuck>=GIVE_UP||loop.total>=MAX_STEPS){
      log('Je tourne en rond et je m’arrête : mes dernières actions n’ont rien apporté de nouveau. Dites-moi quoi essayer, ou cliquez sur « Prendre la main » pour me placer sur la bonne page.','bot');break}
    try{
      if(!history.length&&!held&&active.ready&&active.view.getURL()!==HOME){
        history.push({role:'assistant',content:'{"actions":[{"action":"read"}]}'},{role:'user',content:await run({action:'read'})})}
      if(held){await human();if(!alive())break;history.push({role:'assistant',content:'{"actions":[{"action":"handover"}]}'},{role:'user',content:HANDED+await run({action:'read'})})}
      const recent=history.slice(-8).map((m,i,all)=>({role:m.role,content:i<all.length-1?m.content.slice(0,400):m.content}));
      const asked=current;
      const talk=chat.filter(c=>c[0]!=='step').slice(-7).map(([c,t])=>`${c==='user'?'Utilisateur':'Orion'} : ${t.slice(0,c==='user'?500:900)}`).join('\n');
      const head=`DISCUSSION RÉCENTE:\n${talk}\nNOTES:\n${list(notes).slice(-5000)}\nTÂCHES À FAIRE:\n${list(todos).slice(-2000)}\n20 DERNIÈRES ÉTAPES:\n${steps.join('\n')||'aucune'}\nOnglets: ${tabs.map(t=>t.id+(t===active?'*':'')).join(', ')}`;
      const messages=[{role:'user',content:head},...recent],last=messages.at(-1);
      messages[messages.length-1]={role:'user',content:`${last.content}\n\nMISSION: ${task.slice(0,2000)}\nDERNIER MESSAGE DE L’UTILISATEUR (prioritaire) : ${current.slice(0,2000)}\nRéponds à ce dernier message. Donne les prochaines actions.${loop.stuck>=FORCE?'\nSTOP : tu tournes en boucle. Réponds MAINTENANT par une seule action done : dis ce que tu as trouvé et ce qui bloque, sans rien inventer.':''}`};
      const d=await api({messages});
      if(!alive())break;
      if(asked!==current)continue; /* nouveau message reçu pendant la génération */
      let result='',done=false;
      try{
        for(const a of JSON.parse(d.content).actions){
          if(!alive())return;
          if(asked!==current)break;
          if(held){await human();result+=HANDED+await run({action:'read'});break}
          if(a.action==='done'){log(a.answer||'Terminé.','bot');if(localStorage.voice&&a.answer)speak(a.answer).catch(e=>log('Voix indisponible : '+e.message));steps.push('réponse donnée');done=true;break}
          if(!['note','forget','todo_add','todo_done'].includes(a.action))log(describe(a));
          if(loop.stuck>=FORCE){loop.check('refus','refus');break} /* seul done est encore accepté */
          const target=a.id?await inPage(info,a.id).then(i=>i?i.label+i.href:a.id):'';
          const sig=[a.action,a.url,target,a.text,a.offset,a.direction,a.tab].join('|');
          let out;
          if(a.action==='handover'){const why=a.reason||'Orion a besoin de vous.';log(why,'bot');hold(why);await human();if(!alive())return;out=HANDED+await run({action:'read'})}
          else if(a.action==='ask_user'){
            log(a.question,'bot');new Notification('Orion a une question',{icon:'icon.png'});
            const reply=new Promise(r=>answer=r);setBusy();
            out='Réponse de l’utilisateur : '+await reply;
          }else out=await run(a);
          if(!alive())return;
          let n=0;
          if(a.action==='handover'||a.action==='ask_user')loop=guardLoop();
          else n=loop.check(sig,out);
          steps.push(`${describe(a)} : ${n?'AUCUN RÉSULTAT NOUVEAU':out.startsWith('<page>')?'ok':out.slice(0,80)}`);
          result+=out+'\n';
          if(n>=WARN){result+='ATTENTION : cette action n’apporte rien de nouveau. Ne la refais pas. Choisis un autre élément, inspect, goto, ou réponds par done.\n';break}
          if(!STAYS.includes(a.action)||a.submit)break;
        }
      }catch(e){if(!alive())return;result+='Erreur : '+e.message;steps.push('erreur : '+e.message.slice(0,80));loop.check('erreur|'+e.message,'erreur '+e.message)}
      if(!alive())return;
      if(!done&&loop.stuck>=FORCE)result+='Boucle détectée.';
      steps=steps.slice(-20);
      history.push({role:'assistant',content:done?'{"actions":[{"action":"done"}]}':d.content},{role:'user',content:result||'ok'});history=history.slice(-8);
      /* en boucle, le modèle recopie ses réponses précédentes : on ne garde que la dernière */
      if(loop.stuck>=WARN)history=history.slice(-2);
      persist();errors=0;
      if(done&&asked===current)break;
    }catch(e){
      if(!alive())break;
      if(e.status===401){log('Clé refusée. Entrez la bonne clé.','bot');$('keybox').hidden=false;break}
      if(e.status===429){log(`Limite de 10 millions de tokens atteinte. Reprise possible à ${hour(e.reset)}.`,'bot');break}
      $('status').textContent='Serveur indisponible, nouvel essai…';
      await sleep(Math.min(++errors*5,60)*1000);
    }
  }
  if(me!==runId)return;
  running=false;answer=null;setBusy();
}
const NAMES={goto:'Ouvre une page',click:'Clique',type:'Écrit',scroll:'Fait défiler',back:'Revient en arrière',read:'Lit la page',inspect:'Inspecte la page',say:'Parle',new_tab:'Ouvre un onglet',switch_tab:'Change d’onglet',close_tab:'Ferme un onglet',wait:'Patiente',handover:'Vous passe la main',ask_user:'Pose une question'};
const describe=a=>(NAMES[a.action]||a.action)+(a.action==='say'?' : '+String(a.text).slice(0,200):a.url?' '+a.url.slice(0,80):a.id?' ['+a.id+']':'');

const TAKE=/(prendre|prends|passe|donne|laisse|rends)[- ]?(moi)?\b.{0,25}(contr[ôo]le|la main|acc[èe]s (à|a) la (fen[êe]tre|page))|laisse[- ]?moi (inter+[ea]?agir|faire|me connecter|taper|saisir|cliquer|[ée]crire)|je (vais|veux|peux) (me connecter|le faire|taper|saisir).{0,20}(seule?|moi[- ]m[êe]me)|je (prends|reprends) la main/i;
/* Message entier seulement : « c'est bon, donne-moi le code » est une nouvelle demande */
const BACK=/^\s*(c.?est (bon|fait)|j.?ai (fini|termin[ée])|reprends?|continue|ok|vas[- ]y)\s*[.!]*\s*$/i;
function takeOver(){log('Vous avez la main.','bot');hold('Vous avez la main. Orion est en pause.')}
function stop(){player?.pause();running=false;runId++;abort?.abort();answer?.('Arrêt demandé.');answer=null;resume();log('Mission arrêtée.')}
$('send').onclick=()=>{
  const v=$('task').value.trim();
  if(!v){if(running&&!held&&!answer)stop();return}
  if(!key()){$('keybox').hidden=false;return}
  $('task').value='';grow();log(v,'user');
  if(v.length<150&&TAKE.test(v)){takeOver();return}
  if(held){resume();if(running&&BACK.test(v))return}
  if(answer){const r=answer;answer=null;r(v);setBusy();return}
  current=v;
  if(!running){task=v;history=[];steps=steps.slice(-20)}
  persist();
  if(!running)agent();
};
function grow(){const t=$('task');t.style.height='auto';t.style.height=Math.min(t.scrollHeight,180)+'px'}
$('task').oninput=()=>{grow();if(running&&!held&&!answer){$('send').textContent=$('task').value.trim()?'↑':'■'}};
$('task').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if($('task').value.trim())$('send').click()}};
$('resume').onclick=resume;
$('take').onclick=()=>{if(!held)takeOver()};
$('clear').onclick=newConv;
$('search').oninput=()=>renderConvs();
for(const b of document.querySelectorAll('[data-prompt]'))b.onclick=()=>{$('task').value=b.dataset.prompt;grow();$('task').focus()};
$('voice').onclick=()=>{localStorage.voice=localStorage.voice?'':'1';if(!localStorage.voice)player?.pause();voiceLabel()};
voiceLabel();
$('closedrawer').onclick=()=>$('drawer').hidden=true;
$('memory').onclick=()=>$('drawer').hidden=!$('drawer').hidden;
function peekFull(on){$('stage').classList.toggle('view',on);$('close').hidden=!on}
$('full').onclick=()=>{if(!held)peekFull(true)};
$('close').onclick=()=>peekFull(false);
addEventListener('keydown',e=>{if(e.key==='Escape'){peekFull(false);$('drawer').hidden=true}});
$('peek').onclick=()=>$('stage').classList.toggle('off');
$('savekey').onclick=()=>{localStorage.key=$('key').value.trim();$('keybox').hidden=true};
$('url').onkeydown=e=>{if(e.key==='Enter')try{active.view.loadURL(safeUrl($('url').value))}catch(x){log(x.message)}};
$('back').onclick=()=>active.view.goBack();
$('plus').onclick=()=>newTab();
orion.onOpenTab(u=>{try{newTab(u)}catch(e){log(e.message)}});
newTab();count();renderMemory();setBusy();$('keybox').hidden=!!key();
openConv(convs.find(c=>c.id===+localStorage.conv)||convs[0]||{id:Date.now(),title:'',updated:Date.now(),chat:[]});
if(!convs.includes(conv)){convs.push(conv);saveConvs();renderConvs()}

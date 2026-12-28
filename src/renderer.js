const $=id=>document.getElementById(id);
const HOME='https://duckduckgo.com/';
let tabs=[],active,nextId=1,history=[],notes=[],task='',running=false,abort,answer;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function log(text,cls='step'){const d=document.createElement('div');d.className=cls;d.textContent=text;$('log').append(d);d.scrollIntoView()}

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
  view.setAttribute('partition','persist:web');view.setAttribute('allowpopups','');view.src=safeUrl(url);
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
const inPage=(fn,...a)=>active.view.executeJavaScript(`(${fn})(...${JSON.stringify(a)})`,true);
function snapshot(offset){
  let n=0;const list=[];
  document.querySelectorAll('[data-orion]').forEach(e=>e.removeAttribute('data-orion'));
  for(const e of document.querySelectorAll('a[href],button,input,textarea,select,[role=button],[role=link],[contenteditable=true]')){
    const r=e.getBoundingClientRect(),s=getComputedStyle(e);
    if(!r.width||!r.height||s.visibility==='hidden'||e.type==='hidden'||r.bottom<0||r.top>innerHeight*1.5)continue;
    const label=(e.getAttribute('aria-label')||e.innerText||e.placeholder||e.name||e.title||(e.type==='password'?'':e.value)||'').replace(/\s+/g,' ').trim().slice(0,70);
    e.dataset.orion=++n;list.push(`[${n}] ${e.tagName.toLowerCase()}${e.type?':'+e.type:''} ${label}`);
    if(n>=90)break;
  }
  const text=(document.body?.innerText||'').replace(/\n\s*\n+/g,'\n');
  return `Titre: ${document.title}\nURL: ${location.href}\nTexte (${offset}/${text.length}):\n${text.slice(offset,offset+3500)}\nÉléments:\n${list.join('\n')}`;
}
function info(id){const e=document.querySelector(`[data-orion="${+id}"]`);return e&&{type:e.type,label:(e.innerText||e.value||e.getAttribute('aria-label')||'').slice(0,80),auto:e.autocomplete||''}}
function click(id){const e=document.querySelector(`[data-orion="${+id}"]`);e.scrollIntoView({block:'center'});e.click()}
function fill(id,v){
  const e=document.querySelector(`[data-orion="${+id}"]`);e.scrollIntoView({block:'center'});e.focus();
  if(e.isContentEditable){document.execCommand('selectAll');document.execCommand('insertText',false,v);return}
  const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value')?.set;
  set?set.call(e,v):e.value=v;
  for(const k of['input','change'])e.dispatchEvent(new Event(k,{bubbles:true}));
}

/* Actions */
const SENSITIVE=/achet|payer|command|valider|confirm|supprim|envoyer|publier|r[ée]server|buy|pay|order|delete|send|publish|submit|book/i;
async function guard(id,typing){
  const i=await inPage(info,id);
  if(!i)throw Error('Élément introuvable');
  if(typing&&(i.type==='password'||/cc-|password/.test(i.auto)))throw Error('Champ secret : demande à l’utilisateur de le remplir');
  return i;
}
async function run(a){
  let offset=0;
  switch(a.action){
    case'goto':await active.view.loadURL(safeUrl(a.url)).catch(e=>{if(e.code!=='ERR_ABORTED')throw e});break;
    case'click':{const i=await guard(a.id);
      if(SENSITIVE.test(i.label)&&!confirm(`Autoriser Orion à cliquer sur « ${i.label} » ?`))return'Refusé par l’utilisateur.';
      await inPage(click,a.id);break}
    case'type':await guard(a.id,true);await inPage(fill,a.id,String(a.text));
      if(a.submit){
        if(!confirmSubmit(await inPage(()=>document.activeElement?.form?.method||'')))return'Refusé par l’utilisateur.';
        active.view.focus();
        for(const [type,keyCode] of[['keyDown','Enter'],['char','\r'],['keyUp','Enter']])active.view.sendInputEvent({type,keyCode});
      }break;
    case'scroll':await inPage(d=>scrollBy(0,d*innerHeight*.8),a.direction==='up'?-1:1);break;
    case'back':active.view.goBack();break;
    case'read':offset=+a.offset||0;break;
    case'new_tab':newTab(a.url||HOME);break;
    case'switch_tab':show(tabs.find(t=>t.id===+a.tab)||active);break;
    case'close_tab':closeTab(tabs.find(t=>t.id===+a.tab));break;
    case'note':notes.push(String(a.text).slice(0,500));notes=notes.slice(-30);break;
    case'wait':await sleep(Math.min(+a.seconds||5,300)*1000);break;
    default:return'Action inconnue.';
  }
  await settle();
  return`<page>\n${await inPage(snapshot,offset)}\n</page>`;
}
const confirmSubmit=method=>method!=='post'||confirm('Autoriser Orion à envoyer ce formulaire ?');

/* Serveur */
let used=+localStorage.used||0,held=false,release;
const key=()=>ORION_KEY||localStorage.key||'';
async function api(body){
  const r=await fetch(ORION_URL+'/v1/chat',{method:'POST',signal:abort.signal,
    headers:{Authorization:'Bearer '+key(),'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json();
  if(!r.ok)throw Object.assign(Error(d.error),{status:r.status});
  used+=d.tokens||0;localStorage.used=used;count();return d;
}
const count=()=>$('gauge').textContent=`${used.toLocaleString('fr')} tokens utilisés (illimité)`;

/* Reprise en main */
function hold(reason){held=true;$('why').textContent=reason;$('banner').hidden=false;new Notification('Orion vous attend',{body:reason})}
function resume(){held=false;$('banner').hidden=true;release?.();release=null}
const human=()=>held&&new Promise(r=>release=r);
const HANDED='L’utilisateur a pris la main puis te la rend. Page actuelle :\n';

/* Boucle de l'agent : continue jusqu'à done ou Arrêter */
const persist=()=>localStorage.mission=JSON.stringify({task,notes,history:history.slice(-12)});
async function agent(){
  running=true;abort=new AbortController();
  let errors=0;
  while(running){
    try{
      if(held){await human();history.push({role:'user',content:HANDED+await run({action:'read'})})}
      if(!running)break;
      let start=Math.max(0,history.length-10);start-=start%2;
      const recent=history.slice(start).map((m,i,all)=>({role:m.role,content:i<all.length-1?m.content.slice(0,600):m.content}));
      const head=`MISSION: ${task.slice(0,4000)}\nNOTES:\n${notes.join('\n')}\nOnglets: ${tabs.map(t=>t.id+(t===active?'*':'')).join(', ')}\nDonne la prochaine action.`;
      const d=await api({messages:[{role:'user',content:head},...recent]});
      if(!running)break;
      history.push({role:'assistant',content:d.content});
      let result;
      try{
        const a=JSON.parse(d.content);
        if(held){await human();result=HANDED+await run({action:'read'})}
        else{
          log(`${a.action} : ${a.thought||''}`);
          if(a.action==='done'){log(a.answer,'bot');break}
          if(a.action==='handover'){hold(a.reason||'Orion a besoin de vous.');await human();result=HANDED+await run({action:'read'})}
          else if(a.action==='ask_user'){
            log(a.question,'bot');new Notification('Orion a une question');$('send').textContent='Répondre';
            result='Réponse de l’utilisateur : '+await new Promise(r=>answer=r);
          }else result=await run(a);
        }
      }catch(e){result='Erreur : '+e.message}
      history.push({role:'user',content:result});persist();errors=0;
    }catch(e){
      if(!running)break;
      if(e.status===401){log('Clé refusée. Entrez la bonne clé.','bot');$('keybox').hidden=false;break}
      log('Serveur indisponible, nouvel essai : '+e.message);
      await sleep(Math.min(++errors*5,60)*1000);
    }
  }
  running=false;answer=null;$('send').textContent='Lancer';
}
$('send').onclick=()=>{
  const v=$('task').value.trim();if(!v)return;
  if(!key()){$('keybox').hidden=false;return}
  if(running&&!answer)return;
  $('task').value='';log(v,'user');
  if(answer){answer(v);answer=null;$('send').textContent='Lancer';return}
  task=task?`${task.slice(-2000)}\nNouvelle demande : ${v}`:v;agent();
};
$('task').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('send').click()}};
$('hand').onclick=()=>hold('Vous avez la main. Orion est en pause.');
$('resume').onclick=resume;
$('stop').onclick=()=>{running=false;abort?.abort();answer?.('Arrêt demandé.');resume();log('Mission arrêtée.')};
$('clear').onclick=()=>{if(running)return;task='';history=[];notes=[];delete localStorage.mission;$('log').textContent=''};
$('savekey').onclick=()=>{localStorage.key=$('key').value.trim();$('keybox').hidden=true};
$('url').onkeydown=e=>{if(e.key==='Enter')try{active.view.loadURL(safeUrl($('url').value))}catch(x){log(x.message)}};
$('back').onclick=()=>active.view.goBack();
$('plus').onclick=()=>newTab();
orion.onOpenTab(u=>{try{newTab(u)}catch(e){log(e.message)}});
newTab();count();$('keybox').hidden=!!key();
try{const m=JSON.parse(localStorage.mission);({task,notes,history}=m);log('Mission précédente retrouvée. Écrivez « continue » pour la reprendre.','bot')}catch{}

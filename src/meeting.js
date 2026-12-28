/* Micro virtuel d'Orion dans les réunions Teams et Meet : la page reçoit la synthèse vocale,
   jamais le vrai micro ni la caméra de l'ordinateur. */
const HOSTS=/^(teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft|meet\.google\.com)$/;
const HOOK=`(()=>{
  const md=navigator.mediaDevices;if(!md||window.__orionSpeak)return;
  let ctx,out,used=false;
  const init=()=>{if(!ctx){ctx=new AudioContext();out=ctx.createMediaStreamDestination()}ctx.resume()};
  md.getUserMedia=async c=>{if(!c?.audio)throw new DOMException('Caméra indisponible','NotAllowedError');init();used=true;return out.stream.clone()};
  const list=md.enumerateDevices.bind(md);
  md.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'orion',groupId:'orion',label:'Voix Orion',toJSON(){return this}},...(await list()).filter(d=>d.kind==='audiooutput')];
  window.__orionSpeak=async b64=>{
    if(!used)return false;init();
    const src=ctx.createBufferSource();
    src.buffer=await ctx.decodeAudioData(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer);
    src.connect(out);src.start();return true;
  };
})()`;
const ok=f=>{try{const u=new URL(f.url==='about:blank'?f.origin:f.url);return HOSTS.test(u.hostname)}catch{return false}};
const run=(f,code)=>ok(f)?f.executeJavaScript(code,true).catch(()=>false):Promise.resolve(false);
function watch(wc){
  const hook=()=>{for(const f of wc.mainFrame.framesInSubtree)run(f,HOOK)};
  wc.on('dom-ready',hook);wc.on('did-frame-finish-load',hook);wc.on('did-navigate-in-page',hook);
}
async function speak(wc,b64){
  const done=await Promise.all(wc.mainFrame.framesInSubtree.map(f=>run(f,`window.__orionSpeak?.(${JSON.stringify(String(b64))})`)));
  return done.filter(Boolean).length;
}
module.exports={watch,speak};

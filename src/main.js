const {app,BrowserWindow,session,powerSaveBlocker,dialog,nativeTheme,ipcMain,webContents}=require('electron'),path=require('path'),meeting=require('./meeting');
let win;
const {autoUpdater}=require('electron-updater');
/* Mises à jour : vérifiées à chaque démarrage, installées seulement si l'utilisateur accepte */
function updates(){
  if(!app.isPackaged)return;
  const ask=(message,yes)=>dialog.showMessageBox(win,{type:'info',message,buttons:[yes,'Plus tard'],defaultId:0,cancelId:1}).then(r=>r.response===0);
  let accepted=false;
  autoUpdater.autoDownload=false;
  autoUpdater.on('update-available',async i=>{
    if(!await ask(`Orion ${i.version} est disponible. La télécharger ?`,'Mettre à jour'))return;
    accepted=true;autoUpdater.downloadUpdate().catch(()=>{});
  });
  autoUpdater.on('download-progress',p=>win.setProgressBar(p.percent/100));
  autoUpdater.on('update-downloaded',async()=>{
    win.setProgressBar(-1);
    if(await ask('Mise à jour prête. Redémarrer Orion maintenant ?','Redémarrer'))autoUpdater.quitAndInstall();
  });
  autoUpdater.on('error',e=>{win.setProgressBar(-1);console.error(e.message);if(accepted){accepted=false;dialog.showErrorBox('Mise à jour impossible',e.message)}});
  autoUpdater.checkForUpdates().catch(()=>{});
}
app.setAppUserModelId('app.orion.agent');
ipcMain.handle('speak',(e,id,audio)=>{
  const wc=webContents.fromId(id);
  return e.sender===win.webContents&&wc?.getType()==='webview'?meeting.speak(wc,audio):0;
});
app.whenReady().then(()=>{
  const web=session.fromPartition('persist:web');
  /* Teams refuse les navigateurs qui s'annoncent comme application */
  web.setUserAgent(web.getUserAgent().replace(/ (Electron|orion)\/\S+/gi,''));
  web.on('will-download',e=>e.preventDefault());
  web.setPermissionRequestHandler((w,p,cb)=>cb(false));
  powerSaveBlocker.start('prevent-app-suspension');
  win=new BrowserWindow({width:1400,height:880,minWidth:1000,backgroundColor:nativeTheme.shouldUseDarkColors?'#16171a':'#ffffff',icon:path.join(__dirname,process.platform==='win32'?'icon.ico':'icon.png'),autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.js'),webviewTag:true,backgroundThrottling:false}});
  win.loadFile(path.join(__dirname,'index.html'));
  updates();
});
app.on('web-contents-created',(e,wc)=>{
  if(wc.getType()!=='webview')return;
  meeting.watch(wc);
  wc.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))win.webContents.send('open-tab',url);return{action:'deny'}});
});
app.on('window-all-closed',()=>app.quit());

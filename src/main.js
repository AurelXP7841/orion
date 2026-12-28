const {app,BrowserWindow,session,powerSaveBlocker}=require('electron'),path=require('path');
let win;
app.whenReady().then(()=>{
  const web=session.fromPartition('persist:web');
  web.on('will-download',e=>e.preventDefault());
  web.setPermissionRequestHandler((w,p,cb)=>cb(false));
  powerSaveBlocker.start('prevent-app-suspension');
  win=new BrowserWindow({width:1400,height:880,minWidth:1000,backgroundColor:'#101a33',autoHideMenuBar:true,
    webPreferences:{preload:path.join(__dirname,'preload.js'),webviewTag:true,backgroundThrottling:false}});
  win.loadFile(path.join(__dirname,'index.html'));
});
app.on('web-contents-created',(e,wc)=>{
  if(wc.getType()!=='webview')return;
  wc.setWindowOpenHandler(({url})=>{if(/^https?:/.test(url))win.webContents.send('open-tab',url);return{action:'deny'}});
});
app.on('window-all-closed',()=>app.quit());

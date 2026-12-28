const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('orion',{onOpenTab:f=>ipcRenderer.on('open-tab',(e,u)=>f(u))});

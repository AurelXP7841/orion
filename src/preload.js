const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('orion',{onOpenTab:f=>ipcRenderer.on('open-tab',(e,u)=>f(u)),speak:(id,audio)=>ipcRenderer.invoke('speak',id,audio)});

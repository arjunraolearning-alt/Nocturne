// Gives the Nocturne page three small Mac-only commands. Nothing else is exposed.
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('nocturneMac',{
  signIn:()=>ipcRenderer.invoke('yt-signin'),
  signOut:()=>ipcRenderer.invoke('yt-signout'),
  status:()=>ipcRenderer.invoke('yt-status')
});

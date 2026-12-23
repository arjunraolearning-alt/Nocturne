// Nocturne for Mac 4. Same method as the original app: a tiny private web
// server inside the app serves index.html at http://localhost:47615.
// Same address and app id as before, so your old library loads again.
const {app,BrowserWindow,Menu,shell,dialog,ipcMain,session,screen}=require('electron');
const http=require('http'),fs=require('fs'),path=require('path');
const PORT=47615; // fixed on purpose: your library is stored per address
const HOME=`http://localhost:${PORT}/`;
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('enable-features','HardwareMediaKeyHandling,MediaSessionService');
let win=null,quitting=false,saveT=null;

const stateFile=()=>path.join(app.getPath('userData'),'window.json');
function loadState(){try{const s=JSON.parse(fs.readFileSync(stateFile(),'utf8'));
  const on=screen.getAllDisplays().some(d=>{const a=d.workArea;return s.x>=a.x-50&&s.y>=a.y-50&&s.x<a.x+a.width&&s.y<a.y+a.height});
  return on?s:{width:s.width||1280,height:s.height||820}}catch{return{width:1280,height:820}}}
function saveState(){try{if(win&&!win.isMinimized()&&!win.isFullScreen())fs.writeFileSync(stateFile(),JSON.stringify(win.getBounds()))}catch{}}
const run=js=>{if(win&&!win.isDestroyed())win.webContents.executeJavaScript(`try{${js}}catch(e){}`).catch(()=>{})};
const show=()=>{if(win){win.show();win.focus()}};

if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',show);
 const server=http.createServer((req,res)=>{
  const u=req.url.split('?')[0];
  const f=u==='/'||u==='/index.html'?'index.html':null;
  if(!f){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(fs.readFileSync(path.join(__dirname,f)));
 });
 function open(){
  win=new BrowserWindow({...loadState(),minWidth:820,minHeight:560,backgroundColor:'#08080c',title:'Nocturne',show:false,
   titleBarStyle:'hiddenInset',trafficLightPosition:{x:18,y:18},
   webPreferences:{backgroundThrottling:false,preload:path.join(__dirname,'preload.js')}});
  win.loadURL(HOME);
  win.once('ready-to-show',()=>win.show());
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https:/.test(url))shell.openExternal(url);return{action:'deny'}});
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(HOME)){e.preventDefault();if(/^https:/.test(url))shell.openExternal(url)}});
  // closing the window keeps the music playing, like Apple Music. Cmd+Q quits.
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}else saveState()});
  win.on('resize',()=>{clearTimeout(saveT);saveT=setTimeout(saveState,500)});
  win.on('move',()=>{clearTimeout(saveT);saveT=setTimeout(saveState,500)});
 }

 // optional: sign in to YouTube inside the app (only if ads ever show)
 let signWin=null;
 const SIGNIN='https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue='+encodeURIComponent('https://www.youtube.com/');
 async function ytSignedIn(){try{const c=await session.defaultSession.cookies.get({url:'https://www.youtube.com'});return c.some(x=>['LOGIN_INFO','SAPISID','__Secure-3PSID'].includes(x.name))}catch{return false}}
 function openSignIn(){return new Promise(resolve=>{
  if(signWin){signWin.focus();return resolve(false)}
  let done=false;const finish=v=>{if(!done){done=true;resolve(v)}};
  signWin=new BrowserWindow({width:500,height:720,title:'Sign in to YouTube',parent:win||undefined,backgroundColor:'#ffffff'});
  signWin.webContents.setWindowOpenHandler(({url})=>{shell.openExternal(url);return{action:'deny'}});
  signWin.webContents.on('did-navigate',async(e,url)=>{try{if(new URL(url).host==='www.youtube.com'&&await ytSignedIn()){const w=signWin;signWin=null;if(w&&!w.isDestroyed())w.close();finish(true);if(win)win.webContents.reload()}}catch{}});
  signWin.on('closed',async()=>{signWin=null;finish(await ytSignedIn())});
  signWin.loadURL(SIGNIN)})}
 async function signOut(){const s=session.defaultSession;try{for(const c of await s.cookies.get({})){const d=c.domain.replace(/^\./,'');
  if(/(^|\.)(youtube\.com|google\.com|google\.co\.in)$/.test(d))await s.cookies.remove((c.secure?'https://':'http://')+d+c.path,c.name).catch(()=>{})}}catch{}
  if(win)win.webContents.reload();return true}
 ipcMain.handle('yt-signin',()=>openSignIn());ipcMain.handle('yt-signout',()=>signOut());ipcMain.handle('yt-status',()=>ytSignedIn());

 function buildMenu(){const go=v=>()=>{show();run(`go('${v}')`)};
  Menu.setApplicationMenu(Menu.buildFromTemplate([
   {label:'Nocturne',submenu:[{role:'about'},{type:'separator'},{label:'Settings…',accelerator:'CmdOrCtrl+,',click:go('settings')},{type:'separator'},
    {label:'Sign in to YouTube…',click:()=>openSignIn()},{label:'Sign Out of YouTube',click:()=>signOut()},{type:'separator'},
    {role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},
   {role:'editMenu'},
   {label:'Playback',submenu:[{label:'Play / Pause',click:()=>run('toggle()')},
    {label:'Next Song',accelerator:'CmdOrCtrl+Right',click:()=>run('next()')},{label:'Previous Song',accelerator:'CmdOrCtrl+Left',click:()=>run('prev()')},{type:'separator'},
    {label:'Like Song',accelerator:'CmdOrCtrl+L',click:()=>run('now&&toggleLike(now)')},{label:'Shuffle',accelerator:'CmdOrCtrl+S',click:()=>run('shufT()')},{label:'Repeat',accelerator:'CmdOrCtrl+R',click:()=>run('repT()')},{type:'separator'},
    {label:'Volume Up',accelerator:'CmdOrCtrl+Up',click:()=>run('setVol(db.vol+10)')},{label:'Volume Down',accelerator:'CmdOrCtrl+Down',click:()=>run('setVol(db.vol-10)')}]},
   {label:'Go',submenu:[{label:'Search',accelerator:'CmdOrCtrl+F',click:()=>{show();run("Q.focus();Q.select()")}},{type:'separator'},
    {label:'Home',accelerator:'CmdOrCtrl+1',click:go('home')},{label:'Browse',accelerator:'CmdOrCtrl+2',click:go('browse')},{label:'Liked Songs',accelerator:'CmdOrCtrl+3',click:go('liked')},
    {label:'Offline Songs',accelerator:'CmdOrCtrl+4',click:go('local')},{label:'Recently Played',accelerator:'CmdOrCtrl+5',click:go('recent')},{type:'separator'},
    {label:'Now Playing & Lyrics',accelerator:'CmdOrCtrl+Y',click:()=>{show();run('openNP()')}},{label:'Up Next',accelerator:'CmdOrCtrl+U',click:()=>{show();run('openQ()')}},{label:'Back',accelerator:'CmdOrCtrl+[',click:()=>run('back()')}]},
   {label:'View',submenu:[{label:'Reload',accelerator:'CmdOrCtrl+Shift+R',click:()=>{if(win)win.loadURL(HOME)}},{type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},
   {label:'Window',submenu:[{role:'minimize'},{role:'zoom'},{type:'separator'},{label:'Nocturne',accelerator:'CmdOrCtrl+0',click:show}]}]));
  if(app.dock)app.dock.setMenu(Menu.buildFromTemplate([{label:'Play / Pause',click:()=>run('toggle()')},{label:'Next Song',click:()=>run('next()')},{label:'Previous Song',click:()=>run('prev()')}]))}

 app.whenReady().then(()=>{buildMenu();
  server.on('error',e=>{dialog.showErrorBox('Nocturne',e.code==='EADDRINUSE'?'Nocturne is already open, or another app is using port '+PORT+'. Quit the old Nocturne and try again.':e.message);app.quit()});
  server.listen(PORT,'localhost',()=>{open();app.on('activate',()=>{if(win)show();else open()})})});
 app.on('before-quit',()=>{quitting=true});
 app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
}

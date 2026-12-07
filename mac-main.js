// Nocturne for Mac. A native shell that loads the live Nocturne site,
// so every update to index.html reaches the app without a new download.
const {app,BrowserWindow,Menu,shell,screen,ipcMain,session}=require('electron');
const fs=require('fs'),path=require('path');
const APP_URL='https://arjunraolearning-alt.github.io/Nocturne/';
const HOST='arjunraolearning-alt.github.io';
let win=null,quitting=false,saveT=null;

if(!app.requestSingleInstanceLock()){app.quit()}
app.on('second-instance',()=>{if(win){win.show();win.focus()}});

const stateFile=()=>path.join(app.getPath('userData'),'window.json');
function loadState(){
  try{
    const s=JSON.parse(fs.readFileSync(stateFile(),'utf8'));
    const on=screen.getAllDisplays().some(d=>{const a=d.workArea;return s.x>=a.x-50&&s.y>=a.y-50&&s.x<a.x+a.width&&s.y<a.y+a.height});
    return on?s:{width:s.width||1280,height:s.height||820};
  }catch{return{width:1280,height:820}}
}
function saveState(){try{if(win&&!win.isMinimized()&&!win.isFullScreen())fs.writeFileSync(stateFile(),JSON.stringify(win.getBounds()))}catch{}}
const saveSoon=()=>{clearTimeout(saveT);saveT=setTimeout(saveState,500)};

// run a command inside the page (the page's own functions do the work)
const run=js=>{if(win&&!win.isDestroyed())win.webContents.executeJavaScript(`try{${js}}catch(e){}`).catch(()=>{})};
const show=()=>{if(win){win.show();win.focus()}};

const offlinePage='data:text/html;charset=utf-8,'+encodeURIComponent(`<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#08080b;color:#f6f6f8;font:15px -apple-system,system-ui;-webkit-app-region:drag">
<div style="text-align:center"><div style="font-size:44px">🌙</div><h2 style="margin:10px 0 6px">Can't reach Nocturne</h2>
<p style="color:#9a9aa2;margin:0 0 18px">Check your internet connection, then try again.</p>
<button onclick="location.href='${APP_URL}'" style="-webkit-app-region:no-drag;background:#fa2d48;color:#fff;border:0;border-radius:99px;padding:10px 22px;font:600 14px -apple-system;cursor:pointer">Try Again</button></div></body></html>`);

function createWindow(){
  win=new BrowserWindow({
    ...loadState(),minWidth:820,minHeight:560,title:'Nocturne',show:false,
    backgroundColor:'#08080b',titleBarStyle:'hiddenInset',trafficLightPosition:{x:18,y:18},
    webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true,spellcheck:false,preload:path.join(__dirname,'preload.js')}
  });
  win.loadURL(APP_URL);
  win.once('ready-to-show',()=>win.show());
  // links like "Open on YouTube" open in your normal browser
  win.webContents.setWindowOpenHandler(({url})=>{shell.openExternal(url);return{action:'deny'}});
  win.webContents.on('will-navigate',(e,url)=>{
    try{const u=new URL(url);if(u.protocol!=='data:'&&u.host!==HOST){e.preventDefault();shell.openExternal(url)}}catch{}
  });
  win.webContents.on('did-fail-load',(e,code,desc,url,isMain)=>{if(isMain&&code!==-3)win.loadURL(offlinePage)});
  // closing the window keeps the music playing, like Apple Music. Cmd+Q quits.
  win.on('close',e=>{if(!quitting){e.preventDefault();win.hide()}else saveState()});
  win.on('resize',saveSoon);win.on('move',saveSoon);
}


// ---- YouTube sign-in: YouTube Premium removes ads only when YouTube sees you are signed in ----
let signWin=null;
const SIGNIN_URL='https://accounts.google.com/ServiceLogin?service=youtube&passive=true&continue='+encodeURIComponent('https://www.youtube.com/');
async function ytSignedIn(){
  try{const c=await session.defaultSession.cookies.get({url:'https://www.youtube.com'});return c.some(x=>['LOGIN_INFO','SAPISID','__Secure-3PSID'].includes(x.name))}catch{return false}
}
function openSignIn(){
  return new Promise(resolve=>{
    if(signWin){signWin.focus();return resolve(false)}
    let done=false;const finish=v=>{if(!done){done=true;resolve(v)}};
    signWin=new BrowserWindow({width:500,height:720,title:'Sign in to YouTube',parent:win||undefined,backgroundColor:'#ffffff',
      webPreferences:{contextIsolation:true,sandbox:true}});
    signWin.webContents.setWindowOpenHandler(({url})=>{shell.openExternal(url);return{action:'deny'}});
    const check=async url=>{
      try{if(new URL(url).host==='www.youtube.com'&&await ytSignedIn()){const w=signWin;signWin=null;if(w&&!w.isDestroyed())w.close();finish(true);if(win)win.webContents.reload()}}catch{}
    };
    signWin.webContents.on('did-navigate',(e,url)=>check(url));
    signWin.on('closed',async()=>{signWin=null;finish(await ytSignedIn())});
    signWin.loadURL(SIGNIN_URL);
  });
}
async function signOut(){
  const s=session.defaultSession;
  try{
    const all=await s.cookies.get({});
    for(const c of all){const d=c.domain.replace(/^\./,'');
      if(/(^|\.)(youtube\.com|google\.com|google\.co\.in|googleusercontent\.com)$/.test(d)){
        await s.cookies.remove((c.secure?'https://':'http://')+d+c.path,c.name).catch(()=>{})}}
  }catch{}
  if(win)win.webContents.reload();
  return true;
}
ipcMain.handle('yt-signin',()=>openSignIn());
ipcMain.handle('yt-signout',()=>signOut());
ipcMain.handle('yt-status',()=>ytSignedIn());

function buildMenu(){
  const go=v=>()=>{show();run(`go('${v}')`)};
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'Nocturne',submenu:[
      {role:'about'},{type:'separator'},
      {label:'Settings…',accelerator:'CmdOrCtrl+,',click:go('settings')},
      {type:'separator'},
      {label:'Sign in to YouTube…',click:()=>openSignIn()},
      {label:'Sign Out of YouTube',click:()=>signOut()},
      {type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]},
    {role:'editMenu'},
    {label:'Playback',submenu:[
      {label:'Play / Pause',click:()=>run('toggle()')},
      {label:'Next Song',accelerator:'CmdOrCtrl+Right',click:()=>run('next()')},
      {label:'Previous Song',accelerator:'CmdOrCtrl+Left',click:()=>run('prev()')},
      {type:'separator'},
      {label:'Like Song',accelerator:'CmdOrCtrl+L',click:()=>run('now&&toggleLike(now)')},
      {label:'Shuffle',accelerator:'CmdOrCtrl+S',click:()=>run("$('#bshuf').click()")},
      {label:'Repeat',accelerator:'CmdOrCtrl+R',click:()=>run("$('#brep').click()")},
      {type:'separator'},
      {label:'Volume Up',accelerator:'CmdOrCtrl+Up',click:()=>run('setVol(db.vol+10)')},
      {label:'Volume Down',accelerator:'CmdOrCtrl+Down',click:()=>run('setVol(db.vol-10)')}]},
    {label:'Go',submenu:[
      {label:'Search',accelerator:'CmdOrCtrl+F',click:()=>{show();run("$('#q').focus();$('#q').select()")}},
      {type:'separator'},
      {label:'Listen Now',accelerator:'CmdOrCtrl+1',click:go('home')},
      {label:'Browse',accelerator:'CmdOrCtrl+2',click:go('browse')},
      {label:'Liked Songs',accelerator:'CmdOrCtrl+3',click:go('liked')},
      {label:'Offline Songs',accelerator:'CmdOrCtrl+4',click:go('local')},
      {label:'Recently Played',accelerator:'CmdOrCtrl+5',click:go('recent')},
      {type:'separator'},
      {label:'Now Playing & Lyrics',accelerator:'CmdOrCtrl+Y',click:()=>{show();run("$('#blyr').click()")}},
      {label:'Up Next',accelerator:'CmdOrCtrl+U',click:()=>{show();run("$('#bq').click()")}},
      {label:'Back',accelerator:'CmdOrCtrl+[',click:()=>run('back()')}]},
    {label:'View',submenu:[
      {label:'Reload',accelerator:'CmdOrCtrl+Shift+R',click:()=>{if(win)win.loadURL(APP_URL)}},
      {type:'separator'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{type:'separator'},{role:'togglefullscreen'}]},
    {label:'Window',submenu:[
      {role:'minimize'},{role:'zoom'},{type:'separator'},
      {label:'Nocturne',accelerator:'CmdOrCtrl+0',click:show}]}
  ]));
  if(app.dock)app.dock.setMenu(Menu.buildFromTemplate([
    {label:'Play / Pause',click:()=>run('toggle()')},
    {label:'Next Song',click:()=>run('next()')},
    {label:'Previous Song',click:()=>run('prev()')}]));
}

app.setAboutPanelOptions({applicationName:'Nocturne',applicationVersion:app.getVersion(),copyright:'Plays through YouTube’s official player.'});
app.whenReady().then(()=>{buildMenu();createWindow()});
app.on('activate',()=>{if(win)show();else createWindow()});
app.on('before-quit',()=>{quitting=true});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});

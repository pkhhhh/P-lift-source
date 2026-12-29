const {app, BrowserWindow, Menu, dialog, session, shell} = require("electron");
const path = require("node:path");

const home = "https://p-lift.web.app/";
const allowedSites = new Set([
  "github.com", "www.instagram.com", "www.youtube.com", "aistudio.google.com",
  "platform.openai.com", "console.anthropic.com", "openrouter.ai", "console.groq.com",
  "platform.deepseek.com", "console.x.ai", "console.mistral.ai", "world.openfoodfacts.org"
]);
function external(raw) {
  const url = URL.parse(raw);
  if (url && url.protocol === "https:" && !url.username && !url.password &&
      !url.port && allowedSites.has(url.hostname)) {
    shell.openExternal(url.href).catch(() => {});
  }
}
let win;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.whenReady().then(() => {
    app.setAppUserModelId("com.plift.desktop");
    session.defaultSession.setPermissionRequestHandler((_contents,_permission,reply)=>reply(false));
    session.defaultSession.setPermissionCheckHandler(()=>false);
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {label:"P-lift",submenu:[{role:"reload"},{role:"close"},{role:"quit"}]},
      {role:"editMenu"},
      {label:"View",submenu:[{role:"resetZoom"},{role:"zoomIn"},{role:"zoomOut"},{role:"togglefullscreen"}]}
    ]));
    win = new BrowserWindow({
      title:"P-lift", width:1280, height:880, minWidth:720, minHeight:540,
      backgroundColor:"#110f1e", icon:path.join(__dirname,"icon.ico"),
      show:false, autoHideMenuBar:true,
      webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, webviewTag:false}
    });
    win.webContents.setUserAgent(win.webContents.getUserAgent() + " PLiftApp/1");
    win.webContents.setWindowOpenHandler(({url}) => {
      external(url);
      return {action:"deny"};
    });
    for(const event of ["will-navigate","will-redirect"]) {
      win.webContents.on(event,(e,url)=>{
        const target = URL.parse(url);
        if (target?.origin !== new URL(home).origin || target.username || target.password || target.protocol !== "https:") {
          e.preventDefault();
          if (event === "will-navigate") external(url);
        }
      });
    }
    win.once("ready-to-show",()=>win.show());
    async function launch() {
      try {
        await win.loadURL(home);
      } catch (error) {
        if (win.isDestroyed() || error.code === "ERR_ABORTED") return;
        const {response} = await dialog.showMessageBox(win, {
          type: "warning", title: "P-lift", message: "Unable to open P-lift",
          detail: "Check your internet connection and try again.",
          buttons: ["Retry", "Close"], cancelId: 1
        });
        if (win.isDestroyed()) return;
        if (response === 0) return launch();
        win.close();
      }
    }
    void launch();
  });
  app.on("window-all-closed",()=>app.quit());
}

// Opt-in integration test. No credentials, snapshots or tokens are logged.
const {chromium,_electron}=require("../windows-app/node_modules/playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const os=require("node:os");
const login=async p=>{
  p.setDefaultTimeout(40000);
  p.on("pageerror",e=>console.log("Runtime error",e.name));
  await p.waitForSelector("html[data-auth-view]");
  if (await p.isVisible("#welcomeHeaderSignInBtn")) await p.click("#welcomeHeaderSignInBtn");
  await p.fill("#authEmail",process.env.PL_TEST_EMAIL);
  await p.fill("#authPassword",process.env.PL_TEST_PASSWORD);
  await p.click("#authSubmitBtn");
  await p.waitForSelector('html[data-auth=authenticated], #authError:not([hidden])');
  if(await p.isVisible("#authError")) throw Error("Sign-in failed: "+await p.textContent("#authError"));
  assert(await p.isHidden("#storageErrorBanner"),"Cloud load failed");
  console.log("Signed in",new URL(p.url()).protocol);
};
async function read(p){
  return p.evaluate(async()=>{
    const f=await import("/firebase-config.js");
    const snap=await f.getDoc(f.doc(f.db,"users",f.auth.currentUser.uid));
    if(!snap.exists() || snap.metadata.fromCache || snap.metadata.hasPendingWrites)throw Error("Server read unavailable");
    return snap.data().state.restTimerSeconds;
  });
}
async function write(p,expected,value){
  await p.evaluate(async({expected,value})=>{
    const f=await import("/firebase-config.js");
    const ref=f.doc(f.db,"users",f.auth.currentUser.uid);
    const sdk=await import("/vendor/firebase-13.5.1/firebase-firestore.js");
    await sdk.runTransaction(f.db,async tx=>{
      const doc=await tx.get(ref);
      if(doc.data().state.restTimerSeconds!==expected)throw Error("Timer changed concurrently");
      tx.update(ref,{"state.restTimerSeconds":value,updatedAt:f.serverTimestamp(),clientWriteId:crypto.randomUUID()});
    });
  },{expected,value});
}
(async()=>{
  assert(process.env.PL_TEST_EMAIL && process.env.PL_TEST_PASSWORD);
  const browser=await chromium.launch({channel:"msedge"});
  let desktop,profile;
  try {
    const web=await browser.newPage();
    await web.goto("https://p-lift.web.app/",{waitUntil:"domcontentloaded",timeout:60000});
    await login(web);
    const before=await read(web);
    assert(Number.isInteger(before));
    console.log("Web server read OK");
    if(!process.argv.includes("--sync"))return;
    profile=fs.mkdtempSync(path.join(os.tmpdir(),"pl-test-"));
    desktop=await _electron.launch({executablePath:path.resolve("windows-app/dist/win-unpacked/P-lift.exe"),args:["--user-data-dir="+profile]});
    const win=await desktop.firstWindow();
    await login(win);
    assert.equal(await read(win),before);
    const changed=before===900?899:before+1;
    await web.evaluate(async()=>{
      const f=await import("/firebase-config.js");
      window.stopTest=f.onSnapshot(f.doc(f.db,"users",f.auth.currentUser.uid),s=>{
        if(!s.metadata.fromCache)window.observed=s.data().state.restTimerSeconds;
      });
    });
    await write(win,before,changed);
    try {
      await web.waitForFunction(n=>window.observed===n,changed);
      console.log("Desktop to live web snapshot OK");
    } finally {await write(win,changed,before)}
    await web.waitForFunction(n=>window.observed===n,before);
    assert.equal(await read(web),before);
    console.log("Restored and verified original timer");
    await win.context().setOffline(true);
    await win.reload();
    await win.waitForSelector('html[data-auth=authenticated]');
    assert(await win.isHidden("#storageErrorBanner"));
    console.log("Desktop offline restart OK");
  } finally {
    if(desktop)await desktop.close();
    await browser.close();
    if(profile)fs.rmSync(profile,{recursive:true,force:true,maxRetries:3});
  }
})().catch(e=>{console.error(e.message.split("\n")[0]);process.exitCode=1});

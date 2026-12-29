// Two isolated browser profiles, one temporary emulator account.
const assert = require("node:assert/strict");
module.exports = async function checkPlates(browser, first, email, password) {
  const uid = await first.evaluate(async () => {
    const f = await import("/firebase-config.js");
    if (f.app.options.projectId !== "demo-plift") throw Error("Demo project required");
    const uid = f.auth.currentUser.uid;
    await f.updateDoc(f.doc(f.db,"users",uid), {
      onboardingCompleted:true, "state.onboardingCompleted":true, "state.tutorialDismissed":true,
      updatedAt:f.serverTimestamp(), clientWriteId:crypto.randomUUID()
    });
    return uid;
  });
  const click = (p,id) => p.evaluate(id=>document.getElementById(id).click(),id);
  const open = async p => {
    await p.waitForSelector("html[data-auth=authenticated]");
    await p.evaluate(()=>document.querySelectorAll("dialog[open]").forEach(d=>d.close()));
    await click(p,"tabPlatesBtn");
    await p.waitForSelector(".plate-inv-chip",{state:"attached"});
  };
  const verify = (p,label,color,enabled) => p.waitForFunction(({label,color,enabled})=>{
    const button=[...document.querySelectorAll(".plate-inv-chip")].find(b=>b.textContent===label);
    return button && button.getAttribute("aria-pressed")===String(enabled) &&
      button.parentElement.querySelector("input").value===color;
  },{label,color,enabled},{timeout:15000});
  const edit = (p,label,color) => p.evaluate(({label,color})=>{
    const btn=[...document.querySelectorAll(".plate-inv-chip")].find(b=>b.textContent===label);
    if (!color) return btn.click();
    const input=btn.parentElement.querySelector("input");
    input.value=color;
    for(const event of ["input","change"]) input.dispatchEvent(new Event(event,{bubbles:true}));
  },{label,color});
  const sync = p=>p.waitForFunction(()=>document.querySelector("#plateSyncStatus").textContent==="Synced");
  const network = (p,enabled)=>p.evaluate(async enabled=>{
    const f=await import("/firebase-config.js");
    const sdk=await import("/vendor/firebase-13.5.1/firebase-firestore.js");
    await (enabled?sdk.enableNetwork:sdk.disableNetwork)(f.db);
  },enabled);
  await first.reload();
  await open(first);
  await sync(first);
  await edit(first,"20 kg","#aa3333");
  await sync(first);
  const other=await browser.newPage();
  try {
    await other.goto(new URL("/",first.url()).href);
    await other.evaluate(uid=>{
      localStorage.setItem("plift_plates_inventory_v1",JSON.stringify({kg:[20,15,10,5,2.5,1.25],lb:[]}));
      localStorage.setItem("plift_plate_colors_v1:"+uid+":kg",JSON.stringify({20:"#abcdef",15:"#6789ef"}));
    },uid);
    await other.click("#welcomeHeaderSignInBtn");
    await other.fill("#authEmail",email);
    await other.fill("#authPassword",password);
    await other.click("#authSubmitBtn");
    await open(other);
    await verify(first,"15 kg","#6789ef",true);
    await verify(other,"20 kg","#aa3333",true);
    await verify(first,"25 kg","#ef4444",false);
    await edit(other,"1.25 kg","#abcdef");
    await verify(first,"1.25 kg","#abcdef",true);
    await sync(other);
    await network(other,false);
    await edit(other,"20 kg","#2244ff");
    await edit(first,"20 kg");
    await sync(first);
    await network(other,true);
    await verify(first,"20 kg","#2244ff",false);
    await verify(other,"20 kg","#2244ff",false);
    await click(first,"resetPlateColors");
    await verify(other,"20 kg","#3b82f6",false);
    await click(first,"tabSettingsBtn");
    await first.waitForSelector("#settingsDialog[open]");
    await click(first,"settingsUnitBtn");
    await verify(other,"45 lb","#3b82f6",false);
    await edit(other,"25 lb");
    await edit(other,"25 lb","#665544");
    await verify(first,"25 lb","#665544",true);
    await click(first,"settingsUnitBtn");
    await verify(other,"25 kg","#ef4444",false);
    await first.reload();
    await open(first);
    await verify(first,"20 kg","#3b82f6",false);
    console.log("Two-device plate sync, legacy migration, offline merge, reset and unit isolation OK");
  } finally { await other.close(); }
};

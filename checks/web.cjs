const { chromium, webkit } = require("../windows-app/node_modules/playwright");
const fs = require("node:fs");
const http = require("node:http");
const assert = require("node:assert/strict");
const path = require("node:path");
const emulator = process.argv.includes("--emulator");
const fixture = process.argv.includes("--fixture");
const ios = process.argv.includes("--webkit");
const root = path.resolve(__dirname, "..");
const errors = [];
// Windows WebKit cannot replay POST bodies when the emulator closes an
// idle HTTP connection. Use fresh connections for this local test only.
const bridge = emulator && ios && http.createServer((req,res)=>{
  const upstream = http.request({
    host:"127.0.0.1", port:8197, path:req.url, method:req.method,
    headers:{...req.headers,connection:"close"}
  }, response=>{
    res.writeHead(response.statusCode,{...response.headers,connection:"close"});
    response.pipe(res);
  });
  upstream.on("error",()=>res.destroy());
  res.on("close",()=>upstream.destroy());
  req.pipe(upstream);
});
const server = http.createServer((req,res)=>{
  const uri = new URL(req.url,"http://localhost").pathname;
  const file = path.join(root, !path.extname(uri) ? "index.html" : uri);
  if (!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  const type = {".js":"text/javascript",".html":"text/html",".css":"text/css",".json":"application/json",".png":"image/png",".jpg":"image/jpeg",".webmanifest":"application/manifest+json"}[path.extname(file)];
  res.setHeader("Content-Type",type || "application/octet-stream");
  if (emulator && uri === "/firebase-config.js") {
    const config=fs.readFileSync(file,"utf8").replace(/const firebaseConfig = [\s\S]*?\n};/,
      'const firebaseConfig = {apiKey:"demo-only",projectId:"demo-plift",authDomain:"localhost",appId:"demo-plift"};');
    assert(!config.includes("p-lift.firebaseapp.com"));
    // Windows WebKit can lose streaming responses from the local HTTP emulator.
    const testConfig = ios ? config.replace("localCache:", "experimentalForceLongPolling: true, localCache:") : config;
    return res.end(testConfig + [
      'import {connectAuthEmulator} from "./vendor/firebase-13.5.1/firebase-auth.js";',
      'import {connectFirestoreEmulator} from "./vendor/firebase-13.5.1/firebase-firestore.js";',
      'connectAuthEmulator(auth,"http://127.0.0.1:9197",{disableWarnings:true});',
      `connectFirestoreEmulator(db,"127.0.0.1",${bridge ? bridge.address().port : 8197});`
    ].join("\n"));
  }
  if (fixture && uri === "/firebase-config.js") {
    const names = fs.readFileSync(file,"utf8").split("export {").pop().split("}")[0].split(",").map(s=>s.trim()).filter(Boolean);
    const values = {auth:"{currentUser:{uid:'fixture'}}",onAuthStateChanged:"(_,cb)=>setTimeout(()=>cb({uid:'fixture',email:'local@example.invalid',metadata:{}}),0)",getDoc:"async()=>({exists:()=>true,data:()=>({state:{onboardingCompleted:true,tutorialDismissed:true}})})",setDoc:"async(_,doc)=>{window.lastSaved=doc.state}",onSnapshot:"()=>()=>{}"};
    return res.end(names.map(k=>"export const "+k+"="+(values[k]||"()=>{}")+";").join("\n"));
  }
  fs.createReadStream(file).pipe(res);
});
async function run(){
  if (bridge) await new Promise(r=>bridge.listen(0,"127.0.0.1",r));
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const b=await (ios?webkit:chromium).launch(ios?{}:{channel:process.argv.includes("--chromium")?"chromium":"msedge",args:["--enable-unsafe-swiftshader"]});
  try{
    const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    p.setDefaultTimeout(12000);
    const assets=[];
    p.on("pageerror",e=>errors.push(e.stack));
    p.on("console",m=>{if(m.type()==="error") errors.push(m.text().slice(0,200)+" "+m.location().url)});
    p.on("request",r=>{if(/^\/(data|player|vendor\/three)\//.test(new URL(r.url()).pathname)) assets.push(new URL(r.url()).pathname)});
    await p.goto("http://127.0.0.1:"+server.address().port+"/");
    await p.waitForTimeout(900);
    console.log("startup",assets,await p.locator("html").getAttribute("data-auth"));
    assert.equal(assets.length,0);
    if (!fixture && !emulator) {
      await p.waitForSelector("#welcomeHeaderSignInBtn");
      await p.click("#welcomeHeroSignUpBtn");
      assert(await p.isEnabled("#authSubmitBtn"));
      const client = await b.newPage({userAgent: await p.evaluate(()=>navigator.userAgent) + " PLiftApp/1"});
      await client.goto(new URL("/",p.url()).href);
      await client.waitForSelector('html[data-auth-view="form"]');
      assert.equal(new URL(client.url()).pathname,"/");
      assert(await client.isHidden("#authBackToWelcomeBtn"));
      await client.click("#authModeSignUpBtn");
      assert(await client.isEnabled("#authSubmitBtn"));
      assert(await client.isVisible("#authConfirmPassword"));
      await client.close();
      await p.click("#authBackToWelcomeBtn");
    }
    if(emulator){
      await p.click("#welcomeHeaderSignInBtn");
      await p.click("#authModeSignUpBtn");
      const pass=crypto.randomUUID();
      const email=crypto.randomUUID()+"@example.invalid";
      await p.fill("#authEmail",email);
      await p.fill("#authPassword",pass);
      await p.fill("#authConfirmPassword",pass);
      await p.click("#authSubmitBtn");
      await p.waitForSelector('html[data-auth=authenticated]',{timeout:25000});
      assert(await p.isHidden("#storageErrorBanner"));
      await p.reload();
      await p.waitForSelector('html[data-auth=authenticated]');
      assert(await p.isHidden("#storageErrorBanner"));
      console.log("Demo-only registration, document creation and persistent login OK");
      await require("./plates.cjs")(b,p,email,pass);
      assert.deepEqual(errors,[]);
      return;
    }
    if(fixture){
      await p.waitForSelector('html[data-auth=authenticated]');
      const click = id => p.evaluate(id=>document.getElementById(id).click(), id);
      await p.evaluate(()=>document.querySelectorAll("dialog[open]").forEach(d=>d.close()));
      if(!ios){
        const pathIs = path => p.waitForFunction(path=>location.pathname===path,path);
        const viewIs = view => p.waitForFunction(view=>document.querySelector("[data-view]")?.dataset.view===view,view);
        for (const [tab,path] of Object.entries({Split:"split",Weight:"weight",Sets:"sets",Plates:"plates",Exercises:"exercises",Calories:"calories",AiCoach:"aicoach"})) {
          await click("tab"+tab+"Btn");
          await pathIs("/"+path);
        }
        await click("tabSettingsBtn");
        await p.waitForSelector("#settingsDialog[open]");
        await pathIs("/settings");
        await p.goBack();
        await viewIs("ai");
        await p.waitForSelector("#settingsDialog[open]",{state:"hidden"});
        await p.goForward();
        await p.waitForSelector("#settingsDialog[open]");
        await p.reload();
        await p.waitForSelector("#settingsDialog[open]");
        await click("doneSettingsBtn");
        await pathIs("/aicoach");
        await p.reload();
        await viewIs("ai");
        await p.waitForTimeout(400);
        await p.evaluate(()=>document.querySelectorAll("dialog[open]").forEach(d=>d.close()));
        const origin = new URL(p.url()).origin;
        await p.goto(origin+"/missing/nested");
        await pathIs("/");
        await p.waitForSelector("#calendarPanel .yc-cell");
        await p.goto(origin+"/socialbeta");
        await viewIs("social");
        await p.goto(origin+"/settings");
        await p.waitForSelector("#settingsDialog[open]");
        await click("doneSettingsBtn");
        await pathIs("/");
        await p.goto(origin+"/aicoach");
        await viewIs("ai");
        await p.waitForTimeout(400);
        await p.evaluate(()=>document.querySelectorAll("dialog[open]").forEach(d=>d.close()));
        console.log("Direct routes, unknown fallback, history and settings/AI refresh OK");
        await p.selectOption("#aiGateProviderSelect","custom");
        await p.fill("#aiGateCustomUrlInput","http://example.invalid/v1");
        await p.fill("#aiGateKeyInput","mock-provider-value");
        await click("aiGateVerifyBtn");
        await p.waitForFunction(()=>document.querySelector("#aiGateStatus").textContent.includes("HTTPS"));
        await p.selectOption("#aiGateProviderSelect","gemini");
        let header=false;
        await p.route("https://generativelanguage.googleapis.com/**",route=>{
          const req=route.request();
          header=req.headers()["x-goog-api-key"]==="mock-provider-value" && !req.url().includes("key=");
          return route.fulfill({json:{models:[]},headers:{"access-control-allow-origin":"*"}});
        });
        await p.fill("#aiGateKeyInput","mock-provider-value");
        await click("aiGateVerifyBtn");
        await p.waitForSelector("#aiChatShell");
        assert(header);
        assert(await p.evaluate(()=>!JSON.stringify(localStorage).includes("mock-provider-value")));
        console.log("Mock provider key handling OK");
      }
      await click("tabCaloriesBtn");
      for (const [input,value] of Object.entries({Name:"Test meal",Qty:"2",Protein:"20",Carbs:"30",Fat:"2.5"})) {
        await p.fill("#food"+input+"Input",value);
      }
      assert.equal(await p.inputValue("#foodKcalInput"),"445");
      await p.locator("#foodAddForm button").click();
      assert.match(await p.innerText("#foodLogList"),/445/);
      await click("tabCalendarBtn");
      const days = p.locator("#calendarPanel .yc-cell");
      await days.last().waitFor();
      assert.equal(await days.count(),364);
      for (const width of [320,695,1440]) {
        await p.setViewportSize({width,height:844});
        assert(await days.evaluateAll(cells=>{
          const today = new Date();
          const grid = cells[0].parentElement;
          if (grid.scrollWidth > grid.clientWidth + 1) return false;
          return cells.every((cell,i)=>{
            const date = new Date(today.getFullYear(),today.getMonth(),today.getDate()+i-363);
            if (cell.dataset.date !== [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-")) return false;
            if (!i) return true;
            const prev = cells[i-1];
            return cell.offsetTop === prev.offsetTop ? cell.offsetLeft > prev.offsetLeft :
              i >= 14 && cell.offsetLeft === cells[0].offsetLeft && cell.offsetTop > prev.offsetTop;
          });
        }));
      }
      await p.setViewportSize({width:390,height:844});
      await days.nth(362).click();
      assert.equal(await p.innerText("#yearlyHeatmapTooltip"),await days.nth(362).getAttribute("title"));
      console.log("Calendar heatmap dates, horizontal flow and day details OK");
      await p.evaluate(async () => {
        const {renderE1RMChart} = await import("/js/core/charts.js");
        renderE1RMChart("Bench Press", [
          {iso:"2026-03-10", sets:[{weightDone:90,repsDone:10}]},
          {iso:"2026-03-03", sets:[{weightDone:100,repsDone:1}]}
        ]);
      });
      assert.equal(await p.locator("#e1rmChartWrap .chart-dot-actual").count(),2);
      assert.match(await p.locator("#e1rmChartWrap").textContent(),/120\.0 kg/);
      await click("startTodayBtn");
      await p.waitForSelector(".set-done-btn");
      if(process.env.PREVIEW) await p.screenshot({path:path.join(process.env.TEMP,"workout.png")});
      await p.locator(".set-done-btn").first().click();
      await click("tabSplitBtn");
      await p.waitForFunction(()=>location.pathname==="/split");
      await p.goBack();
      await p.waitForFunction(()=>location.pathname==="/");
      await click("restPlusBtn");
      await click("restMinusBtn");
      await click("restStartPauseBtn");
      const paused = await p.innerText("#restReadout");
      await p.waitForTimeout(1200);
      assert.equal(await p.innerText("#restReadout"),paused);
      await click("restStartPauseBtn");
      await p.evaluate(()=>{
        const now=Date.now;
        Date.now=()=>now()+120000;
        document.dispatchEvent(new Event("visibilitychange"));
        Date.now=now;
      });
      assert.equal(await p.innerText("#restReadout"),"00:00");
      await click("liveFinishBtn");
      await p.waitForFunction(()=>Object.values(window.lastSaved?.entries||{}).some(e=>e.completed));
      await click("tabSetsBtn");
      await p.waitForSelector("#yearlyHeatmapCard",{state:"hidden"});
      assert.match(await p.innerText("#setsHistoryCount"),/1/);
      console.log("Meal, workout, rest timer and distribution OK");
      for (const width of [320,390,1440]){
        await p.setViewportSize({width,height:844});
        const clipped = await p.evaluate(()=>{
          const clipped=[];
          for(const d of document.querySelectorAll("dialog.app-dialog")){
            if (d.open) continue;
            d.showModal();
            if(d.scrollWidth>d.clientWidth+2 || d.getBoundingClientRect().width>innerWidth+1) clipped.push(d.id);
            d.close();
          }
          return clipped;
        });
        if(clipped.length) errors.push(width+" dialog overflow: "+clipped.join(","));
        for(const tab of ["calendar","split","weight","calories","sets","ai","exercises"]){
          await p.evaluate(tab=>{
            document.querySelectorAll("dialog[open]").forEach(d=>d.close());
            document.querySelector('[data-tab="'+tab+'"]').click();
          },tab);
          await p.waitForTimeout(220);
          const over=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
          if(over>1)errors.push(tab+" "+width+" overflow "+over);
          if(process.env.PREVIEW && width===390) await p.screenshot({path:path.join(process.env.TEMP,tab+".png")});
        }
      }
      await p.waitForSelector(".repo-view-3d-btn");
      const groups=await p.evaluate(()=>[...new Set([...document.querySelectorAll("#repoFocusSvgWrap [data-group]")].map(n=>n.dataset.group))]);
      assert.equal(groups.length,24);
      for(const g of groups){
        const count=await p.evaluate(g=>{
          document.querySelector('#repoFocusSvgWrap [data-group="'+g+'"]').dispatchEvent(new MouseEvent("click"));
          return document.querySelector("#repoFocusTitle").textContent===g && document.querySelectorAll(".repo-card").length;
        },g);
        if(!count)errors.push("empty "+g);
      }
      assert(!assets.some(a=>a.endsWith(".bin")));
      if(!ios){
        for(let i=0;i<2;i++){
          await p.locator(".repo-view-3d-btn").first().click();
          await p.waitForSelector(".ex3d-overlay.is-loading",{state:"hidden",timeout:25000});
          assert(await p.locator(".ex3d-overlay.is-error").isHidden(),assets.join(","));
          const canvas=p.locator(".ex3d-canvas");
          const box=await canvas.boundingBox();
          await p.mouse.move(box.x+80,box.y+100);
          await p.mouse.down();
          await p.mouse.move(box.x+200,box.y+110,{steps:6});
          await p.mouse.up();
          await p.locator('[data-role="play-toggle"]').click();
          await p.keyboard.press("Escape");
          await p.waitForTimeout(250);
          assert(await canvas.evaluate(c=>c.getContext("webgl2").isContextLost()));
        }
      }
      const fallback=await p.evaluate(async()=>{
        const host=document.createElement("div");
        document.body.append(host);
        const lib=await import("/exercises-3d.js");
        await lib.mountExercise3D(host,"ZZZ Unique Custom Movement","Move slowly");
        const text=host.querySelector("[data-role=error-text]").textContent;
        host.remove();
        lib.disposeExercise3D();
        return text;
      });
      assert.match(fallback,/No 3D animation/);
      console.log("24 filters and custom fallback OK, unique clips",new Set(assets.filter(a=>a.includes("/clips/"))).size);
    }
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    if(fixture && !ios) {
      // The SW should serve the already-viewed binary and player modules offline.
      const files=[...new Set(assets)];
      await p.context().setOffline(true);
      const cached=await p.evaluate(async files=>Promise.all(files.map(async url=>{
        const r=await fetch(url);
        return r.ok && !r.headers.get("content-type").includes("text/html");
      })),files);
      assert(cached.every(Boolean));
      await p.goto(new URL("/settings",p.url()).href);
      await p.waitForSelector("#settingsDialog[open]");
      await p.goto(new URL("/aicoach",p.url()).href);
      await p.waitForSelector('#mainWorkspace[data-view="ai"]');
    }
    await p.context().setOffline(true);
    await p.reload();
    await p.waitForTimeout(700);
    assert(await p.locator(fixture?"html[data-auth=authenticated]":"#welcomeHeaderSignInBtn").isVisible());
    console.log("offline reload OK");
  } finally {await b.close();console.log(errors)}
  assert.deepEqual(errors,[]);
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  server.close();
  if (bridge) bridge.close();
});

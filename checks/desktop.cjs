const {_electron}=require("../windows-app/node_modules/playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const os=require("node:os");
(async()=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),"pl-smoke-"));
  const options=process.argv.includes("--dev")?{
    executablePath:require("../windows-app/node_modules/electron"),args:[path.resolve("windows-app")]
  }:{executablePath:path.resolve("windows-app/dist/win-unpacked/P-lift.exe"),args:[]};
  options.args.push("--user-data-dir="+profile);
  const app=await _electron.launch(options);
  try{
    const p=await app.firstWindow();
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,250))});
    try{
      await p.waitForURL("https://p-lift.web.app/**");
      await p.reload();
      await p.waitForSelector("#authModeSignUpBtn",{timeout:12000});
      assert.equal(new URL(p.url()).pathname, "/");
      assert.equal(await p.evaluate(()=>typeof window.require),"undefined");
      await p.click("#authModeSignUpBtn");
      assert(await p.isEnabled("#authSubmitBtn"));
      console.log("Launch, sandbox and registration gate OK",p.url());
      await p.evaluate(async()=>{
        const host=document.createElement("dialog");
        host.style.width="500px";
        document.body.append(host);
        host.showModal();
        const lib=await import("/exercises-3d.js");
        window.disposeTest=lib.disposeExercise3D;
        const items=await lib.loadTalktoFitCatalog();
        await lib.mountExercise3D(host,items[0].name);
      });
      await p.waitForTimeout(800);
      assert(await p.isHidden(".ex3d-overlay.is-error"));
      assert(await p.evaluate(()=>!!document.querySelector(".ex3d-canvas").getContext("webgl2")));
      await p.locator(".ex3d-sex-btn[data-sex=female]").click();
      await p.waitForSelector(".ex3d-overlay.is-loading",{state:"hidden"});
      assert(await p.isHidden(".ex3d-overlay.is-error"));
      await p.evaluate(()=>window.disposeTest());
      console.log("Desktop male and female WebGL rendering OK");
      for (const route of ["/settings","/aicoach"]) {
        await p.goto("https://p-lift.web.app"+route);
        await p.reload();
        await p.waitForSelector("html[data-auth=locked]");
        assert.equal(new URL(p.url()).pathname,route);
      }
      console.log("Desktop deep links preserved through signed-out reloads");
    }finally{console.log("Console errors",errors)}
    assert.deepEqual(errors,[]);
  }finally{
    await app.close();
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:5});
  }
})().catch(e=>{console.error(e);process.exitCode=1});

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
for (const file of ["app.js","firebase-config.js","ui2.js","exercises-3d.js","sw.js",
    ...["js/core","js/tabs","js/data","checks","player","vendor/firebase-13.5.1","vendor/three","windows-app"].flatMap(dir=>
      fs.readdirSync(dir).filter(n=>/\.c?js$/.test(n)).map(n=>path.join(dir,n)))]) {
  execFileSync(process.execPath,["--check",file]);
}
const web=require("../firebase.json").hosting.public;
const win="windows-app/dist/win-unpacked/resources/web";
const names=fs.readdirSync(web,{recursive:true}).filter(n=>fs.statSync(path.join(web,n)).isFile() && n!==".generated-by-plift");
assert(!fs.existsSync(win),"Desktop must load the live site without a bundled copy");
assert(fs.existsSync(path.join(path.dirname(win),"app.asar")),"Missing Electron app");
for(const file of names) {
  const src=fs.readFileSync(file);
  assert(src.equals(fs.readFileSync(path.join(web,file))),"Stale Hosting file: "+file);
}
assert(!names.some(n=>/windows-app|\.log$|node_modules|\.git|firestore.rules|\.exe$|\.env/.test(n)));
const manifest=JSON.parse(fs.readFileSync("manifest.webmanifest","utf8"));
for(const entry of [...manifest.icons,...manifest.screenshots]) {
  const png=fs.readFileSync(path.join(web,entry.src));
  assert.equal(png.readUInt32BE(16)+"x"+png.readUInt32BE(20),entry.sizes,entry.src);
}
console.log("Syntax, manifest, Hosting and desktop resources OK:",names.length,"release files");

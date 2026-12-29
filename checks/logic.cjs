const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = ["workspace","charts","utils"].map(n=>fs.readFileSync("js/core/"+n+".js","utf8")).join("\n").replaceAll("\r","");
const ctx = vm.createContext({state:{calorieProfile:{}},saveState(){},renderCalorieCalculator(){},getCurrentTargetCalories:()=>2000});
for(const name of ["calcE1RM","getActualCycleE1RM","computeExpectedPoints","applyMacroGrams","toDayNumber","diffDays"]){
  const start=source.indexOf("  function "+name+"(");
  assert(start>0);
  vm.runInContext(source.slice(start,source.indexOf("\n  }",start)+4),ctx);
}
for(const [w,r,result] of [[90,10,120],[125,1,125],[0,1,null],[4,-1,null],[Infinity,4,null],[4,1.2,null]])assert.equal(ctx.calcE1RM(w,r),result);
const m=ctx.getActualCycleE1RM([{iso:"2026-03-10",sets:[{weightDone:120,repsDone:1,skipped:true},{weightDone:100,repsDone:1}]},{iso:"2026-03-09",sets:[{weightDone:90,repsDone:10}]}]);
assert.equal(m.get(0).val,120);
assert.equal(m.get(1).val,100);
assert.deepEqual(Array.from(ctx.computeExpectedPoints({start:100,segments:[{fromCycle:0,gain:2},{fromCycle:2,gain:3}]},3),v=>v.val),[100,102,105,108]);
for(const macro of ["protein","carbs","fat"]){
  for(const grams of [1,60,120,800]){
    ctx.applyMacroGrams(macro,grams);
    const {proteinPct:p,carbsPct:c}=ctx.state.calorieProfile;
    assert(p>=10 && c>=10 && p+c<=90);
  }
}
assert.equal(ctx.diffDays(new Date(2026,2,10),new Date(2026,2,3)),7);
const catalog=require("../data/catalog.json");
assert.equal(new Set(catalog.flatMap(e=>e.muscles.map(m=>m.name))).size,22);
for(const {id} of catalog)for(const sex of ["male","female"]){
  const file=fs.readFileSync("data/clips/"+id+"-"+sex+".bin");
  assert.equal(file.toString("ascii",0,4),"TTF1");
  const h=JSON.parse(file.toString("utf8",8,file.readUInt32LE(4)));
  for(const ext of [".bin",".json"]){
    assert(fs.existsSync("data/rigs/"+h.rig+ext));
    for(const name of [h.prop,h.stationary,...(h.pieces||[]).map(p=>p[0]),...(h.rigid||[])].filter(Boolean)){
      assert(fs.existsSync("data/equipment/"+name+ext),name);
    }
  }
}
console.log("Calculation checks and",catalog.length*2,"clip headers and dependencies passed");

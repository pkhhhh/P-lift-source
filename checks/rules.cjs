const {initializeTestEnvironment,assertSucceeds,assertFails}=require("../windows-app/node_modules/@firebase/rules-unit-testing");
const {doc,getDoc,getDocs,setDoc,deleteDoc,updateDoc,serverTimestamp,collection,setLogLevel}=require("../windows-app/node_modules/firebase/firestore");
const fs=require("node:fs");
setLogLevel("error");
const state={
  theme:"dark",activeTab:"calendar",accentColor:"violet",bgColor:"oled",autoSkipMissed:false,
  calendarView:"week",unit:"kg",weekStartsOn:1,repeatMode:"weekly",splitName:"Sample",
  restTimerEnabled:true,restTimerSeconds:90,startDate:"2026-12-01",split:[],customPresets:[],
  customExercises:[],archivedDays:{},entries:{},exerciseExpectations:{},foodLogs:{},
  foodLibraryOverrides:{},customFoods:[],weightLogs:[],calorieProfile:{
    unit:"metric",sex:"male",age:30,weight:70,height:175,activity:1.2,goalDelta:0,
    proteinPct:30,carbsPct:45,locked:false
  }
};
(async()=>{
  const rules=fs.readFileSync("firestore.rules","utf8");
  const env=await initializeTestEnvironment({projectId:"demo-plift",firestore:{host:"127.0.0.1",port:8197,rules}});
  try{
    await env.clearFirestore();
    const db=env.authenticatedContext("one").firestore();
    const other=env.authenticatedContext("two").firestore();
    const guest=env.unauthenticatedContext().firestore();
    const user=doc(db,"users/one");
    const payload={schemaVersion:1,uid:"one",clientWriteId:"test",updatedAt:serverTimestamp(),state};
    await assertSucceeds(setDoc(user,payload));
    await assertSucceeds(getDoc(user));
    const prefsPath="users/one/preferences/plates";
    const customPath="users/one/customPlates/kg_7500";
    const customPlate={enabled:true,color:"#a78bfa",count:null};
    await assertSucceeds(setDoc(doc(db,customPath),customPlate));
    await assertSucceeds(updateDoc(doc(db,customPath),{count:4}));
    await assertSucceeds(getDocs(collection(db,"users/one/customPlates")));
    await assertFails(getDoc(doc(other,customPath)));
    await assertFails(setDoc(doc(other,customPath),customPlate));
    await assertFails(deleteDoc(doc(guest,customPath)));
    await assertFails(updateDoc(doc(db,customPath),{count:3}));
    await assertFails(setDoc(doc(db,"users/one/customPlates/lb_0"),customPlate));
    await assertSucceeds(deleteDoc(doc(db,customPath)));
    const prefs=doc(db,prefsPath);
    const palette = sizes => Object.fromEntries(sizes.map(size=>[size,{enabled:false,color:"#33Ffad"}]));
    await assertSucceeds(setDoc(prefs,{
      kg:palette([25,20,15,10,5,2.5,1.25]),lb:palette([45,35,25,10,5,2.5])
    }));
    await assertSucceeds(setDoc(prefs,{kg:{"1.25":{enabled:true}}},{merge:true}));
    await assertSucceeds(getDoc(prefs));
    await assertFails(getDocs(collection(db,"users/one/preferences")));
    await assertFails(setDoc(doc(db,"users/one/preferences/other"),{}));
    for (const invalid of [{extra:1},{kg:[]},{lb:{"1.25":{enabled:true}}},{kg:{"45":{}}},
      {kg:{"20":{color:"red"}}},{lb:{"2.5":{color:123}}},{kg:{"10":{enabled:0}}},
      {lb:{"35":{enabled:"false"}}},{kg:{"15":{unknown:true}}}]) {
      await assertFails(setDoc(prefs,invalid));
    }
    for (const client of [guest,other]) {
      const foreign=doc(client,prefsPath);
      await assertFails(getDoc(foreign));
      await assertFails(setDoc(foreign,{kg:{"10":{enabled:true}}}));
      await assertFails(deleteDoc(foreign));
    }
    await assertSucceeds(deleteDoc(prefs));
    console.log("Owner-only plate preferences and per-size validation OK");
    await assertSucceeds(updateDoc(user,{"state.restTimerSeconds":120,updatedAt:serverTimestamp()}));
    for(const stranger of [other,guest]){
      const ref=doc(stranger,"users/one");
      await assertFails(getDoc(ref));
      await assertFails(setDoc(ref,payload));
      await assertFails(deleteDoc(ref));
    }
    await assertFails(getDocs(collection(db,"users")));
    await assertFails(getDoc(doc(db,"socialPosts/test")));
    for(const bad of [{uid:"two"},{extra:true},{updatedAt:new Date(0)},{state:{...state,restTimerSeconds:10.2}},
      {state:{...state,startDate:"2026-99-99"}},{state:{...state,split:"text"}},
      {state:{...state,calorieProfile:{...state.calorieProfile,carbsPct:79}}}]){
      await assertFails(setDoc(user,{...payload,...bad}));
    }
    const email="admin@example.org";
    for(const verified of [false,true]){
      const admin=env.authenticatedContext("mod",{email,email_verified:verified,admin:true}).firestore();
      const check=verified?assertSucceeds:assertFails;
      await check(getDoc(doc(admin,"socialPosts/test")));
      const message={senderUid:"mod",senderName:"Admin",senderEmail:email,recipientEmail:"user@example.org",
        type:"message",title:"",body:"Example",createdAt:serverTimestamp(),createdAtMs:Date.now()};
      await check(setDoc(doc(admin,"socialMessages/test"),message));
      await assertFails(setDoc(doc(admin,"socialMessages/invalid"),{...message,senderEmail:"user@example.org"}));
    }
    await assertSucceeds(deleteDoc(user));
    console.log("Firestore owner, schema, timestamp and verified administrator tests passed");
  } finally {await env.cleanup()}
})().catch(e=>{console.error(e);process.exitCode=1});

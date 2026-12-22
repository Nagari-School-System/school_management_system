const {chromium}=require("playwright-core"),path=require("path"),fs=require("fs"),assert=require("assert");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{
 for(const role of ["STUDENT","TEACHER","PRINCIPAL"]){
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(4000);
 await page.addInitScript(role=>{
 localStorage.setItem("school_user",JSON.stringify({username:"test",displayName:"Test",role,profileId:1}));
 localStorage.setItem("school_access_token","synthetic");localStorage.setItem("school_refresh_token","synthetic");
 },role);
 let scans=[];const errors=[];page.on("pageerror",e=>errors.push(e.message));
 const set={id:1,title:"Quiz",kind:"MOCK",subject:"English",question_count:1,version:1,duration_minutes:5};
 const question={id:1,points:1,prompt:"Choose A",options:["A","B"],answer:null};
 const attempt={id:1,set,status:"IN_PROGRESS",questions:[question],score:null,max_score:1};
 await page.route("**/*",async r=>{
 const req=r.request(),p=new URL(req.url()).pathname;
 if(p.startsWith("/api/")){
 let json={results:[]};
 if(p.endsWith("scan/")){
 scans.push(req.postDataJSON());
 if(scans.length===1)return r.abort('internetdisconnected');
 if(scans.length===2)return r.fulfill({status:409,json:{error:"Conflict"}});
 json={record_id:1,name:"Synthetic Student",class:"J1",type:"student",status:"PRESENT"};
 }
 if(p.endsWith("release/"))return r.fulfill({status:403,json:{error:"Collector denied"}});
 if(p.endsWith("/sets/"))json={results:[set]};
 if(p.endsWith("weekly-plan/"))json={focus_topics:[],suggestions:[],exam_dates:[]};
 if(p.endsWith("attempts/"))json=attempt;
 if(req.method()==="PATCH"){question.answer=req.postDataJSON().answer;json={saved:true}}
 if(p.endsWith("submit/"))json={...attempt,status:"SUBMITTED",score:1,questions:[{...question,is_correct:true,explanation:"Correct solution"}]};
 return r.fulfill({json});
 }
 if(!req.url().startsWith("http://localhost:4444/"))return r.abort();
 const file=path.join(process.cwd(),"frontend","dist",req.resourceType()==="document"?"index.html":p);
 if(fs.existsSync(file))return r.fulfill({path:file});
 return r.abort();
 });
 await page.goto("http://localhost:4444/"+(role==="STUDENT"?"practice":"attendance/scanner"));
 if(role==="STUDENT"){
 const start=page.getByRole("button",{name:"Start mock"});await start.press("Enter");
 const input=page.getByRole("radio",{name:"A",exact:true});await input.press("Space");
 await page.waitForTimeout(1200);assert.equal(question.answer,"A");
 assert.equal(await page.getByText("Ask for a hint").count(),0);
 await page.reload();await start.press("Enter");await input.waitFor();assert(await input.isChecked());
 await page.getByRole("button",{name:"Finish attempt"}).press("Enter");await page.getByText(/Correct solution/).waitFor();
 }else await page.getByRole("heading",{name:"Barcode scanner"}).waitFor();
 if(role!=="STUDENT"){
 const field=page.locator("#barcode-token");
 await field.fill("fixture");await field.press("Enter");
 const retry=page.getByText("Retry arrivals");await retry.click();
 await page.getByText(/Conflict/).waitFor();await retry.click();await page.getByText(/All queued arrivals synced/).waitFor();
 assert.deepEqual(scans[0],scans[2]);
 await field.fill("second");await field.press("Enter");await page.getByText("Synthetic Student",{exact:true}).waitFor();
 if(role==="PRINCIPAL"){
 await page.getByLabel("Registered collector ID").fill("7");await page.getByText("Verify collector").click();
 await page.getByText(/Collector denied/).waitFor();
 }else assert.equal(await page.getByText("Verify collector").count(),0);
 await field.fill("next");assert.equal(await page.getByText("Synthetic Student",{exact:true}).count(),0);
 }
 console.log(role,"390px",await page.evaluate(()=>document.documentElement.scrollWidth),errors);
 assert(!errors.length);await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})

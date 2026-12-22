const {chromium}=require("playwright-core"),path=require("path"),fs=require("fs"),assert=require("assert");
(async()=>{
 const browser=await chromium.launch({channel:"chrome",headless:true});
 try{
 for(const role of ["PRINCIPAL"]){
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(4000);
 await page.addInitScript(role=>{
 localStorage.setItem("school_user",JSON.stringify({username:"test",displayName:"Test",role,profileId:1}));
 localStorage.setItem("school_access_token","synthetic");localStorage.setItem("school_refresh_token","synthetic");
 },role);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));

 let attempts=0;
 await page.route("**/*",async r=>{
 const req=r.request(),p=new URL(req.url()).pathname;
 if(p.startsWith("/api/")){
 let json={results:[{id:1,name:"First"}]};
 if(p.endsWith("/timetable/1/"))json={version:"abc",periods:[{id:1,type:"TEACHING",start:"09:00",end:"10:00",label:"P1"}],results:[{id:1,class_id:1,start:"09:00",weekday:1,teacher:"Teacher",teacher_id:2,room:"Hall",room_id:3,subject:"Writing",updated_at:"original"}]};
 if(req.method()==="PATCH"){
 assert.equal(req.postDataJSON().updated_at,"original");attempts++;
 return r.fulfill({status:409,json:{error:"Room occupied"}})}
  return r.fulfill({json});
 }
 if(!req.url().startsWith("http://localhost:4444/"))return r.abort();
 const file=path.join(process.cwd(),"frontend","dist",req.resourceType()==="document"?"index.html":p);
 if(fs.existsSync(file))return r.fulfill({path:file});
 return r.abort();
 });

 await page.goto("http://localhost:4444/scheduling");
 const button=name=>page.getByRole("button",{name,exact:true});
 await button("Show week").click();
 await button("Move").press("Enter");
 await button("Move to Tuesday P1").press("Enter");
 await page.getByText("Room occupied").waitFor();
 assert.equal(attempts,1);
 assert.equal(await page.locator("td:nth-child(2)").getByText("Writing").count(),1);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 assert.deepEqual(errors,[]);
 console.log("390px timetable and rejected keyboard edit passed");
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})

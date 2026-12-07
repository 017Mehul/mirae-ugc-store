const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs/promises");
const path=require("node:path");
const { chromium }=require("playwright");

const repo=path.resolve(__dirname,"..");
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://127.0.0.1");
  const file=path.resolve(repo,'.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(repo+path.sep)){res.writeHead(404).end();return;}
  const bytes=await fs.readFile(file);
  const kind={".html":"text/html",".js":"application/javascript",".css":"text/css"}[path.extname(file)];
  if(kind)res.setHeader("Content-Type",kind);
  res.end(bytes);
 }catch{res.writeHead(404).end();}
});

(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({ viewport: { width:390,height:844 }, reducedMotion:'reduce' });
  page.setDefaultTimeout(12000);
  await page.route("https://**",route=>route.abort());
  let enabled=false, reorder=false;
  const red={id:"070906bc-ee17-4c73-94f6-ff7b30927616",name:"Red fixture",slug:"red",price_inr:500,category:"DRESSES",available_sizes:["M"]};
  const blue={id:"3f0dab68-b1ac-4b3b-a013-a164ff63ee37",name:"Blue fixture",slug:"blue",price_inr:700,category:"TOPS",available_sizes:["M"]};
  const captured=[];
  await page.route("**/api/products",route=>route.fulfill({json:{products:reorder?[blue,red]:[red,blue]}}));
  await page.route("**/api/config",route=>route.fulfill({json:{demoCheckoutEnabled:enabled}}));
  await page.route("**/api/csrf",route=>route.fulfill({json:{csrfToken:"ci-fixture"}}));
  await page.route("**/api/checkout",route=>{
   captured.push(route.request().postDataJSON());
   return captured.length===1?route.fulfill({status:503,json:{error:"Synthetic retry"}}):
    route.fulfill({json:{demo:true,orderId:"fixture-order"}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"Red fixture"}).waitFor();
  const storyButton=page.getByRole("button",{name:"SHOP LINEN LAYERS"});
  await storyButton.scrollIntoViewIfNeeded();
  await storyButton.press("Enter");
  await page.locator("#modal-content").getByRole("button",{name:/Red fixture/}).press("Enter");
  await page.locator("[data-modal-add]").press("Enter");
  await page.locator("#drawer [data-action=checkout]").press("Enter");
  await page.getByRole("heading",{name:"Demo checkout unavailable"}).waitFor();
  assert.equal(captured.length,0);
  reorder=true;enabled=true;
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:"Blue fixture"}).waitFor();
  await page.locator("nav [data-action=cart]").press("Enter");
  assert.match(await page.locator("#cart-items").innerText(),/Red fixture/);
  assert.doesNotMatch(await page.locator("#cart-items").innerText(),/Blue fixture/);
  await page.locator("#drawer [data-action=checkout]").press("Enter");
  const submit=page.getByRole("button",{name:"PLACE DEMO ORDER"});
  await submit.press("Enter");
  await page.getByText("Synthetic retry").waitFor();
  await submit.press("Enter");
  await page.getByRole("heading",{name:"Demo order confirmed"}).waitFor();
  assert.deepEqual(Object.keys(captured[0]).sort(),["checkout_key","items"]);
  assert.equal(captured[0].items[0].story_key,"linen-layers");
  assert.equal(captured[0].items[0].product_id,red.id);
  assert.deepEqual(captured[0],captured[1]);
  console.log("Mobile-width keyboard staging fixture: disabled guard, product ID after reorder, no customer details and same-key retry passed.");
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());

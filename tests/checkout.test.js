const assert = require("node:assert/strict");
const test = require("node:test");
const { makeHandler } = require("../api/checkout");

const item = { product_id: "070906bc-ee17-4c73-94f6-ff7b30927616", size: "M", quantity: 1 };
const body = {
  items: [item], checkout_key: "0dd3ef14-ed25-431b-b5ba-7c770955763a", customer_email: "demo@example.com",
  shipping_address: { name: "Demo User", phone: "9999999999", address: "Example Street", city: "Jaipur", state: "Rajasthan", pincode: "302001" }
};
function response() { return { code: 0, status(code) { this.code = code; return this; }, json(payload) { this.payload = payload; return this; } }; }
function setup({returns, user, mustMfa}={}) {
  const calls=[];
  const handler=makeHandler({
    protections:{ enforceOrigin:()=>true,enforceRateLimit:()=>true,requireCsrf:()=>true },
    mfaRequired:async()=>mustMfa,
    getDb:()=>({
      auth:{ getUser:async()=> ({data:{user}}) },
      rpc:async(...args)=>{calls.push(args);return returns ?? {data:{order_id:"order",amount:2500}};}
    })
  });
  return { calls, async submit(payload=body, headers={}) {const res=response(); await handler({method:"POST",headers,body:payload},res); return res;} };
}
test("server sends one atomic transaction and ignores client prices", async()=>{
  const s=setup();const r=await s.submit({...body,items:[{...item, unit_price_inr:1}]});
  assert.equal(r.code,200);assert.equal(r.payload.amount,2500);assert.equal(s.calls.length,1);
  assert.equal(s.calls[0][0],"place_demo_order");assert.deepEqual(s.calls[0][1].p_items,[item]);
});
test("equivalent requests consolidate duplicate lines and use identical fingerprints", async()=>{
  const s=setup();await s.submit({...body,items:[item,item]});await s.submit({...body,items:[{...item,quantity:2}]});
  assert.equal(s.calls[0][1].p_request_fingerprint,s.calls[1][1].p_request_fingerprint);
  assert.equal(s.calls[0][1].p_items[0].quantity,2);
});
test("rejects missing keys and combined counts above the per-variant cap",async()=>{
  const s=setup();assert.equal((await s.submit({...body,checkout_key:undefined})).code,400);
  assert.equal((await s.submit({...body,items:[{...item,quantity:20},item]})).code,400);
  assert.equal(s.calls.length,0);
});
test("maps known transactional conflicts to 409 without leaking database details",async()=>{
  const s=setup({returns:{error:{code:"P0001",message:"out_of_stock"}}});assert.equal((await s.submit()).code,409);
  const bad=setup({returns:{error:{code:"XX000",message:"private schema detail"}}});
  const r=await bad.submit();assert.equal(r.code,503);assert.doesNotMatch(r.payload.error,/private/);
});
test("does not silently downgrade authenticated orders to guest or bypass MFA",async()=>{
  const bad=setup();assert.equal((await bad.submit(body,{authorization:"Bearer invalid"})).code,401);assert.equal(bad.calls.length,0);
  const mfa=setup({user:{id:"user"},mustMfa:true});assert.equal((await mfa.submit(body,{authorization:"Bearer token"})).code,403);assert.equal(mfa.calls.length,0);
});
test("accepts only known editorial attribution tags",async()=>{
  const s=setup();const r=await s.submit({...body,items:[{...item,story_key:"linen-layers"}]});
  assert.equal(r.code,200);assert.equal(s.calls[0][1].p_items[0].story_key,"linen-layers");
  assert.equal((await s.submit({...body,items:[{...item,story_key:"unknown"}]})).code,400);
  assert.equal(s.calls.length,1);
});

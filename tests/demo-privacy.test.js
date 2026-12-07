const test = require('node:test');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');

test('demo contact and newsletter reject personal details unless individually enabled', async () => {
  const localRequire = createRequire(__filename);
  const supabase = localRequire('../api/_lib/supabase');
  const originalGetAdmin = supabase.getSupabaseAdmin;
  let insertions = 0;
  supabase.getSupabaseAdmin = () => ({
    from: () => ({
      insert: async () => { insertions++; return {error:null}; },
      upsert: async () => { insertions++; return {error:null}; }
    })
  });
  const router = {
    CONTACT: localRequire('../api/contact'),
    NEWSLETTER: localRequire('../api/newsletter')
  };
  const previous = Object.fromEntries(Object.keys(router).map(key => [key, process.env['MIRAE_ENABLE_' + key]]));
  const request = {method:'POST',headers:{cookie:'mirae_csrf=fixture','x-csrf-token':'fixture'},body:{
    name:'Synthetic Test',email:'demo@example.test',message:'Test fixture only.'
  }};
  const run = async handler => {
    const res = {headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
    await handler(request,res);
    return res;
  };
  try {
    for (const setting of Object.keys(router)) delete process.env['MIRAE_ENABLE_' + setting];
    for (const handler of Object.values(router)) {
      const result = await run(handler);
      assert.equal(result.code,503);
      assert.equal(result.headers['Cache-Control'],'no-store');
      assert.match(result.body.error,/No details were saved/);
    }
    assert.equal(insertions,0);
    process.env.MIRAE_ENABLE_CONTACT='true';
    assert.equal((await run(router.CONTACT)).code,201);
    assert.equal((await run(router.NEWSLETTER)).code,503);
    process.env.MIRAE_ENABLE_NEWSLETTER='true';
    assert.equal((await run(router.NEWSLETTER)).code,200);
    assert.equal(insertions,2);
  } finally {
    supabase.getSupabaseAdmin=originalGetAdmin;
    for (const [key,value] of Object.entries(previous)) {
      if (value===undefined) delete process.env['MIRAE_ENABLE_'+key];
      else process.env['MIRAE_ENABLE_'+key]=value;
    }
  }
});

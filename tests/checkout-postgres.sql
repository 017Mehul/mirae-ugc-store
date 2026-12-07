-- Disposable Postgres only; abort shell on any assertion.
insert into public.products(id,slug,name,price_inr,category)
values ('070906bc-ee17-4c73-94f6-ff7b30927616','ci-test','CI Test',500,'test');
insert into public.product_variants(product_id,size,stock)
values ('070906bc-ee17-4c73-94f6-ff7b30927616','M',2);
create function public.fixture_checkout(key uuid, fingerprint text default repeat('a',64))
returns jsonb language sql as $$
select public.place_demo_order(key,fingerprint,null,'ci@example.com',
  '{"name":"CI","phone":"9999999999","address":"Test","city":"Jaipur","state":"Rajasthan","pincode":"302001"}',
  '[{"product_id":"070906bc-ee17-4c73-94f6-ff7b30927616","size":"M","quantity":1,"story_key":"linen-layers"}]')
$$;
do $$
declare first_result jsonb;
begin
  first_result := public.fixture_checkout('00000000-0000-0000-0000-000000000001');
  assert (first_result->>'amount')::integer = 500, 'DB should set the price';
  assert (select story_key from public.order_items where order_id=(first_result->>'order_id')::uuid) = 'linen-layers', 'Item should retain editorial attribution';
  assert first_result = public.fixture_checkout('00000000-0000-0000-0000-000000000001'), 'Retry must be identical';
  begin
    perform public.fixture_checkout('00000000-0000-0000-0000-000000000001',repeat('b',64));
    raise exception 'Expected checkout_key_conflict';
  exception when raise_exception then if sqlerrm <> 'checkout_key_conflict' then raise; end if;
  end;
end;
$$;

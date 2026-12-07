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

-- Verify the fixture uses the intended database access boundary.
do $$
declare
  client_role text;
  protected_table text;
begin
  assert has_function_privilege('service_role',
    'public.place_demo_order(uuid,text,uuid,text,jsonb,jsonb)', 'execute');
  foreach client_role in array ARRAY['anon', 'authenticated'] loop
    assert not has_function_privilege(client_role,
      'public.place_demo_order(uuid,text,uuid,text,jsonb,jsonb)', 'execute');
    foreach protected_table in array ARRAY['orders', 'order_items', 'contact_messages', 'newsletter_subscribers'] loop
      assert not has_table_privilege(client_role, 'public.' || protected_table, 'select');
      assert not has_table_privilege(client_role, 'public.' || protected_table, 'insert');
    end loop;
  end loop;
end;
$$;

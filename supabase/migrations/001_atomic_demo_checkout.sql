-- Apply after supabase/schema.sql. This migration does not touch existing orders.
begin;
alter table public.order_items add column if not exists story_key text
  check (story_key in ('linen-layers','everyday-staples','neutral-edit'));
alter table public.orders add column if not exists checkout_key uuid;
alter table public.orders add column if not exists checkout_fingerprint text;
create unique index if not exists orders_checkout_key_unique
  on public.orders(checkout_key) where checkout_key is not null;

create or replace function public.place_demo_order(
  p_checkout_key uuid, p_request_fingerprint text, p_user_id uuid,
  p_customer_email text, p_shipping jsonb, p_items jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog
as $$
declare
  existing public.orders%rowtype;
  new_order uuid;
  line record;
  variant record;
  order_total bigint := 0;
begin
  if p_checkout_key is null or p_request_fingerprint is null
    or p_request_fingerprint !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_items) is distinct from 'array'
  then raise exception 'invalid_checkout'; end if;
  if jsonb_array_length(p_items) not between 1 and 50
  then raise exception 'invalid_checkout'; end if;

  -- Serialize retries for this key, including the first request.
  perform pg_advisory_xact_lock(hashtextextended(p_checkout_key::text, 0));
  select * into existing from public.orders where checkout_key = p_checkout_key;
  if found then
    if existing.checkout_fingerprint is distinct from p_request_fingerprint
       or existing.user_id is distinct from p_user_id
       or existing.customer_email is distinct from p_customer_email
    then raise exception 'checkout_key_conflict'; end if;
    return jsonb_build_object('order_id', existing.id, 'amount', existing.total_inr);
  end if;

  insert into public.orders (user_id, customer_email, customer_name, phone, shipping_address,
    city, state, pincode, payment_provider, checkout_key, checkout_fingerprint)
  values (p_user_id, p_customer_email, p_shipping->>'name', p_shipping->>'phone', p_shipping->>'address',
    p_shipping->>'city', p_shipping->>'state', p_shipping->>'pincode', 'demo', p_checkout_key, p_request_fingerprint)
  returning id into new_order;

  -- Lock variants in a stable order for overlapping carts.
  for line in
    select product_id, size, sum(quantity) as quantity, min(story_key) as story_key
    from jsonb_to_recordset(p_items) as x(product_id uuid, size text, quantity integer, story_key text)
    group by product_id, size order by product_id, size
  loop
    if line.quantity is null or line.quantity not between 1 and 20 then
      raise exception 'invalid_checkout';
    end if;
    select v.id, v.stock, p.price_inr into variant
      from public.product_variants v
      join public.products p on p.id = v.product_id
      where v.product_id = line.product_id and v.size = line.size and p.active
      for update of v for share of p;
    if not found or variant.stock < line.quantity then raise exception 'out_of_stock'; end if;
    update public.product_variants set stock = stock - line.quantity::integer where id = variant.id;
    insert into public.order_items(order_id, product_id, size, quantity, unit_price_inr, story_key)
      values (new_order, line.product_id, line.size, line.quantity::integer, variant.price_inr, line.story_key);
    order_total := order_total + variant.price_inr::bigint * line.quantity;
  end loop;

  if order_total not between 1 and 2147483647 then raise exception 'invalid_checkout'; end if;
  update public.orders set status = 'paid', inventory_reserved = true, total_inr = order_total::integer
    where id = new_order;
  return jsonb_build_object('order_id', new_order, 'amount', order_total);
end;
$$;
revoke execute on function public.place_demo_order(uuid,text,uuid,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.place_demo_order(uuid,text,uuid,text,jsonb,jsonb) to service_role;
commit;

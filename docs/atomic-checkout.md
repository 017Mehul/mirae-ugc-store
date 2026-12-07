# Atomic demo checkout

Apply `supabase/schema.sql` and then `supabase/migrations/001_atomic_demo_checkout.sql` to a dedicated disposable or staging project before testing this branch. For an existing compatible schema, apply the new migration only. Apply the schema before serving the new checkout client/API. This checkout is a simulation; it does not charge money.

The service-role-only RPC validates availability and prices inside the transaction. An unavailable item rolls back the whole order. A checkout key identifies one submission: retrying the same payload returns the previous confirmation even after stock is gone. Changing the payload requires a new key. The browser retains its key for retry in the current page only; refresh/cross-device retry isn't covered.

- Run `npm test` for HTTP handler tests.
- Run `DATABASE_URL=... bash tests/checkout-concurrency.sh` against an **empty, disposable PostgreSQL database** with a superuser. The test creates fixtures and roles. CI provides this database.
- Review browser flow separately against staging Supabase: guest and signed-in/MFA, unavailable item, sending the same request after simulated response loss, and two customers ordering one last item.

## Story attribution

The storefront has a **Shop the Story** gallery using the existing editorial stills. Each edit opens in a keyboard-operable dialog with available items from relevant categories. A cart line preserves the first add source; its story key is stored with the purchased item in the same transaction as the order. Direct add-to-bag is unattributed. This is first-touch cart-line attribution, not independent click verification or third-party analytics; the browser reports its own source.

For an aggregate case-study metric on an authorized dedicated database, query:

```sql
select i.story_key, count(distinct i.order_id) as demo_orders, sum(i.quantity) as units
from public.order_items i join public.orders o on o.id=i.order_id
where o.status='paid' and i.story_key is not null
group by i.story_key;
```

Test the browser flow by opening a story, choosing an in-stock item, adding a size, and finishing a demo checkout. Repeat via the normal collection path to confirm unattributed items remain null. The repository doesn't include creator videos, so this implementation uses available stills without inventing footage.

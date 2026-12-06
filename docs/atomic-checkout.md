# Atomic demo checkout

Apply `supabase/schema.sql` and then `supabase/migrations/001_atomic_demo_checkout.sql` to a dedicated disposable or staging project before testing this branch. For an existing compatible schema, apply the new migration only. Apply the schema before serving the new checkout client/API. This checkout is a simulation; it does not charge money.

The service-role-only RPC validates availability and prices inside the transaction. An unavailable item rolls back the whole order. A checkout key identifies one submission: retrying the same payload returns the previous confirmation even after stock is gone. Changing the payload requires a new key. The browser retains its key for retry in the current page only; refresh/cross-device retry isn't covered.

- Run `npm test` for HTTP handler tests.
- Run `DATABASE_URL=... bash tests/checkout-concurrency.sh` against an **empty, disposable PostgreSQL database** with a superuser. The test creates fixtures and roles. CI provides this database.
- Review browser flow separately against staging Supabase: guest and signed-in/MFA, unavailable item, sending the same request after simulated response loss, and two customers ordering one last item.

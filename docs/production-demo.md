# Safe public demo operations

**This is a portfolio storefront, not a live retailer.** There is no payment provider, fulfilment, charge endpoint, card collection or real shipping flow. Demo checkout stores a fixed synthetic contact/address. Signed-in orders retain an account ID for order history. Payment- or shipping-shaped payloads are rejected. Contact/newsletter, if separately enabled, are different endpoints and require their own privacy policy and retention review.

## Target and migration checklist

1. Create a **dedicated demo Supabase project** with fictional catalog, inventory and accounts. Never use a retail or client database. Keep the service key server-only. For a fresh database, apply `supabase/schema.sql` then migration `001_atomic_demo_checkout.sql`. If this prior branch migration already exists, do not reinitialize/reseed shared data.
2. Take a verified backup of the target before its first migration. Apply and verify in staging first. Confirm `public.place_demo_order` is executable only by `service_role` (and the owner), test that a duplicate key returns the original order, two buyers cannot oversell one unit, and snapshot aggregate counts before and after the tests.
3. Enable the simulation only when ready: `MIRAE_CHECKOUT_MODE=demo` and `MIRAE_DEMO_SUPABASE_REF` must match the Supabase host. Preview additionally requires an explicit preview flag. Never configure production data/keys in Vercel previews. Other modes leave checkout off.
4. Smoke-test disabled mode, bag after catalogue reorder, insufficient inventory, expired/MFA session and repeat submit after a lost response. Confirm checkout configuration and order responses are not cached.

## Rollback and unfinished real-commerce gates

Set `MIRAE_CHECKOUT_MODE=disabled` and redeploy the application to close checkout without deleting orders or reversing the database migration. Do not drop columns/functions as a routine rollback. Recheck the disabled route and record what changed. Record order clean-up and stock reset separately on the isolated demo database.

A true commerce launch additionally needs a merchant account, a provider-hosted payment flow with verified webhooks/reconciliation and refunds, fulfilment, legal/privacy review, shared rate limits, alerting, and a business owner to approve operating procedures. Nothing on this branch enables those.

## Contact and newsletter privacy

Contact and newsletter collection are off by default, even with Supabase configured. Before storing real submissions, configure the approved database, consent wording and retention process, then explicitly enable `MIRAE_ENABLE_CONTACT` or `MIRAE_ENABLE_NEWSLETTER` as needed. Keep both off in previews.

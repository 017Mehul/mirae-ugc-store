function isDemoCheckoutEnabled(env = process.env) {
  if (env.MIRAE_CHECKOUT_MODE !== "demo") return false;
  if (env.VERCEL_ENV === "preview" && env.MIRAE_ALLOW_PREVIEW_CHECKOUT !== "true") return false;
  const ref = env.MIRAE_DEMO_SUPABASE_REF;
  if (typeof ref !== "string" || !/^[a-z0-9]{20}$/.test(ref)) return false;
  try {
    const u = new URL(env.SUPABASE_URL);
    return u.origin === `https://${ref}.supabase.co` && !u.username && !u.password && !u.search &&
      !u.hash && u.pathname === "/";
  } catch {
    return false;
  }
}
module.exports = { isDemoCheckoutEnabled };

const { createHash } = require("node:crypto");
const { enforceOrigin, enforceRateLimit, requireCsrf } = require("./_lib/security");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const stories = new Set(["linen-layers", "everyday-staples", "neutral-edit"]);

function normalizeCart(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) return null;
  const found = new Map();
  for (const line of raw) {
    if (!line || typeof line.product_id !== "string" || !uuid.test(line.product_id) ||
        typeof line.size !== "string" || !line.size.trim() || line.size.length > 40 ||
        !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 20) return null;
    const product_id = line.product_id.toLowerCase(), size = line.size.trim();
    const key = JSON.stringify([product_id, size]);
    const previous = found.get(key);
    const quantity = (previous?.quantity || 0) + line.quantity;
    if (quantity > 20) return null;
    if (line.story_key != null && !stories.has(line.story_key)) return null;
    const story = previous && previous.story_key !== line.story_key ? null : line.story_key;
    found.set(key, { product_id, size, quantity, ...(story ? { story_key: story } : {}) });
  }
  return [...found.keys()].sort().map(key => found.get(key));
}

function makeHandler({
  protections = { enforceOrigin, enforceRateLimit, requireCsrf },
  getDb = () => require("./_lib/supabase").getSupabaseAdmin(),
  mfaRequired = (...args) => require("./_lib/supabase").requiresMfaAal2(...args)
} = {}) {
  return async function handler(req, res) {
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
    if (!protections.enforceOrigin(req, res)) return;
    if (!protections.enforceRateLimit(req, res, "api/checkout.js", 20, 10 * 60_000)) return;
    if (!protections.requireCsrf(req, res)) return;
    const items = normalizeCart(req.body?.items);
    if (!items) return res.status(400).json({ error: "Invalid or empty bag." });
    const key = req.body?.checkout_key;
    if (typeof key !== "string" || !uuid.test(key)) {
      return res.status(400).json({ error: "A valid checkout key is required. Reopen checkout to try again." });
    }
    const input = req.body?.shipping_address;
    const shipping = Object.fromEntries(Object.entries({name:100, phone:10, address:350, city:100, state:100, pincode:6})
      .map(([field, max]) => [field, typeof input?.[field] === "string" && input[field].length <= max ? input[field].trim() : ""]));
    if (Object.values(shipping).some(value => !value)) return res.status(400).json({ error: "Complete shipping details are required." });
    if (!/^\d{10}$/.test(shipping.phone) || !/^\d{6}$/.test(shipping.pincode)) {
      return res.status(400).json({ error: "Enter a valid phone number and PIN code." });
    }
    try {
      const db = getDb();
      const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      let userId = null, email = req.body?.customer_email;
      if (token) {
        const auth = await db.auth.getUser(token);
        if (!auth.data?.user) return res.status(401).json({ error: "Sign in again to finish checkout." });
        userId = auth.data.user.id;
        email = auth.data.user.email || email;
        if (await mfaRequired(db, userId, token)) {
          return res.status(403).json({ error: "Complete two-factor authentication before checkout." });
        }
      }
      email = typeof email === "string" ? email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ error: "A valid email address is required." });
      }
      const fingerprint = createHash("sha256").update(JSON.stringify({userId,email,shipping,items})).digest("hex");
      const { data, error } = await db.rpc("place_demo_order", {
        p_checkout_key: key, p_request_fingerprint: fingerprint, p_user_id: userId,
        p_customer_email: email, p_shipping: shipping, p_items: items
      });
      if (error) {
        if (error.code === "P0001" && error.message === "checkout_key_conflict") {
          return res.status(409).json({ error: "This checkout key belongs to a different order. Reopen checkout." });
        }
        if (error.code === "P0001" && error.message === "out_of_stock") {
          return res.status(409).json({ error: "One or more items went out of stock. Please refresh your bag and try again." });
        }
        throw error;
      }
      if (!data?.order_id || !Number.isInteger(data?.amount)) throw new Error("Invalid checkout result");
      return res.status(200).json({
        orderId: data.order_id, localOrderId: data.order_id, amount: data.amount, currency: "INR", demo: true
      });
    } catch {
      return res.status(503).json({ error: "Checkout service is temporarily unavailable. Retry with the same details." });
    }
  };
}

module.exports = makeHandler();
module.exports.makeHandler = makeHandler;
module.exports.normalizeCart = normalizeCart;

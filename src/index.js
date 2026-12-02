const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
async function sha256(value) { return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }
async function authorized(request, env) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const hash = await sha256(token);
  const row = await env.DB.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires_at > ?").bind(hash, Date.now()).first();
  return !!row;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": url.origin, "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "content-type,authorization" } });
      if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true, service: "verano-api", database: !!env.DB });
      if (url.pathname === "/api/admin/login" && request.method === "POST") {
        if (!env.ADMIN_PASSWORD) return json({ error: "Senha administrativa não configurada no segredo ADMIN_PASSWORD." }, 503);
        const body = await request.json().catch(() => ({}));
        if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD) return json({ error: "Credenciais inválidas." }, 401);
        const token = [...crypto.getRandomValues(new Uint8Array(32))].map(x => x.toString(16).padStart(2, "0")).join("");
        const expires = Date.now() + 8 * 60 * 60 * 1000;
        await env.DB.prepare("INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)").bind(await sha256(token), expires).run();
        return json({ token, expiresAt: expires });
      }
      if (!(await authorized(request, env))) return json({ error: "Não autorizado." }, 401);
      if (url.pathname === "/api/admin/products" && request.method === "GET") {
        const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY id DESC").all();
        return json({ products: results });
      }
      if (url.pathname === "/api/admin/products" && request.method === "POST") {
        const p = await request.json().catch(() => ({}));
        if (!p.name || !Number.isInteger(p.price_cents) || p.price_cents < 0 || !Number.isInteger(p.stock) || p.stock < 0) return json({ error: "Produto inválido." }, 400);
        const result = await env.DB.prepare("INSERT INTO products (name, description, price_cents, stock, image_url, active) VALUES (?, ?, ?, ?, ?, ?)").bind(String(p.name).slice(0,120), String(p.description || "").slice(0,2000), p.price_cents, p.stock, String(p.image_url || "").slice(0,1000), p.active ? 1 : 0).run();
        return json({ id: result.meta.last_row_id }, 201);
      }
      if (url.pathname === "/api/admin/orders" && request.method === "GET") {
        const { results } = await env.DB.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200").all();
        return json({ orders: results });
      }
      return json({ error: "Rota não encontrada." }, 404);
    }
    return env.ASSETS.fetch(request);
  }
};

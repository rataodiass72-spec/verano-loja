const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
async function sha256(value) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
const cors = origin => ({
  "access-control-allow-origin": origin,
  "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
  "access-control-allow-headers": "content-type,authorization"
});
async function authorized(request, env) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires_at > ?"
  ).bind(hash, Date.now()).first();
  return !!row;
}
function productRow(row) {
  if (row.data_json) {
    try { return JSON.parse(row.data_json); } catch {}
  }
  return {
    id: row.id, n: row.name, m: row.description || "", p: row.price_cents / 100,
    stock: row.stock, photo: row.image_url || "", active: !!row.active,
    c: "blu", k: ["pc"], s: ["Único"], x: [], l: [], h: row.name, mk: "Áudio"
  };
}
function validProduct(p) {
  return p && typeof p === "object" && String(p.n || p.name || "").trim().length > 0 &&
    Number.isFinite(Number(p.p ?? (Number(p.price_cents) / 100))) &&
    Number(p.p ?? (Number(p.price_cents) / 100)) >= 0 &&
    Number.isInteger(Number(p.stock)) && Number(p.stock) >= 0;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors(url.origin);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/"))
      return new Response(null, { headers });
    try {
      if (url.pathname.startsWith("/api/")) {
        if (!env.DB) return json({ error: "Banco D1 não conectado." }, 503, headers);

        if (url.pathname === "/api/health" && request.method === "GET")
          return json({ ok: true, service: "verano-api", database: true }, 200, headers);

        if (url.pathname === "/api/products" && request.method === "GET") {
          const { results } = await env.DB.prepare(
            "SELECT * FROM products WHERE active = 1 ORDER BY id DESC"
          ).all();
          return json({ products: results.map(productRow) }, 200, headers);
        }

        if (url.pathname === "/api/orders" && request.method === "POST") {
          const body = await request.json().catch(() => null);
          if (!body || !String(body.customer_name || "").trim() ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.customer_email || "")) ||
              !Array.isArray(body.items) || !body.items.length)
            return json({ error: "Dados do pedido incompletos." }, 400, headers);

          const normalized = [];
          let total = 0;
          for (const item of body.items.slice(0, 30)) {
            const id = Number(item.id), qty = Number(item.qty);
            if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1 || qty > 9)
              return json({ error: "Item inválido." }, 400, headers);
            const row = await env.DB.prepare(
              "SELECT * FROM products WHERE id = ? AND active = 1"
            ).bind(id).first();
            if (!row) return json({ error: "Produto indisponível: " + id }, 409, headers);
            if (row.stock < qty) return json({ error: "Estoque insuficiente para " + row.name }, 409, headers);
            const product = productRow(row);
            const price = row.price_cents;
            total += price * qty;
            normalized.push({ id, name: row.name, qty, price_cents: price, size: String(item.size || "Único").slice(0,30) });
          }
          const orderId = "VN" + crypto.randomUUID().replace(/-/g, "").slice(0,10).toUpperCase();
          const batch = [
            env.DB.prepare(
              "INSERT INTO orders (id, customer_name, customer_email, total_cents, status, items_json) VALUES (?, ?, ?, ?, 'received', ?)"
            ).bind(orderId, String(body.customer_name).trim().slice(0,120),
              String(body.customer_email).trim().slice(0,160), total, JSON.stringify(normalized)),
            ...normalized.map(i => env.DB.prepare(
              "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?"
            ).bind(i.qty, i.id, i.qty))
          ];
          await env.DB.batch(batch);
          return json({ ok: true, order_id: orderId, total_cents: total, message: "Pedido registrado. Pagamento ainda não configurado." }, 201, headers);
        }

        if (url.pathname === "/api/admin/login" && request.method === "POST") {
          if (!env.ADMIN_PASSWORD) return json({ error: "Configure o segredo ADMIN_PASSWORD na Cloudflare." }, 503, headers);
          const body = await request.json().catch(() => ({}));
          if (typeof body.password !== "string" || body.password !== env.ADMIN_PASSWORD)
            return json({ error: "Senha incorreta." }, 401, headers);
          const token = hex(crypto.getRandomValues(new Uint8Array(32)));
          const expires = Date.now() + 8 * 60 * 60 * 1000;
          await env.DB.prepare("INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)")
            .bind(await sha256(token), expires).run();
          return json({ token, expiresAt: expires }, 200, headers);
        }

        if (url.pathname.startsWith("/api/admin/")) {
          if (!(await authorized(request, env))) return json({ error: "Sessão expirada ou não autorizada." }, 401, headers);

          if (url.pathname === "/api/admin/logout" && request.method === "POST") {
            const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
            if (token) await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
            return json({ ok: true }, 200, headers);
          }

          if (url.pathname === "/api/admin/products" && request.method === "GET") {
            const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY id DESC").all();
            return json({ products: results.map(productRow) }, 200, headers);
          }

          if (url.pathname === "/api/admin/products" && request.method === "POST") {
            const p = await request.json().catch(() => null);
            if (!validProduct(p)) return json({ error: "Produto inválido." }, 400, headers);
            const name = String(p.n || p.name).trim().slice(0,120);
            const priceCents = Math.round(Number(p.p ?? p.price_cents / 100) * 100);
            const data = { ...p, n: name, p: priceCents / 100, stock: Number(p.stock) };
            const result = await env.DB.prepare(
              "INSERT INTO products (name, description, price_cents, stock, image_url, active, data_json) VALUES (?, ?, ?, ?, ?, ?, ?)"
            ).bind(name, String(p.m || p.description || "").slice(0,2000), priceCents,
              Number(p.stock), String(p.photo || p.image_url || "").slice(0,1500),
              p.active === false ? 0 : 1, JSON.stringify(data)).run();
            return json({ id: result.meta.last_row_id }, 201, headers);
          }

          const productMatch = url.pathname.match(/^\/api\/admin\/products\/(\d+)$/);
          if (productMatch && request.method === "PUT") {
            const id = Number(productMatch[1]), p = await request.json().catch(() => null);
            if (!validProduct(p)) return json({ error: "Produto inválido." }, 400, headers);
            const name = String(p.n || p.name).trim().slice(0,120);
            const cents = Math.round(Number(p.p ?? p.price_cents / 100) * 100);
            const data = { ...p, id, n: name, p: cents / 100, stock: Number(p.stock) };
            await env.DB.prepare(
              "UPDATE products SET name=?, description=?, price_cents=?, stock=?, image_url=?, active=?, data_json=? WHERE id=?"
            ).bind(name, String(p.m || p.description || "").slice(0,2000), cents, Number(p.stock),
              String(p.photo || p.image_url || "").slice(0,1500), p.active === false ? 0 : 1,
              JSON.stringify(data), id).run();
            return json({ ok: true }, 200, headers);
          }
          if (productMatch && request.method === "DELETE") {
            await env.DB.prepare("DELETE FROM products WHERE id=?").bind(Number(productMatch[1])).run();
            return json({ ok: true }, 200, headers);
          }
          if (url.pathname === "/api/admin/orders" && request.method === "GET") {
            const { results } = await env.DB.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200").all();
            return json({ orders: results }, 200, headers);
          }
          return json({ error: "Rota administrativa não encontrada." }, 404, headers);
        }
        return json({ error: "Rota não encontrada." }, 404, headers);
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      return json({ error: "Erro interno da API.", detail: env.ENVIRONMENT === "development" ? String(error) : undefined }, 500, headers);
    }
  }
};

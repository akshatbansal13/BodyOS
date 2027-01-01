import { createServer as createHttp, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import type { Db } from "./db.ts";

// Single-user OAuth 2.1, hashed tokens
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
const same = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ACCESS_S = 3600, REFRESH_S = 90 * 86400;

export interface HttpOptions { port: number; host: string; publicUrl?: string; passphrase?: string; token?: string }

export function startHttp(db: Db, factory: () => McpServer, o: HttpOptions) {
  if (!o.passphrase && !o.token) throw new Error("HTTP mode needs BODYOS_PASSPHRASE (for Claude and ChatGPT sign-in) or BODYOS_TOKEN (a bearer token for clients such as Codex).");
  if (o.passphrase && o.passphrase.length < 12) throw new Error("BODYOS_PASSPHRASE must be at least 12 characters.");
  if (o.token && o.token.length < 24) throw new Error("BODYOS_TOKEN must be at least 24 characters.");
  db.raw.exec("CREATE TABLE IF NOT EXISTS oauth_clients(id TEXT PRIMARY KEY, name TEXT, redirects TEXT NOT NULL, created INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS oauth_tokens(hash TEXT PRIMARY KEY, kind TEXT NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL);");
  const base = (o.publicUrl ?? `http://localhost:${o.port}`).replace(/\/$/, ""), resource = `${base}/mcp`, hosts = new Set([new URL(base).hostname, "localhost", "127.0.0.1", "[::1]"]);
  if (!/^https:/.test(base) && !["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw new Error("BODYOS_PUBLIC_URL must use https.");
  const codes = new Map<string, { client: string; redirect: string; challenge: string; expires: number }>();
  let fails: number[] = [];
  const now = () => Math.floor(Date.now() / 1000);
  const mcp = toNodeHandler(createMcpHandler(factory, { onerror: (e) => console.error("[bodyos]", e.message) }));

  const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    const html = typeof body === "string";
    res.writeHead(status, { "content-type": html ? "text/html; charset=utf-8" : "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...(html ? { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" } : {}), ...headers });
    res.end(html ? body : JSON.stringify(body));
  };
  const read = async (req: IncomingMessage) => { let n = 0; const c: Buffer[] = []; for await (const x of req) { n += x.length; if (n > 65536) throw new Error("too large"); c.push(x); } return Buffer.concat(c).toString(); };
  const validRedirect = (u: string) => { try { const x = new URL(u); return !x.hash && (x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname))); } catch { return false; } };
  // Ignore loopback ports (RFC 8252)
  const noPort = (u: string) => { const x = new URL(u); if (x.protocol === "http:") x.port = ""; return x.href; };
  const issue = (client: string) => {
    const access = randomBytes(32).toString("base64url"), refresh = randomBytes(32).toString("base64url");
    db.run("DELETE FROM oauth_tokens WHERE expires<?", now());
    db.insert("oauth_tokens", { hash: sha(access), kind: "access", client, expires: now() + ACCESS_S }); db.insert("oauth_tokens", { hash: sha(refresh), kind: "refresh", client, expires: now() + REFRESH_S });
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_S, refresh_token: refresh, scope: "bodyos" };
  };
  const authorized = (req: IncomingMessage) => {
    const t = /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1]; if (!t) return false;
    return (!!o.token && same(t, o.token)) || !!db.get("SELECT 1 FROM oauth_tokens WHERE hash=? AND kind='access' AND expires>?", sha(t), now());
  };
  const page = (title: string, body: string) => `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px/1.5 system-ui;max-width:26rem;margin:12vh auto;padding:0 1.25rem;color:#1b1f23;background:#fafaf8}input,button{font:inherit;width:100%;box-sizing:border-box;padding:.7rem;border-radius:8px;border:1px solid #888;margin-top:.4rem}button{background:#b23a1e;border:0;color:#fff;margin-top:1rem;cursor:pointer}.e{color:#a11}@media(prefers-color-scheme:dark){body{background:#16181b;color:#eceae6}input{background:#202327;color:inherit}.e{color:#ff9a8a}}</style><h1>${title}</h1>${body}`;

  async function authorize(req: IncomingMessage, res: ServerResponse, url: URL) {
    const p = req.method === "POST" ? new URLSearchParams(await read(req)) : url.searchParams, g = (k: string) => p.get(k) ?? "";
    const c = db.get("SELECT * FROM oauth_clients WHERE id=?", g("client_id")), red = g("redirect_uri");
    if (!c || !validRedirect(red) || !(JSON.parse(c.redirects) as string[]).some((r) => r === red || noPort(r) === noPort(red))) return send(res, 400, page("Cannot connect", "<p>This connection request is not valid. Remove the connector in your app and add it again.</p>"));
    const back = (q: Record<string, string>) => { const u = new URL(red); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); if (g("state")) u.searchParams.set("state", g("state")); u.searchParams.set("iss", base); send(res, 302, "", { location: u.href }); };
    if (g("response_type") !== "code" || g("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(g("code_challenge"))) return back({ error: "invalid_request" });
    if (g("resource") && g("resource").replace(/\/$/, "") !== resource && g("resource").replace(/\/$/, "") !== base) return back({ error: "invalid_target" });
    let err = "";
    if (req.method === "POST") {
      fails = fails.filter((t) => t > now() - 900);
      if (fails.length >= 8) return send(res, 429, page("Too many attempts", "<p>Wait 15 minutes, then try again.</p>"));
      if (o.passphrase && same(g("passphrase"), o.passphrase)) { const code = randomBytes(32).toString("base64url"); codes.set(sha(code), { client: c.id, redirect: red, challenge: g("code_challenge"), expires: now() + 300 }); return back({ code }); }
      fails.push(now()); err = "<p class=e role=alert>That passphrase is not correct.</p>";
    }
    const keep = ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state", "resource"].map((k) => `<input type=hidden name=${k} value="${esc(g(k))}">`).join("");
    send(res, err ? 401 : 200, page("Connect to BodyOS", `<p><b>${esc(c.name ?? "An app")}</b> wants to read and change your BodyOS health records. You will be sent back to <b>${esc(new URL(red).host)}</b>.</p><p>Only continue if you started this yourself.</p>${err}<form method=post action=/authorize>${keep}<label>Passphrase<input type=password name=passphrase required autofocus autocomplete=current-password></label><button>Allow access</button></form>`));
  }
  async function token(req: IncomingMessage, res: ServerResponse) {
    const p = new URLSearchParams(await read(req)), g = (k: string) => p.get(k) ?? "", bad = (e: string) => send(res, 400, { error: e });
    if (g("grant_type") === "authorization_code") {
      const k = sha(g("code")), c = codes.get(k); codes.delete(k);
      if (!c || c.expires < now() || c.client !== g("client_id") || c.redirect !== g("redirect_uri") || sha(g("code_verifier")) !== c.challenge) return bad("invalid_grant");
      return send(res, 200, issue(c.client));
    }
    if (g("grant_type") === "refresh_token") {
      const h = sha(g("refresh_token")), r = db.get("SELECT * FROM oauth_tokens WHERE hash=? AND kind='refresh' AND expires>?", h, now());
      if (!r || (g("client_id") && g("client_id") !== r.client)) return bad("invalid_grant");
      db.run("DELETE FROM oauth_tokens WHERE hash=?", h); return send(res, 200, issue(r.client));
    }
    bad("unsupported_grant_type");
  }
  async function register(req: IncomingMessage, res: ServerResponse) {
    let b: any; try { b = JSON.parse(await read(req)); } catch { return send(res, 400, { error: "invalid_client_metadata" }); }
    const r = b?.redirect_uris; if (!Array.isArray(r) || !r.length || r.length > 10 || !r.every((u) => typeof u === "string" && u.length < 2000 && validRedirect(u))) return send(res, 400, { error: "invalid_redirect_uri" });
    // Cap unused clients
    db.run("DELETE FROM oauth_clients WHERE id NOT IN (SELECT client FROM oauth_tokens) AND id NOT IN (SELECT id FROM oauth_clients ORDER BY created DESC LIMIT 50)");
    const id = randomBytes(16).toString("hex"), name = String(b.client_name ?? "An app").slice(0, 80);
    db.insert("oauth_clients", { id, name, redirects: JSON.stringify(r), created: now() });
    send(res, 201, { client_id: id, client_id_issued_at: now(), client_name: name, redirect_uris: r, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" });
  }

  const server = createHttp(async (req, res) => {
    try {
      const host = (req.headers.host ?? "").replace(/:\d+$/, ""), origin = req.headers.origin;
      if (!hosts.has(host)) return send(res, 403, { error: "host not allowed" });
      const url = new URL(req.url ?? "/", base), path = url.pathname, oauth = !!o.passphrase;
      if (path === "/mcp") {
        if (origin && origin !== "null" && !hosts.has(new URL(origin).hostname)) return send(res, 403, { error: "origin not allowed" });
        if (!authorized(req)) return send(res, 401, { error: "unauthorized" }, { "www-authenticate": oauth ? `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp", scope="bodyos"` : "Bearer" });
        return await mcp(req, res);
      }
      if (path === "/health") return send(res, 200, { ok: true });
      if (oauth) {
        if (path === "/.well-known/oauth-protected-resource/mcp" || path === "/.well-known/oauth-protected-resource") return send(res, 200, { resource, authorization_servers: [base], scopes_supported: ["bodyos"], bearer_methods_supported: ["header"], resource_name: "BodyOS" });
        if (path === "/.well-known/oauth-authorization-server") return send(res, 200, { issuer: base, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["bodyos"], authorization_response_iss_parameter_supported: true });
        if (path === "/authorize" && (req.method === "GET" || req.method === "POST")) return await authorize(req, res, url);
        if (path === "/token" && req.method === "POST") return await token(req, res);
        if (path === "/register" && req.method === "POST") return await register(req, res);
      }
      send(res, 404, { error: "not found" });
    } catch (e) { console.error("[bodyos]", (e as Error).message); if (!res.headersSent) send(res, 400, { error: "bad request" }); else res.end(); }
  });
  return new Promise<typeof server>((ok, no) => { server.once("error", no); server.listen(o.port, o.host, () => { console.error(`BodyOS is listening at ${resource}`); ok(server); }); });
}

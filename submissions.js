/**
 * Connie's Beauty_Gh - shared storage for Vercel.
 * Every device reads and writes the same applications through this one endpoint.
 * Needs a free Upstash Redis database connected to the Vercel project (see SETUP.md).
 */
// Finds the database connection even if Vercel added a prefix (e.g. STORAGE_KV_REST_API_URL).
let SET = {};
try { SET = require("./_settings.js") || {}; } catch (err) { SET = {}; }

function conn() {
  const e = process.env;
  let url = e.KV_REST_API_URL || e.UPSTASH_REDIS_REST_URL || "";
  let token = e.KV_REST_API_TOKEN || e.UPSTASH_REDIS_REST_TOKEN || "";
  for (const k of Object.keys(e)) {
    if (!url && /(REST_API_URL|REST_URL)$/.test(k) && /^https?:\/\//.test(e[k] || "")) url = e[k];
    if (!token && /(REST_API_TOKEN|REST_TOKEN)$/.test(k) && !/READ_ONLY/.test(k)) token = e[k];
  }
  url = url || String(SET.REDIS_URL || "");
  token = token || String(SET.REDIS_TOKEN || "");
  return { url: url.trim(), token: token.trim() };
}
const URL_ENV = () => conn().url;
const TOKEN_ENV = () => conn().token;
const PIN = () => String(process.env.DASHBOARD_PIN || SET.PIN || "1234");
const HASH = "cb:submissions";

async function redis(cmd) {
  const r = await fetch(URL_ENV(), {
    method: "POST",
    headers: { Authorization: "Bearer " + TOKEN_ENV(), "Content-Type": "application/json" },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const str = (v, max) => String(v == null ? "" : v).slice(0, max || 300);

function clean(r, old, now) {
  return {
    formno: str(r.formno, 40),
    submittedAt: old ? old.submittedAt : (str(r.submittedAt, 40) || now),
    updatedAt: now,
    status: old ? old.status : "Pending",
    name: str(r.name), dob: str(r.dob, 20), address: str(r.address, 500),
    mobile: str(r.mobile, 40), tel: str(r.tel, 40), email: str(r.email, 200),
    shift: str(r.shift, 40),
    courses: (Array.isArray(r.courses) ? r.courses : []).slice(0, 10).map((c) => str(c, 60)),
    duration: str(r.duration, 40),
    emName: str(r.emName), emRel: str(r.emRel), emAddress: str(r.emAddress, 500), emTel: str(r.emTel, 40),
    thumb: typeof r.thumb === "string" && r.thumb.indexOf("data:image/") === 0 ? r.thumb.slice(0, 20000) : (old && old.thumb) || ""
  };
}

async function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return JSON.parse(req.body || "{}");
    if (Buffer.isBuffer(req.body)) return JSON.parse(req.body.toString("utf8") || "{}");
    return req.body;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const send = (obj, code) => res.status(code || 200).json(obj);

  const wantsCheck = req.method === "GET" && String((req.query && req.query.check) || new URL(req.url, "http://x").searchParams.get("check") || "") === "1";
  if (wantsCheck) {
    const names = Object.keys(process.env).filter((k) => /REDIS|KV_|UPSTASH|STORAGE|DASHBOARD_PIN/.test(k));
    let reach = "not tried";
    if (URL_ENV() && TOKEN_ENV()) {
      try { reach = (await redis(["PING"])) === "PONG" ? "connected OK" : "unexpected reply"; } catch (e) { reach = "connection failed: " + String(e.message || e).slice(0, 120); }
    }
    return send({ api: "running", databaseUrlFound: !!URL_ENV(), databaseTokenFound: !!TOKEN_ENV(), databaseStatus: reach, pinSet: !!(process.env.DASHBOARD_PIN || SET.PIN), settingNamesSeen: names });
  }

  if (!URL_ENV() || !TOKEN_ENV()) return send({ ok: false, error: "storage-not-configured" });

  try {
    if (req.method === "GET") {
      const pin = String((req.query && req.query.pin) || new URL(req.url, "http://x").searchParams.get("pin") || "");
      if (pin !== PIN()) return send({ ok: false, error: "unauthorized" });
      const flat = (await redis(["HGETALL", HASH])) || [];
      const items = [];
      for (let i = 1; i < flat.length; i += 2) { try { items.push(JSON.parse(flat[i])); } catch (e) {} }
      items.sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
      return send({ ok: true, items });
    }

    if (req.method !== "POST") return send({ ok: false, error: "method" }, 405);
    const d = await readBody(req);
    const now = new Date().toISOString();

    if (d.action === "save") {
      const r = d.record || {};
      if (!r.formno) return send({ ok: false, error: "missing form number" }, 400);
      const oldRaw = await redis(["HGET", HASH, str(r.formno, 40)]);
      let old = null;
      try { old = oldRaw ? JSON.parse(oldRaw) : null; } catch (e) {}
      const rec = clean(r, old, now);
      await redis(["HSET", HASH, rec.formno, JSON.stringify(rec)]);
      return send({ ok: true, isNew: !old });
    }

    if (String(d.pin || "") !== PIN()) return send({ ok: false, error: "unauthorized" });

    if (d.action === "status") {
      const raw = await redis(["HGET", HASH, str(d.formno, 40)]);
      if (!raw) return send({ ok: false, error: "not found" });
      const rec = JSON.parse(raw);
      rec.status = d.status === "Signed by CEO" ? "Signed by CEO" : "Pending";
      rec.updatedAt = now;
      await redis(["HSET", HASH, rec.formno, JSON.stringify(rec)]);
      return send({ ok: true });
    }
    if (d.action === "delete") {
      await redis(["HDEL", HASH, str(d.formno, 40)]);
      return send({ ok: true });
    }
    return send({ ok: false, error: "unknown action" }, 400);
  } catch (err) {
    return send({ ok: false, error: "server error", detail: String((err && err.message) || err).slice(0, 160) }, 500);
  }
};

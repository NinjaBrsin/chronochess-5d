/**
 * ChronoChess 5D — Anonymous Global Discovery Worker (Cloudflare Workers + KV)
 *
 * Stores ONLY `{ hash -> base62_replay_code }` with zero personal data.
 * Bind a KV namespace named `DISCOVERIES` in your Cloudflare Worker settings.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const VALID_HASH_RE = /^[0-9a-zA-Z]{8,16}$/;
const VALID_CODE_RE = /^[0-9a-zA-Z]{2,4096}$/;

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    // GET /lookup/:hash -> { hash, code }
    if (request.method === "GET" && url.pathname.startsWith("/lookup/")) {
      const hash = url.pathname.slice("/lookup/".length).trim();
      if (!VALID_HASH_RE.test(hash)) {
        return jsonResponse({ error: "Invalid hash format" }, 400);
      }

      const code = await env.DISCOVERIES.get(hash);
      if (!code) {
        return jsonResponse({ error: "Not found" }, 404);
      }

      return jsonResponse({ hash, code });
    }

    // POST /discover -> { isNew, hash }
    if (request.method === "POST" && url.pathname === "/discover") {
      let body;
      try {
        body = await request.json();
      } catch {
        return jsonResponse({ error: "Invalid JSON" }, 400);
      }

      const hash = typeof body?.hash === "string" ? body.hash.trim() : "";
      const code = typeof body?.code === "string" ? body.code.trim() : "";

      if (!VALID_HASH_RE.test(hash) || !VALID_CODE_RE.test(code)) {
        return jsonResponse({ error: "Invalid hash or code" }, 400);
      }

      const existing = await env.DISCOVERIES.get(hash);
      if (existing) {
        return jsonResponse({ isNew: false, hash });
      }

      await env.DISCOVERIES.put(hash, code);
      return jsonResponse({ isNew: true, hash }, 201);
    }

    return jsonResponse({ error: "Route not found" }, 404);
  },
};

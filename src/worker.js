import engine from "./engine/index.js";

const { AZTObfuscator } = engine;
const MAX_SCRIPT_BYTES = 20 * 1024 * 1024;
const MAX_STORED_BYTES = 25 * 1024 * 1024;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,13}$/;

function corsHeaders(origin = "*") {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Cirus-Admin",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}
function reply(body, status, contentType, origin = "*") {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
      ...corsHeaders(origin)
    }
  });
}
function json(data, status = 200, origin = "*") {
  return reply(JSON.stringify(data), status, "application/json; charset=utf-8", origin);
}
function text(data, status = 200, origin = "*") {
  return reply(data, status, "text/plain; charset=utf-8", origin);
}
function makeId() {
  // 13 URL-safe characters from cryptographically secure randomness.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, b => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[b % 62]).join("").slice(0, 13);
}
function buildLoader(origin, id) {
  const scriptUrl = `${origin}/script/${encodeURIComponent(id)}`;
  return `-- Cirus Security | Script ID: ${id}\nloadstring(game:HttpGet(${JSON.stringify(scriptUrl)}))()`;
}
function readOptions(body) {
  const options = body && typeof body.options === "object" && body.options ? body.options : {};
  return {
    enableAntiTamper: options.enableAntiTamper !== false,
    enableAntiHook: options.enableAntiHook !== false,
    enableAntiDump: options.enableAntiDump !== false
  };
}
async function obfuscateAndStore(script, id, env, body = {}, isUpdate = false) {
  const inputBytes = new TextEncoder().encode(script).byteLength;
  if (inputBytes > MAX_SCRIPT_BYTES) throw new Error("Script exceeds the 20 MB limit.");
  const result = AZTObfuscator.obfuscate(script, readOptions(body));
  if (!result || typeof result.code !== "string" || !result.code.trim()) {
    throw new Error("The obfuscation engine returned an empty result.");
  }
  const outputBytes = new TextEncoder().encode(result.code).byteLength;
  if (outputBytes > MAX_STORED_BYTES) throw new Error("Obfuscated output exceeds the 25 MB storage limit.");
  await env.SCRIPTS.put(id, result.code, {
    metadata: {
      updatedAt: new Date().toISOString(),
      inputBytes,
      outputBytes,
      operation: isUpdate ? "updated" : "created"
    }
  });
  return result;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "*";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });

    if (url.pathname === "/health" || url.pathname === "/api/health") {
      return json({ success: true, service: "Cirus Security", status: "online" }, 200, origin);
    }

    if (request.method === "POST" && (url.pathname === "/obfuscate" || url.pathname === "/api/obfuscate")) {
      if (!env.SCRIPTS) return text("Storage is not configured. Bind a KV namespace named SCRIPTS.", 503, origin);
      let body;
      try { body = await request.json(); }
      catch { return text("Invalid JSON request body.", 400, origin); }
      if (!body || typeof body.script !== "string" || !body.script.trim()) return text("Script is required.", 400, origin);
      if (new TextEncoder().encode(body.script).byteLength > MAX_SCRIPT_BYTES) return text("Script exceeds the 20 MB limit.", 413, origin);

      let id = url.searchParams.get("Id") || url.searchParams.get("id") || "";
      if (id && !ID_PATTERN.test(id)) return text("Custom ID must be 1–13 letters, numbers, underscores, or hyphens.", 400, origin);
      if (id && await env.SCRIPTS.get(id)) return text("That Script ID already exists. Choose another ID.", 409, origin);
      if (!id) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const candidate = makeId();
          if (!(await env.SCRIPTS.get(candidate))) { id = candidate; break; }
        }
        if (!id) return text("Could not allocate a Script ID. Try again.", 503, origin);
      }
      try {
        await obfuscateAndStore(body.script, id, env, body, false);
        return text(buildLoader(url.origin, id), 200, origin);
      } catch (error) {
        return text(`Obfuscation failed: ${error?.message || "Unknown error"}`, 500, origin);
      }
    }

    // Editing is owner-only. Set EDIT_SECRET with `npx wrangler secret put EDIT_SECRET`.
    if (request.method === "PUT" && url.pathname === "/edit") {
      if (!env.SCRIPTS) return text("Storage is not configured.", 503, origin);
      if (!env.EDIT_SECRET) return text("Editing is disabled. Configure the EDIT_SECRET Worker secret first.", 503, origin);
      if (request.headers.get("X-Cirus-Admin") !== env.EDIT_SECRET) return text("Unauthorized.", 401, origin);
      const id = url.searchParams.get("Id") || url.searchParams.get("id") || "";
      if (!ID_PATTERN.test(id)) return text("A valid Script ID is required.", 400, origin);
      if (await env.SCRIPTS.get(id) === null) return text("Script ID was not found.", 404, origin);
      let body;
      try { body = await request.json(); }
      catch { return text("Invalid JSON request body.", 400, origin); }
      if (!body || typeof body.script !== "string" || !body.script.trim()) return text("Updated script is required.", 400, origin);
      try {
        await obfuscateAndStore(body.script, id, env, body, true);
        return text(buildLoader(url.origin, id), 200, origin);
      } catch (error) {
        return text(`Obfuscation failed: ${error?.message || "Unknown error"}`, 500, origin);
      }
    }

    const match = url.pathname.match(/^\/(?:script|api\/scripts)\/([A-Za-z0-9_-]{1,13})$/);
    if (request.method === "GET" && match) {
      if (!env.SCRIPTS) return text("Storage is not configured.", 503, origin);
      const stored = await env.SCRIPTS.get(match[1]);
      if (stored === null) return text("Script not found.", 404, origin);
      return text(stored, 200, origin);
    }

    return json({ success: false, error: "Not found" }, 404, origin);
  }
};
    

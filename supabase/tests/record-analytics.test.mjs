// Actual Edge Function handler, with in-memory Deno and Supabase mocks. Node 24+.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../functions/record-analytics/index.ts", import.meta.url), "utf8");
const importPattern = /^import \{ createClient \} from "npm:@supabase\/supabase-js@2";\r?\n/;
assert.match(source, importPattern);
const code = stripTypeScriptTypes(source.replace(importPattern, "const createClient = sdk.createClient;\n"));
const setup = ({ missingEnv = false, error = null, throws = false } = {}) => {
  let handler;
  const inserts = [], logs = [], clients = [];
  vm.runInNewContext(code, {
    Map, Uint8Array, TextEncoder, TextDecoder, Response,
    Deno: {
      serve(callback) { handler = callback; },
      env: { get(name) { return missingEnv ? undefined : name === "SUPABASE_URL" ? "https://local.invalid" : "mock-server-secret"; } }
    },
    sdk: { createClient(url, key, options) {
      clients.push({ url, key, options });
      return { from(table) { return { async insert(row) {
        inserts.push({ table, row: JSON.parse(JSON.stringify(row)) });
        if (throws) throw Error("private exception");
        return { error };
      } }; } };
    } },
    console: { error(...args) { logs.push(args); } }
  });
  const request = (body, options = {}) => handler(new Request("https://local.invalid/record-analytics", {
    method: "POST", headers: { "content-type": "application/json" }, body, ...options
  }));
  return { request, send: (body) => request(JSON.stringify(body)), inserts, logs, clients };
};
const page = { eventType: "page_view", pageType: "home", pagePath: "index.html" };
const vehicle = { eventType: "vehicle_view", pagePath: "car-details.html", vehicleId: " vehicle-42 " };

test("method and CORS handling", async () => {
  const x = setup();
  const preflight = await x.request(undefined, { method: "OPTIONS" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "*");
  assert.equal((await x.request(undefined, { method: "GET" })).status, 405);
  assert.equal((await x.request("{}", { headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal(x.inserts.length, 0);
});

test("all page combinations and homepage normalization", async () => {
  const x = setup();
  for (const [type, path, dbPath] of [
    ["home", "/", "index.html"], ["home", "/index.html", "index.html"],
    ["home", "index.html", "index.html"], ["inventory", "inventory.html", "inventory.html"],
    ["about", "about.html", "about.html"], ["contact", "contact.html", "contact.html"]
  ]) {
    assert.equal((await x.send({ eventType: "page_view", pageType: type, pagePath: path })).status, 200);
    assert.deepEqual(x.inserts.at(-1), { table: "analytics_page_views", row: { page_type: type, page_path: dbPath } });
  }
});

test("vehicle insert preserves exact ID and sends no timestamp or extra columns", async () => {
  const x = setup();
  const res = await x.send({ ...vehicle, created_at: "untrusted", vehicle_id: "wrong" });
  assert.equal(res.status, 200);
  assert.deepEqual(x.inserts[0], { table: "analytics_vehicle_views", row: { vehicle_id: " vehicle-42 " } });
  assert.equal(x.clients[0].key, "mock-server-secret");
  assert.equal(x.clients[0].options.auth.persistSession, false);
  assert.deepEqual(await res.json(), { recorded: true });
});

test("invalid events never reach database", async () => {
  const x = setup();
  for (const payload of [null, [], {}, {...page, pagePath: "inventory.html"}, {...page, pagePath: "https://invalid.test"}, {...page, eventType: "other"}, {...vehicle, pagePath: "inventory.html"}, {...vehicle, vehicleId: " \t "}, {...vehicle, vehicleId: 4}]) {
    assert.equal((await x.send(payload)).status, 400);
  }
  assert.equal(x.inserts.length, 0);
});

test("4096 byte boundary and oversized chunked streaming without Content-Length", async () => {
  const x = setup();
  const initial = JSON.stringify({...page, padding: ""});
  const exact = JSON.stringify({...page, padding: "x".repeat(4096 - Buffer.byteLength(initial))});
  assert.equal(Buffer.byteLength(exact), 4096);
  assert.equal((await x.request(exact)).status, 200);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(2048)); controller.enqueue(new Uint8Array(2049)); },
    cancel() { cancelled = true; }
  });
  assert.equal((await x.request(stream, { duplex: "half" })).status, 413);
  assert.equal(cancelled, true);
  assert.equal(x.inserts.length, 1);
});

test("malformed JSON, invalid UTF-8, missing/empty/failed streams rejected", async () => {
  const x = setup();
  for (const body of [undefined, "", "{", new Uint8Array([0xff])]) {
    assert.equal((await x.request(body)).status, 400);
  }
  const stream = new ReadableStream({ start(controller) { controller.error(Error("private stream detail")); } });
  assert.equal((await x.request(stream, { duplex: "half" })).status, 400);
  assert.equal(x.inserts.length, 0);
});

test("missing environment and database failures return safe errors", async () => {
  for (const [options, status] of [[{ missingEnv: true }, 500], [{ error: { code: "23503", message: "private database detail" } }, 502], [{ throws: true }, 502]]) {
    const x = setup(options);
    const response = await x.send(vehicle);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /private|mock-server-secret/);
    assert.doesNotMatch(JSON.stringify(x.logs), /private|mock-server-secret/);
  }
});

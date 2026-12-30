import { createClient } from "npm:@supabase/supabase-js@2";

type PageType = "home" | "inventory" | "about" | "contact";
type PageViewRow = {
  page_type: PageType;
  page_path: string;
};
type VehicleViewRow = {
  vehicle_id: string;
};
type AnalyticsInsert =
  | { table: "analytics_page_views"; row: PageViewRow }
  | { table: "analytics_vehicle_views"; row: VehicleViewRow };
type JsonBodyResult =
  | { ok: true; payload: unknown }
  | { ok: false; response: Response };

const MAX_BODY_BYTES = 4096;
const pageTypeByPath = new Map<string, PageType>([
  ["index.html", "home"],
  ["inventory.html", "inventory"],
  ["about.html", "about"],
  ["contact.html", "contact"]
]);
// Wildcard CORS permits cross-origin browser requests; it does not authenticate callers.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Max-Age": "86400"
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

async function readJsonBody(request: Request): Promise<JsonBodyResult> {
  if (!request.body) {
    return { ok: false, response: jsonResponse(400, { error: "Request body is required." }) };
  }

  let reader: ReadableStreamDefaultReader<Uint8Array>;
  try {
    reader = request.body.getReader();
  } catch {
    return { ok: false, response: jsonResponse(400, { error: "Could not read request body." }) };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      totalBytes += value.byteLength;
      if (totalBytes > MAX_BODY_BYTES) {
        try {
          // Do not make the response depend on the underlying stream settling.
          void reader.cancel().catch(() => {});
        } catch {
          // Return the size-limit response even if the stream cannot be cancelled.
        }
        return { ok: false, response: jsonResponse(413, { error: "Request body is too large." }) };
      }

      chunks.push(value);
    }
  } catch {
    return { ok: false, response: jsonResponse(400, { error: "Could not read request body." }) };
  } finally {
    reader.releaseLock();
  }

  if (totalBytes === 0) {
    return { ok: false, response: jsonResponse(400, { error: "Request body is required." }) };
  }

  const bodyBytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bodyBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let bodyText: string;
  try {
    bodyText = new TextDecoder("utf-8", { fatal: true }).decode(bodyBytes);
  } catch {
    return { ok: false, response: jsonResponse(400, { error: "Request body must be valid UTF-8." }) };
  }

  try {
    return { ok: true, payload: JSON.parse(bodyText) };
  } catch {
    return { ok: false, response: jsonResponse(400, { error: "Request body must be valid JSON." }) };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Keep this normalization aligned with analytics_page_views.page_path's CHECK.
function normalizePagePath(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  if (value === "/" || value === "/index.html") {
    return "index.html";
  }

  return pageTypeByPath.has(value) ? value : null;
}

function validateEvent(payload: unknown): AnalyticsInsert | null {
  if (!isRecord(payload)) {
    return null;
  }

  if (payload.eventType === "page_view") {
    const pagePath = normalizePagePath(payload.pagePath);
    if (!pagePath) {
      return null;
    }

    const expectedPageType = pageTypeByPath.get(pagePath);
    if (!expectedPageType || payload.pageType !== expectedPageType) {
      return null;
    }

    return {
      table: "analytics_page_views",
      row: {
        page_type: expectedPageType,
        page_path: pagePath
      }
    };
  }

  if (
    payload.eventType === "vehicle_view"
    && payload.pagePath === "car-details.html"
    && typeof payload.vehicleId === "string"
    && payload.vehicleId.trim() !== ""
  ) {
    return {
      table: "analytics_vehicle_views",
      row: { vehicle_id: payload.vehicleId }
    };
  }

  return null;
}

Deno.serve(async (request: Request): Promise<Response> => {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." });
  }

  const contentType = request.headers.get("content-type") || "";
  if (contentType.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return jsonResponse(415, { error: "Content-Type must be application/json." });
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const event = validateEvent(body.payload);
  if (!event) {
    return jsonResponse(400, { error: "Unsupported or invalid analytics event." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[record-analytics] Required Supabase server environment is missing.");
    return jsonResponse(500, { error: "Analytics service is not configured." });
  }

  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false
      }
    });

    const { error } = event.table === "analytics_page_views"
      ? await supabase.from("analytics_page_views").insert(event.row)
      : await supabase.from("analytics_vehicle_views").insert(event.row);

    if (error) {
      const safeCode = typeof error.code === "string" && /^[A-Z0-9]{1,10}$/.test(error.code)
        ? error.code
        : null;
      console.error(safeCode
        ? `[record-analytics] Supabase insert failed (${safeCode}).`
        : "[record-analytics] Supabase insert failed.");
      return jsonResponse(502, { error: "Analytics event could not be recorded." });
    }
  } catch {
    console.error("[record-analytics] Supabase insert request failed.");
    return jsonResponse(502, { error: "Analytics event could not be recorded." });
  }

  return jsonResponse(200, { recorded: true });
});

// Transporte Streamable HTTP sin estado del servidor MCP (ruta functions/mcp.js).
//
// Origin (MUST de la especificación: validarlo y responder 403 si es inválido). El ataque que evita (DNS
// rebinding) aprovecha que un servidor local o interno confía en quién puede alcanzarlo. Este es público,
// sin cookies, sin login, de sólo lectura y con datos públicos: un sitio ajeno no consigue nada que no pueda
// pedir por su cuenta. Por eso "válido" es por forma y no por lista de sitios (una lista rompería clientes web
// legítimos): se admite sin Origin, cualquier https, http sólo de la propia máquina (herramientas de
// desarrollo) y los esquemas de clientes de escritorio y extensiones. Se rechaza el resto ("null", file:,
// data:, http de otro equipo, valores mal formados). CORS responde `*`, sin credenciales.
import { ERRORS, failure, handleMessage } from "./mcp-protocol.js";
import { countUse } from "./mcp-usage.js";

export const MAX_BODY_BYTES = 32 * 1024;
export const DOCS_PATH = "/datos-argentina-mcp/";

const APP_SCHEMES = /^(app|tauri|vscode-webview|chrome-extension|moz-extension):\/\/[^/\s]+$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function isAllowedOrigin(origin) {
  if (origin === null) return true;
  if (APP_SCHEMES.test(origin)) return true;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false; // un Origin no lleva ruta, query ni credenciales
  return url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
}

const CORS = { "Access-Control-Allow-Origin": "*" };
const PREFLIGHT = {
  ...CORS,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};
const BASE_HEADERS = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };

function reply({ status, payload }, extra = {}) {
  const headers = { ...BASE_HEADERS, ...extra };
  if (payload === null) return new Response(null, { status, headers });
  return new Response(JSON.stringify(payload), { status, headers: { ...headers, "Content-Type": "application/json" } });
}

const notAllowed = (allow) => new Response(null, { status: 405, headers: { ...BASE_HEADERS, ...CORS, Allow: allow } });

/** Lee el cuerpo cortando apenas pasa el tope (Content-Length puede faltar o mentir); null = demasiado grande. */
async function readBody(request) {
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new Blob(chunks).text();
}

/** @param {{now?: () => Date}} options `now` se inyecta en las pruebas. */
export function createMcpHandler({ now = () => new Date() } = {}) {
  return async function onRequest(context) {
    const { request } = context;
    try {
      if (!isAllowedOrigin(request.headers.get("Origin"))) {
        return reply(failure(403, ERRORS.INVALID_REQUEST, "Origin no permitido"));
      }
      switch (request.method) {
        case "POST": {
          const body = await readBody(request);
          if (body === null) return reply(failure(413, ERRORS.INVALID_REQUEST, "Cuerpo demasiado grande"), CORS);
          const today = now();
          const response = handleMessage(body, request.headers, today);
          if (response.tool) countUse(context, response.tool, today);
          return reply(response, CORS);
        }
        case "OPTIONS":
          return new Response(null, { status: 204, headers: PREFLIGHT });
        case "GET":
        case "HEAD": {
          // Una persona en el navegador va a la documentación; no hay stream por GET.
          const accept = request.headers.get("Accept") || "";
          if (accept.includes("text/event-stream") || !accept.includes("text/html")) return notAllowed("POST, OPTIONS");
          return new Response(null, { status: 302, headers: { ...BASE_HEADERS, Location: DOCS_PATH, Vary: "Accept" } });
        }
        default:
          return notAllowed("GET, POST, OPTIONS");
      }
    } catch (error) {
      // Sin trazas al cliente y sin los datos del pedido en el log.
      console.error("mcp:", error?.name);
      return reply(failure(500, ERRORS.INTERNAL, "Error interno"), CORS);
    }
  };
}

// JSON-RPC y versiones del protocolo MCP, sin estado y sin sesiones. Atiende dos "eras":
//   moderna (2026-07-28): cada pedido trae su versión en _meta y en las cabeceras; hay server/discover.
//   anterior (2025-11-25, 2025-06-18, 2025-03-26): initialize, notifications/initialized, ping.
// La era la decide el pedido: si _meta trae la versión (o la cabecera dice 2026-07-28) es moderna.
import { callTool, findTool, TOOL_DEFINITIONS } from "./mcp-tools.js";

export const MODERN_VERSION = "2026-07-28";
export const LEGACY_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SUPPORTED_VERSIONS = [MODERN_VERSION, ...LEGACY_VERSIONS];

const META_PREFIX = "io.modelcontextprotocol/";
const VERSION_KEY = `${META_PREFIX}protocolVersion`;
const CACHE_TTL_MS = 60 * 60 * 1000;

export const SERVER_INFO = {
  name: "com.piezalabs/datos-argentina",
  title: "PiezaLabs: discapacidad, monotributo y feriados de Argentina",
  version: "1.0.0",
  icons: [{ src: "https://piezalabs.com/icono-512.png", mimeType: "image/png", sizes: ["512x512"] }],
};
const CAPABILITIES = { tools: {} };
const INSTRUCTIONS =
  "Datos de Argentina de sólo lectura: categorías del Monotributo, aranceles del nomenclador de discapacidad y feriados 2027. " +
  "Cada respuesta trae su fuente, su vigencia y, si los datos pueden no ser los actuales, un campo `warning`. Son datos orientativos; PiezaLabs no es un organismo oficial.";

export const ERRORS = {
  PARSE: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL: -32603,
  HEADER_MISMATCH: -32020,
  UNSUPPORTED_VERSION: -32022,
};

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isValidId = (id) => typeof id === "string" || Number.isInteger(id);

/** Respuesta de error. El id se omite cuando no se pudo leer (la especificación no admite null). */
export function failure(status, code, message, id, data) {
  return {
    status,
    payload: { jsonrpc: "2.0", ...(isValidId(id) ? { id } : {}), error: { code, message, ...(data ? { data } : {}) } },
  };
}

const success = (id, result) => ({ status: 200, payload: { jsonrpc: "2.0", id, result } });
const ACCEPTED = { status: 202, payload: null };

/** Decodifica el formato =?base64?…?= de Mcp-Name; null si está mal formado. */
function decodeHeaderValue(value) {
  const encoded = /^=\?base64\?(.*)\?=$/.exec(value);
  if (!encoded) return value;
  try {
    const bytes = Uint8Array.from(atob(encoded[1]), (char) => char.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** tools/call para las dos eras: nombre desconocido o parámetros mal formados son errores de protocolo. */
function toolsCall(params, now) {
  if (!isObject(params) || typeof params.name !== "string") return { error: "Falta params.name" };
  const tool = findTool(params.name);
  if (!tool) return { error: `Herramienta desconocida: ${params.name.slice(0, 60)}` };
  const args = params.arguments ?? {};
  if (!isObject(args)) return { error: "params.arguments tiene que ser un objeto" };
  return { result: callTool(tool, args, now), tool: tool.name };
}

/** tools/list no pagina: cualquier cursor es inválido. */
const hasCursor = (params) => isObject(params) && params.cursor !== undefined;

function handleModern(message, headers, now) {
  const { id, method, params } = message;
  const meta = isObject(params?._meta) ? params._meta : {};
  const version = meta[VERSION_KEY];
  if (typeof version !== "string" || !isObject(meta[`${META_PREFIX}clientCapabilities`])) {
    return failure(400, ERRORS.INVALID_PARAMS, `params._meta tiene que incluir ${VERSION_KEY} y ${META_PREFIX}clientCapabilities`, id);
  }
  const mismatch = (header) =>
    failure(400, ERRORS.HEADER_MISMATCH, `Header mismatch: la cabecera ${header} falta o no coincide con el cuerpo`, id);
  if (headers.get("MCP-Protocol-Version") !== version) return mismatch("MCP-Protocol-Version");
  if (headers.get("Mcp-Method") !== method) return mismatch("Mcp-Method");
  if (method === "tools/call") {
    const name = headers.get("Mcp-Name");
    if (name === null || decodeHeaderValue(name) !== params.name) return mismatch("Mcp-Name");
  }
  if (version !== MODERN_VERSION) {
    const reason = LEGACY_VERSIONS.includes(version)
      ? "Unsupported protocol version: las versiones anteriores se negocian con initialize"
      : "Unsupported protocol version";
    return failure(400, ERRORS.UNSUPPORTED_VERSION, reason, id, { supported: SUPPORTED_VERSIONS, requested: version });
  }

  const complete = (result) =>
    success(id, { resultType: "complete", ...result, _meta: { [`${META_PREFIX}serverInfo`]: SERVER_INFO } });
  const cacheable = { ttlMs: CACHE_TTL_MS, cacheScope: "public" };
  switch (method) {
    case "server/discover":
      return complete({ supportedVersions: [MODERN_VERSION], capabilities: CAPABILITIES, instructions: INSTRUCTIONS, ...cacheable });
    case "tools/list":
      if (hasCursor(params)) return failure(200, ERRORS.INVALID_PARAMS, "Cursor inválido", id);
      return complete({ tools: TOOL_DEFINITIONS, ...cacheable });
    case "tools/call": {
      const call = toolsCall(params, now);
      if (call.error) return failure(200, ERRORS.INVALID_PARAMS, call.error, id);
      return { ...complete(call.result), tool: call.tool };
    }
    default:
      return failure(404, ERRORS.METHOD_NOT_FOUND, `Method not found (versiones: ${SUPPORTED_VERSIONS.join(", ")})`, id);
  }
}

function handleLegacy(message, now) {
  const { id, method, params } = message;
  switch (method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      if (typeof requested !== "string") return failure(200, ERRORS.INVALID_PARAMS, "Falta params.protocolVersion", id);
      const protocolVersion = LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0];
      return success(id, { protocolVersion, capabilities: CAPABILITIES, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS });
    }
    case "ping":
      return success(id, {});
    case "tools/list":
      if (hasCursor(params)) return failure(200, ERRORS.INVALID_PARAMS, "Cursor inválido", id);
      return success(id, { tools: TOOL_DEFINITIONS });
    case "tools/call": {
      const call = toolsCall(params, now);
      if (call.error) return failure(200, ERRORS.INVALID_PARAMS, call.error, id);
      return { ...success(id, call.result), tool: call.tool };
    }
    default:
      return failure(200, ERRORS.METHOD_NOT_FOUND, "Method not found", id);
  }
}

/**
 * Procesa el cuerpo de un POST.
 * @returns {{status: number, payload: object|null, tool?: string}} tool = herramienta ejecutada (para el contador)
 */
export function handleMessage(body, headers, now) {
  let message;
  try {
    message = JSON.parse(body);
  } catch {
    return failure(400, ERRORS.PARSE, "Parse error: el cuerpo no es JSON válido");
  }
  if (Array.isArray(message)) return failure(400, ERRORS.INVALID_REQUEST, "No se aceptan lotes: un mensaje por pedido");
  if (!isObject(message) || message.jsonrpc !== "2.0") return failure(400, ERRORS.INVALID_REQUEST, "Invalid Request");

  const headerVersion = headers.get("MCP-Protocol-Version");
  const isModern = message.params?._meta?.[VERSION_KEY] !== undefined || headerVersion === MODERN_VERSION;
  const isRequestShape = typeof message.method === "string";
  // Respuestas y notificaciones: se aceptan sin contestar (no hay estado que cambiar).
  const isResponse = !isRequestShape && !isModern && isValidId(message.id) && ("result" in message || "error" in message);
  if (!isRequestShape && !isResponse) return failure(400, ERRORS.INVALID_REQUEST, "Invalid Request: falta method", message.id);
  if (!isModern && headerVersion !== null && !LEGACY_VERSIONS.includes(headerVersion) && message.method !== "initialize") {
    return failure(400, ERRORS.UNSUPPORTED_VERSION, "Unsupported protocol version", message.id, {
      supported: SUPPORTED_VERSIONS,
      requested: headerVersion,
    });
  }
  if (isResponse || !("id" in message)) return ACCEPTED;
  if (!isValidId(message.id)) return failure(400, ERRORS.INVALID_REQUEST, "Invalid Request: id tiene que ser texto o entero");
  return isModern ? handleModern(message, headers, now) : handleLegacy(message, now);
}

// /mcp: servidor MCP público y de sólo lectura (ver funciones/mcp-http.js).
import { createMcpHandler } from "../funciones/mcp-http.js";

export const onRequest = createMcpHandler();

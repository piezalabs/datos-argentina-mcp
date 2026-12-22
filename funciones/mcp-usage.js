// Contador de uso: día, herramienta y cantidad en la tabla link_clicks (canal "mcp"). Nunca argumentos, IP,
// país ni datos del cliente (las columnas que no aplican van vacías). La página pública de privacidad
// describe exactamente esto: si cambia acá, hay que cambiarla.
import { argentinaDay, recordClick } from "./click-store.js";

// El cupo de escrituras de la base es limitado y compartido: ante una ráfaga se deja de contar, no de
// responder. El tope es por instancia del Worker, así que en una ráfaga la cantidad queda por debajo de la real.
export const MAX_WRITES_PER_MINUTE = 60;
let windowStart = 0;
let writes = 0;

function hasWriteQuota(now) {
  const time = now.getTime();
  if (Math.abs(time - windowStart) >= 60_000) {
    windowStart = time;
    writes = 0;
  }
  return ++writes <= MAX_WRITES_PER_MINUTE;
}

/** No frena la respuesta y, si la base falta o falla, el pedido se contesta igual. */
export function countUse(context, tool, now) {
  if (!context.env?.DB || !hasWriteQuota(now)) return;
  context.waitUntil(
    recordClick(context.env.DB, { day: argentinaDay(now), channel: "mcp", product: tool, path: "", country: "", visitor: "mcp" }),
  );
}

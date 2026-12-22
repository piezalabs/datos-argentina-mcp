// Contadores diarios en D1 (tabla link_clicks): los usan los enlaces medibles /ir/… y el servidor MCP.

/** Suma un uso. Si la base falla, sólo queda en el log: la respuesta sale igual. */
export async function recordClick(db, click) {
  try {
    await db
      .prepare(
        `INSERT INTO link_clicks (day, channel, product, path, country, visitor, clicks) VALUES (?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT (day, channel, product, path, country, visitor) DO UPDATE SET clicks = clicks + 1`,
      )
      .bind(click.day, click.channel, click.product, click.path, click.country, click.visitor)
      .run();
  } catch (error) {
    console.error("link_clicks:", error?.message);
  }
}

/** Día en Argentina (UTC-3, sin horario de verano). */
export function argentinaDay(now) {
  return new Date(now.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

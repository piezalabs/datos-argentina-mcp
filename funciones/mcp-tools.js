// Herramientas del servidor MCP: definiciones, validación de argumentos y respuestas. Sin red ni estado:
// los datos salen de mcp-data.js y la fecha de hoy llega como argumento (para poder probar los vencimientos).
import { argentinaDay } from "./click-store.js";
import { DISABILITY, HOLIDAYS, MONOTRIBUTO } from "./mcp-data.js";

const NOTICE =
  "Dato orientativo: no reemplaza al organismo oficial ni a un profesional. PiezaLabs no es un organismo oficial.";
const OTHER_CRITERIA =
  "Sólo se consideran los ingresos brutos. Para encuadrar, ARCA también mira superficie afectada, energía eléctrica consumida y alquileres devengados (y precio unitario máximo en venta de cosas muebles): la categoría puede ser más alta.";
const CATEGORY_NOTE = "A, B y C son categorías del establecimiento; U es categoría única.";
const UNIT_NOTE =
  "`unit` es la unidad del valor: month = por mes, week = por semana, day = por día, hour = por hora, km = por kilómetro. El total depende de la cantidad autorizada.";
const TOOL_URLS = {
  monotributo: "https://monotributo.piezalabs.com/",
  disability: "https://prestadores.piezalabs.com/",
  holidays: "https://agenda.piezalabs.com/feriados-2027/",
};
const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

/** Error que quien llama puede corregir: viaja como resultado con isError. */
export class ToolError extends Error {}

const roundCents = (value) => Math.round((value + Number.EPSILON) * 100) / 100;
const monthLabel = (period) => `${MONTH_NAMES[Number(period.slice(5)) - 1]} ${period.slice(0, 4)}`;

/** Forma normalizada para buscar: sin tildes ni mayúsculas, espacios colapsados, sin caracteres invisibles. */
export function normalizeText(text) {
  return String(text)
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Un número largo en una búsqueda parece un documento o CUIT: se rechaza, ninguna prestación lo necesita. */
function rejectPersonalNumbers(text) {
  if (/\d{7,}/.test(text.replace(/[\s.\-/]/g, ""))) {
    throw new ToolError("`query` es sólo el nombre de la prestación: no envíes documentos, CUIT ni datos de personas.");
  }
}

// ---------- Monotributo ----------

function monotributoState(today) {
  const outdated = today >= `${MONOTRIBUTO.nextUpdate}-01`;
  return {
    status: outdated ? "possibly_outdated" : "current",
    warning: outdated
      ? `ATENCIÓN: esta tabla rige desde ${MONOTRIBUTO.validFrom} y su actualización estaba prevista para ${MONOTRIBUTO.nextUpdate}. Puede estar vencida: no la tomes como actual sin confirmarla en ${MONOTRIBUTO.sourceUrl}`
      : null,
  };
}

const monotributoFooter = () => ({
  currency: "ARS",
  valid_from: MONOTRIBUTO.validFrom,
  next_update: MONOTRIBUTO.nextUpdate,
  source: { name: "ARCA, categorías del Monotributo", url: MONOTRIBUTO.sourceUrl },
  verified_on: MONOTRIBUTO.verifiedOn,
  notice: NOTICE,
  tool_url: TOOL_URLS.monotributo,
});

function getMonotributoCategories(args, today) {
  return { ...monotributoState(today), categories: MONOTRIBUTO.categories, ...monotributoFooter() };
}

function findMonotributoCategory({ annual_gross_income: income, activity }, today) {
  const match = MONOTRIBUTO.categories.find((row) => income <= row.max_annual_gross_income);
  const highest = MONOTRIBUTO.categories.at(-1);
  return {
    ...monotributoState(today),
    activity,
    annual_gross_income: income,
    category: match?.category ?? null,
    exceeds_maximum: !match,
    monthly_fee: match ? match[activity === "services" ? "monthly_fee_services" : "monthly_fee_goods"] : null,
    category_max: match?.max_annual_gross_income ?? null,
    margin_to_category_max: match ? roundCents(match.max_annual_gross_income - income) : null,
    highest_category_max: highest.max_annual_gross_income,
    excess_over_highest_max: match ? null : roundCents(income - highest.max_annual_gross_income),
    other_criteria: OTHER_CRITERIA,
    ...monotributoFooter(),
  };
}

// ---------- Nomenclador de discapacidad ----------

/** Último mes cargado que ya empezó (el vigente); si ninguno empezó, el primero. */
function effectiveMonth(today) {
  const month = today.slice(0, 7);
  return DISABILITY.months.filter((entry) => entry.period <= month).at(-1) ?? DISABILITY.months[0];
}

function availableRange() {
  return `${DISABILITY.months[0].period} a ${DISABILITY.months.at(-1).period}`;
}

function monthState(entry, today) {
  const todayMonth = today.slice(0, 7);
  const latest = DISABILITY.months.at(-1);
  if (entry.period > todayMonth) {
    return { status: "upcoming", warning: `Valores de ${entry.label}: publicados pero todavía no rigen.` };
  }
  if (entry !== effectiveMonth(today)) {
    return { status: "historical", warning: `ATENCIÓN: valores históricos de ${entry.label}; no son los vigentes.` };
  }
  if (todayMonth > latest.period) {
    return {
      status: "possibly_outdated",
      warning: `ATENCIÓN: el último mes cargado es ${latest.label}. Para ${monthLabel(todayMonth)} puede haber una resolución posterior: confirmalo en el Boletín Oficial antes de usar estos valores.`,
    };
  }
  const upcoming = latest.period > todayMonth;
  return { status: "current", warning: upcoming ? `Ya están publicados los valores de ${latest.label} (se piden con month=${latest.period}).` : null };
}

function priced(entry, index, patagonia) {
  const value = entry.values[index];
  return patagonia ? { value, value_with_patagonia: roundCents(value * (1 + entry.patagoniaExtra)) } : { value };
}

const disabilitySource = (entry) => ({ name: `Boletín Oficial, ${entry.resolution}`, url: entry.sourceUrl });

/** Índices de las prestaciones que cumplen todos los filtros. El texto exige todas sus palabras. */
function matchingItems({ query, code, category }) {
  if (query === undefined && code === undefined) throw new ToolError("Indicá `query` (texto) o `code` (código de la prestación).");
  if (query !== undefined) rejectPersonalNumbers(query);
  const words = query === undefined ? [] : normalizeText(query).split(" ").filter(Boolean);
  if (query !== undefined && words.length === 0) throw new ToolError("`query` no puede estar vacío.");
  return DISABILITY.items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => code === undefined || item.code === code)
    .filter(({ item }) => category === undefined || item.category === category)
    .filter(({ item }) => {
      const name = normalizeText(item.name);
      return words.every((word) => name.includes(word));
    });
}

function searchDisabilityRates(args, today) {
  const { month, patagonia = false, limit = DEFAULT_LIMIT } = args;
  const entry = month === undefined ? effectiveMonth(today) : DISABILITY.months.find((candidate) => candidate.period === month);
  if (!entry) throw new ToolError(`No hay datos para ${month}. Meses disponibles: ${availableRange()}.`);
  const matches = matchingItems(args);
  return {
    ...monthState(entry, today),
    month: entry.period,
    patagonia,
    total_matches: matches.length,
    truncated: matches.length > limit,
    results: matches.slice(0, limit).map(({ item, index }) => ({ ...item, ...priced(entry, index, patagonia) })),
    unit_note: UNIT_NOTE,
    category_note: CATEGORY_NOTE,
    resolution: entry.resolution,
    resolution_published: entry.published,
    currency: "ARS",
    source: disabilitySource(entry),
    verified_on: entry.verifiedOn,
    notice: NOTICE,
    tool_url: TOOL_URLS.disability,
  };
}

function getDisabilityRateHistory(args, today) {
  const { patagonia = false } = args;
  let matches = matchingItems(args);
  // Un nombre completo gana sobre los que además lo contienen ("Módulo Maestro de Apoyo" y "Maestro de Apoyo").
  if (args.query !== undefined) {
    const exact = matches.filter(({ item }) => normalizeText(item.name) === normalizeText(args.query));
    if (exact.length) matches = exact;
  }
  if (matches.length === 0) throw new ToolError("No hay ninguna prestación que coincida. Se puede buscar con search_disability_rates.");
  if (matches.length > 1) {
    const list = matches.slice(0, 8).map(({ item }) => `${item.code ?? "sin código"}: ${item.name} (cat. ${item.category})`);
    throw new ToolError(`Hay ${matches.length} prestaciones que coinciden; indicá \`code\` o \`category\`. ${list.join("; ")}${matches.length > 8 ? "; …" : ""}`);
  }
  const [{ item, index }] = matches;
  const latest = effectiveMonth(today);
  return {
    ...monthState(latest, today),
    ...item,
    patagonia,
    history: DISABILITY.months.map((entry) => ({
      month: entry.period,
      ...priced(entry, index, patagonia),
      resolution: entry.resolution,
      source_url: entry.sourceUrl,
      verified_on: entry.verifiedOn,
    })),
    current_month: latest.period,
    unit_note: UNIT_NOTE,
    category_note: CATEGORY_NOTE,
    currency: "ARS",
    source: disabilitySource(latest),
    verified_on: latest.verifiedOn,
    notice: NOTICE,
    tool_url: TOOL_URLS.disability,
  };
}

// ---------- Feriados ----------

function listArgentinaHolidays2027({ month }, today) {
  const past = Number(today.slice(0, 4)) > HOLIDAYS.year;
  const prefix = month === undefined ? "" : `${HOLIDAYS.year}-${String(month).padStart(2, "0")}-`;
  const holidays = HOLIDAYS.holidays.filter((holiday) => holiday.date.startsWith(prefix));
  return {
    status: past ? "possibly_outdated" : "current",
    warning: past ? `ATENCIÓN: este calendario es de ${HOLIDAYS.year}, ya terminado. No hay datos de años posteriores.` : null,
    year: HOLIDAYS.year,
    month: month ?? null,
    total: holidays.length,
    holidays,
    confirmation_notice: HOLIDAYS.confirmationNotice,
    source: { name: "Ley 27.399 de feriados nacionales", url: HOLIDAYS.sourceUrl },
    verified_on: HOLIDAYS.verifiedOn,
    notice: NOTICE,
    tool_url: TOOL_URLS.holidays,
  };
}

// ---------- Esquemas ----------

const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required, additionalProperties: false });
const list = (items) => ({ type: "array", items });
const STRING = { type: "string" };
const NUMBER = { type: "number" };
const INTEGER = { type: "integer" };
const BOOLEAN = { type: "boolean" };
const NULLABLE_STRING = { type: ["string", "null"] };
const NULLABLE_NUMBER = { type: ["number", "null"] };
const NULLABLE_INTEGER = { type: ["integer", "null"] };
const STATUS = { type: "string", enum: ["current", "historical", "upcoming", "possibly_outdated"] };
const UNIT = { type: "string", enum: ["month", "week", "day", "hour", "km"] };
const SOURCE = object({ name: STRING, url: STRING });
const COMMON = { status: STATUS, warning: NULLABLE_STRING, source: SOURCE, verified_on: STRING, notice: STRING, tool_url: STRING };
const MONOTRIBUTO_COMMON = { ...COMMON, currency: STRING, valid_from: STRING, next_update: STRING };

const QUERY_PROPERTIES = {
  query: { type: "string", minLength: 1, maxLength: 100, description: "Nombre de la prestación, sin datos personales / service name, no personal data" },
  code: { type: "integer", minimum: 1, maximum: 9999, description: "Código de la prestación / service code" },
  category: { type: "string", enum: ["A", "B", "C", "U"], description: "Categoría / category (U = única)" },
  patagonia: { type: "boolean", description: "Incluir el adicional de provincias patagónicas / include the Patagonia surcharge" },
};

const TOOLS = [
  {
    name: "get_monotributo_categories",
    title: "Categorías del Monotributo",
    description: "Tabla vigente de categorías del Monotributo (ARCA, Argentina): topes y cuotas. / Current Argentine Monotributo tax categories.",
    inputSchema: object({}, []),
    outputSchema: object({
      ...MONOTRIBUTO_COMMON,
      categories: list(object({ category: STRING, max_annual_gross_income: NUMBER, monthly_fee_services: NUMBER, monthly_fee_goods: NUMBER })),
    }),
    run: getMonotributoCategories,
  },
  {
    name: "find_monotributo_category",
    title: "Categoría del Monotributo por ingresos",
    description: "Categoría que corresponde según los ingresos brutos de los últimos 12 meses (sólo por ingresos). / Monotributo category for a 12-month gross income.",
    inputSchema: object({
      annual_gross_income: { type: "number", minimum: 0, maximum: 1e13, description: "Ingresos brutos de 12 meses en ARS / 12-month gross income in ARS" },
      activity: { type: "string", enum: ["services", "goods"], description: "services = servicios; goods = venta de cosas muebles" },
    }),
    outputSchema: object({
      ...MONOTRIBUTO_COMMON,
      activity: STRING,
      annual_gross_income: NUMBER,
      category: NULLABLE_STRING,
      exceeds_maximum: BOOLEAN,
      monthly_fee: NULLABLE_NUMBER,
      category_max: NULLABLE_NUMBER,
      margin_to_category_max: NULLABLE_NUMBER,
      highest_category_max: NUMBER,
      excess_over_highest_max: NULLABLE_NUMBER,
      other_criteria: STRING,
    }),
    run: findMonotributoCategory,
  },
  {
    name: "search_disability_rates",
    title: "Aranceles de discapacidad (nomenclador)",
    description: "Busca aranceles del nomenclador de discapacidad (Ley 24.901) por texto o código, con su unidad (mes, semana, día, hora o km). / Search Argentine disability service rates, with their unit.",
    inputSchema: object(
      {
        ...QUERY_PROPERTIES,
        month: { type: "string", pattern: "^\\d{4}-(0[1-9]|1[0-2])$", description: "Mes AAAA-MM; por defecto el vigente / month YYYY-MM" },
        limit: { type: "integer", minimum: 1, maximum: MAX_LIMIT, description: `Máximo de resultados (por defecto ${DEFAULT_LIMIT}) / max results` },
      },
      [],
    ),
    outputSchema: object({
      ...COMMON,
      month: STRING,
      patagonia: BOOLEAN,
      total_matches: INTEGER,
      truncated: BOOLEAN,
      results: list(
        object({ code: NULLABLE_INTEGER, name: STRING, category: STRING, unit: UNIT, value: NUMBER, value_with_patagonia: NUMBER }, ["code", "name", "category", "unit", "value"]),
      ),
      unit_note: STRING,
      category_note: STRING,
      resolution: STRING,
      resolution_published: STRING,
      currency: STRING,
    }),
    run: searchDisabilityRates,
  },
  {
    name: "get_disability_rate_history",
    title: "Historial de un arancel de discapacidad",
    description: "Valores mes a mes de una prestación del nomenclador de discapacidad. / Month-by-month values of one disability service rate.",
    inputSchema: object(QUERY_PROPERTIES, []),
    outputSchema: object({
      ...COMMON,
      code: NULLABLE_INTEGER,
      name: STRING,
      category: STRING,
      unit: UNIT,
      patagonia: BOOLEAN,
      history: list(
        object(
          { month: STRING, value: NUMBER, value_with_patagonia: NUMBER, resolution: STRING, source_url: STRING, verified_on: STRING },
          ["month", "value", "resolution", "source_url", "verified_on"],
        ),
      ),
      current_month: STRING,
      unit_note: STRING,
      category_note: STRING,
      currency: STRING,
    }),
    run: getDisabilityRateHistory,
  },
  {
    name: "list_argentina_holidays_2027",
    title: "Feriados de Argentina 2027",
    description: "Feriados nacionales de Argentina 2027, con filtro por mes. / Argentina national holidays 2027.",
    inputSchema: object({ month: { type: "integer", minimum: 1, maximum: 12, description: "Mes 1 a 12 / month" } }, []),
    outputSchema: object({
      ...COMMON,
      year: INTEGER,
      month: NULLABLE_INTEGER,
      total: INTEGER,
      holidays: list(
        object({ date: STRING, weekday: STRING, name: STRING, type: STRING, original_date: NULLABLE_STRING, to_be_confirmed: BOOLEAN, note: NULLABLE_STRING }),
      ),
      confirmation_notice: STRING,
    }),
    run: listArgentinaHolidays2027,
  },
];

const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

/** Definiciones tal como salen en tools/list (orden fijo). */
export const TOOL_DEFINITIONS = TOOLS.map(({ run, ...definition }) => ({
  ...definition,
  annotations: { title: definition.title, ...ANNOTATIONS },
}));

export const findTool = (name) => TOOLS.find((tool) => tool.name === name);

/** Valida los argumentos contra el inputSchema (sólo las reglas que esos esquemas usan). */
export function validateArguments(schema, args) {
  const clip = (text) => String(text).slice(0, 40);
  for (const key of Object.keys(args)) {
    if (!Object.hasOwn(schema.properties, key)) throw new ToolError(`Argumento no admitido: \`${clip(key)}\`.`);
  }
  for (const key of schema.required) {
    if (!Object.hasOwn(args, key)) throw new ToolError(`Falta el argumento \`${key}\`.`);
  }
  for (const [key, value] of Object.entries(args)) {
    const rule = schema.properties[key];
    const typeOk = {
      string: () => typeof value === "string",
      number: () => Number.isFinite(value),
      integer: () => Number.isInteger(value),
      boolean: () => typeof value === "boolean",
    }[rule.type]();
    if (!typeOk) throw new ToolError(`\`${key}\` tiene que ser de tipo ${rule.type}.`);
    if (rule.enum && !rule.enum.includes(value)) throw new ToolError(`\`${key}\` tiene que ser uno de: ${rule.enum.join(", ")}.`);
    if (rule.pattern && !new RegExp(rule.pattern).test(value)) throw new ToolError(`\`${key}\` no tiene el formato esperado (AAAA-MM).`);
    if (rule.minLength !== undefined && value.length < rule.minLength) throw new ToolError(`\`${key}\` no puede estar vacío.`);
    if (rule.maxLength !== undefined && value.length > rule.maxLength) throw new ToolError(`\`${key}\` admite hasta ${rule.maxLength} caracteres.`);
    if (rule.minimum !== undefined && value < rule.minimum) throw new ToolError(`\`${key}\` no puede ser menor que ${rule.minimum}.`);
    if (rule.maximum !== undefined && value > rule.maximum) throw new ToolError(`\`${key}\` no puede ser mayor que ${rule.maximum}.`);
  }
}

/** Ejecuta una herramienta y arma el resultado MCP (content + structuredContent, o isError). */
export function callTool(tool, args, now) {
  try {
    validateArguments(tool.inputSchema, args);
    const data = tool.run(args, argentinaDay(now));
    const content = [{ type: "text", text: JSON.stringify(data) }];
    // El aviso de vencimiento va primero y aparte, para que no quede enterrado en el JSON.
    if (data.warning) content.unshift({ type: "text", text: data.warning });
    return { content, structuredContent: data };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}

# Datos Argentina: servidor MCP de discapacidad, monotributo y feriados

Servidor [MCP](https://modelcontextprotocol.io/) público y gratuito para que un asistente de IA (Claude, ChatGPT, Cursor
u otro cliente compatible) consulte datos oficiales argentinos y cite de dónde salen. Es remoto, de sólo lectura y no pide cuenta.

```
https://piezalabs.com/mcp
```

[English summary below](#english-summary)

> **Aviso.** Es información orientativa, no oficial. PiezaLabs no es un organismo público ni tiene relación con ARCA, el
> Boletín Oficial ni ningún ministerio. No es asesoramiento contable, legal ni médico. Verificá cada dato en la fuente
> oficial antes de presupuestar, facturar, recategorizarte o presentar un trámite: el uso que hagas es tu responsabilidad.

## Qué datos tiene

| Tema | Qué se puede consultar | Fuente oficial | Cuándo cambia |
|---|---|---|---|
| Nomenclador de discapacidad | Aranceles de las prestaciones básicas para personas con discapacidad, por mes | Resoluciones publicadas en el [Boletín Oficial](https://www.boletinoficial.gob.ar/) | Todos los meses |
| Monotributo | Categorías, topes de facturación y cuotas | [ARCA](https://www.arca.gob.ar/monotributo/categorias.asp) | Febrero y agosto |
| Feriados 2027 | Feriados nacionales y días no laborables | [Ley 27.399](https://www.argentina.gob.ar/normativa/nacional/ley-27399-281835) y normas publicadas en el Boletín Oficial | Cuando se publica la norma del año |

Los trasladables ya están en el lunes que les toca por la ley. Hasta que se publique la norma del año faltan los días no laborables turísticos y puede correrse el sábado 20 de noviembre: cada respuesta lo avisa.

## Cómo conectarlo

- **Claude:** en la configuración de conectores, agregá un conector personalizado con la dirección `https://piezalabs.com/mcp`.
- **Otros clientes:** agregá un servidor MCP remoto con transporte *Streamable HTTP* y esa misma dirección, sin autenticación.

## Herramientas

| Herramienta | Qué devuelve |
|---|---|
| `search_disability_rates` | Aranceles del nomenclador por texto o código, con su unidad (mes, semana, día, hora o km), por mes y con el adicional de Patagonia |
| `get_disability_rate_history` | Los valores mes a mes de una prestación, con la resolución de cada mes |
| `get_monotributo_categories` | La tabla vigente de categorías, topes y cuotas |
| `find_monotributo_category` | La categoría según los ingresos brutos de 12 meses (sólo por ingresos) |
| `list_argentina_holidays_2027` | Los feriados nacionales de 2027, todos o de un mes |

Cada respuesta trae la fuente con su enlace, la vigencia, la fecha de verificación y un aviso si los datos pueden haber quedado viejos.

## Ejemplos

Respuestas del servidor el 21/12/2026:

- «¿Cuánto vale la Prestación de Apoyo?» → $ 22.092,12 **por hora** (código 86, diciembre de 2026, Res. SND 3893/2026).
- «¿Y Estimulación Temprana en la Patagonia?» → $ 446.315,48 por mes; $ 535.578,58 con el adicional del 20 %.
- «¿Cuánto vale el Módulo Integral Intensivo de rehabilitación?» → $ 194.379,71 por semana.
- «Facturé $ 20.000.000 en 12 meses con servicios, ¿qué categoría de monotributo me toca?» → C, cuota de $ 66.020,12, si los demás parámetros (superficie, energía, alquileres) no la suben.
- «¿Qué feriados hay en junio de 2027?» → 20/6 (Belgrano) y 21/6 (Güemes, trasladado del 17/6).

## Privacidad

El servidor sólo lee tablas de datos públicos. No pide cuenta, contraseña ni datos personales. El servidor sólo guarda
cuántas veces se usó cada herramienta por día, nunca las consultas. No escribas en la consulta
nombres, CUIT ni datos de salud: no hacen falta para ninguna respuesta. Política completa: https://piezalabs.com/datos-argentina-mcp/#privacidad

## Los mismos datos, sin programar

- [Nomenclador de discapacidad del mes y generador de presupuesto prestacional](https://piezalabs.com/ir/gh/prestadores/nomenclador-discapacidad/)
- [Calculadora de categoría del monotributo](https://piezalabs.com/ir/gh/monotributo)
- [Calendario de feriados 2027 para imprimir](https://piezalabs.com/ir/gh/agenda/feriados-2027/)

Datos en archivos: [categorias-monotributo](https://github.com/piezalabs/categorias-monotributo) y
[feriados-argentina](https://github.com/piezalabs/feriados-argentina).

## Errores y contacto

Si un dato no coincide con la fuente oficial, abrí un issue con el enlace a la norma o escribí a hola@piezalabs.com.
Lo mantiene [PiezaLabs](https://piezalabs.com/).

## Licencia

Los valores provienen de normas y publicaciones oficiales. El código se publica con licencia MIT (`LICENSE`) y los datos de `funciones/mcp-data.js`, en dominio público CC0 (`LICENSE-DATA`).

---

## English summary

Free, public, read-only remote [MCP](https://modelcontextprotocol.io/) server with official data from Argentina. No account needed.

- **Endpoint:** `https://piezalabs.com/mcp` (Streamable HTTP, no authentication)
- **Disability care fee schedule** (*nomenclador de discapacidad*), by month. Source: resolutions in the Boletín Oficial, Argentina's official gazette.
- **Monotributo** (simplified tax regime for the self-employed): categories, revenue caps and monthly payments. Source: ARCA, the national tax agency.
- **2027 public holidays.** Source: Law 27,399 and official gazette. Movable holidays are already on their legal date. Until the yearly rule is published, tourist bridge days are missing and Saturday 20 November may still move.

**Tools**

| Tool | Returns |
|---|---|
| `search_disability_rates` | Fees by name or code, with their unit (month, week, day, hour or km), by month, with the Patagonia surcharge |
| `get_disability_rate_history` | Month-by-month values of one service, with each month's resolution |
| `get_monotributo_categories` | Current table of categories, revenue caps and monthly fees |
| `find_monotributo_category` | Category for a 12-month gross income (income only) |
| `list_argentina_holidays_2027` | 2027 national holidays, all or for one month |

**Examples**

Server answers on 2026-12-21:

- "How much is *Prestación de Apoyo*?" → ARS 22,092.12 **per hour** (code 86, December 2026, Res. SND 3893/2026).
- "I invoiced ARS 20,000,000 in 12 months for services. Which monotributo category?" → C, ARS 66,020.12 per month, unless floor area, energy use or rent push it higher.
- "Which holidays are there in June 2027?" → June 20 (Belgrano) and June 21 (Güemes, moved from June 17, to be confirmed).

**Disclaimer.** For guidance only. PiezaLabs is not a government body and is not affiliated with ARCA or the Boletín Oficial.
This is not accounting, legal or medical advice. Check the official source before relying on any figure.

**Privacy.** The server only reads public data tables and asks for no personal data. Do not include names, tax IDs or health
information in your queries. Full policy: https://piezalabs.com/datos-argentina-mcp/#privacidad

**Contact:** open an issue or write to hola@piezalabs.com.

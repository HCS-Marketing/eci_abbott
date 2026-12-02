import { prisma } from "@/lib/prisma"
import { loadMxProviderDirRows } from "@/lib/mx-provider-data"

// ── Abbott 1P vs 3P (solo México: Mercado Libre y Amazon) ────
// El cliente quiere ver por separado el SOS de Abbott 1P y 3P.
// En Mercado Libre México:
//   · seller está en ABBOTT_1P_SELLERS (sin distinguir mayúsculas ni acentos) → "ABBOTT" (1P)
//   · cualquier otro seller, o seller vacío → "ABBOTT 3P"
// En Amazon México (solo tabla SOS) el seller sale de los Excel de base_prov/amz,
// cruzando eci.sos.fecha (día) + eci.sos.id contra fecha + EAN del Excel:
//   · el día no tiene Excel → "ABBOTT"
//   · el producto está ese día con seller "Abbott" → "ABBOTT"
//   · seller distinto de Abbott, vacío o "-", o el producto no está en el Excel
//     de ese día → "ABBOTT 3P"
// En los demás retails y fuera de México Abbott es siempre "ABBOTT".

export const ABBOTT_1P_LABEL = "ABBOTT"
export const ABBOTT_3P_LABEL = "ABBOTT 3P"

export const ABBOTT_1P_SELLERS = [
  "Tienda oficial Similac Total Comfort",
  "Tienda oficial Similac Isomil",
  "Tienda oficial Similac Arroz-advance",
  "Tienda oficial Similac",
  "Tienda oficial Similac Total Comfort 2",
  "Tienda oficial Similac Ar",
  "Tienda oficial Similac Sensitive",
  "Tienda oficial Neosure",
  "Tienda oficial Nepro",
  "Tienda oficial Glucerna",
  "Tienda oficial Ensure",
  "Tienda oficial Alitraq",
  "Tienda oficial Pediasure",
  "Tienda oficial Prosure",
  "Tienda oficial Abbott",
  "Tienda oficial Pediasure 10+",
  "Tienda oficial Pulmocare",
  "Tienda oficial Similac Isomil 1",
  "Tienda oficial Ensure Advance",
]

// Comparación sin mayúsculas ni acentos, igual del lado JS (lista) y SQL (columna seller).
const ACCENTED = "áàäâãéèëêíìïîóòöôõúùüûñ"
const PLAIN    = "aaaaaeeeeiiiiooooouuuun"

function normalizeSeller(value: string): string {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

function normalizedSellerSql(columnSql: string): string {
  return `COALESCE(TRANSLATE(LOWER(TRIM(${columnSql}::text)), '${ACCENTED}', '${PLAIN}'), '')`
}

const SELLERS_1P_SQL = ABBOTT_1P_SELLERS
  .map(s => `'${normalizeSeller(s).replace(/'/g, "''")}'`)
  .join(", ")

const MX_PAIS_SQL = `'MX', 'MEX', 'MEXICO', 'MÉXICO'`

// La separación 1P/3P solo aplica a Mercado Libre; en el resto de los retails Abbott es siempre 1P.
const ML_RETAIL_SQL = `'MERCADO LIBRE', 'MERCADOLIBRE', 'ML'`

function prefix(alias?: string): string {
  return alias ? `${alias}.` : ""
}

/** Abbott unificado, sin distinguir 1P/3P (comportamiento anterior). */
export function fabricanteUnifiedSql(alias?: string): string {
  const p = prefix(alias)
  return `CASE WHEN UPPER(${p}fabricante) LIKE '%ABBOT%' THEN '${ABBOTT_1P_LABEL}' ELSE COALESCE(${p}fabricante, 'MARCA LOCAL') END`
}

// ── Amazon: seller desde los Excel de base_prov/amz ──────────
export interface AmazonSellerLookup {
  /** Días (YYYY-MM-DD) que tienen Excel. */
  dates: string[]
  /** Claves "YYYY-MM-DD|ID" de productos cuyo seller ese día es Abbott (1P). */
  abbottKeys: string[]
  /** Seller del Excel por clave "YYYY-MM-DD|ID" (solo cuando viene informado). */
  sellerByKey: Map<string, string>
}

const AMAZON_LOOKUP_TTL_MS = 10 * 60 * 1000
let amazonLookupCache: { at: number; value: AmazonSellerLookup } | null = null

/** Lee base_prov/amz y arma el índice de días con Excel y productos 1P (cacheado 10 min). */
export function loadAmazonSellerLookup(): AmazonSellerLookup {
  if (amazonLookupCache && Date.now() - amazonLookupCache.at < AMAZON_LOOKUP_TTL_MS) return amazonLookupCache.value
  const dates = new Set<string>()
  const abbottKeys = new Set<string>()
  const sellerByKey = new Map<string, string>()
  for (const r of loadMxProviderDirRows("amz", "AMAZON")) {
    const id = String(r.ean || "").trim().toUpperCase()
    // Solo valores seguros para incrustar en SQL (fecha ISO e id alfanumérico).
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.fecha) || !/^[A-Z0-9]+$/.test(id)) continue
    dates.add(r.fecha)
    const key = `${r.fecha}|${id}`
    const seller = String(r.seller || "").trim()
    const isAbbott = normalizeSeller(seller) === "abbott"
    if (isAbbott) abbottKeys.add(key)
    // "-" y "SIN INFORMACION" son seller sin informar en el Excel.
    const informed = seller !== "" && seller !== "-" && seller.toUpperCase() !== "SIN INFORMACION"
    if (informed && (isAbbott || !sellerByKey.has(key))) sellerByKey.set(key, seller)
  }
  const value = { dates: Array.from(dates).sort(), abbottKeys: Array.from(abbottKeys).sort(), sellerByKey }
  amazonLookupCache = { at: Date.now(), value }
  return value
}

/** Seller de Amazon según el Excel de ese día para un id de eci.sos; null si no hay dato. */
export function amazonSellerFor(date: string, id: unknown): string | null {
  const key = `${String(date).slice(0, 10)}|${String(id ?? "").trim().toUpperCase()}`
  return loadAmazonSellerLookup().sellerByKey.get(key) ?? null
}

/** Ids de Amazon cuyo seller en el Excel de ese día es alguno de los pedidos. */
export function amazonIdsForSellers(date: string, sellers: string[]): string[] {
  const wanted = new Set(sellers.map(s => s.trim()))
  const day = String(date).slice(0, 10)
  const ids: string[] = []
  loadAmazonSellerLookup().sellerByKey.forEach((seller, key) => {
    if (key.startsWith(`${day}|`) && wanted.has(seller)) ids.push(key.slice(11))
  })
  return ids
}

/** Recorta el índice al rango de fechas pedido para no inflar el SQL. */
function sliceAmazonLookup(lookup: AmazonSellerLookup, from?: string, to?: string): AmazonSellerLookup {
  const inRange = (d: string) => (!from || d >= from) && (!to || d <= to)
  return {
    dates: lookup.dates.filter(inRange),
    abbottKeys: lookup.abbottKeys.filter(k => inRange(k.slice(0, 10))),
    sellerByKey: lookup.sellerByKey,
  }
}

function amazon3pConditionSql(p: string, lookup: AmazonSellerLookup): string {
  if (lookup.dates.length === 0) return ""
  return `
        WHEN UPPER(TRIM(${p}pais)) IN (${MX_PAIS_SQL})
          AND UPPER(TRIM(${p}retail)) = 'AMAZON'
          AND ${p}fecha::date = ANY('{${lookup.dates.join(",")}}'::date[])
          AND (${p}fecha::date::text || '|' || COALESCE(UPPER(TRIM(${p}id::text)), '')) <> ALL('{${lookup.abbottKeys.join(",")}}'::text[])
        THEN '${ABBOTT_3P_LABEL}'`
}

/**
 * Fabricante con Abbott México separado en "ABBOTT" (1P) y "ABBOTT 3P".
 * Requiere que la tabla tenga las columnas fabricante, pais, retail y seller
 * (y fecha + id si se pasa el índice de Amazon).
 */
export function fabricanteAbbottSplitSql(alias?: string, amazon?: AmazonSellerLookup): string {
  const p = prefix(alias)
  return `CASE
    WHEN UPPER(${p}fabricante) LIKE '%ABBOT%' THEN
      CASE
        WHEN UPPER(TRIM(${p}pais)) IN (${MX_PAIS_SQL})
          AND UPPER(TRIM(${p}retail)) IN (${ML_RETAIL_SQL})
          AND ${normalizedSellerSql(`${p}seller`)} NOT IN (${SELLERS_1P_SQL})
        THEN '${ABBOTT_3P_LABEL}'${amazon ? amazon3pConditionSql(p, amazon) : ""}
        ELSE '${ABBOTT_1P_LABEL}'
      END
    ELSE COALESCE(${p}fabricante, 'MARCA LOCAL')
  END`
}

/**
 * Lleva "ABBOTT 3P" de vuelta a "ABBOTT" para cruzar contra tablas que solo
 * conocen el fabricante real (ej. eci.marca_fabricante → segmento/mercado).
 */
export function fabricanteBaseSql(columnSql: string): string {
  return `CASE WHEN ${columnSql} = '${ABBOTT_3P_LABEL}' THEN '${ABBOTT_1P_LABEL}' ELSE ${columnSql} END`
}

const sellerColumnCache = new Map<string, Promise<boolean>>()

/** ¿La tabla eci.<table> tiene columna seller? (cacheado por proceso) */
export function tableHasSellerColumn(table: "sos" | "search"): Promise<boolean> {
  let cached = sellerColumnCache.get(table)
  if (!cached) {
    cached = prisma
      .$queryRawUnsafe<{ ok: number }[]>(
        `SELECT 1 AS ok FROM information_schema.columns
         WHERE table_schema = 'eci' AND table_name = $1 AND column_name = 'seller' LIMIT 1`,
        table
      )
      .then(rows => rows.length > 0)
    cached.catch(() => sellerColumnCache.delete(table))
    sellerColumnCache.set(table, cached)
  }
  return cached
}

/**
 * Expresión de fabricante para los módulos SOS / Share of Search: separa
 * Abbott 1P/3P si la tabla tiene seller; si no, cae al Abbott unificado.
 */
export async function sosFabricanteSql(
  table: "sos" | "search",
  alias?: string,
  /** Rango de fechas (YYYY-MM-DD) de la consulta; activa la regla de Amazon (solo tabla sos). */
  amazonRange?: { from?: string; to?: string }
): Promise<string> {
  const hasSeller = await tableHasSellerColumn(table)
  if (!hasSeller) {
    console.warn(`[abbott-seller-split] eci.${table} no tiene columna seller: Abbott queda sin separar 1P/3P`)
    return fabricanteUnifiedSql(alias)
  }
  let amazon: AmazonSellerLookup | undefined
  if (table === "sos" && amazonRange) {
    try {
      amazon = sliceAmazonLookup(loadAmazonSellerLookup(), amazonRange.from, amazonRange.to)
    } catch (e) {
      console.warn("[abbott-seller-split] no se pudo leer base_prov/amz: Amazon queda sin separar 1P/3P", e)
    }
  }
  return fabricanteAbbottSplitSql(alias, amazon)
}

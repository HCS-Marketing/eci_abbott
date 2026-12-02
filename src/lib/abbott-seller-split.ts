import { prisma } from "@/lib/prisma"

// ── Abbott 1P vs 3P (solo México, solo Mercado Libre) ────────
// El cliente quiere ver por separado el SOS de Abbott 1P y 3P.
// En Mercado Libre México:
//   · seller está en ABBOTT_1P_SELLERS (sin distinguir mayúsculas ni acentos) → "ABBOTT" (1P)
//   · cualquier otro seller, o seller vacío → "ABBOTT 3P"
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

/**
 * Fabricante con Abbott México separado en "ABBOTT" (1P) y "ABBOTT 3P".
 * Requiere que la tabla tenga las columnas fabricante, pais, retail y seller.
 */
export function fabricanteAbbottSplitSql(alias?: string): string {
  const p = prefix(alias)
  return `CASE
    WHEN UPPER(${p}fabricante) LIKE '%ABBOT%' THEN
      CASE
        WHEN UPPER(TRIM(${p}pais)) IN (${MX_PAIS_SQL})
          AND UPPER(TRIM(${p}retail)) IN (${ML_RETAIL_SQL})
          AND ${normalizedSellerSql(`${p}seller`)} NOT IN (${SELLERS_1P_SQL})
        THEN '${ABBOTT_3P_LABEL}'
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
export async function sosFabricanteSql(table: "sos" | "search", alias?: string): Promise<string> {
  const hasSeller = await tableHasSellerColumn(table)
  if (!hasSeller) {
    console.warn(`[abbott-seller-split] eci.${table} no tiene columna seller: Abbott queda sin separar 1P/3P`)
    return fabricanteUnifiedSql(alias)
  }
  return fabricanteAbbottSplitSql(alias)
}

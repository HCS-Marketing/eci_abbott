import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { classifySearch } from "@/lib/search-classification"
import { fabricanteBaseSql, sosFabricanteSql } from "@/lib/abbott-seller-split"

export const dynamic = 'force-dynamic'

// ── Palette & Colors ─────────────────────────────────────
const PALETTE = ["#003DA5","#00A3E0","#ef4444","#f59e0b","#06b6d4","#84cc16","#ec4899","#14b8a6","#f97316","#8b5cf6"]
const RETAIL_COLORS: Record<string, string> = {
  AMAZON: "#FF9900", FDA: "#00A650", FSP: "#E31837", WALMART: "#0071CE",
  SAMS: "#0060A9", ML: "#FFE600", BENAVIDES: "#E30613", HEB: "#EE2E24",
  INKAFARMA: "#00A651", MIFARMA: "#E4002B", TOTTUS: "#008C45",
  "CRUZ VERDE": "#00963F", FARMATODO: "#0072BC", RAPPI: "#FF441F",
  "DROGUERIA VIRTUAL": "#4A90D9", "REBAJA VIRTUAL": "#FF6B00",
}
function retailColor(name: string, fallbackIdx: number): string {
  return RETAIL_COLORS[name?.toUpperCase()] || PALETTE[fallbackIdx % PALETTE.length]
}

// Fuentes diarias de Share of Search. fabSql etiqueta el fabricante: Abbott México
// en Mercado Libre se separa en "ABBOTT" (1P, tiendas oficiales) y "ABBOTT 3P" según el seller.

const searchDailyFabSource = (fabSql: string) => `(
  SELECT
    fecha::date AS fecha,
    pais,
    retail,
    search,
    ${fabSql} AS fabricante,
    COUNT(*) FILTER (WHERE pagina = 1) AS count_p1,
    COUNT(*) AS count_total
  FROM eci.search
  WHERE search IS NOT NULL AND TRIM(search) <> ''
    AND fabricante IS NOT NULL
  GROUP BY fecha::date, pais, retail, search, ${fabSql}
)`

const searchDailyMarcaSource = (fabSql: string) => `(
  SELECT
    fecha::date AS fecha,
    pais,
    retail,
    search,
    marca,
    ${fabSql} AS fabricante,
    COUNT(*) FILTER (WHERE pagina = 1) AS count_p1,
    COUNT(*) AS count_total
  FROM eci.search
  WHERE search IS NOT NULL AND TRIM(search) <> ''
    AND fabricante IS NOT NULL
    AND marca IS NOT NULL
  GROUP BY fecha::date, pais, retail, search, marca, ${fabSql}
)`

function fabricanteNotMarcaLocalSql(columnSql = "fabricante"): string {
  return ` AND COALESCE(UPPER(TRIM(${columnSql})), '') <> 'MARCA LOCAL'`
}

// Retail name normalization — maps search table names to canonical SOS names
const RETAIL_NORMALIZE: Record<string, string> = {
  "FARMACIAS BENAVIDES": "BENAVIDES",
  "TU DROGUERIA VIRTUAL": "DROGUERIA VIRTUAL",
}
// Canonical name → all DB aliases to include when filtering
const RETAIL_ALIASES: Record<string, string[]> = {
  "BENAVIDES": ["BENAVIDES", "FARMACIAS BENAVIDES"],
  "DROGUERIA VIRTUAL": ["DROGUERIA VIRTUAL", "TU DROGUERIA VIRTUAL"],
}

function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(
      values
        .map(v => String(v ?? "").trim())
        .filter(v => v.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b, "es"))
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const action  = searchParams.get("action") || "sellers"
  const channel = searchParams.get("channel") || ""
  const search  = searchParams.get("search") || ""   // search term filter (replaces category)
  const seller  = searchParams.get("seller") || ""
  const sellersParam = searchParams.get("sellers")?.split(",").filter(Boolean) || []
  const country = searchParams.get("country") || ""
  const segmento = searchParams.get("segmento") || ""
  const mercado  = searchParams.get("mercado") || ""
  const searchType = searchParams.get("searchType") || ""   // BRANDED or GENERIC (MX only)
  const searchBrand = searchParams.get("searchBrand") || ""  // specific brand filter (MX only)
  const pageMode = (searchParams.get("page") || "p1") === "p1" ? "p1" : "total"
  // When page=p1, skip rows with no page-1 appearances (perf optimization).
  
  // Validate search term matches searchType/searchBrand filters (MX only)
  let validSearch = true
  if (country === "MX" && search && (searchType || searchBrand)) {
    const classification = classifySearch(search)
    if (searchType && classification.type !== searchType) validSearch = false
    if (searchBrand && classification.brand !== searchBrand) validSearch = false
  }
  
  // Pre-calculate valid search terms if MX + type/brand filters are applied (but NO specific search selected)
  // When user selects BRANDED/GENERIC/Brand but not a specific search term, show data from ALL matching terms
  let validSearchTerms: string[] | null = null
  if (country === "MX" && (searchType || searchBrand) && !search) {
    // Only pre-filter if NO specific search term is selected
    const { SEARCH_CLASSIFICATIONS } = await import("@/lib/search-classification")
    validSearchTerms = SEARCH_CLASSIFICATIONS
      .filter(c => {
        if (searchType && c.type !== searchType) return false
        if (searchBrand && c.brand !== searchBrand) return false
        return true
      })
      .map(c => c.search)
  }
  
  const sosPageFilter = pageMode === "p1" ? " AND count_p1 > 0" : ""

  try {
    // Abbott Mercado Libre México: "ABBOTT" (1P) = tiendas oficiales, "ABBOTT 3P" = el resto o seller vacío.
    const FABRICANTE_UNIFIED = await sosFabricanteSql("search")
    const SEARCH_DAILY_FAB_SOURCE = searchDailyFabSource(FABRICANTE_UNIFIED)
    const SEARCH_DAILY_MARCA_SOURCE = searchDailyMarcaSource(FABRICANTE_UNIFIED)

    // ── helper: date params (parsed early for all actions) ──
    const startDate = searchParams.get("startDate") || ""
    const endDate   = searchParams.get("endDate") || ""

    // ── date range — dynamic from base table eci.search ──
    if (action === "dates") {
      const p: unknown[] = []
      let w = `search IS NOT NULL AND TRIM(search) <> ''`
      w += fabricanteNotMarcaLocalSql()
      if (channel) {
        const vals = RETAIL_ALIASES[channel] || [channel]
        if (vals.length === 1) {
          p.push(vals[0])
          w += ` AND retail = $${p.length}`
        } else {
          const phs = vals.map(v => { p.push(v); return `$${p.length}` }).join(", ")
          w += ` AND retail IN (${phs})`
        }
      }
      if (country) {
        p.push(country)
        w += ` AND pais = $${p.length}`
      }

      const [r] = await prisma.$queryRawUnsafe<{ min_d: Date | null; max_d: Date | null }[]>(
        `SELECT MIN(fecha) AS min_d, MAX(fecha) AS max_d FROM eci.search WHERE ${w}`,
        ...p
      )
      if (!r?.max_d) return NextResponse.json({ min: "", max: "" })
      return NextResponse.json({
        min: r.min_d?.toISOString().slice(0, 10) || "",
        max: r.max_d?.toISOString().slice(0, 10) || "",
      })
    }

    const startD = startDate ? new Date(startDate + "T00:00:00Z") : new Date("2000-01-01T00:00:00Z")
    const endD   = endDate   ? new Date(endDate + "T23:59:59Z") : new Date("2099-12-31T23:59:59Z")

    function buildWhere(params: unknown[]) {
      params.push(startD, endD)
      let w = `fecha >= $${params.length - 1} AND fecha <= $${params.length}`
      w += fabricanteNotMarcaLocalSql()
      if (channel) {
        const vals = RETAIL_ALIASES[channel] || [channel]
        if (vals.length === 1) {
          params.push(vals[0]); w += ` AND retail = $${params.length}`
        } else {
          const phs = vals.map(v => { params.push(v); return `$${params.length}` }).join(", ")
          w += ` AND retail IN (${phs})`
        }
      }
      // If specific search term selected, filter by it
      if (search)  { params.push(search);  w += ` AND search = $${params.length}` }
      // If NO specific search but have type/brand filters, filter by all matching terms
      else if (validSearchTerms && validSearchTerms.length > 0) {
        const phs = validSearchTerms.map(t => { params.push(t); return `$${params.length}` }).join(", ")
        w += ` AND search IN (${phs})`
      }
      if (country) { params.push(country); w += ` AND pais = $${params.length}` }
      return w
    }

    function marcaFilter(params: unknown[]): string {
      if (!segmento && !mercado) return ""
      // eci.search.marca contains product codes, not brand names — filter via fabricante instead
      let sub = ` AND ${fabricanteBaseSql("fabricante")} IN (SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
      if (segmento) { params.push(segmento); sub += ` AND mf2.segmento = $${params.length}` }
      if (mercado)  { params.push(mercado);  sub += ` AND mf2.mercado = $${params.length}` }
      sub += ")"
      return sub
    }

    // ── search terms list (replaces "categories") — dynamic from base table ──
    if (action === "searches") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT search AS n FROM eci.search WHERE search IS NOT NULL AND TRIM(search) <> ''`
      sql += fabricanteNotMarcaLocalSql()
      if (startDate || endDate) { p.push(startD, endD); sql += ` AND fecha >= $${p.length - 1} AND fecha <= $${p.length}` }
      if (channel) {
        const vals = RETAIL_ALIASES[channel] || [channel]
        if (vals.length === 1) {
          p.push(vals[0]); sql += ` AND retail = $${p.length}`
        } else {
          const phs = vals.map(v => { p.push(v); return `$${p.length}` }).join(", ")
          sql += ` AND retail IN (${phs})`
        }
      }
      if (country) { p.push(country); sql += ` AND pais = $${p.length}` }
      sql += " ORDER BY 1"
      let rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      
      // Filter by searchType/searchBrand (MX only)
      if (country === "MX" && (searchType || searchBrand)) {
        rows = rows.filter(r => {
          const classification = classifySearch(r.n)
          if (searchType && classification.type !== searchType) return false
          if (searchBrand && classification.brand !== searchBrand) return false
          return true
        })
      }
      
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── channels list — dynamic from base table ──
    if (action === "channels") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT retail AS n FROM eci.search WHERE retail IS NOT NULL AND TRIM(retail) <> ''`
      sql += fabricanteNotMarcaLocalSql()
      if (startDate || endDate) { p.push(startD, endD); sql += ` AND fecha >= $${p.length - 1} AND fecha <= $${p.length}` }
      if (search)  { p.push(search);  sql += ` AND search = $${p.length}` }
      if (country) { p.push(country); sql += ` AND pais = $${p.length}` }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      // Normalize names to SOS canonical, deduplicate
      const normalize = (items: { n: string }[]) => {
        const seen = new Set<string>()
        return items
          .map(r => RETAIL_NORMALIZE[r.n] ?? r.n)
          .filter(n => !seen.has(n) && seen.add(n))
          .sort()
      }
      let normalized = normalize(rows)

      // Fallback: if date-scoped result is empty, return channels for country/search without date constraint.
      if (normalized.length === 0 && (startDate || endDate)) {
        const p2: unknown[] = []
        let sql2 = `SELECT DISTINCT retail AS n FROM eci.search WHERE retail IS NOT NULL AND TRIM(retail) <> ''`
        sql2 += fabricanteNotMarcaLocalSql()
        if (search)  { p2.push(search);  sql2 += ` AND search = $${p2.length}` }
        if (country) { p2.push(country); sql2 += ` AND pais = $${p2.length}` }
        sql2 += " ORDER BY 1"
        const rows2 = await prisma.$queryRawUnsafe<{ n: string }[]>(sql2, ...p2)
        normalized = normalize(rows2)
      }

      return NextResponse.json(normalized)
    }

    // ── countries list — dynamic from base table ──
    if (action === "countries") {
      const rows = await prisma.$queryRaw<{ n: string }[]>`
        SELECT DISTINCT pais AS n
        FROM eci.search
        WHERE pais IS NOT NULL AND TRIM(pais) <> ''
          AND COALESCE(UPPER(TRIM(fabricante)), '') <> 'MARCA LOCAL'
        ORDER BY 1
      `
      const dbCountries = rows.map(r => r.n)
      return NextResponse.json(uniqueNonEmpty(["MX", "CO", "PE", ...dbCountries]))
    }

    // ── segmentos ──
    if (action === "segmentos") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT segmento AS n FROM eci.marca_fabricante WHERE segmento IS NOT NULL AND TRIM(segmento) <> '' AND fabricante != 'MARCA LOCAL'`
      if (mercado) { p.push(mercado); sql += ` AND mercado = $${p.length}` }
      // Si hay channel/country, usar EXISTS en lugar de IN con subquery
      if (channel || country) {
        let subquery = `EXISTS (SELECT 1 FROM ${SEARCH_DAILY_FAB_SOURCE} mf WHERE ${fabricanteBaseSql("mf.fabricante")} = eci.marca_fabricante.fabricante`
        if (channel) {
          const vals = RETAIL_ALIASES[channel] || [channel]
          if (vals.length === 1) { p.push(vals[0]); subquery += ` AND mf.retail = $${p.length}` }
          else { const phs = vals.map(v => { p.push(v); return `$${p.length}` }).join(", "); subquery += ` AND mf.retail IN (${phs})` }
        }
        if (country) { p.push(country); subquery += ` AND mf.pais = $${p.length}` }
        sql += ` AND ${subquery})`
      }
      sql += " ORDER BY 1 LIMIT 100"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── mercados ──
    if (action === "mercados") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT mercado AS n FROM eci.marca_fabricante WHERE mercado IS NOT NULL AND TRIM(mercado) <> '' AND fabricante != 'MARCA LOCAL'`
      if (segmento) { p.push(segmento); sql += ` AND segmento = $${p.length}` }
      // Si hay channel/country, usar EXISTS en lugar de IN con subquery
      if (channel || country) {
        let subquery = `EXISTS (SELECT 1 FROM ${SEARCH_DAILY_FAB_SOURCE} mf WHERE ${fabricanteBaseSql("mf.fabricante")} = eci.marca_fabricante.fabricante`
        if (channel) {
          const vals = RETAIL_ALIASES[channel] || [channel]
          if (vals.length === 1) { p.push(vals[0]); subquery += ` AND mf.retail = $${p.length}` }
          else { const phs = vals.map(v => { p.push(v); return `$${p.length}` }).join(", "); subquery += ` AND mf.retail IN (${phs})` }
        }
        if (country) { p.push(country); subquery += ` AND mf.pais = $${p.length}` }
        sql += ` AND ${subquery})`
      }
      sql += " ORDER BY 1 LIMIT 100"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── sellers list — uses MV ──
    if (action === "sellers_list") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const sql = `SELECT DISTINCT fabricante AS n FROM ${SEARCH_DAILY_FAB_SOURCE} d WHERE ${w} ORDER BY 1`
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── sellers (fabricante) SOS overview — uses MV ──
    if (action === "sellers") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilter(p)
      const sql = `
        WITH agg AS (
          SELECT fabricante AS fab,
            SUM(count_p1) AS products_p1,
            SUM(count_total) AS products_total
          FROM ${SEARCH_DAILY_FAB_SOURCE} d
          WHERE ${w}${mf}${sosPageFilter}
          GROUP BY fabricante
        ),
        totals AS (
          SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
        )
        SELECT a.fab AS seller,
          a.products_p1::int, a.products_total::int,
          ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
          ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total
        FROM agg a, totals t
        ORDER BY sos_p1 DESC
        LIMIT 50
      `
      const rows = await prisma.$queryRawUnsafe<{
        seller: string; products_p1: number; products_total: number
        sos_p1: number; sos_total: number
      }[]>(sql, ...p)
      return NextResponse.json(rows.map((r, i) => ({
        seller:           r.seller,
        sos_p1:           Number(r.sos_p1),
        sos_total:        Number(r.sos_total),
        products_p1:      Number(r.products_p1),
        products_total:   Number(r.products_total),
        color:            retailColor(r.seller, i),
        rank:             i + 1,
      })))
    }

    // ── brand breakdown — uses MV marca ──
    if (action === "brands") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilter(p)
      const sql = `
        WITH agg AS (
          SELECT marca,
            fabricante AS seller,
            SUM(count_p1) AS products_p1,
            SUM(count_total) AS products_total
          FROM ${SEARCH_DAILY_MARCA_SOURCE} d
          WHERE ${w}${mf}${sosPageFilter}
            AND marca IS NOT NULL AND TRIM(marca) <> ''
            AND NOT (LOWER(TRIM(marca)) = 'nan' AND fabricante <> 'NESTLE')
          GROUP BY marca, fabricante
        ),
        totals AS (
          SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
        )
        SELECT a.marca AS brand,
          a.seller,
          a.products_p1::int, a.products_total::int,
          ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
          ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total
        FROM agg a, totals t
        ORDER BY sos_p1 DESC LIMIT 50
      `
      const rows = await prisma.$queryRawUnsafe<{
        brand: string; seller: string; products_p1: number; products_total: number
        sos_p1: number; sos_total: number
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        brand:            r.brand,
        seller:           r.seller,
        sos_p1:           Number(r.sos_p1),
        sos_total:        Number(r.sos_total),
        products_p1:      Number(r.products_p1),
        is_own:           Boolean(seller && r.seller === seller),
      })))
    }

    // ── título breakdown ──
    if (action === "titulos") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilter(p)
      const sql = `
        WITH base AS (
          SELECT * FROM eci.search WHERE ${w}${mf} AND pagina <= 3
        ),
        agg AS (
          SELECT COALESCE(NULLIF(ean, ''), NULLIF(skuid, ''), titulo) AS titulo_id,
            MAX(ean) AS ean,
            MAX(titulo) AS titulo,
            MAX(marca) AS brand,
            ${FABRICANTE_UNIFIED} AS fab,
            COUNT(*) FILTER (WHERE pagina = 1) AS products_p1,
            COUNT(*) AS products_total,
            MIN(ranking) AS best_ranking
          FROM base GROUP BY COALESCE(NULLIF(ean, ''), NULLIF(skuid, ''), titulo), ${FABRICANTE_UNIFIED}
        ),
        totals AS (
          SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
        )
        SELECT a.titulo_id, a.titulo, a.brand, a.fab AS seller,
          a.products_p1::int, a.products_total::int,
          a.best_ranking::int,
          ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
          ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total,
          COALESCE(a.ean, pm.ean) AS ean_out,
          pm.local_sku, pm.asin, pm.meli_id, pm.sap_sku
        FROM agg a
        CROSS JOIN totals t
        LEFT JOIN eci.products_master pm ON pm.ean = COALESCE(a.ean, a.titulo_id)
        ORDER BY sos_p1 DESC LIMIT 10000
      `
      const rows = await prisma.$queryRawUnsafe<{
        titulo_id: string; titulo: string; brand: string | null; seller: string; products_p1: number; products_total: number
        best_ranking: number; sos_p1: number; sos_total: number
        ean_out: string | null; local_sku: string | null; asin: string | null
        meli_id: string | null; sap_sku: string | null
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        titulo_id:        r.titulo_id,
        titulo:           r.titulo,
        brand:            r.brand,
        seller:           r.seller,
        sos_p1:           Number(r.sos_p1),
        sos_total:        Number(r.sos_total),
        ranking_pos:      r.best_ranking != null ? Number(r.best_ranking) : null,
        products_p1:      Number(r.products_p1),
        ean:              r.ean_out,
        sku:              r.local_sku || r.sap_sku,
        meli_id:          r.meli_id,
        asin:             r.asin,
        is_own:           Boolean(seller && r.seller === seller),
      })))
    }

    // ── trend (daily SOS by fabricante) — uses MV ──
    if (action === "trend") {
      const sellerList = sellersParam.length ? sellersParam : []
      if (sellerList.length === 0) return NextResponse.json([])
      const page = searchParams.get("page") || "p1"
      const p: unknown[] = [startD, endD]
      let w = `fecha >= $1 AND fecha <= $2`
      w += fabricanteNotMarcaLocalSql()
      if (channel) {
        const vals = RETAIL_ALIASES[channel] || [channel]
        if (vals.length === 1) { p.push(vals[0]); w += ` AND retail = $${p.length}` }
        else { const phs = vals.map(v => { p.push(v); return `$${p.length}` }).join(", "); w += ` AND retail IN (${phs})` }
      }
      if (search)  { p.push(search);  w += ` AND search = $${p.length}` }
      if (country) { p.push(country); w += ` AND pais = $${p.length}` }
      const sellerPlaceholders = sellerList.map((_, i) => `$${p.length + i + 1}`).join(", ")
      sellerList.forEach(s => p.push(s))
      const mf = marcaFilter(p)
      const sql = `
        WITH daily_total AS (
          SELECT fecha AS day, SUM(count_p1) AS total_p1, SUM(count_total) AS total_all
          FROM ${SEARCH_DAILY_FAB_SOURCE} d WHERE ${w}${mf}${sosPageFilter}
          GROUP BY fecha
        ),
        seller_daily AS (
          SELECT fecha AS day, fabricante AS fab, SUM(count_p1) AS products_p1, SUM(count_total) AS products_total
          FROM ${SEARCH_DAILY_FAB_SOURCE} d WHERE ${w}${mf} AND fabricante IN (${sellerPlaceholders})${sosPageFilter}
          GROUP BY fecha, fabricante
        )
        SELECT sd.day::text, sd.fab AS seller,
          ROUND(sd.products_p1 * 100.0 / NULLIF(dt.total_p1, 0), 2) AS sos_p1,
          ROUND(sd.products_total * 100.0 / NULLIF(dt.total_all, 0), 2) AS sos_total
        FROM seller_daily sd
        JOIN daily_total dt ON sd.day = dt.day
        ORDER BY sd.day, sd.fab
      `
      const rows = await prisma.$queryRawUnsafe<{ day: string; seller: string; sos_p1: number; sos_total: number }[]>(sql, ...p)
      const dayMap = new Map<string, Record<string, unknown>>()
      rows.forEach(r => {
        if (!dayMap.has(r.day)) dayMap.set(r.day, { week: r.day })
        dayMap.get(r.day)![r.seller] = page === "p1" ? Number(r.sos_p1) : Number(r.sos_total)
      })
      return NextResponse.json(Array.from(dayMap.values()))
    }

    // ── by_channel (SOS per retail for a given seller) — uses MV ──
    if (action === "by_channel") {
      if (!seller) return NextResponse.json([])
      const p: unknown[] = []
      p.push(startD, endD)
      let w = `fecha >= $${p.length - 1} AND fecha <= $${p.length}`
      w += fabricanteNotMarcaLocalSql()
      if (search)  { p.push(search);  w += ` AND search = $${p.length}` }
      if (country) { p.push(country); w += ` AND pais = $${p.length}` }
      const mf = marcaFilter(p)
      p.push(seller)
      const sellerIdx = p.length
      // Normalize retail aliases IN SQL so BENAVIDES+FARMACIAS BENAVIDES are merged before aggregation
      const normCases = Object.entries(RETAIL_NORMALIZE)
        .map(([k, v]) => `WHEN retail = '${k.replace(/'/g, "''")}' THEN '${v.replace(/'/g, "''")}'`)
        .join(' ')
      const normExpr = normCases ? `CASE ${normCases} ELSE retail END` : `retail`
      const sql = `
        WITH norm AS (
          SELECT ${normExpr} AS retail_norm, fabricante, count_p1, count_total
          FROM ${SEARCH_DAILY_FAB_SOURCE} d WHERE ${w}${mf}${sosPageFilter}
        ),
        per_retail AS (
          SELECT retail_norm AS retail,
            SUM(count_p1) AS total_p1,
            SUM(count_total) AS total_all,
            SUM(count_p1) FILTER (WHERE fabricante = $${sellerIdx}) AS seller_p1,
            SUM(count_total) FILTER (WHERE fabricante = $${sellerIdx}) AS seller_all
          FROM norm
          GROUP BY retail_norm
        )
        SELECT retail AS channel,
          ROUND(seller_p1 * 100.0 / NULLIF(total_p1, 0), 2) AS sos_p1,
          ROUND(seller_all * 100.0 / NULLIF(total_all, 0), 2) AS sos_total
        FROM per_retail
        WHERE seller_p1 > 0
        ORDER BY sos_p1 DESC
      `
      const rows = await prisma.$queryRawUnsafe<{ channel: string; sos_p1: number; sos_total: number }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        channel:          r.channel,
        sos_p1:           Number(r.sos_p1),
        sos_total:        Number(r.sos_total),
      })))
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (err: unknown) {
    const errorMsg = String(err)
    const isTimeout = errorMsg.includes("timed out") || errorMsg.includes("timeout") || errorMsg.includes("FATAL")
    const statusCode = isTimeout ? 503 : 500
    console.error(`[api/search] Error (${statusCode}):`, err)
    
    // Vercel timeout error format
    if (isTimeout) {
      return NextResponse.json(
        { error: "Database query timeout - please try again" },
        { status: statusCode, headers: { "Retry-After": "60" } }
      )
    }
    
    return NextResponse.json({ error: "Database error" }, { status: statusCode })
  }
}

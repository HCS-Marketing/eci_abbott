import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { loadMxProviderRows, maxMxProviderDate, minMxProviderDate, toProviderSkuid } from "@/lib/mx-provider-data"
import { ABBOTT_3P_LABEL, amazonIdsForSellers, amazonSellerFor, fabricanteBaseSql, sosFabricanteSql } from "@/lib/abbott-seller-split"

export const dynamic = 'force-dynamic'

// ── COLUMN MAPPING ──────────────────────────────────────────
// Abbott DB (eci.sos) columns:
//   id, pais, fecha, titulo, ean, marca, precio_venta, precio_neto,
//   promocion, descuento, categoria, subcategoria, subcategoria_1,
//   retail, skuid, orden, ranking, pagina, en_stock, url_producto,
//   fabricante, presentacion, fidelizacion, imagen
//
// App concept → DB column:
//   seller       → fabricante (unified)
//   brand        → marca
//   channel      → retail
//   producto     → titulo
//   precio       → precio_neto
// ─────────────────────────────────────────────────────────────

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

// SQL CASE to unify Abbott fabricante variants into "ABBOTT"
const FABRICANTE_UNIFIED = `CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT' ELSE COALESCE(fabricante, 'MARCA LOCAL') END`

// Abbott fabricante identifiers
const ABBOTT_LIKE = `UPPER(fabricante) LIKE '%ABBOT%'`

// Fuentes diarias del módulo SOS. fabSql define cómo se etiqueta el fabricante:
// unificado (ABBOTT) o separado en ABBOTT / ABBOTT 3P según el seller (México).
const sosDailyFabSource = (fabSql: string) => `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    ${fabSql} AS fabricante,
    COUNT(*) FILTER (WHERE pagina = 1) AS count_p1,
    COUNT(*) AS count_total
  FROM eci.sos
  WHERE fabricante IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, ${fabSql}
)`

const sosDailyMarcaSource = (fabSql: string) => `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    ${fabSql} AS fabricante,
    marca,
    COUNT(*) FILTER (WHERE pagina = 1) AS count_p1,
    COUNT(*) AS count_total
  FROM eci.sos
  WHERE fabricante IS NOT NULL AND marca IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, ${fabSql}, marca
)`

const sosDailyTituloSource = (fabSql: string) => `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    ${fabSql} AS fabricante,
    id AS producto_id,
    MAX(titulo) AS titulo,
    MAX(marca) AS marca,
    MAX(ean) AS ean,
    MIN(ranking) AS best_ranking,
    COUNT(*) FILTER (WHERE pagina = 1) AS count_p1,
    COUNT(*) AS count_total
  FROM eci.sos
  WHERE fabricante IS NOT NULL AND titulo IS NOT NULL AND id IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, ${fabSql}, id
)`

const RANKING_DAILY_FAB_SOURCE = `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    ${FABRICANTE_UNIFIED} AS fabricante,
    SUM(CASE WHEN pagina = 1 THEN ranking::numeric ELSE 0 END) AS sum_ranking_p1,
    SUM(ranking::numeric) AS sum_ranking_total
  FROM eci.sos
  WHERE ranking IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, ${FABRICANTE_UNIFIED}
)`

const RANKING_DAILY_MARCA_SOURCE = `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    marca,
    ${FABRICANTE_UNIFIED} AS fabricante,
    SUM(CASE WHEN pagina = 1 THEN ranking::numeric ELSE 0 END) AS sum_ranking_p1,
    SUM(ranking::numeric) AS sum_ranking_total
  FROM eci.sos
  WHERE ranking IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, marca, ${FABRICANTE_UNIFIED}
)`

const RANKING_DAILY_TITULO_SOURCE = `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    id AS titulo_id,
    MAX(titulo) AS titulo,
    ${FABRICANTE_UNIFIED} AS fabricante,
    SUM(CASE WHEN pagina = 1 THEN ranking::numeric ELSE 0 END) AS sum_ranking_p1,
    SUM(ranking::numeric) AS sum_ranking_total
  FROM eci.sos
  WHERE ranking IS NOT NULL AND id IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, id, ${FABRICANTE_UNIFIED}
)`

const SOS_PRODUCT_LATEST_SOURCE = `(
  SELECT
    fecha::date AS fecha,
    retail,
    pais,
    categoria,
    id AS producto_id,
    ${FABRICANTE_UNIFIED} AS fabricante,
    MAX(titulo) AS titulo,
    MAX(marca) AS marca,
    ROUND(AVG(precio_venta::numeric), 0) AS precio_venta,
    ROUND(AVG(precio_neto::numeric), 0) AS precio_neto,
    ROUND(AVG(descuento::numeric), 1) AS descuento,
    MIN(ranking::numeric) AS best_ranking,
    MAX(pagina) AS max_pagina,
    COUNT(*) FILTER (WHERE pagina = 1) AS appearances_p1,
    COUNT(*) AS appearances_total,
    MAX(url_producto) AS url_producto,
    MAX(presentacion) AS presentacion,
    MAX(promocion) AS promocion,
    BOOL_OR(en_stock::boolean) AS en_stock
  FROM eci.sos
  WHERE id IS NOT NULL AND precio_venta IS NOT NULL
  GROUP BY fecha::date, retail, pais, categoria, id, ${FABRICANTE_UNIFIED}
)`

function fabricanteNotMarcaLocalSql(columnSql = "fabricante"): string {
  return ` AND COALESCE(UPPER(TRIM(${columnSql})), '') <> 'MARCA LOCAL'`
}

function categorySourceSql(alias?: string): string {
  const p = alias ? `${alias}.` : ""
  return `COALESCE(NULLIF(TRIM(${p}subcategoria), ''), NULLIF(TRIM(${p}categoria), ''))`
}

function isColombiaCountry(countryCode: string): boolean {
  const normalized = String(countryCode || "").trim().toUpperCase()
  return normalized === "CO" || normalized === "COL" || normalized === "COLOMBIA"
}

function isMexicoCountry(countryCode: string): boolean {
  const normalized = String(countryCode || "").trim().toUpperCase()
  return normalized === "MX" || normalized === "MEX" || normalized === "MEXICO" || normalized === "MÉXICO"
}

function countryAliases(countryCode: string): string[] {
  const normalized = String(countryCode || "").trim().toUpperCase()
  if (!normalized) return []
  if (isColombiaCountry(normalized)) return ["CO", "COL", "COLOMBIA"]
  if (isMexicoCountry(normalized)) return ["MX", "MEX", "MEXICO", "MÉXICO"]
  if (normalized === "PE" || normalized === "PER" || normalized === "PERU" || normalized === "PERÚ") {
    return ["PE", "PER", "PERU", "PERÚ"]
  }
  return [normalized]
}

function countrySqlCondition(params: unknown[], countryCode: string, columnSql = "pais"): string {
  const aliases = countryAliases(countryCode)
  if (aliases.length === 0) return ""
  const start = params.length + 1
  params.push(...aliases)
  const placeholders = aliases.map((_, i) => `$${start + i}`).join(", ")
  return ` AND UPPER(TRIM(${columnSql})) IN (${placeholders})`
}

function categorySourceSqlByCountry(countryCode: string, alias?: string): string {
  const p = alias ? `${alias}.` : ""
  if (isColombiaCountry(countryCode)) return `NULLIF(TRIM(${p}categoria_col), '')`
  if (isMexicoCountry(countryCode)) return `NULLIF(TRIM(${p}categoria), '')`
  return categorySourceSql(alias)
}

function categoryFilterColumnByCountry(countryCode: string, alias?: string): string {
  const p = alias ? `${alias}.` : ""
  if (isColombiaCountry(countryCode)) return `NULLIF(TRIM(${p}categoria_col), '')`
  return `NULLIF(TRIM(${p}categoria), '')`
}

function categoryFilterColumnForSource(
  countryCode: string,
  source: "base" | "mv",
  alias?: string
): string {
  if (source === "mv") {
    const p = alias ? `${alias}.` : ""
    return `NULLIF(TRIM(${p}categoria), '')`
  }
  return categoryFilterColumnByCountry(countryCode, alias)
}
function categorySqlCondition(columnSql: string, params: unknown[], selectedCategory: string): string {
  if (!selectedCategory) return ""
  params.push(selectedCategory)
  return ` AND ${columnSql} = $${params.length}`
}

function subcategoryFilterColumnByCountry(countryCode: string, alias?: string): string {
  const p = alias ? `${alias}.` : ""
  if (isColombiaCountry(countryCode)) return `NULLIF(TRIM(${p}subcategoria_col), '')`
  return `NULLIF(TRIM(${p}subcategoria), '')`
}

function mvCategorySqlCondition(params: unknown[], selectedCategory: string, countryCode: string): string {
  if (!selectedCategory) return ""
  params.push(selectedCategory)
  const idx = params.length

  if (isColombiaCountry(countryCode)) {
    return ` AND (
      NULLIF(TRIM(categoria), '') = $${idx}
      OR EXISTS (
        SELECT 1
        FROM eci.sos s
        WHERE s.fecha = d.fecha
          AND s.retail = d.retail
          AND UPPER(TRIM(s.pais)) = UPPER(TRIM(d.pais))
          AND COALESCE(UPPER(TRIM(s.fabricante)), '') <> 'MARCA LOCAL'
          AND NULLIF(TRIM(s.categoria_col), '') = $${idx}
        LIMIT 1
      )
    )`
  }

  return ` AND NULLIF(TRIM(categoria), '') = $${idx}`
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
  const action   = searchParams.get("action") || "sellers"
  const channel  = searchParams.get("channel") || ""
  const category = searchParams.get("category") || ""
  const subcategory = searchParams.get("subcategory") || ""
  const seller   = searchParams.get("seller") || ""
  const sellersParam = searchParams
    .get("sellers")
    ?.split(",")
    .map(s => s.trim())
    .filter(Boolean) || []
  const country  = searchParams.get("country") || ""
  const source   = searchParams.get("source") || ""
  const segmento = searchParams.get("segmento") || ""
  const mercado  = searchParams.get("mercado") || ""
  const pageMode = (searchParams.get("page") || "p1") === "p1" ? "p1" : "total"
  // When page=p1, skip rows that have no page-1 appearances. Pure perf optimization
  // for SOS daily MVs (count_p1/count_total) — sos_p1 math is unchanged because
  // count_p1=0 rows contribute 0 to both numerator and denominator.
  const sosPageFilter = pageMode === "p1" ? " AND count_p1 > 0" : ""
  // Same idea for ranking MVs (sum_ranking_p1/sum_ranking_total).
  const rankPageFilter = pageMode === "p1" ? " AND sum_ranking_p1 > 0" : ""

  try {
    const useProviderSourceForMx = source === "provider" || action === "provider_health"

    if (useProviderSourceForMx) {
      const rows = loadMxProviderRows(country)
      const normalizeChannel = (value: string): string => {
        const raw = String(value || "").toUpperCase()
        if (!raw) return ""
        if (raw === "ML" || raw.includes("MERCADO")) return "MERCADO LIBRE"
        if (raw.includes("AMAZON")) return "AMAZON"
        return raw
      }

      if (action === "provider_health") {
        return NextResponse.json({
          ok: true,
          rows: rows.length,
          minDate: minMxProviderDate(rows),
          maxDate: maxMxProviderDate(rows),
          channels: Array.from(new Set(rows.map(r => r.retail))).sort((a, b) => a.localeCompare(b, "es")),
        })
      }

      const channelNorm = normalizeChannel(channel)
      const rowsByChannel = channelNorm ? rows.filter(r => r.retail === channelNorm) : rows

      if (action === "dates") {
        const min = minMxProviderDate(rowsByChannel)
        const max = maxMxProviderDate(rowsByChannel)
        return NextResponse.json({ min, max })
      }

      if (action === "channels") {
        const endDateParam = searchParams.get("endDate") || ""
        const filtered = endDateParam ? rows.filter(r => r.fecha <= endDateParam) : rows
        const channels = uniqueNonEmpty(filtered.map(r => r.retail))
        return NextResponse.json(channels)
      }

      if (action === "categories") {
        return NextResponse.json([])
      }

      if (action === "fabricantes_inv") {
        const sellers = uniqueNonEmpty(rowsByChannel.map(r => r.seller))
        return NextResponse.json(sellers)
      }

      const maxDate = maxMxProviderDate(rowsByChannel)
      const dateParam = searchParams.get("date") || searchParams.get("endDate") || maxDate

      if (action === "inventory") {
        const show = searchParams.get("show") || "all"
        const grouped = new Map<string, typeof rowsByChannel>()

        for (const r of rowsByChannel) {
          if (r.fecha > dateParam) continue
          const key = `${r.retail}|||${r.titulo}`
          const list = grouped.get(key) || []
          list.push(r)
          grouped.set(key, list)
        }

        const out = Array.from(grouped.entries()).map(([key, list]) => {
          list.sort((a, b) => (a.fecha === b.fecha ? (a.posicion ?? 9999) - (b.posicion ?? 9999) : b.fecha.localeCompare(a.fecha)))
          const current = list[0]
          const lastAvailable = list.find(x => x.disponible)
          return {
            id: key,
            estado: current?.disponibilidad || "NO DISPONIBLE",
            producto: current?.titulo || "",
            canal: current?.retail || "",
            ultimo_visto: lastAvailable?.fecha || null,
            plataforma: current?.retail || "",
            stock_status: current?.disponible ? "in_stock" : "break",
          }
        })

        const shown = out.filter(r => {
          if (show === "in_stock") return r.stock_status === "in_stock"
          if (show === "break") return r.stock_status === "break"
          return true
        })

        shown.sort((a, b) => {
          if (a.estado !== b.estado) return a.estado.localeCompare(b.estado)
          if (a.canal !== b.canal) return a.canal.localeCompare(b.canal)
          return a.producto.localeCompare(b.producto, "es")
        })

        return NextResponse.json(shown)
      }

      if (action === "buybox_lost") {
        const todays = rowsByChannel.filter(r => r.fecha === dateParam)
        const byKey = new Map<string, typeof todays[number]>()
        for (const r of todays) {
          const key = `${r.retail}|||${r.titulo}`
          const prev = byKey.get(key)
          if (!prev || (r.posicion ?? 9999) < (prev.posicion ?? 9999)) byKey.set(key, r)
        }

        const out = Array.from(byKey.values())
          .sort((a, b) => {
            if (a.retail !== b.retail) return a.retail.localeCompare(b.retail)
            return (a.posicion ?? 9999) - (b.posicion ?? 9999)
          })
          .map((r, idx) => ({
            id: `${r.retail}|||${r.titulo}|||${idx}`,
            producto: r.titulo,
            plataforma: r.retail,
            estado_hoy: r.disponibilidad,
            winner_seller: r.seller || "SIN INFORMACION",
          }))

        return NextResponse.json(out)
      }

      if (action === "catalog_content") {
        const sortBy = (searchParams.get("sortBy") || "score").toLowerCase()
        const sortDir = (searchParams.get("sortDir") || "desc").toLowerCase() === "asc" ? "asc" : "desc"
        const limit = Math.min(5000, Number.parseInt(searchParams.get("limit") || "500", 10))
        const sellerNorm = seller.trim().toUpperCase()

        const base = rowsByChannel.filter(r => r.fecha === dateParam).filter(r => {
          if (!sellerNorm) return true
          const fab = r.seller.trim().toUpperCase().includes("ABBOTT") ? "ABBOTT" : r.seller.trim().toUpperCase()
          return fab === sellerNorm || r.seller.trim().toUpperCase() === sellerNorm
        })

        const dedup = new Map<string, typeof base[number]>()
        for (const r of base) {
          const key = `${r.retail}|||${r.titulo}`
          const prev = dedup.get(key)
          if (!prev || (r.posicion ?? 9999) < (prev.posicion ?? 9999)) dedup.set(key, r)
        }

        const parsed = Array.from(dedup.values()).map((r, idx) => ({
          titulo: r.titulo,
          skuid: toProviderSkuid(r, idx),
          plataforma: r.retail,
          fabricante: r.seller.trim().toUpperCase().includes("ABBOTT") ? "ABBOTT" : r.seller,
          valoracion: r.valoracion,
          ventas: r.ventas,
        }))

        const maxVentas = parsed.reduce((m, r) => Math.max(m, r.ventas), 0)
        const scored = parsed.map(r => {
          const salesNorm = maxVentas > 0 ? r.ventas / maxVentas : 0
          const ratingNorm = r.valoracion > 0 ? r.valoracion / 5 : 0
          const score = ((salesNorm * 0.65) + (ratingNorm * 0.35)) * 100
          return { ...r, score: Math.round(score * 100) / 100 }
        })

        const rankByScore = [...scored]
          .sort((a, b) => (b.score - a.score) || (b.ventas - a.ventas) || (b.valoracion - a.valoracion) || a.titulo.localeCompare(b.titulo))
          .map((r, i) => ({ ...r, rank: i + 1 }))

        const sorted = [...rankByScore].sort((a, b) => {
          let cmp = 0
          if (sortBy === "valoracion") cmp = a.valoracion - b.valoracion
          else if (sortBy === "ventas") cmp = a.ventas - b.ventas
          else if (sortBy === "titulo") cmp = a.titulo.localeCompare(b.titulo)
          else cmp = a.score - b.score
          return sortDir === "asc" ? cmp : -cmp
        })

        return NextResponse.json(sorted.slice(0, limit))
      }
    }

    // ── date range (dynamic from base table eci.sos) ────
    if (action === "dates") {
      const p: unknown[] = []
      let w = "1=1"
      w += fabricanteNotMarcaLocalSql()
      if (channel) { p.push(channel); w += ` AND retail = $${p.length}` }
      w += countrySqlCondition(p, country)

      const [r] = await prisma.$queryRawUnsafe<{ min_d: Date | null; max_d: Date | null }[]>(
        `SELECT MIN(fecha) AS min_d, MAX(fecha) AS max_d FROM eci.sos WHERE ${w}`,
        ...p
      )
      if (!r?.max_d) return NextResponse.json({ min: "", max: "" })
      return NextResponse.json({
        min: r.min_d?.toISOString().split("T")[0] || "",
        max: r.max_d?.toISOString().split("T")[0] || "",
      })
    }

    // ── helper: parse date params ─────────────────────────
    const startDate = searchParams.get("startDate") || ""
    const endDate   = searchParams.get("endDate")   || ""
    const startD = startDate ? new Date(startDate + "T00:00:00Z") : new Date("2000-01-01T00:00:00Z")
    const endD   = endDate   ? new Date(endDate   + "T23:59:59Z") : new Date("2099-12-31T23:59:59Z")

    function buildWhere(
      params: unknown[],
      opts: { channel?: boolean; category?: boolean; country?: boolean } = { channel: true, category: true, country: true }
    ) {
      params.push(startD, endD)
      let w = `fecha >= $${params.length - 1} AND fecha <= $${params.length}`
      w += fabricanteNotMarcaLocalSql()
      if (opts.channel !== false && channel) {
        params.push(channel)
        w += ` AND retail = $${params.length}`
      }
      if (opts.category !== false && category) {
        w += mvCategorySqlCondition(params, category, country)
      }
      if (opts.country !== false) w += countrySqlCondition(params, country)
      return w
    }

    const useColombiaCategoryBase = isColombiaCountry(country)

    // Módulo SOS: en Mercado Libre México Abbott se separa en "ABBOTT" (1P: tiendas oficiales) y
    // "ABBOTT 3P" (cualquier otro seller o seller vacío). Ver lib/abbott-seller-split.
    const SOS_ACTIONS = new Set(["sellers", "brands", "titulos", "trend", "by_channel", "segmentos", "mercados"])
    const splitAbbott = SOS_ACTIONS.has(action)
    // En Amazon México el seller sale de los Excel de base_prov/amz (cruce por día + id).
    const amazonRange = { from: startDate || undefined, to: endDate || undefined }
    const sosFabSql = splitAbbott ? await sosFabricanteSql("sos", undefined, amazonRange) : FABRICANTE_UNIFIED
    const sosFabSqlS = splitAbbott ? await sosFabricanteSql("sos", "s", amazonRange) : FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")
    const SOS_DAILY_FAB_SOURCE = sosDailyFabSource(sosFabSql)
    const SOS_DAILY_MARCA_SOURCE = sosDailyMarcaSource(sosFabSql)
    const SOS_DAILY_TITULO_SOURCE = sosDailyTituloSource(sosFabSql)
    // Lista global de fabricantes (la usan también Ranking, Pricing, Bestsellers): sin separar 1P/3P.
    const SOS_DAILY_FAB_SOURCE_UNIFIED = sosDailyFabSource(FABRICANTE_UNIFIED)

    // ── sellers list (fabricantes unified) — from MV ──────
    if (action === "sellers_list") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const sql = `SELECT DISTINCT fabricante AS n FROM ${SOS_DAILY_FAB_SOURCE_UNIFIED} d WHERE ${w} ORDER BY 1`
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      const sellers = uniqueNonEmpty(rows.map(r => r.n))

      // Fallback: some MVs can lag or keep fabricante collapsed as only MARCA LOCAL.
      // In that case, derive sellers dynamically from base table eci.search.
      if (sellers.length === 0 || (sellers.length === 1 && sellers[0] === "MARCA LOCAL")) {
        const p2: unknown[] = [startD, endD]
        let w2 = `fecha >= $1 AND fecha <= $2`
        w2 += fabricanteNotMarcaLocalSql()
        if (channel) { p2.push(channel); w2 += ` AND retail = $${p2.length}` }
        w2 += countrySqlCondition(p2, country)
        if (category) {
          w2 += categorySqlCondition(categoryFilterColumnByCountry(country), p2, category)
        }
        if (subcategory) { w2 += categorySqlCondition(subcategoryFilterColumnByCountry(country), p2, subcategory) }
        const fb = await prisma.$queryRawUnsafe<{ n: string }[]>(
          `SELECT DISTINCT ${FABRICANTE_UNIFIED} AS n
           FROM eci.search
           WHERE ${w2}
           ORDER BY 1`,
          ...p2
        )
        return NextResponse.json(uniqueNonEmpty(fb.map(r => r.n)))
      }

      return NextResponse.json(sellers)
    }

    // ── fabricantes list for inventory filter — from eci.sos ─
    if (action === "fabricantes_inv") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT ${FABRICANTE_UNIFIED} AS n FROM eci.search WHERE fabricante IS NOT NULL`
      sql += fabricanteNotMarcaLocalSql()
      sql += countrySqlCondition(p, country)
      if (channel)  { p.push(channel);  sql += ` AND retail = $${p.length}` }
      if (category) { sql += categorySqlCondition(categoryFilterColumnByCountry(country), p, category) }
      if (subcategory) { sql += categorySqlCondition(subcategoryFilterColumnByCountry(country), p, subcategory) }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── categories list — from mv_sos_dimensions ──────────
    if (action === "categories") {
      const p: unknown[] = []
      const src = categorySourceSqlByCountry(country)
      let sql = `SELECT DISTINCT ${src} AS n FROM eci.sos WHERE ${src} IS NOT NULL`
      sql += fabricanteNotMarcaLocalSql()
      sql += countrySqlCondition(p, country)
      if (channel) { p.push(channel); sql += ` AND retail = $${p.length}` }
      if (startDate || endDate) {
        p.push(startD, endD)
        sql += ` AND fecha >= $${p.length - 1} AND fecha <= $${p.length}`
      }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      const unique = uniqueNonEmpty(rows.map(r => r.n))
      return NextResponse.json(unique)
    }

    // ── Colombia subcategories, cascaded by category and current filters ──
    if (action === "subcategories") {
      if (!isColombiaCountry(country)) return NextResponse.json([])
      const p: unknown[] = []
      const src = subcategoryFilterColumnByCountry(country)
      let sql = `SELECT DISTINCT ${src} AS n FROM eci.sos WHERE ${src} IS NOT NULL`
      sql += fabricanteNotMarcaLocalSql()
      sql += countrySqlCondition(p, country)
      if (channel) { p.push(channel); sql += ` AND retail = $${p.length}` }
      if (category) { sql += categorySqlCondition(categoryFilterColumnByCountry(country), p, category) }
      if (startDate || endDate) {
        p.push(startD, endD)
        sql += ` AND fecha >= $${p.length - 1} AND fecha <= $${p.length}`
      }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── channels list (retailers) — category-aware via subcategoria/categoria source ─
    if (action === "channels") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT retail AS n FROM eci.sos WHERE retail IS NOT NULL AND TRIM(retail) <> ''`
      sql += fabricanteNotMarcaLocalSql()
      if (category) { sql += categorySqlCondition(categorySourceSqlByCountry(country), p, category) }
      if (subcategory) { sql += categorySqlCondition(subcategoryFilterColumnByCountry(country), p, subcategory) }
      sql += countrySqlCondition(p, country)
      if (startDate || endDate) {
        p.push(startD, endD)
        sql += ` AND fecha >= $${p.length - 1} AND fecha <= $${p.length}`
      }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── countries list — dynamic from base table eci.sos ───────────
    if (action === "countries") {
      const rows = await prisma.$queryRaw<{ n: string }[]>`
        SELECT DISTINCT pais AS n
        FROM eci.sos
        WHERE pais IS NOT NULL AND TRIM(pais) <> ''
          AND COALESCE(UPPER(TRIM(fabricante)), '') <> 'MARCA LOCAL'
        ORDER BY 1
      `
      const dbCountries = uniqueNonEmpty(rows.map(r => r.n))
      const merged = uniqueNonEmpty(["MX", "CO", "PE", ...dbCountries])
      return NextResponse.json(merged)
    }

    // ── segmentos list — from marca_fabricante ────────────
    // Combine channel + country filters via a fabricante sub-query against mv_sos_daily_fab.
    if (action === "segmentos") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT segmento AS n FROM eci.marca_fabricante WHERE segmento IS NOT NULL AND TRIM(segmento) <> '' AND fabricante != 'MARCA LOCAL'`
      if (mercado) { p.push(mercado); sql += ` AND mercado = $${p.length}` }
      if (channel || country) {
        const sub: string[] = []
        if (channel) { p.push(channel); sub.push(`retail = $${p.length}`) }
        const countrySub = countrySqlCondition(p, country).trim()
        if (countrySub) sub.push(countrySub.replace(/^AND\s+/i, ""))
        sql += ` AND fabricante IN (SELECT DISTINCT ${fabricanteBaseSql("d.fabricante")} FROM ${SOS_DAILY_FAB_SOURCE} d WHERE ${sub.join(" AND ")})`
      }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // ── mercados list — from marca_fabricante ─────────────
    // Combine channel + country filters via a fabricante sub-query against mv_sos_daily_fab.
    if (action === "mercados") {
      const p: unknown[] = []
      let sql = `SELECT DISTINCT mercado AS n FROM eci.marca_fabricante WHERE mercado IS NOT NULL AND TRIM(mercado) <> '' AND fabricante != 'MARCA LOCAL'`
      if (segmento) { p.push(segmento); sql += ` AND segmento = $${p.length}` }
      if (channel || country) {
        const sub: string[] = []
        if (channel) { p.push(channel); sub.push(`retail = $${p.length}`) }
        const countrySub = countrySqlCondition(p, country).trim()
        if (countrySub) sub.push(countrySub.replace(/^AND\s+/i, ""))
        sql += ` AND fabricante IN (SELECT DISTINCT ${fabricanteBaseSql("d.fabricante")} FROM ${SOS_DAILY_FAB_SOURCE} d WHERE ${sub.join(" AND ")})`
      }
      sql += " ORDER BY 1"
      const rows = await prisma.$queryRawUnsafe<{ n: string }[]>(sql, ...p)
      return NextResponse.json(uniqueNonEmpty(rows.map(r => r.n)))
    }

    // Helper: build segmento/mercado filter for queries with a table alias.
    // Filters by fabricante (not marca) because marca values in marca_fabricante
    // are product-line names (e.g. "ENFAMIL CONFORT 1") while marca in the MVs
    // is the brand family (e.g. "ENFAMIL"), so a marca-IN match drops most rows.
    function marcaFilterSQL(params: unknown[], tableAlias: string): string {
      if (!segmento && !mercado) return ""
      let sub = ` AND ${fabricanteBaseSql(`${tableAlias}.fabricante`)} IN (SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
      if (segmento) { params.push(segmento); sub += ` AND mf2.segmento = $${params.length}` }
      if (mercado)  { params.push(mercado);  sub += ` AND mf2.mercado = $${params.length}` }
      sub += ")"
      return sub
    }

    // For titulo MVs (no marca column) — filter by fabricante instead
    function fabricanteFilterSQL(params: unknown[], tableAlias: string): string {
      if (!segmento && !mercado) return ""
      let sub = ` AND ${fabricanteBaseSql(`${tableAlias}.fabricante`)} IN (SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
      if (segmento) { params.push(segmento); sub += ` AND mf2.segmento = $${params.length}` }
      if (mercado)  { params.push(mercado);  sub += ` AND mf2.mercado = $${params.length}` }
      sub += ")"
      return sub
    }

    // Simpler version for queries without table alias (same semantics: filter by fabricante)
    function marcaFilter(params: unknown[]): string {
      if (!segmento && !mercado) return ""
      let sub = ` AND fabricante IN (SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
      if (segmento) { params.push(segmento); sub += ` AND mf2.segmento = $${params.length}` }
      if (mercado)  { params.push(mercado);  sub += ` AND mf2.mercado = $${params.length}` }
      sub += ")"
      return sub
    }

    // Filter by selected seller (fabricante) if provided
    function sellerFilterSQL(params: unknown[], tableAlias: string, sellerParam: string): string {
      if (!sellerParam) return ""
      params.push(sellerParam)
      return ` AND ${tableAlias}.fabricante = $${params.length}`
    }

    // ── sellers (fabricante) SOS overview ──────────────────
    if (action === "sellers") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilterSQL(p, "d")
      // When segmento/mercado is active, use mv_sos_daily_marca (has marca column)
      const table = (segmento || mercado) ? SOS_DAILY_MARCA_SOURCE : SOS_DAILY_FAB_SOURCE
      // "ABBOTT 3P" se muestra siempre para diferenciarlo de "ABBOTT": se conserva aunque no
      // tenga apariciones en página 1 y aunque quede fuera del top 50.
      const sellersPageFilter = pageMode === "p1" ? ` AND (count_p1 > 0 OR fabricante = '${ABBOTT_3P_LABEL}')` : ""
      const mexicoMlContext = isMexicoCountry(country) && (!channel || ["MERCADO LIBRE", "MERCADOLIBRE", "ML", "AMAZON"].includes(channel.trim().toUpperCase()))
      type SellerRow = { seller: string; products_p1: number; products_total: number; sos_p1: number; sos_total: number }
      const toSellersResponse = (list: SellerRow[]) => {
        const out = list.map((r, i) => ({
          seller:           r.seller,
          sos_p1:           Number(r.sos_p1 ?? 0),
          sos_total:        Number(r.sos_total ?? 0),
          products_p1:      Number(r.products_p1),
          products_total:   Number(r.products_total),
          color:            retailColor(r.seller, i),
          rank:             i + 1,
        }))
        // Sin filas 3P en el rango (Mercado Libre, Amazon o todos los retails): igual se lista en 0 para que la diferencia 1P/3P quede a la vista.
        if (mexicoMlContext && out.length > 0 && !out.some(r => r.seller === ABBOTT_3P_LABEL)) {
          out.push({
            seller: ABBOTT_3P_LABEL, sos_p1: 0, sos_total: 0, products_p1: 0, products_total: 0,
            color: retailColor(ABBOTT_3P_LABEL, out.length), rank: out.length + 1,
          })
        }
        return out
      }
      const sql = `
        WITH agg AS (
          SELECT fabricante AS fab,
            SUM(count_p1) AS products_p1,
            SUM(count_total) AS products_total
          FROM ${table} d WHERE ${w}${mf}${sellersPageFilter}
          GROUP BY fabricante
        ),
        totals AS (
          SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
        ),
        ranked AS (
          SELECT agg.*, ROW_NUMBER() OVER (ORDER BY products_p1 DESC, products_total DESC) AS rn FROM agg
        )
        SELECT a.fab AS seller,
          a.products_p1::int, a.products_total::int,
          ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
          ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total
        FROM ranked a, totals t
        WHERE a.rn <= 50 OR a.fab = '${ABBOTT_3P_LABEL}'
        ORDER BY a.rn
      `
      const rows = await prisma.$queryRawUnsafe<{
        seller: string; products_p1: number; products_total: number
        sos_p1: number; sos_total: number
      }[]>(sql, ...p)

      // Fallback: if MV result is empty or collapses to only MARCA LOCAL, recompute from base eci.sos.
      if (useColombiaCategoryBase || rows.length === 0 || rows.every(r => r.seller === "MARCA LOCAL")) {
        const p2: unknown[] = [startD, endD]
        let w2 = `s.fecha >= $1 AND s.fecha <= $2`
        w2 += fabricanteNotMarcaLocalSql("s.fabricante")
        if (channel) { p2.push(channel); w2 += ` AND s.retail = $${p2.length}` }
        w2 += countrySqlCondition(p2, country, "s.pais")
        if (category) { w2 += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p2, category) }
        if (subcategory) { w2 += categorySqlCondition(subcategoryFilterColumnByCountry(country, "s"), p2, subcategory) }
        if (segmento || mercado) {
          let sub = ` AND ${fabricanteBaseSql(`(${sosFabSqlS})`)} IN (
            SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
          if (segmento) { p2.push(segmento); sub += ` AND mf2.segmento = $${p2.length}` }
          if (mercado)  { p2.push(mercado);  sub += ` AND mf2.mercado = $${p2.length}` }
          sub += `)`
          w2 += sub
        }
        const sql2 = `
          WITH agg AS (
            SELECT
              ${sosFabSqlS} AS fab,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS products_p1,
              COUNT(*) AS products_total
            FROM eci.sos s
            WHERE ${w2}
            GROUP BY 1
          ),
          totals AS (
            SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
          ),
          ranked AS (
            SELECT agg.*, ROW_NUMBER() OVER (ORDER BY products_p1 DESC, products_total DESC) AS rn FROM agg
          )
          SELECT
            a.fab AS seller,
            a.products_p1::int,
            a.products_total::int,
            ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
            ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total
          FROM ranked a, totals t
          WHERE a.rn <= 50 OR a.fab = '${ABBOTT_3P_LABEL}'
          ORDER BY a.rn
        `
        const rows2 = await prisma.$queryRawUnsafe<{
          seller: string; products_p1: number; products_total: number
          sos_p1: number; sos_total: number
        }[]>(sql2, ...p2)
        return NextResponse.json(toSellersResponse(rows2))
      }

      return NextResponse.json(toSellersResponse(rows))
    }

    // ── brand-level breakdown — from mv_sos_daily_marca ────
    if (action === "brands") {
      if (useColombiaCategoryBase) {
        const p: unknown[] = [startD, endD]
        let w = `s.fecha >= $1 AND s.fecha <= $2`
        w += fabricanteNotMarcaLocalSql("s.fabricante")
        if (channel) { p.push(channel); w += ` AND s.retail = $${p.length}` }
        w += countrySqlCondition(p, country, "s.pais")
        if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }
        if (subcategory) { w += categorySqlCondition(subcategoryFilterColumnByCountry(country, "s"), p, subcategory) }
        const selectedSeller = seller

        const rows = await prisma.$queryRawUnsafe<{
          brand: string; seller: string; products_p1: number; products_total: number
          sos_p1: number; sos_total: number
        }[]>(`
          WITH agg AS (
            SELECT
              s.marca AS brand,
              ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} AS seller,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS products_p1,
              COUNT(*) AS products_total
            FROM eci.sos s
            WHERE ${w}
              AND s.marca IS NOT NULL AND TRIM(s.marca) <> ''
              AND NOT (LOWER(TRIM(s.marca)) = 'nan' AND ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} <> 'NESTLE')
            GROUP BY s.marca, ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")}
          ),
          totals AS (
            SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
          )
          SELECT
            a.brand,
            a.seller,
            a.products_p1::int,
            a.products_total::int,
            ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
            ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total
          FROM agg a, totals t
          ORDER BY sos_p1 DESC
          LIMIT 500
        `, ...p)

        return NextResponse.json(rows.map(r => ({
          brand:            r.brand,
          seller:           r.seller,
          sos_p1:           Number(r.sos_p1),
          sos_total:        Number(r.sos_total),
          products_p1:      Number(r.products_p1),
          is_own:           Boolean(selectedSeller && r.seller === selectedSeller),
        })))
      }

      const p: unknown[] = []
      const w = buildWhere(p)
      const selectedSeller = seller
      const sf = ""
      const mf = marcaFilterSQL(p, "d")
      const sql = `
        WITH agg AS (
          SELECT marca,
            fabricante AS seller,
            SUM(count_p1) AS products_p1,
            SUM(count_total) AS products_total
          FROM ${SOS_DAILY_MARCA_SOURCE} d
          WHERE ${w}${mf}${sf}${sosPageFilter}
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
        ORDER BY sos_p1 DESC
        LIMIT 500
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
          is_own:           Boolean(selectedSeller && r.seller === selectedSeller),
      })))
    }

    // ── título breakdown (by fabricante) ────────────────────
    if (action === "titulos") {
      if (useColombiaCategoryBase) {
        const p: unknown[] = [startD, endD]
        let w = `s.fecha >= $1 AND s.fecha <= $2`
        w += fabricanteNotMarcaLocalSql("s.fabricante")
        if (channel) { p.push(channel); w += ` AND s.retail = $${p.length}` }
        w += countrySqlCondition(p, country, "s.pais")
        if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }
        if (subcategory) { w += categorySqlCondition(subcategoryFilterColumnByCountry(country, "s"), p, subcategory) }
        const selectedSeller = seller

        const rows = await prisma.$queryRawUnsafe<{
          titulo_id: string; titulo: string; brand: string | null; seller: string; products_p1: number; products_total: number
          best_ranking: number; sos_p1: number; sos_total: number
          ean: string | null
        }[]>(`
          WITH agg AS (
            SELECT
              COALESCE(s.id::text, s.titulo) AS titulo_id,
              MAX(s.titulo) AS titulo,
              MAX(s.marca) AS brand,
              ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} AS seller,
              MAX(s.ean) AS ean,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS products_p1,
              COUNT(*) AS products_total,
              MIN(s.ranking) AS best_ranking
            FROM eci.sos s
            WHERE ${w}
              AND s.titulo IS NOT NULL AND TRIM(s.titulo) <> ''
            GROUP BY COALESCE(s.id::text, s.titulo), ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")}
          ),
          totals AS (
            SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
          )
          SELECT a.titulo_id, a.titulo, a.brand, a.seller,
            a.products_p1::int, a.products_total::int,
            a.best_ranking::int,
            ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
            ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total,
            a.ean AS ean
          FROM agg a
          CROSS JOIN totals t
          ORDER BY sos_p1 DESC LIMIT 10000
        `, ...p)

        return NextResponse.json(rows.map(r => ({
          titulo_id:        r.titulo_id,
          titulo:           r.titulo,
          brand:            r.brand,
          seller:           r.seller,
          sos_p1:           Number(r.sos_p1),
          sos_total:        Number(r.sos_total),
          ranking_pos:      r.best_ranking != null ? Number(r.best_ranking) : null,
          products_p1:      Number(r.products_p1),
          ean:              r.ean,
          sku:              null,
          meli_id:          null,
          asin:             null,
          is_own:           Boolean(selectedSeller && r.seller === selectedSeller),
        })))
      }

      const p: unknown[] = []
      const w = buildWhere(p)
      const selectedSeller = seller
      const sf = ""
      const mf = fabricanteFilterSQL(p, "d")
      const sql = `
        WITH agg AS (
          SELECT COALESCE(producto_id::text, titulo) AS titulo_id,
            MAX(titulo) AS titulo,
            MAX(marca) AS brand,
            MAX(ean) AS ean,
            fabricante AS seller,
            SUM(count_p1) AS products_p1,
            SUM(count_total) AS products_total,
            MIN(best_ranking) AS best_ranking
          FROM ${SOS_DAILY_TITULO_SOURCE} d
          WHERE ${w}${mf}${sf}${sosPageFilter}
          GROUP BY COALESCE(producto_id::text, titulo), fabricante
        ),
        totals AS (
          SELECT SUM(products_p1) AS t_p1, SUM(products_total) AS t_all FROM agg
        )
        SELECT a.titulo_id, a.titulo, a.brand, a.seller,
          a.products_p1::int, a.products_total::int,
          a.best_ranking::int,
          ROUND(a.products_p1 * 100.0 / NULLIF(t.t_p1, 0), 2) AS sos_p1,
          ROUND(a.products_total * 100.0 / NULLIF(t.t_all, 0), 2) AS sos_total,
          a.ean AS ean
        FROM agg a
        CROSS JOIN totals t
        ORDER BY sos_p1 DESC LIMIT 10000
      `
      const rows = await prisma.$queryRawUnsafe<{
        titulo_id: string; titulo: string; brand: string | null; seller: string; products_p1: number; products_total: number
        best_ranking: number; sos_p1: number; sos_total: number
        ean: string | null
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
        ean:              r.ean,
        sku:              null,
        meli_id:          null,
        asin:             null,
        is_own:           Boolean(selectedSeller && r.seller === selectedSeller),
      })))
    }

    // ── trend diario — from mv_sos_daily_fab ──────────────
    if (action === "trend") {
      const sellerList = sellersParam.length ? sellersParam : []
      if (sellerList.length === 0) return NextResponse.json([])
      const page = searchParams.get("page") || "p1"

      if (useColombiaCategoryBase) {
        const p: unknown[] = [startD, endD]
        let w = `s.fecha >= $1 AND s.fecha <= $2`
        w += fabricanteNotMarcaLocalSql("s.fabricante")
        if (channel) { p.push(channel); w += ` AND s.retail = $${p.length}` }
        w += countrySqlCondition(p, country, "s.pais")
        if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }
        if (subcategory) { w += categorySqlCondition(subcategoryFilterColumnByCountry(country, "s"), p, subcategory) }
        const sellerPlaceholders = sellerList.map((_, i) => `$${p.length + i + 1}`).join(", ")
        sellerList.forEach(s => p.push(s))

        const rows = await prisma.$queryRawUnsafe<{ day: string; seller: string; sos_p1: number; sos_total: number }[]>(`
          WITH selected_sellers AS (
            SELECT unnest(ARRAY[${sellerPlaceholders}]::text[]) AS seller
          ),
          daily_total AS (
            SELECT s.fecha::date AS day,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS total_p1,
              COUNT(*) AS total_all
            FROM eci.sos s
            WHERE ${w}
            GROUP BY s.fecha::date
          ),
          seller_daily_raw AS (
            SELECT s.fecha::date AS day,
              ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} AS fab,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS products_p1,
              COUNT(*) AS products_total
            FROM eci.sos s
            WHERE ${w} AND ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} IN (${sellerPlaceholders})
            GROUP BY s.fecha::date, ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")}
          ),
          seller_daily AS (
            SELECT dt.day, ss.seller AS fab,
              COALESCE(sdr.products_p1, 0) AS products_p1,
              COALESCE(sdr.products_total, 0) AS products_total
            FROM daily_total dt
            CROSS JOIN selected_sellers ss
            LEFT JOIN seller_daily_raw sdr ON sdr.day = dt.day AND sdr.fab = ss.seller
          ),
          daily_cume AS (
            SELECT day,
              SUM(total_p1) OVER (ORDER BY day) AS total_p1,
              SUM(total_all) OVER (ORDER BY day) AS total_all
            FROM daily_total
          ),
          seller_cume AS (
            SELECT day, fab,
              SUM(products_p1) OVER (PARTITION BY fab ORDER BY day) AS products_p1,
              SUM(products_total) OVER (PARTITION BY fab ORDER BY day) AS products_total
            FROM seller_daily
          )
          SELECT sc.day::text, sc.fab AS seller,
            ROUND(sc.products_p1 * 100.0 / NULLIF(dc.total_p1, 0), 2) AS sos_p1,
            ROUND(sc.products_total * 100.0 / NULLIF(dc.total_all, 0), 2) AS sos_total
          FROM seller_cume sc
          JOIN daily_cume dc ON sc.day = dc.day
          ORDER BY sc.day, sc.fab
        `, ...p)
        const dayMap = new Map<string, Record<string, unknown>>()
        rows.forEach(r => {
          if (!dayMap.has(r.day)) dayMap.set(r.day, { week: r.day })
          dayMap.get(r.day)![r.seller] = page === "p1" ? Number(r.sos_p1) : Number(r.sos_total)
        })
        return NextResponse.json(Array.from(dayMap.values()))
      }

      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilterSQL(p, "d")
      const sellerPlaceholders = sellerList.map((_, i) => `$${p.length + i + 1}`).join(", ")
      sellerList.forEach(s => p.push(s))
      const table = (segmento || mercado) ? SOS_DAILY_MARCA_SOURCE : SOS_DAILY_FAB_SOURCE
      const sql = `
        WITH selected_sellers AS (
          SELECT unnest(ARRAY[${sellerPlaceholders}]::text[]) AS seller
        ),
        daily_total AS (
          SELECT fecha AS day, SUM(count_p1) AS total_p1, SUM(count_total) AS total_all
          FROM ${table} d WHERE ${w}${mf}${sosPageFilter}
          GROUP BY fecha
        ),
        seller_daily_raw AS (
          SELECT fecha AS day, fabricante AS fab, SUM(count_p1) AS products_p1, SUM(count_total) AS products_total
          FROM ${table} d
          WHERE ${w}${mf} AND fabricante IN (${sellerPlaceholders})${sosPageFilter}
          GROUP BY fecha, fabricante
        ),
        seller_daily AS (
          SELECT dt.day, ss.seller AS fab,
            COALESCE(sdr.products_p1, 0) AS products_p1,
            COALESCE(sdr.products_total, 0) AS products_total
          FROM daily_total dt
          CROSS JOIN selected_sellers ss
          LEFT JOIN seller_daily_raw sdr ON sdr.day = dt.day AND sdr.fab = ss.seller
        ),
        daily_cume AS (
          SELECT day,
            SUM(total_p1) OVER (ORDER BY day) AS total_p1,
            SUM(total_all) OVER (ORDER BY day) AS total_all
          FROM daily_total
        ),
        seller_cume AS (
          SELECT day, fab,
            SUM(products_p1) OVER (PARTITION BY fab ORDER BY day) AS products_p1,
            SUM(products_total) OVER (PARTITION BY fab ORDER BY day) AS products_total
          FROM seller_daily
        )
        SELECT sc.day::text, sc.fab AS seller,
          ROUND(sc.products_p1 * 100.0 / NULLIF(dc.total_p1, 0), 2) AS sos_p1,
          ROUND(sc.products_total * 100.0 / NULLIF(dc.total_all, 0), 2) AS sos_total
        FROM seller_cume sc
        JOIN daily_cume dc ON sc.day = dc.day
        ORDER BY sc.day, sc.fab
      `
      const rows = await prisma.$queryRawUnsafe<{ day: string; seller: string; sos_p1: number; sos_total: number }[]>(sql, ...p)
      const dayMap = new Map<string, Record<string, unknown>>()
      rows.forEach(r => {
        if (!dayMap.has(r.day)) dayMap.set(r.day, { week: r.day })
        dayMap.get(r.day)![r.seller] = page === "p1" ? Number(r.sos_p1) : Number(r.sos_total)
      })
      return NextResponse.json(Array.from(dayMap.values()))
    }

    // ── SOS by channel — from mv_sos_daily_fab ───────────
    if (action === "by_channel") {
      if (!seller) return NextResponse.json([])

      if (useColombiaCategoryBase) {
        const p: unknown[] = [startD, endD]
        let w = `s.fecha >= $1 AND s.fecha <= $2`
        w += fabricanteNotMarcaLocalSql("s.fabricante")
        w += countrySqlCondition(p, country, "s.pais")
        if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }
        if (subcategory) { w += categorySqlCondition(subcategoryFilterColumnByCountry(country, "s"), p, subcategory) }
        p.push(seller)

        const rows = await prisma.$queryRawUnsafe<{ channel: string; sos_p1: number; sos_total: number }[]>(`
          WITH per_retail AS (
            SELECT s.retail,
              SUM(CASE WHEN s.pagina = 1 THEN 1 ELSE 0 END) AS total_p1,
              COUNT(*) AS total_all,
              SUM(CASE WHEN ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} = $${p.length} AND s.pagina = 1 THEN 1 ELSE 0 END) AS seller_p1,
              SUM(CASE WHEN ${FABRICANTE_UNIFIED.replace(/fabricante/g, "s.fabricante")} = $${p.length} THEN 1 ELSE 0 END) AS seller_all
            FROM eci.sos s
            WHERE ${w}
            GROUP BY s.retail
          )
          SELECT retail AS channel,
            ROUND(seller_p1 * 100.0 / NULLIF(total_p1, 0), 2) AS sos_p1,
            ROUND(seller_all * 100.0 / NULLIF(total_all, 0), 2) AS sos_total
          FROM per_retail
          WHERE seller_p1 > 0
          ORDER BY sos_p1 DESC
        `, ...p)
        return NextResponse.json(rows.map(r => ({
          channel:          r.channel,
          sos_p1:           Number(r.sos_p1),
          sos_total:        Number(r.sos_total),
        })))
      }

      const p: unknown[] = []
      const w = buildWhere(p, { channel: false, category: true, country: true })
      const mf = marcaFilterSQL(p, "d")
      p.push(seller)
      const table = (segmento || mercado) ? SOS_DAILY_MARCA_SOURCE : SOS_DAILY_FAB_SOURCE
      const sql = `
        WITH per_retail AS (
          SELECT retail,
            SUM(count_p1) AS total_p1,
            SUM(count_total) AS total_all,
            SUM(CASE WHEN fabricante = $${p.length} THEN count_p1 ELSE 0 END) AS seller_p1,
            SUM(CASE WHEN fabricante = $${p.length} THEN count_total ELSE 0 END) AS seller_all
          FROM ${table} d WHERE ${w}${mf}${sosPageFilter}
          GROUP BY retail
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

    // ── rank_sellers — SUM(ranking) per fabricante ───────
    if (action === "rank_sellers") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilterSQL(p, "d")
      const table = (segmento || mercado) ? RANKING_DAILY_MARCA_SOURCE : RANKING_DAILY_FAB_SOURCE
      const sql = `
        SELECT
          fabricante AS seller,
          SUM(sum_ranking_p1)    AS score_p1,
          SUM(sum_ranking_total) AS score_total
        FROM ${table} d WHERE ${w}${mf}${rankPageFilter}
        GROUP BY fabricante
        ORDER BY score_p1 DESC
        LIMIT 50
      `
      const rows = await prisma.$queryRawUnsafe<{ seller: string; score_p1: number; score_total: number }[]>(sql, ...p)
      return NextResponse.json(rows.map((r, i) => ({
        seller:       r.seller,
        score_p1:     Math.round(Number(r.score_p1)),
        score_total:  Math.round(Number(r.score_total)),
        color:        retailColor(r.seller, i),
        rank:         i + 1,
      })))
    }

    // ── rank_brands — SUM(ranking) per marca ─────────────
    if (action === "rank_brands") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilterSQL(p, "d")
      const sql = `
        SELECT
          marca,
          fabricante AS seller,
          SUM(sum_ranking_p1)    AS score_p1,
          SUM(sum_ranking_total) AS score_total
        FROM ${RANKING_DAILY_MARCA_SOURCE} d
        WHERE ${w}${mf}${rankPageFilter}
          AND marca IS NOT NULL AND TRIM(marca) <> ''
          AND NOT (LOWER(TRIM(marca)) = 'nan' AND fabricante <> 'NESTLE')
        GROUP BY marca, fabricante
        ORDER BY score_p1 DESC
        LIMIT 50
      `
      const rows = await prisma.$queryRawUnsafe<{ marca: string; seller: string; score_p1: number; score_total: number }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        brand:       r.marca,
        seller:      r.seller,
        score_p1:    Math.round(Number(r.score_p1)),
        score_total: Math.round(Number(r.score_total)),
      })))
    }

    // ── rank_titulos — SUM(ranking) per titulo ────────────
    if (action === "rank_titulos") {
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = fabricanteFilterSQL(p, "d")
      const sql = `
        WITH agg AS (
          SELECT
            titulo_id,
            MAX(titulo)            AS titulo,
            fabricante             AS seller,
            SUM(sum_ranking_p1)    AS score_p1,
            SUM(sum_ranking_total) AS score_total
          FROM ${RANKING_DAILY_TITULO_SOURCE} d
          WHERE ${w}${mf}${rankPageFilter}
          GROUP BY titulo_id, fabricante
        ),
        ean_map AS (
          SELECT id::text AS pid, MAX(ean) AS ean
          FROM eci.sos
          WHERE id::text IN (SELECT titulo_id::text FROM agg) AND ean IS NOT NULL
          GROUP BY id
        )
        SELECT a.titulo_id, a.titulo, a.seller, a.score_p1, a.score_total,
          COALESCE(em.ean, pm.ean) AS ean,
          pm.local_sku, pm.asin, pm.meli_id, pm.sap_sku
        FROM agg a
        LEFT JOIN ean_map em ON em.pid = a.titulo_id::text
        LEFT JOIN eci.products_master pm ON pm.ean = COALESCE(em.ean, a.titulo_id::text)
        ORDER BY score_p1 DESC
        LIMIT 30
      `
      const rows = await prisma.$queryRawUnsafe<{
        titulo_id: string; titulo: string; seller: string; score_p1: number; score_total: number
        ean: string | null; local_sku: string | null; asin: string | null
        meli_id: string | null; sap_sku: string | null
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        titulo_id:   r.titulo_id,
        titulo:      r.titulo,
        seller:      r.seller,
        score_p1:    Math.round(Number(r.score_p1)),
        score_total: Math.round(Number(r.score_total)),
        ean:         r.ean,
        sku:         r.local_sku || r.sap_sku,
        meli_id:     r.meli_id,
        asin:        r.asin,
      })))
    }

    // ── rank_trend — daily SUM(ranking) per fabricante ───
    if (action === "rank_trend") {
      const sellerList = sellersParam.length ? sellersParam : []
      if (sellerList.length === 0) return NextResponse.json([])
      const page = searchParams.get("page") || "p1"
      const p: unknown[] = []
      const w = buildWhere(p)
      const mf = marcaFilterSQL(p, "d")
      const sellerPlaceholders = sellerList.map((_, i) => `$${p.length + i + 1}`).join(", ")
      sellerList.forEach(s => p.push(s))
      const table = (segmento || mercado) ? RANKING_DAILY_MARCA_SOURCE : RANKING_DAILY_FAB_SOURCE
      const sql = `
        SELECT fecha::text AS day, fabricante AS seller,
          SUM(sum_ranking_p1) AS score_p1,
          SUM(sum_ranking_total) AS score_total
        FROM ${table} d
        WHERE ${w}${mf} AND fabricante IN (${sellerPlaceholders})${rankPageFilter}
        GROUP BY fecha, fabricante
        ORDER BY fecha, fabricante
      `
      try {
        const rows = await prisma.$queryRawUnsafe<{ day: string; seller: string; score_p1: number; score_total: number }[]>(sql, ...p)
        const dayMap = new Map<string, Record<string, unknown>>()
        rows.forEach(r => {
          if (!dayMap.has(r.day)) dayMap.set(r.day, { week: r.day })
          dayMap.get(r.day)![r.seller] = page === "p1" ? Math.round(Number(r.score_p1)) : Math.round(Number(r.score_total))
        })
        return NextResponse.json(Array.from(dayMap.values()))
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e)
        console.error("[api/sos] rank_trend failed", {
          error: msg,
          country,
          channel,
          category,
          startDate,
          endDate,
          sellers: sellerList,
          table,
        })
        return NextResponse.json([])
      }
    }

    // ── rank_by_channel — SUM(ranking) per retail for one seller ──
    if (action === "rank_by_channel") {
      if (!seller) return NextResponse.json([])
      const p: unknown[] = []
      const w = buildWhere(p, { channel: false, category: true, country: true })
      const mf = marcaFilterSQL(p, "d")
      p.push(seller)
      const table = (segmento || mercado) ? RANKING_DAILY_MARCA_SOURCE : RANKING_DAILY_FAB_SOURCE
      const sql = `
        SELECT retail AS channel,
          SUM(CASE WHEN fabricante = $${p.length} THEN sum_ranking_p1    ELSE 0 END) AS seller_p1,
          SUM(CASE WHEN fabricante = $${p.length} THEN sum_ranking_total  ELSE 0 END) AS seller_total
        FROM ${table} d WHERE ${w}${mf}${rankPageFilter}
        GROUP BY retail
        HAVING SUM(CASE WHEN fabricante = $${p.length} THEN sum_ranking_p1 ELSE 0 END) > 0
        ORDER BY seller_p1 DESC
      `
      const rows = await prisma.$queryRawUnsafe<{ channel: string; seller_p1: number; seller_total: number }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        channel:      r.channel,
        score_p1:     Math.round(Number(r.seller_p1)),
        score_total:  Math.round(Number(r.seller_total)),
      })))
    }

    // ── ranking — from mv_sos_product_latest ────────────
    if (action === "ranking") {
      const pageFilter = searchParams.get("page_filter") || "all"
      const limit = Math.min(200, parseInt(searchParams.get("limit") || "50", 10))
      const p: unknown[] = []
      const w = buildWhere(p)
      const pageClause = pageFilter === "p1" ? "AND appearances_p1 > 0" : ""
      let sellerCond = ""
      if (seller) {
        p.push(seller); sellerCond = ` AND fabricante = $${p.length}`
      }
      const mfRank = marcaFilter(p)
      const sql = `
        SELECT
          producto_id AS id,
          MAX(titulo) AS titulo,
          MAX(marca) AS marca,
          MAX(retail) AS seller,
          MAX(fabricante) AS fabricante,
          MIN(best_ranking) AS best_ranking,
          SUM(appearances_p1)::int AS appearances_p1,
          SUM(appearances_total)::int AS appearances_total
        FROM ${SOS_PRODUCT_LATEST_SOURCE} d
        WHERE ${w} ${pageClause} AND producto_id IS NOT NULL AND best_ranking IS NOT NULL ${sellerCond}${mfRank}
        GROUP BY producto_id
        ORDER BY best_ranking ASC
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; titulo: string; marca: string; seller: string; fabricante: string
        best_ranking: number; appearances_p1: number; appearances_total: number
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:               r.id,
        titulo:           r.titulo,
        marca:            r.marca,
        seller:           r.seller,
        fabricante:       r.fabricante,
        ranking:          Number(r.best_ranking),
        appearances_p1:   Number(r.appearances_p1),
        appearances_total: Number(r.appearances_total),
      })))
    }

    // ── bestsellers — from mv_sos_product_latest ─────────
    if (action === "bestsellers") {
      const pageFilter = searchParams.get("page_filter") || "p1"
      const limit = Math.min(100, parseInt(searchParams.get("limit") || "20", 10))
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const p: unknown[] = [dateParam]
      let w = `fecha = $1::date`
      if (channel)  { p.push(channel);  w += ` AND retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnForSource(country, "mv"), p, category) }
      w += countrySqlCondition(p, country)
      const pageClause = pageFilter === "p1" ? "AND appearances_p1 > 0" : ""
      let sellerCond = ""
      if (seller) {
        p.push(seller); sellerCond = ` AND fabricante = $${p.length}`
      }
      const mfBest = marcaFilter(p)
      const sql = `
        SELECT
          producto_id AS id,
          titulo,
          marca,
          retail AS seller,
          fabricante,
          categoria,
          retail,
          ROUND(precio_venta::numeric, 0) AS precio_venta,
          ROUND(precio_neto::numeric, 0) AS precio_neto,
          ROUND(descuento::numeric, 1) AS descuento,
          url_producto,
          presentacion,
          promocion,
          best_ranking,
          appearances_p1::int AS appearances_p1,
          appearances_total::int AS appearances_total
        FROM ${SOS_PRODUCT_LATEST_SOURCE} d
        WHERE ${w} ${pageClause} AND producto_id IS NOT NULL AND best_ranking IS NOT NULL ${sellerCond}${mfBest}
        ORDER BY best_ranking ASC
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; titulo: string; marca: string; seller: string; fabricante: string
        categoria: string; retail: string
        precio_venta: number; precio_neto: number; descuento: number
        url_producto: string; presentacion: string; promocion: string
        best_ranking: number; appearances_p1: number; appearances_total: number
      }[]>(sql, ...p)
      return NextResponse.json(rows.map((r, i) => ({
        id:                r.id,
        rank:              i + 1,
        titulo:            r.titulo,
        marca:             r.marca,
        seller:            r.seller,
        fabricante:        r.fabricante,
        subcategoria:      r.categoria,
        plataforma:        r.retail,
        precio_venta:      Number(r.precio_venta),
        precio:            r.precio_neto != null ? Number(r.precio_neto) : null,
        descuento:         Number(r.descuento),
        url_producto:      r.url_producto,
        presentacion:      r.presentacion,
        promocion:         r.promocion,
        envio:             null,
        tienda_oficial:    null,
        full:              null,
        oferta_relampago:  null,
        cuotas_sin_interes: null,
        cupon:             null,
        ranking:           Number(r.best_ranking),
        appearances_p1:    Number(r.appearances_p1),
        appearances_total: Number(r.appearances_total),
      })))
    }

    // ── inventory (products_master matched in sos by day) ─
    if (action === "inventory") {
      const limit      = Math.min(1000, parseInt(searchParams.get("limit") || "200", 10))
      const dateParam  = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const show       = searchParams.get("show") || "all"
      const p: unknown[] = [dateParam]
      let wSos = `DATE(s.fecha) = $1::date`
      wSos += fabricanteNotMarcaLocalSql("s.fabricante")
      wSos += countrySqlCondition(p, country, "s.pais")
      if (category) { wSos += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }

      const channelValue = channel ? channel.toUpperCase() : ""
      const channelsSQL = channelValue.includes("AMAZON")
        ? "('AMAZON')"
        : channelValue.includes("MERCADO")
          ? "('MERCADO LIBRE')"
          : "('AMAZON'), ('MERCADO LIBRE')"

      const showFilter = show === "in_stock"
        ? `WHERE stock_status = 'in_stock'`
        : show === "break"
          ? `WHERE stock_status = 'break'`
          : ""

      const sql = `
        WITH pm AS (
          SELECT
            ean::text AS pm_id,
            local_sku,
            asin,
            meli_id,
            sap_sku,
            ean
          FROM eci.products_master
          WHERE ean IS NOT NULL AND TRIM(ean::text) <> ''
        ),
        channels(plataforma) AS (
          VALUES ${channelsSQL}
        ),
        combined AS (
          SELECT
            pm.pm_id AS id,
            COALESCE(s.titulo, pm.local_sku, pm.asin, pm.meli_id, pm.pm_id, 'Producto products_master') AS producto,
            COALESCE(s.marca, '') AS marca,
            COALESCE(s.categoria, '') AS subcategoria,
            ch.plataforma,
            COALESCE(NULLIF(TRIM(to_jsonb(s)->>'seller'), ''), NULLIF(TRIM(s.marca), ''), '') AS norm_seller,
            ROUND(s.precio_venta::numeric, 0) AS precio_venta,
            CASE WHEN s.match_found = 1 THEN $1::text ELSE NULL END AS last_seen,
            0::int AS days_seen,
            CASE WHEN s.match_found = 1 THEN 'in_stock'::text ELSE 'break'::text END AS stock_status,
            TRUE AS is_newsan,
            COALESCE(s.ean, pm.ean::text) AS ean_resolved,
            pm.local_sku, pm.asin, pm.meli_id, pm.sap_sku
          FROM pm
          CROSS JOIN channels ch
          LEFT JOIN LATERAL (
            SELECT s.*, 1 AS match_found
            FROM eci.sos s
            WHERE ${wSos}
              AND (
                (
                  ch.plataforma = 'MERCADO LIBRE'
                  AND NULLIF(TRIM(pm.meli_id), '') IS NOT NULL
                  AND NULLIF(TRIM(to_jsonb(s)->>'meli_id'), '') IS NOT NULL
                  AND UPPER(TRIM(to_jsonb(s)->>'meli_id')) = UPPER(TRIM(pm.meli_id))
                )
                OR (
                  ch.plataforma = 'AMAZON'
                  AND NULLIF(TRIM(pm.asin), '') IS NOT NULL
                  AND NULLIF(TRIM(to_jsonb(s)->>'skuid'), '') IS NOT NULL
                  AND UPPER(TRIM(to_jsonb(s)->>'skuid')) = UPPER(TRIM(pm.asin))
                )
              )
              AND (
                (ch.plataforma = 'AMAZON' AND UPPER(COALESCE(s.retail, '')) LIKE '%AMAZON%')
                OR (ch.plataforma = 'MERCADO LIBRE' AND (
                  UPPER(COALESCE(s.retail, '')) LIKE '%MERCADO LIBRE%'
                  OR UPPER(COALESCE(s.retail, '')) LIKE '%MERCADOLIBRE%'
                  OR UPPER(COALESCE(s.retail, '')) = 'ML'
                ))
              )
            ORDER BY s.ranking::numeric ASC NULLS LAST, s.orden::numeric ASC NULLS LAST
            LIMIT 1
          ) s ON TRUE
        )
        SELECT *
        FROM combined
        ${showFilter}
        ORDER BY
          CASE stock_status WHEN 'break' THEN 0 ELSE 1 END,
          subcategoria, marca, producto
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; producto: string; marca: string; subcategoria: string; plataforma: string
        norm_seller: string; precio_venta: number | null; last_seen: string | null
        days_seen: number; stock_status: string; is_newsan: boolean
        ean_resolved: string | null; local_sku: string | null; asin: string | null
        meli_id: string | null; sap_sku: string | null
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:           r.id,
        producto:     r.producto,
        marca:        r.marca,
        subcategoria: r.subcategoria,
        plataforma:   r.plataforma,
        seller:       r.norm_seller,
        precio_venta: r.precio_venta != null ? Number(r.precio_venta) : null,
        last_seen:    r.last_seen != null ? String(r.last_seen).split("T")[0] : null,
        days_seen:    Number(r.days_seen),
        stock_status: r.stock_status,
        is_newsan:    Boolean(r.is_newsan),
        ean:          r.ean_resolved,
        sku:          r.local_sku || r.sap_sku,
        meli_id:      r.meli_id,
        asin:         r.asin,
      })))
    }

    // ── catalog content (MX: Amazon + Mercado Libre) ─────
    if (action === "catalog_content") {
      const limit      = Math.min(5000, parseInt(searchParams.get("limit") || "500", 10))
      const dateParam  = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const sortBy     = (searchParams.get("sortBy") || "score").toLowerCase()
      const sortDir    = (searchParams.get("sortDir") || "desc").toLowerCase() === "asc" ? "asc" : "desc"

      const p: unknown[] = [dateParam]
      let w = `DATE(s.fecha) = $1::date AND s.skuid IS NOT NULL AND TRIM(s.skuid) <> ''`
      w += fabricanteNotMarcaLocalSql("s.fabricante")
      // Module is MX-only. If country is not set by UI for any reason, default to MX.
      if (country) { w += countrySqlCondition(p, country, "s.pais") }
      else { w += countrySqlCondition(p, "MX", "s.pais") }
      if (channel)  { p.push(channel);  w += ` AND s.retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category) }
      if (seller) {
        p.push(seller)
        w += ` AND ${FABRICANTE_UNIFIED} = $${p.length}`
      }
      w += marcaFilterSQL(p, "s")

      const sql = `
        WITH base AS (
          SELECT
            COALESCE(NULLIF(TRIM(s.titulo), ''), 'Sin titulo') AS titulo,
            TRIM(s.skuid) AS skuid,
            s.retail AS plataforma,
            ${FABRICANTE_UNIFIED} AS fabricante,
            COALESCE(
              NULLIF(TRIM(to_jsonb(s)->>'valoracion'), ''),
              NULLIF(TRIM(to_jsonb(s)->>'valoración'), ''),
              NULLIF(TRIM(to_jsonb(s)->>'rating'), '')
            ) AS valoracion_raw,
            COALESCE(
              NULLIF(TRIM(to_jsonb(s)->>'ventas'), ''),
              NULLIF(TRIM(to_jsonb(s)->>'sales'), '')
            ) AS ventas_raw,
            s.ranking::numeric AS ranking,
            s.orden::numeric AS orden
          FROM eci.sos s
          WHERE ${w}
            AND (
              UPPER(COALESCE(s.retail, '')) LIKE '%AMAZON%'
              OR UPPER(COALESCE(s.retail, '')) LIKE '%MERCADO LIBRE%'
              OR UPPER(COALESCE(s.retail, '')) LIKE '%MERCADOLIBRE%'
              OR UPPER(COALESCE(s.retail, '')) = 'ML'
            )
        ),
        dedup AS (
          SELECT DISTINCT ON (skuid, plataforma)
            titulo, skuid, plataforma, fabricante, valoracion_raw, ventas_raw, ranking, orden
          FROM base
          ORDER BY skuid, plataforma, ranking ASC NULLS LAST, orden ASC NULLS LAST
        )
        SELECT
          titulo, skuid, plataforma, fabricante, valoracion_raw, ventas_raw
        FROM dedup
        LIMIT ${limit}
      `

      const rows = await prisma.$queryRawUnsafe<{
        titulo: string; skuid: string; plataforma: string; fabricante: string
        valoracion_raw: string | null; ventas_raw: string | null
      }[]>(sql, ...p)

      const parseRating = (input: string | null | undefined): number => {
        if (!input) return 0
        const v = Number.parseFloat(String(input).replace(",", ".").replace(/[^0-9.]/g, ""))
        if (!Number.isFinite(v)) return 0
        if (v < 0) return 0
        if (v > 5) return 5
        return v
      }

      const parseSales = (input: string | null | undefined): number => {
        if (!input) return 0
        const raw = String(input).trim().toLowerCase().replace(/\./g, "").replace(/,/g, ".")
        const kMatch = raw.match(/([0-9]+(?:\.[0-9]+)?)\s*k\+?/)
        if (kMatch) {
          const base = Number.parseFloat(kMatch[1])
          return Number.isFinite(base) ? Math.round(base * 1000) : 0
        }
        const plusMatch = raw.match(/([0-9]+)\s*\+/)
        if (plusMatch) return Number.parseInt(plusMatch[1], 10) || 0
        const numMatch = raw.match(/([0-9]+)/)
        if (numMatch) return Number.parseInt(numMatch[1], 10) || 0
        return 0
      }

      const parsed = rows.map(r => ({
        titulo: r.titulo,
        skuid: r.skuid,
        plataforma: r.plataforma,
        fabricante: r.fabricante,
        valoracion: parseRating(r.valoracion_raw),
        ventas: parseSales(r.ventas_raw),
      }))

      const maxVentas = parsed.reduce((m, r) => Math.max(m, r.ventas), 0)
      const scored = parsed.map(r => {
        const salesNorm = maxVentas > 0 ? r.ventas / maxVentas : 0
        const ratingNorm = r.valoracion > 0 ? r.valoracion / 5 : 0
        const score = ((salesNorm * 0.65) + (ratingNorm * 0.35)) * 100
        return { ...r, score: Math.round(score * 100) / 100 }
      })

      const rankByScore = [...scored]
        .sort((a, b) => (b.score - a.score) || (b.ventas - a.ventas) || (b.valoracion - a.valoracion) || a.titulo.localeCompare(b.titulo))
        .map((r, i) => ({ ...r, rank: i + 1 }))

      const sorted = [...rankByScore].sort((a, b) => {
        let cmp = 0
        if (sortBy === "valoracion") cmp = a.valoracion - b.valoracion
        else if (sortBy === "ventas") cmp = a.ventas - b.ventas
        else if (sortBy === "titulo") cmp = a.titulo.localeCompare(b.titulo)
        else cmp = a.score - b.score
        return sortDir === "asc" ? cmp : -cmp
      })

      return NextResponse.json(sorted)
    }

    // ── assortment ────────────────────────────────────────
    if (action === "assortment") {
      const limit    = Math.min(1000, parseInt(searchParams.get("limit") || "500", 10))
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const show     = searchParams.get("show") || "all"
      const p: unknown[] = [dateParam]
      let w = `DATE(fecha) = $1::date AND titulo IS NOT NULL AND precio_venta IS NOT NULL`
      w += fabricanteNotMarcaLocalSql()
      if (channel)  { p.push(channel);  w += ` AND retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country), p, category) }
      w += countrySqlCondition(p, country)
      w += marcaFilter(p)
      const showFilter = show === "newsan" ? `ps.abbott_present = TRUE`
                       : show === "gaps"   ? `ps.abbott_present = FALSE`
                       : `TRUE`
      const sql = `
        WITH data AS (
          SELECT DISTINCT ON (id, marca)
            id, titulo, marca, categoria, retail, fabricante,
            ROUND(precio_venta::numeric, 0) AS precio_venta
          FROM eci.sos
          WHERE ${w}
          ORDER BY id, marca, ranking::numeric ASC NULLS LAST
        ),
        product_summary AS (
          SELECT
            id,
            MAX(titulo) AS producto,
            MAX(marca) AS marca,
            MAX(categoria) AS categoria,
            MAX(retail) AS retail,
            COUNT(DISTINCT marca) AS total_sellers,
            MAX(CASE WHEN ${ABBOTT_LIKE} THEN precio_venta END) AS newsan_price,
            MIN(CASE WHEN NOT (${ABBOTT_LIKE}) THEN precio_venta END) AS comp_min_price,
            MAX(CASE WHEN NOT (${ABBOTT_LIKE}) THEN precio_venta END) AS comp_max_price,
            BOOL_OR(${ABBOTT_LIKE}) AS abbott_present,
            MIN(precio_venta) AS min_price
          FROM data
          GROUP BY id
        ),
        with_tier AS (
          SELECT *,
            NTILE(3) OVER (PARTITION BY categoria ORDER BY min_price) AS tier_num
          FROM product_summary
        )
        SELECT
          id, producto, marca, categoria AS subcategoria, retail AS plataforma,
          total_sellers, newsan_price, comp_min_price, comp_max_price, abbott_present AS newsan_present,
          CASE tier_num WHEN 1 THEN 'Entry' WHEN 2 THEN 'Mid' ELSE 'Premium' END AS tier
        FROM with_tier ps
        WHERE ${showFilter}
        ORDER BY categoria, marca, producto
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; producto: string; marca: string; subcategoria: string; plataforma: string
        total_sellers: number; newsan_price: number | null; comp_min_price: number | null
        comp_max_price: number | null; newsan_present: boolean; tier: string
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:             r.id,
        producto:       r.producto,
        marca:          r.marca,
        subcategoria:   r.subcategoria,
        plataforma:     r.plataforma,
        total_sellers:  Number(r.total_sellers),
        newsan_price:   r.newsan_price    != null ? Number(r.newsan_price)    : null,
        comp_min_price: r.comp_min_price  != null ? Number(r.comp_min_price)  : null,
        comp_max_price: r.comp_max_price  != null ? Number(r.comp_max_price)  : null,
        newsan_present: Boolean(r.newsan_present),
        tier:           r.tier,
      })))
    }

    // ── buybox ────────────────────────────────────────────
    if (action === "buybox") {
      const limit = Math.min(500, parseInt(searchParams.get("limit") || "100", 10))
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const show = searchParams.get("show") || "all"
      const p: unknown[] = [dateParam]
      let w = `DATE(fecha) = $1::date AND ranking IS NOT NULL AND id IS NOT NULL AND precio_venta IS NOT NULL`
      w += fabricanteNotMarcaLocalSql()
      w += ` AND (retail ILIKE '%MERCADO LIBRE%' OR retail ILIKE '%AMAZON%')`
      if (channel)  { p.push(channel);  w += ` AND retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country), p, category) }
      w += countrySqlCondition(p, country)
      const showFilter = show === "wins"  ? `(${ABBOTT_LIKE.replace('fabricante', 'w.winner_fabricante')})`
                       : show === "loses" ? `s.abbott_price IS NOT NULL AND NOT (${ABBOTT_LIKE.replace('fabricante', 'w.winner_fabricante')})`
                       : show === "gaps"  ? `s.abbott_price IS NULL`
                       : `TRUE`
      const sql = `
        WITH normalized AS (
          SELECT
            id, titulo, marca, categoria, retail,
            precio_venta::numeric AS precio_venta,
            precio_neto::numeric AS precio_neto,
            descuento::numeric AS descuento,
            ranking::numeric AS ranking,
            fabricante, url_producto
          FROM eci.sos WHERE ${w}
        ),
        winner AS (
          SELECT DISTINCT ON (id)
            id,
            MAX(titulo) OVER (PARTITION BY id) AS titulo,
            MAX(marca) OVER (PARTITION BY id) AS marca,
            MAX(categoria) OVER (PARTITION BY id) AS categoria,
            MAX(retail) OVER (PARTITION BY id) AS retail,
            marca AS winner_seller,
            fabricante AS winner_fabricante,
            ROUND(precio_venta, 0) AS winner_price,
            ROUND(precio_neto, 0) AS winner_precio_original,
            ROUND(descuento, 1) AS winner_descuento,
            url_producto AS winner_url,
            ranking AS winner_ranking
          FROM normalized
          ORDER BY id, ranking ASC NULLS LAST, precio_venta ASC
        ),
        stats AS (
          SELECT
            id,
            COUNT(DISTINCT marca) AS total_sellers,
            MAX(CASE WHEN ${ABBOTT_LIKE} THEN ROUND(precio_venta, 0) END) AS abbott_price,
            MIN(CASE WHEN ${ABBOTT_LIKE} THEN ranking END) AS abbott_ranking
          FROM normalized
          GROUP BY id
        )
        SELECT
          w.id, w.titulo AS producto, w.marca, w.categoria AS subcategoria, w.retail AS plataforma,
          w.winner_seller, w.winner_fabricante, w.winner_price, w.winner_precio_original,
          w.winner_descuento, w.winner_url, w.winner_ranking,
          s.total_sellers, s.abbott_price AS newsan_price, s.abbott_ranking AS newsan_ranking,
          (s.abbott_price IS NOT NULL) AS newsan_present,
          (${ABBOTT_LIKE.replace('fabricante', 'w.winner_fabricante')}) AS newsan_wins
        FROM winner w
        JOIN stats s ON s.id = w.id
        WHERE ${showFilter}
        ORDER BY w.winner_ranking ASC NULLS LAST
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; producto: string; marca: string; subcategoria: string; plataforma: string
        winner_seller: string; winner_fabricante: string; winner_price: number
        winner_precio_original: number; winner_descuento: number; winner_url: string
        winner_ranking: number; total_sellers: number
        newsan_price: number | null; newsan_ranking: number | null
        newsan_present: boolean; newsan_wins: boolean
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:                     r.id,
        producto:               r.producto,
        marca:                  r.marca,
        subcategoria:           r.subcategoria,
        plataforma:             r.plataforma,
        winner_seller:          r.winner_seller?.trim() ? r.winner_seller : "sin informacion",
        winner_price:           Number(r.winner_price),
        winner_precio_original: r.winner_precio_original != null ? Number(r.winner_precio_original) : null,
        winner_descuento:       r.winner_descuento != null ? Number(r.winner_descuento) : null,
        winner_envio:           null,
        winner_url:             r.winner_url,
        winner_ranking:         Number(r.winner_ranking),
        total_sellers:          Number(r.total_sellers),
        newsan_price:           r.newsan_price   != null ? Number(r.newsan_price)   : null,
        newsan_ranking:         r.newsan_ranking != null ? Number(r.newsan_ranking) : null,
        newsan_envio:           null,
        newsan_cuotas:          null,
        newsan_present:         Boolean(r.newsan_present),
        newsan_wins:            Boolean(r.newsan_wins),
      })))
    }

    // ── buybox_lost ───────────────────────────────────────
    if (action === "buybox_lost") {
      const limit = Math.min(500, parseInt(searchParams.get("limit") || "200", 10))
      const p: unknown[] = [limit]
      let channelSql  = ""
      let categorySql = ""
      let countrySql  = ""
      const buyboxRetailSql = `AND (s.retail ILIKE '%MERCADO LIBRE%' OR s.retail ILIKE '%AMAZON%')`
      if (channel)  { p.push(channel);  channelSql  = `AND s.retail = $${p.length}` }
      if (category) { categorySql = categorySqlCondition(categoryFilterColumnByCountry(country, "s"), p, category).trim() }
      countrySql = countrySqlCondition(p, country, "s.pais").trim()
      let mfBuybox = ""
      if (segmento || mercado) {
        let sub = `AND s.fabricante IN (SELECT DISTINCT mf2.fabricante FROM eci.marca_fabricante mf2 WHERE 1=1`
        if (segmento) { p.push(segmento); sub += ` AND mf2.segmento = $${p.length}` }
        if (mercado)  { p.push(mercado);  sub += ` AND mf2.mercado = $${p.length}` }
        sub += ")"
        mfBuybox = sub
      }

      const sql = `
        WITH
        latest_date AS (
          SELECT MAX(DATE(s.fecha)) AS max_date
          FROM eci.sos s
          WHERE s.id IS NOT NULL AND s.precio_venta IS NOT NULL AND s.ranking IS NOT NULL
            ${fabricanteNotMarcaLocalSql("s.fabricante")}
            ${buyboxRetailSql} ${channelSql} ${categorySql} ${countrySql} ${mfBuybox}
        ),
        abbott_present_7d AS (
          SELECT DISTINCT s.id
          FROM eci.sos s, latest_date
          WHERE s.fecha >= latest_date.max_date - INTERVAL '6 days'
            AND s.fecha < latest_date.max_date + INTERVAL '1 day'
            AND s.id IS NOT NULL AND s.precio_venta IS NOT NULL AND s.ranking IS NOT NULL
            AND ${ABBOTT_LIKE.replace('fabricante', 's.fabricante')}
            ${fabricanteNotMarcaLocalSql("s.fabricante")}
            ${buyboxRetailSql} ${channelSql} ${categorySql} ${countrySql} ${mfBuybox}
        ),
        raw_latest AS (
          SELECT
            s.id, s.titulo, s.marca, s.categoria, s.retail, s.fabricante, s.ean,
            s.precio_venta::numeric AS precio_venta,
            s.ranking::numeric AS ranking,
            s.url_producto,
            ROW_NUMBER() OVER (
              PARTITION BY s.id
              ORDER BY s.ranking::numeric ASC NULLS LAST, s.precio_venta::numeric ASC
            ) AS rn
          FROM eci.sos s, latest_date
          WHERE DATE(s.fecha) = latest_date.max_date
            AND s.id IS NOT NULL AND s.precio_venta IS NOT NULL AND s.ranking IS NOT NULL
            ${fabricanteNotMarcaLocalSql("s.fabricante")}
            ${buyboxRetailSql} ${channelSql} ${categorySql} ${countrySql} ${mfBuybox}
        ),
        latest_winners AS (
          SELECT id, titulo AS producto, marca, categoria AS subcategoria,
                 retail AS plataforma, marca AS winner_seller,
                 precio_venta AS winner_price, url_producto AS winner_url, ean
          FROM raw_latest WHERE rn = 1
        ),
        abbott_latest AS (
          SELECT id, ROUND(MAX(precio_venta), 0) AS newsan_price
          FROM raw_latest
          WHERE ${ABBOTT_LIKE.replace('fabricante', 'fabricante')}
          GROUP BY id
        )
        SELECT
          lw.id, lw.producto, lw.marca, lw.subcategoria, lw.plataforma,
          lw.winner_seller,
          ROUND(lw.winner_price, 0) AS winner_price,
          lw.winner_url,
          al.newsan_price,
          FALSE AS newsan_wins,
          (SELECT max_date::text FROM latest_date) AS latest_date,
          COALESCE(lw.ean, pm.ean) AS ean,
          pm.local_sku, pm.asin, pm.meli_id, pm.sap_sku
        FROM abbott_present_7d ap
        JOIN latest_winners lw ON lw.id = ap.id
        LEFT JOIN abbott_latest al ON al.id = ap.id
        LEFT JOIN eci.products_master pm ON pm.ean = COALESCE(lw.ean, lw.id::text)
        ORDER BY ROUND(lw.winner_price, 0) DESC NULLS LAST
        LIMIT $1
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; producto: string; marca: string; subcategoria: string; plataforma: string
        winner_seller: string; winner_price: number; winner_url: string | null
        newsan_price: number | null; newsan_wins: boolean; latest_date: string
        ean: string | null; local_sku: string | null; asin: string | null
        meli_id: string | null; sap_sku: string | null
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:            r.id,
        producto:      r.producto,
        marca:         r.marca,
        subcategoria:  r.subcategoria,
        plataforma:    r.plataforma,
        winner_seller: r.winner_seller?.trim() ? r.winner_seller : "sin informacion",
        winner_price:  Number(r.winner_price),
        winner_envio:  null,
        winner_url:    r.winner_url,
        newsan_price:  r.newsan_price != null ? Number(r.newsan_price) : null,
        newsan_wins:   Boolean(r.newsan_wins),
        latest_date:   r.latest_date,
        ean:           r.ean,
        sku:           r.local_sku || r.sap_sku,
        meli_id:       r.meli_id,
        asin:          r.asin,
      })))
    }

    // ── price index ───────────────────────────────────────
    if (action === "price_index") {
      const limit    = Math.min(500, parseInt(searchParams.get("limit") || "200", 10))
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const show     = searchParams.get("show") || "newsan"
      const p: unknown[] = [dateParam]
      let w = `DATE(fecha) = $1::date AND precio_venta IS NOT NULL AND id IS NOT NULL`
      w += fabricanteNotMarcaLocalSql()
      if (channel)  { p.push(channel);  w += ` AND retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnByCountry(country), p, category) }
      w += countrySqlCondition(p, country)
      w += marcaFilter(p)
      const showFilter = show === "newsan" ? "AND abbott_price IS NOT NULL"
                       : show === "gaps"   ? "AND abbott_price IS NULL"
                       : ""
      const sql = `
        WITH normalized AS (
          SELECT id, titulo, marca, categoria, retail, fabricante,
            precio_venta::numeric AS precio_venta
          FROM eci.sos WHERE ${w}
        ),
        base AS (
          SELECT
            id,
            MAX(titulo) AS titulo,
            MAX(marca) AS marca,
            MAX(categoria) AS categoria,
            MAX(retail) AS retail,
            ROUND(AVG(precio_venta), 0) AS avg_price,
            ROUND(MIN(precio_venta), 0) AS min_price,
            ROUND(AVG(CASE WHEN ${ABBOTT_LIKE} THEN precio_venta END), 0) AS abbott_price,
            ROUND(AVG(CASE WHEN NOT (${ABBOTT_LIKE}) THEN precio_venta END), 0) AS comp_avg_price,
            ROUND(MIN(CASE WHEN NOT (${ABBOTT_LIKE}) THEN precio_venta END), 0) AS comp_min_price,
            COUNT(DISTINCT CASE WHEN NOT (${ABBOTT_LIKE}) THEN marca END) AS competitor_count
          FROM normalized
          GROUP BY id
        )
        SELECT *,
          ROUND((abbott_price / NULLIF(comp_avg_price, 0)) * 100, 1) AS price_index
        FROM base
        WHERE avg_price IS NOT NULL ${showFilter}
        ORDER BY
          CASE WHEN abbott_price IS NOT NULL THEN 0 ELSE 1 END,
          (abbott_price / NULLIF(comp_avg_price, 0)) * 100 DESC NULLS LAST
        LIMIT ${limit}
      `
      const rows = await prisma.$queryRawUnsafe<{
        id: string; titulo: string; marca: string; categoria: string; retail: string
        avg_price: number; min_price: number
        abbott_price: number | null; comp_avg_price: number | null; comp_min_price: number | null
        competitor_count: number; price_index: number | null
      }[]>(sql, ...p)
      return NextResponse.json(rows.map(r => ({
        id:               r.id,
        producto:         r.titulo,
        marca:            r.marca,
        subcategoria:     r.categoria,
        plataforma:       r.retail,
        avg_price:        Number(r.avg_price),
        min_price:        Number(r.min_price),
        newsan_price:     r.abbott_price    != null ? Number(r.abbott_price)    : null,
        comp_avg_price:   r.comp_avg_price  != null ? Number(r.comp_avg_price)  : null,
        comp_min_price:   r.comp_min_price  != null ? Number(r.comp_min_price)  : null,
        competitor_count: Number(r.competitor_count),
        newsan_cuotas:    null,
        price_index:      r.price_index     != null ? Number(r.price_index)     : null,
      })))
    }

    // ── pricing live ──────────────────────────────────────
    // ── debug: inspect pricing DB state ─────────────────
    if (action === "debug_pricing") {
      const dateParam = searchParams.get("date") || new Date().toISOString().split("T")[0]
      const info: Record<string, unknown> = { date_queried: dateParam }

      // Real eci.sos columns and stats
      const sosCols = await prisma.$queryRawUnsafe<{ column_name: string }[]>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema='eci' AND table_name='sos' ORDER BY ordinal_position`
      )
      info.sos_columns = sosCols.map(c => c.column_name)
      const sosStats = await prisma.$queryRawUnsafe<{ total: number; date_match: number; with_price: number }[]>(
        `SELECT COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE fecha::date = $1::date)::int AS date_match,
           COUNT(*) FILTER (WHERE fecha::date = $1::date
             AND COALESCE(precio_venta::numeric,0) > 0)::int AS with_price
         FROM eci.sos`,
        dateParam
      )
      info.sos_stats = sosStats[0]
      const sosDates = await prisma.$queryRawUnsafe<{ min_f: string; max_f: string }[]>(
        `SELECT MIN(fecha)::text AS min_f, MAX(fecha)::text AS max_f FROM eci.sos`
      )
      info.sos_date_range = sosDates[0]
      const sample = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT * FROM eci.sos WHERE fecha::date = $1::date LIMIT 1`, dateParam
      )
      info.sos_sample = sample[0] ?? null
      return NextResponse.json(info)
    }

    // Amazon México trae seller vacío en eci.sos: se completa con el Excel de
    // base_prov/amz de ese día (cruce por fecha + id), igual que la regla 1P/3P de SOS.
    const amazonExcelSeller = (date: string, retail: unknown, pais: unknown, id: unknown): string | null => {
      if (String(retail ?? "").trim().toUpperCase() !== "AMAZON" || !isMexicoCountry(String(pais ?? ""))) return null
      try {
        return amazonSellerFor(date, id)
      } catch (e) {
        console.warn("[api/sos] no se pudo leer base_prov/amz para el seller de Amazon", e)
        return null
      }
    }

    // ── pricing filter options (fabricantes + sellers) for the selected day ──
    if (action === "pricing_filters") {
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const p: unknown[] = [dateParam]
      let w = `fecha::date = $1::date AND id IS NOT NULL`
      w += fabricanteNotMarcaLocalSql()
      if (channel)  { p.push(channel);  w += ` AND retail = $${p.length}` }
      if (category) { w += categorySqlCondition(categoryFilterColumnForSource(country, "base"), p, category) }
      w += countrySqlCondition(p, country)
      w += marcaFilter(p)
      const rawRows = await prisma.$queryRawUnsafe<{ fabricante: string | null; seller: string | null; amz_id: string | null; pais: string | null }[]>(`
        SELECT DISTINCT
          CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT'
               ELSE COALESCE(fabricante,'DESCONOCIDO') END AS fabricante,
          NULLIF(NULLIF(TRIM(seller),''),'false') AS seller,
          CASE WHEN UPPER(TRIM(retail)) = 'AMAZON' AND NULLIF(NULLIF(TRIM(seller),''),'false') IS NULL THEN id::text END AS amz_id,
          CASE WHEN UPPER(TRIM(retail)) = 'AMAZON' AND NULLIF(NULLIF(TRIM(seller),''),'false') IS NULL THEN pais END AS pais
        FROM eci.sos
        WHERE ${w}
      `, ...p)
      const rows = rawRows.map(r => ({
        fabricante: r.fabricante,
        seller: r.seller ?? (r.amz_id ? amazonExcelSeller(dateParam, "AMAZON", r.pais, r.amz_id) : null),
      }))
      return NextResponse.json({
        fabricantes: uniqueNonEmpty(rows.map(r => r.fabricante || "")),
        sellers:     uniqueNonEmpty(rows.map(r => r.seller || "")),
        pairs:       Array.from(new Map(rows
          .filter(r => r.fabricante)
          .map(r => ({ fabricante: r.fabricante as string, seller: r.seller ? r.seller.trim() : null }))
          .map(r => [`${r.fabricante}|||${r.seller ?? ""}`, r] as const)).values()),
      })
    }

    if (action === "pricing") {
      const limit = Math.min(500, parseInt(searchParams.get("limit") || "100", 10))
      const dateParam = searchParams.get("date") || endDate || new Date().toISOString().split("T")[0]
      const vendors = searchParams.getAll("vendor").map(v => v.trim()).filter(Boolean)

      // Some sources store discount as fraction (0.05) while UI expects percent (5).
      const normalizeDiscountPercent = (raw: unknown): number => {
        const v = Number(raw ?? 0)
        if (!Number.isFinite(v)) return 0
        const pct = v > 0 && v < 1 ? v * 100 : v
        return Math.round(pct * 10) / 10
      }

      // Shared row mapper for direct eci.sos rows
      function mapRow(r: Record<string, unknown>) {
        const pv = Number(r.precio_venta ?? 0)
        const pn = Number(r.precio_neto ?? r.precio ?? 0)
        return {
          id:                       r.id,
          producto:                 r.producto ?? r.titulo,
          marca:                    r.marca,
          country:                  r.pais,
          seller:                   r.seller ?? amazonExcelSeller(dateParam, r.plataforma ?? r.retail, r.pais, r.id),
          plataforma:               r.plataforma ?? r.retail,
          subcategoria:             r.subcategoria ?? r.categoria,
          fabricante:               r.fabricante,
          precio_venta:             pv > 0 ? pv : pn,
          precio:                   Math.max(pv, pn) || null,
          descuento:                normalizeDiscountPercent(r.descuento),
          cuotas_sin_interes:       null,
          tiene_cuotas_sin_interes: null,
          detalle_cuotas:           null,
          oferta_relampago:         null,
          cupon:                    null,
          full_ml:                  null,
          envio:                    null,
          tienda_oficial:           null,
          url_producto:             r.url_producto,
          promocion:                r.promocion,
          presentacion:             r.presentacion,
        }
      }

      const p2: unknown[] = [dateParam]
      let w2 = `fecha::date = $1::date AND id IS NOT NULL`
      w2 += fabricanteNotMarcaLocalSql()
      if (channel)  { p2.push(channel);  w2 += ` AND retail = $${p2.length}` }
      if (category) { w2 += categorySqlCondition(categoryFilterColumnForSource(country, "base"), p2, category) }
      w2 += countrySqlCondition(p2, country)
      let sellerCond2 = ""
      if (seller) {
        p2.push(seller)
        sellerCond2 = ` AND (CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT' ELSE COALESCE(fabricante,'DESCONOCIDO') END) = $${p2.length}`
      }
      if (vendors.length) {
        p2.push(vendors)
        const vendorIdx = p2.length
        // Los sellers de Amazon vienen del Excel: se filtran por los ids que ese día tienen ese seller.
        let amazonIds: string[] = []
        try { amazonIds = amazonIdsForSellers(dateParam, vendors) } catch { amazonIds = [] }
        if (amazonIds.length) {
          p2.push(amazonIds)
          sellerCond2 += ` AND (TRIM(seller) = ANY($${vendorIdx}::text[]) OR (UPPER(TRIM(retail)) = 'AMAZON' AND NULLIF(NULLIF(TRIM(seller),''),'false') IS NULL AND UPPER(TRIM(id::text)) = ANY($${p2.length}::text[])))`
        } else {
          sellerCond2 += ` AND TRIM(seller) = ANY($${vendorIdx}::text[])`
        }
      }
      const mfCond2 = marcaFilter(p2)
      const sqlDirect = `
        SELECT DISTINCT ON (
          id,
          retail,
          CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT'
               ELSE COALESCE(fabricante,'DESCONOCIDO') END
        )
          id,
          titulo AS producto,
          marca,
          pais,
          NULLIF(NULLIF(TRIM(seller),''),'false') AS seller,
          retail AS plataforma,
          categoria AS subcategoria,
          CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT'
               ELSE COALESCE(fabricante,'DESCONOCIDO') END AS fabricante,
          COALESCE(precio_venta::numeric,0) AS precio_venta,
          COALESCE(precio_neto::numeric, 0) AS precio_neto,
          COALESCE(descuento::numeric,   0) AS descuento,
          url_producto,
          presentacion,
          promocion
        FROM eci.sos
        WHERE ${w2} ${sellerCond2}${mfCond2}
        ORDER BY
          id,
          retail,
          CASE WHEN UPPER(fabricante) LIKE '%ABBOT%' THEN 'ABBOTT'
               ELSE COALESCE(fabricante,'DESCONOCIDO') END,
          ranking::numeric ASC NULLS LAST,
          orden::numeric ASC NULLS LAST,
          GREATEST(COALESCE(precio_venta::numeric,0), COALESCE(precio_neto::numeric,0)) DESC
        LIMIT ${limit}
      `
      const rowsDirect = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(sqlDirect, ...p2)
      return NextResponse.json(rowsDirect.map(mapRow))
    }

    // ── marca_fabricante ──────────────────────────────────
    if (action === "marca_fabricante") {
      const p: unknown[] = []
      let w = "1=1"
      if (segmento) { p.push(segmento); w += ` AND mf.segmento = $${p.length}` }
      if (mercado)  { p.push(mercado);  w += ` AND mf.mercado = $${p.length}` }
      const sql = `
        SELECT mf.marca, mf.fabricante, mf.segmento, mf.mercado
        FROM eci.marca_fabricante mf
        WHERE ${w}
        ORDER BY mf.marca
        LIMIT 500
      `
      const rows = await prisma.$queryRawUnsafe<{
        marca: string; fabricante: string
        segmento: string | null; mercado: string | null
      }[]>(sql, ...p)
      return NextResponse.json(rows)
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Internal error"
    const isTimeout = message.includes("timed out") || message.includes("timeout") || message.includes("FATAL") || message.includes("too many")
    console.error(`[api/sos] Error (${isTimeout ? "timeout" : "error"}):`, message)

    const safeArrayActions = new Set([
      "sellers_list", "fabricantes_inv", "channels", "countries",
      "segmentos", "mercados", "sellers", "brands", "titulos", "trend", "by_channel",
      "rank_sellers", "rank_brands", "rank_titulos", "rank_trend", "rank_by_channel",
      "ranking", "bestsellers", "inventory", "catalog_content", "assortment", "buybox",
      "buybox_lost", "price_index", "pricing",
    ])

    if (action === "dates") {
      return NextResponse.json({ min: "", max: "" }, { status: 503, headers: isTimeout ? { "Retry-After": "60" } : {} })
    }

    if (safeArrayActions.has(action)) {
      return NextResponse.json([], { status: 503, headers: isTimeout ? { "Retry-After": "60" } : {} })
    }

    return NextResponse.json({ error: isTimeout ? "Database unavailable - retry in 60 seconds" : message }, { status: isTimeout ? 503 : 500 })
  }
}

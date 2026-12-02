import fs from "node:fs"
import path from "node:path"
import * as XLSX from "xlsx"
import fallbackRowsJson from "@/data/mx-provider-rows.json"
import coFallbackRowsJson from "@/data/co-provider-rows.json"

const PROVIDER_CONFIG = {
  MX: {
    baseDir: "base_prov",
    dirs: ["amz", "ml", "heb", "sams", "guadalajara", "walmart"],
    retailByDir: {} as Record<string, string>,
  },
  CO: {
    baseDir: "base_prov_co",
    dirs: ["cruz_verde", "farmatodo", "larebaja", "rappi", "unidroga"],
    retailByDir: {
      cruz_verde: "CRUZ VERDE",
      farmatodo: "FARMATODO",
      larebaja: "LA REBAJA",
      rappi: "RAPPI",
      unidroga: "UNIDROGA",
    } as Record<string, string>,
  },
} as const

type ProviderCountry = keyof typeof PROVIDER_CONFIG

const XLSX_API: {
  readFile: (path: string) => { SheetNames: string[]; Sheets: Record<string, unknown> }
  utils: { sheet_to_json: <T>(sheet: unknown, opts?: Record<string, unknown>) => T[] }
  SSF: { parse_date_code: (v: number) => { y: number; m: number; d: number } | null }
} = ((XLSX as unknown as { default?: unknown }).default ?? XLSX) as unknown as {
  readFile: (path: string) => { SheetNames: string[]; Sheets: Record<string, unknown> }
  utils: { sheet_to_json: <T>(sheet: unknown, opts?: Record<string, unknown>) => T[] }
  SSF: { parse_date_code: (v: number) => { y: number; m: number; d: number } | null }
}

export interface MxProviderRow {
  fecha: string
  retail: string
  titulo: string
  marca: string
  ean: string
  categoria: string
  posicion: number | null
  seller: string
  ventas: number
  valoracion: number
  reviews: number
  img_count: number
  video_count: number
  bullet_points: number
  title_count_characters: number
  count_character_desc: number
  description: string
  url_imagen: string
  url_producto: string
  disponibilidad: string
  disponible: boolean
  codigosPostales: Record<string, boolean>
}

function normalizeProviderCountry(country?: string | null): ProviderCountry {
  const raw = String(country || "MX").trim().toUpperCase()
  if (raw === "CO" || raw === "COL" || raw === "COLOMBIA") return "CO"
  return "MX"
}

function hasProviderBase(root: string, country: ProviderCountry): boolean {
  const config = PROVIDER_CONFIG[country]
  return config.dirs.some(dir => fs.existsSync(path.join(root, config.baseDir, dir)))
}

function candidateRoots(): string[] {
  const c = [
    process.cwd(),
    process.env.INIT_CWD || "",
    process.env.PWD || "",
  ].filter(Boolean)

  try {
    if (typeof __dirname === "string" && __dirname) c.push(__dirname)
  } catch {
    // Ignore environments where __dirname is unavailable
  }

  const out: string[] = []
  const seen = new Set<string>()
  for (const start of c) {
    let cur = path.resolve(start)
    while (true) {
      if (!seen.has(cur)) {
        seen.add(cur)
        out.push(cur)
      }
      const parent = path.dirname(cur)
      if (parent === cur) break
      cur = parent
    }
  }

  return out
}

function resolveProviderBaseDir(country: ProviderCountry): string {
  const config = PROVIDER_CONFIG[country]
  for (const root of candidateRoots()) {
    if (hasProviderBase(root, country)) {
      return path.join(root, config.baseDir)
    }
  }
  return path.join(process.cwd(), config.baseDir)
}

function normalizeDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10)
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX_API.SSF.parse_date_code(value)
    if (parsed) {
      const d = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d))
      return d.toISOString().slice(0, 10)
    }
  }

  const str = String(value ?? "").trim()
  if (!str) return null

  const asNum = Number(str)
  if (Number.isFinite(asNum) && String(asNum) === str) {
    const parsed = XLSX_API.SSF.parse_date_code(asNum)
    if (parsed) {
      const d = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d))
      return d.toISOString().slice(0, 10)
    }
  }

  const d = new Date(str)
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10)
  return null
}

function normalizeRetail(value: unknown): string {
  const raw = String(value ?? "").trim().toUpperCase()
  if (!raw) return ""
  if (raw === "ML" || raw.includes("MERCADO")) return "MERCADO LIBRE"
  if (raw.includes("AMAZON")) return "AMAZON"
  if (raw === "SAMS" || raw.includes("SAM'S") || raw.includes("SAMS CLUB")) return "SAMS CLUB"
  if (raw === "HEB" || raw.includes("H-E-B")) return "HEB"
  return raw
}

function readTextField(row: Record<string, unknown>, keys: string[]): string {
  return String(readField(row, keys) ?? "").trim()
}

function parseVentas(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value)
  const raw = String(value ?? "").trim().toLowerCase()
  if (!raw || raw === "-") return 0

  const km = raw.match(/(\d+(?:[.,]\d+)?)\s*k/)
  if (km) {
    const n = Number.parseFloat(km[1].replace(",", "."))
    return Number.isFinite(n) ? Math.round(n * 1000) : 0
  }

  const m = raw.match(/(\d+(?:[.,]\d+)?)/)
  if (!m) return 0
  const n = Number.parseFloat(m[1].replace(",", "."))
  return Number.isFinite(n) ? Math.round(n) : 0
}

function parseValoracion(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, Math.min(5, value))
  }
  const raw = String(value ?? "").trim().replace(",", ".")
  if (!raw || raw === "-") return 0
  const n = Number.parseFloat(raw)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(5, n))
}

function parseIntegerField(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value))
  const raw = String(value ?? "").trim()
  if (!raw || raw === "-") return 0
  const digits = raw.replace(/\D/g, "")
  if (!digits) return 0
  const n = Number.parseInt(digits, 10)
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

function normalizeHeaderKey(value: string): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
}

function readField(row: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(row, key)) return row[key]
  }

  const normalizedTargets = new Set(keys.map(normalizeHeaderKey))
  for (const [rowKey, rowValue] of Object.entries(row)) {
    if (normalizedTargets.has(normalizeHeaderKey(rowKey))) return rowValue
  }

  return undefined
}

function isPostalCodeKey(key: string): boolean {
  return /^\d{4,6}$/.test(String(key))
}

function normalizeDisponibilidad(value: unknown): { disponibilidad: string; disponible: boolean } {
  const raw = String(value ?? "").trim().toUpperCase()
  if (raw.includes("NO")) return { disponibilidad: "NO DISPONIBLE", disponible: false }
  return { disponibilidad: "DISPONIBLE", disponible: true }
}

function parsePosicion(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value)
  const n = Number.parseInt(String(value ?? "").trim(), 10)
  return Number.isFinite(n) ? n : null
}

function readExcelFilesFromDir(dirPath: string, retailOverride = ""): MxProviderRow[] {
  if (!fs.existsSync(dirPath)) return []
  const fileNames = fs.readdirSync(dirPath)
    .filter(f => f.toLowerCase().endsWith(".xlsx") && !f.startsWith("~$"))

  const rows: MxProviderRow[] = []

  for (const fileName of fileNames) {
    const fullPath = path.join(dirPath, fileName)
    let wb: { SheetNames: string[]; Sheets: Record<string, unknown> }
    try {
      wb = XLSX_API.readFile(fullPath)
    } catch {
      continue
    }
    const sheetName = wb.SheetNames[0]
    if (!sheetName) continue

    const ws = wb.Sheets[sheetName]
    const data = XLSX_API.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" })

    for (const r of data) {
      const fecha = normalizeDate(readField(r, ["fecha"]))
      const retail = retailOverride || normalizeRetail(readField(r, ["retail"]))
      const titulo = readTextField(r, ["titulo"])
      const ean = readTextField(r, ["EAN", "ean"])
      if (!fecha || !retail || (!titulo && !ean)) continue

      const { disponibilidad, disponible } = normalizeDisponibilidad(readField(r, ["disponibilidad"]))
      const codigosPostales: Record<string, boolean> = {}
      for (const [key, value] of Object.entries(r)) {
        if (isPostalCodeKey(String(key))) {
          const v = String(value || "").trim().toUpperCase()
          codigosPostales[String(key)] = v === "SI" || v === "SÍ" || v === "YES"
        }
      }
      rows.push({
        fecha,
        retail,
        titulo,
        marca: readTextField(r, ["MARCA", "marca"]),
        ean,
        categoria: readTextField(r, ["categoria", "categoría"]),
        posicion: parsePosicion(readField(r, ["posicion", "posición"])),
        seller: readTextField(r, ["seller"]) || "SIN INFORMACION",
        ventas: parseVentas(readField(r, ["ventas"])),
        valoracion: parseValoracion(readField(r, ["valoracion", "valoración"])),
        reviews: parseIntegerField(readField(r, ["reviews"])),
        img_count: parseIntegerField(readField(r, ["img_count"])),
        video_count: parseIntegerField(readField(r, ["video_count"])),
        bullet_points: parseIntegerField(readField(r, ["bullet_points"])),
        title_count_characters: parseIntegerField(readField(r, ["title_count_characters"])),
        count_character_desc: parseIntegerField(readField(r, ["count_character_desc"])),
        description: readTextField(r, ["description", "descripcion", "descripción"]),
        url_imagen: readTextField(r, ["url_imagen", "image_url", "imagen", "image"]),
        url_producto: readTextField(r, ["url_producto"]),
        disponibilidad,
        disponible,
        codigosPostales,
      })
    }
  }

  return rows
}

function enrichProviderRows(rows: MxProviderRow[]): MxProviderRow[] {
  const sorted = [...rows].sort((a, b) => a.fecha.localeCompare(b.fecha))
  const metadataByProduct = new Map<string, Pick<MxProviderRow, "titulo" | "marca" | "categoria">>()

  return sorted.map(row => {
    if (!row.ean) return row

    const key = `${row.retail}|||${row.ean}`
    const previous = metadataByProduct.get(key)
    const enriched = {
      ...row,
      titulo: row.titulo || previous?.titulo || row.ean,
      marca: row.marca || previous?.marca || "",
      categoria: row.categoria || previous?.categoria || "",
    }
    metadataByProduct.set(key, {
      titulo: enriched.titulo,
      marca: enriched.marca,
      categoria: enriched.categoria,
    })
    return enriched
  })
}

export function loadMxProviderRows(country?: string | null): MxProviderRow[] {
  const providerCountry = normalizeProviderCountry(country)
  const config = PROVIDER_CONFIG[providerCountry]
  const baseDir = resolveProviderBaseDir(providerCountry)
  const all = config.dirs.flatMap(dir => readExcelFilesFromDir(path.join(baseDir, dir), config.retailByDir[dir] || ""))
  const fallbackRowsByCountry: Record<ProviderCountry, MxProviderRow[]> = {
    MX: (fallbackRowsJson as unknown as MxProviderRow[]) || [],
    CO: (coFallbackRowsJson as unknown as MxProviderRow[]) || [],
  }
  const baseRows = all.length > 0 ? all : fallbackRowsByCountry[providerCountry]
  const base = enrichProviderRows(baseRows.map(r => ({
    ...r,
    marca: String(r.marca || "").trim(),
    ean: String(r.ean || "").trim(),
    categoria: String(r.categoria || "").trim(),
    bullet_points: Number(r.bullet_points || 0),
    description: String(r.description || "").trim(),
    url_imagen: String(r.url_imagen || "").trim(),
    codigosPostales: r.codigosPostales || {},
  })))
  base.sort((a, b) => {
    if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha)
    if (a.retail !== b.retail) return a.retail.localeCompare(b.retail)
    return a.titulo.localeCompare(b.titulo, "es")
  })
  return base
}

/**
 * Filas de un solo retail de proveedores de México (ej. "amz" → AMAZON), sin leer
 * las demás carpetas. Usa los Excel de base_prov/<dir> o, si no están, el JSON de respaldo.
 */
export function loadMxProviderDirRows(dir: string, retail: string): MxProviderRow[] {
  const rows = readExcelFilesFromDir(path.join(resolveProviderBaseDir("MX"), dir))
  if (rows.length > 0) return rows
  return ((fallbackRowsJson as unknown as MxProviderRow[]) || []).filter(r => r.retail === retail)
}

export function maxMxProviderDate(rows: MxProviderRow[]): string {
  return rows.reduce((max, r) => (r.fecha > max ? r.fecha : max), "")
}

export function minMxProviderDate(rows: MxProviderRow[]): string {
  return rows.reduce((min, r) => (!min || r.fecha < min ? r.fecha : min), "")
}

export function toProviderSkuid(row: MxProviderRow, idx: number): string {
  const base = `${row.retail}|${row.titulo}`
  const hash = Array.from(base).reduce((acc, ch) => ((acc * 31) + ch.charCodeAt(0)) >>> 0, 7)
  const pos = row.posicion ?? idx + 1
  return `${row.retail}-${pos}-${hash.toString(16)}`
}

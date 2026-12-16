// Helpers compartidos por las rutas /api/sos, /api/search, /api/provider y /api/retail-media.

export const PALETTE = ["#003DA5","#00A3E0","#ef4444","#f59e0b","#06b6d4","#84cc16","#ec4899","#14b8a6","#f97316","#8b5cf6"]

const RETAIL_COLORS: Record<string, string> = {
  AMAZON: "#FF9900", FDA: "#00A650", FSP: "#E31837", WALMART: "#0071CE",
  SAMS: "#0060A9", ML: "#FFE600", BENAVIDES: "#E30613", HEB: "#EE2E24",
  INKAFARMA: "#00A651", MIFARMA: "#E4002B", TOTTUS: "#008C45",
  "CRUZ VERDE": "#00963F", FARMATODO: "#0072BC", RAPPI: "#FF441F",
  "DROGUERIA VIRTUAL": "#4A90D9", "REBAJA VIRTUAL": "#FF6B00",
}

export function retailColor(name: string, fallbackIdx: number): string {
  return RETAIL_COLORS[name?.toUpperCase()] || PALETTE[fallbackIdx % PALETTE.length]
}

export function fabricanteNotMarcaLocalSql(columnSql = "fabricante"): string {
  return ` AND COALESCE(UPPER(TRIM(${columnSql})), '') <> 'MARCA LOCAL'`
}

export function uniqueNonEmpty(values: Array<string | null | undefined>): string[] {
  return Array.from(
    new Set(
      values
        .map(v => String(v ?? "").trim())
        .filter(v => v.length > 0)
    )
  ).sort((a, b) => a.localeCompare(b, "es"))
}

/** ?limit= como entero en [1, max]. Un valor no numérico o <= 0 cae al default (se interpola en LIMIT). */
export function parseLimit(searchParams: URLSearchParams, def: number, max: number): number {
  const n = Number.parseInt(searchParams.get("limit") || "", 10)
  return Math.min(max, n > 0 ? n : def)
}

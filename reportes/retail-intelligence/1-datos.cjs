#!/usr/bin/env node
// Paso 1 · Extrae los datos del reporte Retail Intelligence para un país y un mes.
//
//   node reportes/retail-intelligence/1-datos.cjs <CO|MX|PE> <AAAA-MM>
//   node reportes/retail-intelligence/1-datos.cjs <CO|MX|PE> <AAAA-MM> --solo-marcas
//
// Con --solo-marcas no recalcula nada: solo agrega "marcas_busqueda" al JSON que ya existe
// (sirve para sumar ese dato a un mes ya extraído sin mover el resto de los números).
//
// Lee de dos lugares y deja todo en datos/<PAIS>_<AAAA-MM>.json:
//   · la base ECI (eci.sos y eci.search), solo lectura, para el mes pedido y el anterior;
//   · la API del dashboard (si REPORTE_BASE_URL está definido), para registrar los
//     números exactos que muestra la herramienta y compararlos contra la base.

const fs = require("fs")
const path = require("path")
const { Client } = require("pg")
const { ABBOTT, PAISES, FABRICANTES, RETAIL_SEARCH_ALIAS, periodo } = require("./config.cjs")
const { cookieSesion } = require("./lib/sesion.cjs")

const RAIZ = path.resolve(__dirname, "..", "..")
const [, , paisArg, mesArg] = process.argv
const pais = String(paisArg || "").toUpperCase()
if (!PAISES[pais] || !mesArg) {
  console.error("Uso: node reportes/retail-intelligence/1-datos.cjs <CO|MX|PE> <AAAA-MM>")
  process.exit(1)
}
const cfg = PAISES[pais]
const per = periodo(mesArg)
const MESES = { actual: per.actual, anterior: per.anterior }

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL
  const env = fs.readFileSync(path.join(RAIZ, ".env.local"), "utf8")
  const m = env.match(/^DATABASE_URL="?([^"\r\n]+)/m)
  if (!m) throw new Error("No encontré DATABASE_URL en .env.local")
  return m[1]
}

const r1 = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10)
const r2 = v => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100)
const pct = (a, b) => (b > 0 ? (a * 100) / b : null)
const esAbbott = fab => String(fab || "").toUpperCase().includes("ABBOT")
const esMarcaLocal = fab => fab == null || String(fab).trim().toUpperCase() === "MARCA LOCAL"
const nombreFab = fab => {
  if (esAbbott(fab)) return ABBOTT
  const k = String(fab).trim().toUpperCase()
  return FABRICANTES[k] || k.toLowerCase().replace(/(^|[\s-])\S/g, c => c.toUpperCase())
}

/** Ordena por valor descendente y agrega el puesto (rank). */
function ranking(mapa, total, campo = "n") {
  return Array.from(mapa.entries())
    .map(([nombre, v]) => ({ nombre, ...v }))
    .sort((a, b) => b[campo] - a[campo] || a.nombre.localeCompare(b.nombre))
    .map((v, i) => ({ ...v, puesto: i + 1, share: r2(pct(v[campo], total)) }))
}

// ── Vista plataforma (réplica en SQL de lo que calcula el dashboard) ──────
function vistaPlataforma(filas) {
  // filas: { retail, fab, n, p1 } sin marca local ni fabricante nulo
  const porFab = new Map(), porRetail = new Map()
  let totN = 0, totP1 = 0
  for (const f of filas) {
    const fab = nombreFab(f.fab)
    const a = porFab.get(fab) || { n: 0, p1: 0 }
    a.n += f.n; a.p1 += f.p1; porFab.set(fab, a)
    const r = porRetail.get(f.retail) || { n: 0, p1: 0, abbottN: 0, abbottP1: 0 }
    r.n += f.n; r.p1 += f.p1
    if (fab === ABBOTT) { r.abbottN += f.n; r.abbottP1 += f.p1 }
    porRetail.set(f.retail, r)
    totN += f.n; totP1 += f.p1
  }
  const fabricantes = Array.from(porFab.entries()).map(([nombre, v]) => ({
    nombre, n: v.n, p1: v.p1, share_total: r2(pct(v.n, totN)), share_p1: r2(pct(v.p1, totP1)),
  }))
  const conPuesto = campo => [...fabricantes].sort((a, b) => b[campo] - a[campo]).map((f, i) => [f.nombre, i + 1])
  const puestoP1 = new Map(conPuesto("p1")), puestoTotal = new Map(conPuesto("n"))
  for (const f of fabricantes) { f.puesto_p1 = puestoP1.get(f.nombre); f.puesto_total = puestoTotal.get(f.nombre) }
  fabricantes.sort((a, b) => b.p1 - a.p1)
  return {
    listados: totN,
    listados_p1: totP1,
    abbott: fabricantes.find(f => f.nombre === ABBOTT) || null,
    top_p1: fabricantes.slice(0, 10),
    top_total: [...fabricantes].sort((a, b) => b.n - a.n).slice(0, 10),
    por_retail: Array.from(porRetail.entries()).map(([retail, v]) => ({
      retail, nombre: cfg.retailers[retail] || retail,
      listados: v.n, listados_p1: v.p1,
      abbott_share_total: r2(pct(v.abbottN, v.n)), abbott_share_p1: r2(pct(v.abbottP1, v.p1)),
    })).sort((a, b) => (b.abbott_share_p1 ?? 0) - (a.abbott_share_p1 ?? 0)),
  }
}

// ── Estante por categoría (por marca, cada categoría contra su propia base) ──
function categoriaDe(marca) {
  for (const [clave, cat] of Object.entries(cfg.categorias)) {
    for (const regla of cat.marcas) {
      if (regla._re.test(marca)) return { clave, regla }
    }
  }
  return null
}

function vistaCategorias(filasSos) {
  // filasSos: { retail, marca, n, p1, stock, stock_conocido, desc_n, desc_suma }
  const out = {}
  for (const clave of Object.keys(cfg.categorias)) out[clave] = { filas: [] }
  for (const f of filasSos) {
    if (!f.marca) continue
    const hit = categoriaDe(f.marca)
    if (hit) out[hit.clave].filas.push({ ...f, dueno: hit.regla.dueno, marcaNombre: hit.regla.marca })
  }
  const acumular = (mapa, clave, f) => {
    const a = mapa.get(clave) || { n: 0, p1: 0, stock: 0, stock_conocido: 0, desc_n: 0, desc_suma: 0 }
    a.n += f.n; a.p1 += f.p1; a.stock += f.stock; a.stock_conocido += f.stock_conocido
    a.desc_n += f.desc_n; a.desc_suma += f.desc_suma
    mapa.set(clave, a)
  }
  const cerrar = (mapa, totN, totP1) => {
    const lista = Array.from(mapa.entries()).map(([nombre, v]) => ({
      nombre, n: v.n, p1: v.p1,
      share: r2(pct(v.n, totN)), share_p1: r2(pct(v.p1, totP1)),
      en_stock_pct: r1(pct(v.stock, v.stock_conocido)),
      con_descuento_pct: r1(pct(v.desc_n, v.n)),
      descuento_promedio_pct: v.desc_n > 0 ? r1((v.desc_suma / v.desc_n) * 100) : null,
    }))
    const puestoP1 = new Map([...lista].sort((a, b) => b.p1 - a.p1).map((f, i) => [f.nombre, i + 1]))
    lista.sort((a, b) => b.n - a.n)
    lista.forEach((f, i) => { f.puesto = i + 1; f.puesto_p1 = puestoP1.get(f.nombre) })
    return lista
  }
  for (const [clave, cat] of Object.entries(out)) {
    const duenos = new Map(), marcas = new Map(), retails = new Map()
    let totN = 0, totP1 = 0
    for (const f of cat.filas) {
      acumular(duenos, f.dueno, f)
      acumular(marcas, f.marcaNombre, f)
      const r = retails.get(f.retail) || { n: 0, p1: 0, duenos: new Map() }
      r.n += f.n; r.p1 += f.p1; acumular(r.duenos, f.dueno, f)
      retails.set(f.retail, r)
      totN += f.n; totP1 += f.p1
    }
    const listaDuenos = cerrar(duenos, totN, totP1)
    out[clave] = {
      nombre: cfg.categorias[clave].nombre,
      listados: totN,
      listados_p1: totP1,
      abbott: listaDuenos.find(d => d.nombre === ABBOTT) || null,
      duenos: listaDuenos,
      marcas: cerrar(marcas, totN, totP1),
      por_retail: Array.from(retails.entries()).map(([retail, v]) => {
        const ds = cerrar(v.duenos, v.n, v.p1)
        return {
          retail, nombre: cfg.retailers[retail] || retail, listados: v.n, listados_p1: v.p1,
          abbott: ds.find(d => d.nombre === ABBOTT) || null,
          duenos: ds.slice(0, 4),
        }
      }).sort((a, b) => b.listados - a.listados),
    }
  }
  return out
}

// ── Búsqueda por categoría (página 1, sin marca local) ───────────────────
function vistaBusquedas(filasSearch) {
  // filasSearch: { retail, termino, fab, n, p1 } sin marca local
  const resumen = filas => {
    const fabs = new Map(), retails = new Map()
    let totP1 = 0, totN = 0
    for (const f of filas) {
      const fab = nombreFab(f.fab)
      const a = fabs.get(fab) || { n: 0, p1: 0 }
      a.n += f.n; a.p1 += f.p1; fabs.set(fab, a)
      const r = retails.get(f.retail) || { p1: 0, abbottP1: 0 }
      r.p1 += f.p1; if (fab === ABBOTT) r.abbottP1 += f.p1
      retails.set(f.retail, r)
      totP1 += f.p1; totN += f.n
    }
    const lista = ranking(fabs, totP1, "p1").map(f => ({ nombre: f.nombre, p1: f.p1, share_p1: f.share, puesto: f.puesto }))
    return {
      listados_p1: totP1,
      listados: totN,
      abbott: lista.find(f => f.nombre === ABBOTT) || { nombre: ABBOTT, p1: 0, share_p1: totP1 > 0 ? 0 : null, puesto: null },
      top: lista.slice(0, 5),
      abbott_por_retail: Array.from(retails.entries()).map(([retail, v]) => ({
        retail, nombre: cfg.retailers[retail] || retail, share_p1: r2(pct(v.abbottP1, v.p1)),
      })).sort((a, b) => (b.share_p1 ?? 0) - (a.share_p1 ?? 0)),
    }
  }
  const out = {}
  for (const [clave, def] of Object.entries(cfg.busquedas)) {
    out[clave] = { nombre: cfg.categorias[clave].nombre }
    for (const tipo of ["genericos", "marca"]) {
      const terminos = def[tipo] || []
      const set = new Set(terminos)
      const filas = filasSearch.filter(f => set.has(f.termino))
      out[clave][tipo] = {
        terminos,
        ...(terminos.length ? resumen(filas) : { sin_terminos: true }),
        por_termino: terminos.map(t => ({ termino: t, ...resumen(filas.filter(f => f.termino === t)) })),
      }
    }
  }
  return out
}

// ── Búsqueda por marca (todas las páginas y términos), para comparar contra el estante ──
async function marcasBusqueda(db, mes) {
  const filas = (await db.query(
    `SELECT UPPER(TRIM(marca)) AS marca, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE pagina = 1)::int AS p1
     FROM eci.search
     WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3 AND marca IS NOT NULL AND TRIM(marca) <> ''
     GROUP BY 1`,
    [pais, mes.desde, mes.finExclusivo]
  )).rows
  const out = {}
  for (const [clave, cat] of Object.entries(cfg.categorias)) {
    const porMarca = new Map(cat.marcas.map(r => [r.marca, { nombre: r.marca, dueno: r.dueno, n: 0, p1: 0 }]))
    for (const f of filas) {
      // Misma asignación que el estante: la primera regla que coincide, en el orden de config.
      const hit = categoriaDe(f.marca)
      if (!hit || hit.clave !== clave) continue
      const a = porMarca.get(hit.regla.marca)
      a.n += f.n; a.p1 += f.p1
    }
    const lista = [...porMarca.values()].sort((a, b) => b.n - a.n || a.nombre.localeCompare(b.nombre))
    lista.forEach((m, i) => { m.puesto = m.n > 0 ? i + 1 : null })
    out[clave] = lista
  }
  return out
}

// ── API del dashboard (lo que muestra la herramienta) ────────────────────
async function pedirHerramienta(ruta, params) {
  const url = `${process.env.REPORTE_BASE_URL}${ruta}?${new URLSearchParams(params)}`
  let ultimo = ""
  for (let intento = 1; intento <= 4; intento++) {
    try {
      const res = await fetch(url, { headers: { cookie: cookieSesion() }, redirect: "manual" })
      if (res.status === 200) return await res.json()
      ultimo = `respondió ${res.status}`
    } catch (e) {
      ultimo = e.message
    }
    await new Promise(r => setTimeout(r, 1500 * intento))
  }
  throw new Error(`La herramienta ${ultimo} en ${url}`)
}

async function vistaHerramienta(mes) {
  const base = process.env.REPORTE_BASE_URL
  if (!base) return null
  const pedir = pedirHerramienta
  const comun = { country: pais, startDate: mes.desde, endDate: mes.hasta }
  const out = {}
  for (const [nombre, ruta] of [["sos", "/api/sos"], ["search", "/api/search"]]) {
    out[nombre] = {}
    for (const page of ["p1", "total"]) {
      const sellers = await pedir(ruta, { ...comun, action: "sellers", page })
      const canales = await pedir(ruta, { ...comun, action: "by_channel", page, seller: "ABBOTT" })
      const campo = page === "p1" ? "sos_p1" : "sos_total"
      const idx = sellers.findIndex(s => s.seller === "ABBOTT")
      out[nombre][page] = {
        abbott: idx >= 0 ? { share: sellers[idx][campo], puesto: idx + 1, apariciones_p1: sellers[idx].products_p1 } : null,
        fabricantes_analizados: sellers.length,
        top: [...sellers].sort((a, b) => b[campo] - a[campo]).slice(0, 8)
          .map(s => ({ nombre: s.seller === "ABBOTT 3P" ? "Abbott 3P" : nombreFab(s.seller), share: s[campo], apariciones_p1: s.products_p1 })),
        abbott_3p: sellers.find(s => s.seller === "ABBOTT 3P") ? sellers.find(s => s.seller === "ABBOTT 3P")[campo] : null,
        por_retail: [...canales].sort((a, b) => b[campo] - a[campo]).map(c => ({
          retail: c.channel, nombre: cfg.retailers[c.channel] || c.channel, share: c[campo],
        })),
      }
    }
  }
  return out
}

// ── Perfect Store (Excel de proveedores, vía API del dashboard) ──────────
async function perfectStore(mes) {
  const base = process.env.REPORTE_BASE_URL
  if (!base || !cfg.perfectStore) return null
  const pedir = params => pedirHerramienta("/api/provider", params)
  const canales = await pedir({ action: "channels", source: "provider", country: pais, endDate: mes.hasta })
  const out = { canales: [] }
  for (const canal of canales) {
    // Último día del mes con datos para ese canal.
    let fecha = null, filas = []
    for (let d = new Date(`${mes.hasta}T00:00:00Z`); d >= new Date(`${mes.desde}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1)) {
      const iso = d.toISOString().slice(0, 10)
      const r = await pedir({ action: "content", source: "provider", country: pais, channel: canal, date: iso, limit: "5000" })
      if (Array.isArray(r) && r.length > 0) { fecha = iso; filas = r; break }
    }
    if (!fecha) continue
    // Mismo puntaje que calcula la página (modelo relativo al máximo del universo filtrado).
    const tope = 5
    const maxTit = Math.max(...filas.map(f => Number(f.title_count_characters) || 0), 0)
    const maxDesc = Math.max(...filas.map(f => Number(f.count_character_desc) || 0), 0)
    const maxImg = Math.min(Math.max(...filas.map(f => Math.min(Number(f.img_count) || 0, tope)), 0), tope)
    const puntuadas = filas.map(f => {
      const s = (maxTit > 0 ? ((Number(f.title_count_characters) || 0) / maxTit) * 20 : 0)
        + (maxDesc > 0 ? ((Number(f.count_character_desc) || 0) / maxDesc) * 30 : 0)
        + (maxImg > 0 ? (Math.min(Number(f.img_count) || 0, tope) / maxImg) * 20 : 0)
      return {
        titulo: f.titulo, marca: f.marca, categoria: f.categoria,
        valoracion: Number(f.valoracion) || 0, reviews: Number(f.reviews) || 0,
        imagenes: Number(f.img_count) || 0, puntaje: r2(s),
      }
    }).sort((a, b) => b.puntaje - a.puntaje)
    const conResenas = puntuadas.filter(f => f.reviews > 0)
    out.canales.push({
      canal, fecha,
      productos: puntuadas.length,
      valoracion_promedio: r2(puntuadas.reduce((s, f) => s + f.valoracion, 0) / puntuadas.length),
      reviews_acumuladas: puntuadas.reduce((s, f) => s + f.reviews, 0),
      top_score: puntuadas[0] ? puntuadas[0].puntaje : 0,
      con_resenas: conResenas.length,
      con_4_8_o_mas: conResenas.filter(f => f.valoracion >= 4.8).length,
      bajo_4_5: conResenas.filter(f => f.valoracion < 4.5).length,
      mas_resenas: [...conResenas].sort((a, b) => b.reviews - a.reviews).slice(0, 12),
      menor_nota: conResenas.filter(f => f.valoracion < 4.5).sort((a, b) => b.reviews - a.reviews),
    })
  }
  return out
}

;(async () => {
  for (const cat of Object.values(cfg.categorias)) for (const regla of cat.marcas) regla._re = new RegExp(regla.re)

  const db = new Client({ connectionString: databaseUrl(), ssl: { rejectUnauthorized: false } })
  await db.connect()
  await db.query("SET default_transaction_read_only = on")
  await db.query("SET statement_timeout = '300s'")

  const dir = path.join(__dirname, "datos")
  const archivo = path.join(dir, `${pais}_${per.actual.clave}.json`)
  if (process.argv.includes("--solo-marcas")) {
    if (!fs.existsSync(archivo)) throw new Error(`No existe ${path.relative(RAIZ, archivo)}. Correr primero sin --solo-marcas.`)
    const previo = JSON.parse(fs.readFileSync(archivo, "utf8"))
    previo.marcas_busqueda = {}
    for (const [clave, mes] of Object.entries(MESES)) {
      console.error(`· ${cfg.nombre} ${mes.clave}: búsqueda por marca (eci.search)…`)
      previo.marcas_busqueda[clave] = await marcasBusqueda(db, mes)
    }
    previo.marcas_busqueda_generado = new Date().toISOString()
    await db.end()
    fs.writeFileSync(archivo, JSON.stringify(previo, null, 1))
    console.error(`✓ ${path.relative(RAIZ, archivo)} (solo marcas_busqueda)`)
    return
  }

  const salida = {
    pais, pais_nombre: cfg.nombre,
    generado: new Date().toISOString(),
    periodo: { actual: per.actual, anterior: per.anterior, siguiente: per.siguiente },
    cobertura: {}, plataforma_sql: {}, herramienta: {}, categorias: {}, busquedas: {}, marcas_busqueda: {},
  }
  const crudo = {}

  for (const [clave, mes] of Object.entries(MESES)) {
    console.error(`· ${cfg.nombre} ${mes.clave}: estante (eci.sos)…`)
    const sos = (await db.query(
      `SELECT retail, fabricante AS fab, UPPER(TRIM(marca)) AS marca,
              COUNT(*)::int AS n,
              COUNT(*) FILTER (WHERE pagina = 1)::int AS p1,
              COUNT(*) FILTER (WHERE en_stock)::int AS stock,
              COUNT(*) FILTER (WHERE en_stock IS NOT NULL)::int AS stock_conocido,
              COUNT(*) FILTER (WHERE descuento > 0.005)::int AS desc_n,
              COALESCE(SUM(descuento) FILTER (WHERE descuento > 0.005), 0)::float AS desc_suma,
              COUNT(DISTINCT fecha::date)::int AS dias
       FROM eci.sos
       WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3
       GROUP BY 1, 2, 3`,
      [pais, mes.desde, mes.finExclusivo]
    )).rows

    console.error(`· ${cfg.nombre} ${mes.clave}: búsqueda (eci.search)…`)
    const search = (await db.query(
      `SELECT retail, search AS termino, fabricante AS fab,
              COUNT(*)::int AS n, COUNT(*) FILTER (WHERE pagina = 1)::int AS p1
       FROM eci.search
       WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3
         AND search IS NOT NULL AND TRIM(search) <> '' AND fabricante IS NOT NULL
       GROUP BY 1, 2, 3`,
      [pais, mes.desde, mes.finExclusivo]
    )).rows.map(f => ({ ...f, retail: RETAIL_SEARCH_ALIAS[f.retail] || f.retail }))

    const cobertura = (await db.query(
      `SELECT 'sos' AS tabla, retail, COUNT(DISTINCT fecha::date)::int AS dias, COUNT(*)::int AS filas
         FROM eci.sos WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3 GROUP BY 2
       UNION ALL
       SELECT 'search', retail, COUNT(DISTINCT fecha::date)::int, COUNT(*)::int
         FROM eci.search WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3 GROUP BY 2
       ORDER BY 1, 2`,
      [pais, mes.desde, mes.finExclusivo]
    )).rows

    crudo[clave] = sos
    const sosSinLocal = sos.filter(f => !esMarcaLocal(f.fab))
    const searchSinLocal = search.filter(f => !esMarcaLocal(f.fab))
    salida.cobertura[clave] = cobertura
    salida.plataforma_sql[clave] = { sos: vistaPlataforma(sosSinLocal), search: vistaPlataforma(searchSinLocal) }
    salida.categorias[clave] = vistaCategorias(sos)
    // Base comparable entre meses: sin los retailers cuyo relevamiento cambió (ver config).
    if (cfg.comparable) {
      const fuera = new Set(cfg.comparable.excluir)
      salida.comparable = salida.comparable || { excluye: cfg.comparable.excluir, motivo: cfg.comparable.motivo, categorias: {} }
      salida.comparable.categorias[clave] = vistaCategorias(sos.filter(f => !fuera.has(f.retail)))
    }
    salida.busquedas[clave] = vistaBusquedas(searchSinLocal)
    console.error(`· ${cfg.nombre} ${mes.clave}: búsqueda por marca (eci.search)…`)
    salida.marcas_busqueda[clave] = await marcasBusqueda(db, mes)

    if (process.env.REPORTE_BASE_URL) {
      console.error(`· ${cfg.nombre} ${mes.clave}: herramienta (${process.env.REPORTE_BASE_URL})…`)
      salida.herramienta[clave] = await vistaHerramienta(mes)
    }
  }
  // ── Alertas de cobertura: cambios bruscos de relevamiento entre los dos meses ──
  // Una marca o un retailer que duplica (o reduce a la mitad) sus listados suele ser un
  // cambio de alcance del relevamiento, no un movimiento del mercado. Revisar antes de concluir.
  salida.alertas = []
  const porDia = (n, mes) => n / Number(mes.hasta.slice(8))
  for (const tabla of ["sos", "search"]) {
    for (const act of salida.cobertura.actual.filter(c => c.tabla === tabla)) {
      const ant = salida.cobertura.anterior.find(c => c.tabla === tabla && c.retail === act.retail)
      const a = porDia(act.filas, per.actual), b = ant ? porDia(ant.filas, per.anterior) : 0
      if (b === 0 || a / b >= 1.5 || a / b <= 0.67) {
        salida.alertas.push({
          tipo: "retailer", tabla, retail: act.retail, filas_anterior: ant ? ant.filas : 0, filas_actual: act.filas,
          texto: `${act.retail} (${tabla}): ${ant ? ant.filas : 0} → ${act.filas} filas (${b ? "×" + (a / b).toFixed(2) : "nuevo"})`,
        })
      }
    }
  }
  for (const [claveCat, cat] of Object.entries(cfg.categorias)) {
    for (const regla of cat.marcas) {
      const contar = filas => filas.filter(f => f.marca && regla._re.test(f.marca)).reduce((s, f) => s + f.n, 0)
      const nAct = contar(crudo.actual), nAnt = contar(crudo.anterior)
      const a = porDia(nAct, per.actual), b = porDia(nAnt, per.anterior)
      if (Math.max(nAct, nAnt) < 300) continue
      if (b === 0 || a / b >= 2 || a / b <= 0.5) {
        const serie = (await db.query(
          `SELECT fecha::date::text AS dia, COUNT(*)::int AS n, COUNT(DISTINCT retail)::int AS retailers
           FROM eci.sos WHERE TRIM(pais) = $1 AND fecha >= $2 AND fecha < $3 AND UPPER(TRIM(marca)) ~ $4
           GROUP BY 1 ORDER BY 1`,
          [pais, per.anterior.desde, per.actual.finExclusivo, regla.re]
        )).rows
        // Serie diaria completa (los días sin listados cuentan como 0) y día del mayor salto.
        const dias = []
        for (let t = new Date(`${per.anterior.desde}T00:00:00Z`); t < new Date(`${per.actual.finExclusivo}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1)) {
          const iso = t.toISOString().slice(0, 10)
          const hit = serie.find(x => x.dia === iso)
          dias.push({ dia: iso, n: hit ? hit.n : 0, retailers: hit ? hit.retailers : 0 })
        }
        let salto = null
        for (let i = 1; i < dias.length; i++) {
          const cambio = dias[i].n - dias[i - 1].n
          if (Math.abs(cambio) >= Math.max(dias[i].n, dias[i - 1].n) * 0.45 && (!salto || Math.abs(cambio) > Math.abs(salto.despues - salto.antes))) {
            salto = { dia: dias[i].dia, antes: dias[i - 1].n, despues: dias[i].n, retailers: Math.max(dias[i].retailers, dias[i - 1].retailers) }
          }
        }
        const sinDatos = dias.filter(x => x.n === 0).map(x => x.dia)
        salida.alertas.push({
          tipo: "marca", categoria: claveCat, marca: regla.marca, dueno: regla.dueno,
          listados_anterior: nAnt, listados_actual: nAct, salto,
          primer_dia_con_datos: serie[0] ? serie[0].dia : null, dias_sin_datos: sinDatos.length,
          texto: `${regla.marca} (${cat.nombre}): ${nAnt} → ${nAct} listados` +
            (salto ? `; salto el ${salto.dia} (${salto.antes} → ${salto.despues} por día, ${salto.retailers} retailers)` : ""),
        })
      }
    }
  }
  if (salida.alertas.length) {
    console.error("⚠ Alertas de cobertura (revisar antes de sacar conclusiones):")
    for (const al of salida.alertas) console.error("   · " + al.texto)
  }

  if (process.env.REPORTE_BASE_URL && cfg.perfectStore) {
    console.error(`· ${cfg.nombre}: Perfect Store…`)
    salida.perfect_store = { actual: await perfectStore(per.actual) }
  }
  await db.end()

  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(archivo, JSON.stringify(salida, null, 1))
  console.error(`✓ ${path.relative(RAIZ, archivo)}`)
})().catch(e => { console.error("✗", e.message); process.exit(1) })

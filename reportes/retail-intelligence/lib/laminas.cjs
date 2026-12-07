// Bloques para armar las láminas. Cada función devuelve HTML; el archivo de
// contenido del mes (contenido/<PAIS>_<AAAA-MM>.cjs) las combina.

const fs = require("fs")
const path = require("path")

// ── Formato de números (es-LA: coma decimal, punto de miles) ──
const MENOS = "−"
const n1 = v => (v == null ? "—" : (Math.round(Math.abs(v) * 10) / 10).toFixed(1).replace(".", ",").replace(/^/, v < 0 ? MENOS : ""))
const n2 = v => (v == null ? "—" : Math.abs(v).toFixed(2).replace(".", ",").replace(/^/, v < 0 ? MENOS : ""))
const p1 = v => (v == null ? "—" : v === 100 ? "100%" : `${n1(v)}%`)
const p2 = v => (v == null ? "—" : `${n2(v)}%`)
const miles = v => (v == null ? "—" : String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, "."))
/** Diferencia en puntos entre dos porcentajes ya redondeados a 1 decimal: "+2,9" / "−1,2" / "0,0". */
const dif = (actual, anterior) => {
  if (actual == null || anterior == null) return "—"
  const d = Math.round((Math.round(actual * 10) - Math.round(anterior * 10))) / 10
  return `${d > 0 ? "+" : d < 0 ? MENOS : ""}${Math.abs(d).toFixed(1).replace(".", ",")}`
}
const difNum = (actual, anterior) => (actual == null || anterior == null ? null : (Math.round(actual * 10) - Math.round(anterior * 10)) / 10)
/** "23,7 → 21,1%" */
const flecha = (anterior, actual) => `${n1(anterior)} → ${p1(actual)}`
const veces = (a, b) => (b > 0 ? a / b : null)

// ── Bloques ──
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

function lamina({ clase = "", oscura = false, kicker, titulo, cuerpo = "", pie = "" }) {
  return { clase: `${oscura ? "oscura " : ""}${clase}`.trim(), kicker, titulo, cuerpo, pie }
}

function portada({ kicker, titulo, bajada, pie, marca = "Balloon Group" }) {
  return {
    clase: "oscura portada", portada: true,
    html: `<div class="kicker">${kicker}</div><h1>${titulo}</h1><div class="bajada">${bajada}</div>
           <div class="pie"><span>${pie}</span><b>${marca}</b></div>`,
  }
}

const tarjetaOsc = ({ num, titulo, texto }) =>
  `<div class="tarjeta-osc">${num ? `<div class="num">${num}</div>` : ""}<h3>${titulo}</h3><p>${texto}</p></div>`

const tarjeta = ({ etiqueta, dato, claseDato = "", titulo, texto, donde, clase = "" }) =>
  `<div class="tarjeta ${clase}">${etiqueta ? `<div class="etiqueta">${etiqueta}</div>` : ""}` +
  `${dato ? `<div class="dato ${claseDato}">${dato}</div>` : ""}${titulo ? `<h3>${titulo}</h3>` : ""}` +
  `${[].concat(texto || []).map(t => `<p>${t}</p>`).join("")}${donde ? `<div class="donde">${donde}</div>` : ""}</div>`

const grilla = (columnas, items, clase = "") => `<div class="grilla g${columnas} ${clase}">${items.join("")}</div>`
const fila = (columnas, clase = "") =>
  `<div class="fila ${clase}">${columnas.map(c => (typeof c === "string" ? `<div class="col">${c}</div>` : `<div class="col ${c.clase || ""}" style="${c.estilo || ""}">${c.html}</div>`)).join("")}</div>`

const banda = ({ titulo, texto }) => `<div class="banda"><h3>${titulo}</h3><p>${texto}</p></div>`
const parrafo = texto => `<p class="parrafo">${texto}</p>`
const subtitulo = texto => `<div class="subtitulo">${texto}</div>`

/** llamados([{ texto, alerta }]) — notas al pie de una tabla, con barra lateral. */
const llamados = items =>
  `<div class="llamados">${items.map(i => `<div class="llamado ${i.alerta ? "alerta-borde" : ""}">${i.texto}</div>`).join("")}</div>`

/**
 * tabla({ columnas: ["Categoría", { t: "Listados", num: true }], filas: [[...]], compacta })
 * Una celda puede ser texto o { t, alerta, fuerte, num }.
 */
function tabla({ columnas, filas, compacta = false, anchos }) {
  const cols = columnas.map(c => (typeof c === "string" ? { t: c } : c))
  const celda = (c, i) => {
    const o = c != null && typeof c === "object" ? c : { t: c }
    const clases = [cols[i].num || o.num ? "num" : "", o.alerta ? "alerta" : ""].filter(Boolean).join(" ")
    const txt = o.fuerte ? `<b>${o.t}</b>` : o.t
    return `<td class="${clases}">${txt ?? ""}</td>`
  }
  const colgroup = anchos ? `<colgroup>${anchos.map(a => `<col style="width:${a}">`).join("")}</colgroup>` : ""
  return `<table class="${compacta ? "compacta" : ""}">${colgroup}<thead><tr>${cols.map(c => `<th class="${c.num ? "num" : ""}">${c.t}</th>`).join("")}</tr></thead>` +
    `<tbody>${filas.map(f => `<tr>${f.map(celda).join("")}</tr>`).join("")}</tbody></table>`
}

/** Fábrica de helpers que dependen de la carpeta de capturas del reporte. */
function conCapturas(dirCapturas) {
  const img = (archivo, clase = "captura") => {
    const ruta = path.join(dirCapturas, archivo)
    if (!fs.existsSync(ruta)) throw new Error(`Falta la captura ${ruta}. Correr antes 2-capturas.cjs.`)
    const b64 = fs.readFileSync(ruta).toString("base64")
    return `<img class="${clase}" src="data:image/png;base64,${b64}" alt="">`
  }
  /** Lámina "En la herramienta": tarjetas KPI arriba, caja de texto + barras por retail abajo. */
  const herramienta = ({ kicker, titulo, vista, caja, pie }) => lamina({
    clase: "herramienta", kicker, titulo, pie,
    cuerpo: img(`${vista}_kpi.png`) + fila([
      { clase: "col-texto", html: tarjeta(caja) },
      img(`${vista}_retail.png`, "captura captura-retail"),
    ]),
  })
  const perfectStore = filas => filas.map(f => `<div class="ps-fila"><div class="ps-nombre">${f.nombre}</div>${img(f.archivo, "")}</div>`).join("")
  return { img, herramienta, perfectStore }
}

module.exports = {
  MENOS, n1, n2, p1, p2, miles, dif, difNum, flecha, veces, esc,
  lamina, portada, tarjetaOsc, tarjeta, grilla, fila, banda, parrafo, subtitulo, llamados, tabla, conCapturas,
}

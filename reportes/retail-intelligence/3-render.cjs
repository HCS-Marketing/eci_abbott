#!/usr/bin/env node
// Paso 3 · Arma el PDF del reporte a partir de los datos, las capturas y el contenido del mes.
//
//   node reportes/retail-intelligence/3-render.cjs <CO|MX|PE> <AAAA-MM>
//
// Lee  datos/<PAIS>_<AAAA-MM>.json, capturas/<PAIS>_<AAAA-MM>/ y contenido/<PAIS>_<AAAA-MM>.cjs
// Con --vista guarda además una imagen por lámina en salida/<PAIS>_<AAAA-MM>/ para revisarlas una por una.
// Deja reportes/Abbott_<Pais>_Retail_Intelligence_<Mes><Año>.pdf (y el HTML en salida/ para revisar).

const fs = require("fs")
const path = require("path")
const { pathToFileURL } = require("url")
const { PAISES, periodo } = require("./config.cjs")
const laminas = require("./lib/laminas.cjs")
const { analisis } = require("./lib/analisis.cjs")
const { abrirNavegador } = require("./lib/navegador.cjs")

const [, , paisArg, mesArg] = process.argv
const pais = String(paisArg || "").toUpperCase()
if (!PAISES[pais] || !mesArg) {
  console.error("Uso: node reportes/retail-intelligence/3-render.cjs <CO|MX|PE> <AAAA-MM>")
  process.exit(1)
}
const per = periodo(mesArg)
const clave = `${pais}_${per.actual.clave}`
const AQUI = __dirname
const datosPath = path.join(AQUI, "datos", `${clave}.json`)
const contenidoPath = path.join(AQUI, "contenido", `${clave}.cjs`)
for (const [que, ruta] of [["los datos", datosPath], ["el contenido", contenidoPath]]) {
  if (!fs.existsSync(ruta)) { console.error(`✗ Falta ${que}: ${path.relative(process.cwd(), ruta)}`); process.exit(1) }
}

const d = JSON.parse(fs.readFileSync(datosPath, "utf8"))
const h = { ...laminas, ...laminas.conCapturas(path.join(AQUI, "capturas", clave)) }
const lista = require(contenidoPath)({ d, h, a: analisis(d), cfg: PAISES[pais], per })

const total = lista.length
// Flechas y unidades no se separan del número al cortar línea.
const sinCortes = t => t.replace(/ → /g, "&nbsp;→&nbsp;").replace(/(d) (pp|pts|puntos)/g, "$1&nbsp;$2")
const html = sinCortes(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Abbott ${PAISES[pais].nombre} · Retail Intelligence · ${per.actual.nombre} ${per.actual.anio}</title>
<style>${fs.readFileSync(path.join(AQUI, "lib", "plantilla.css"), "utf8")}</style></head><body>
${lista.map((l, i) => l.portada
    ? `<section class="lamina ${l.clase}">${l.html}</section>`
    : `<section class="lamina ${l.clase}">
<div class="kicker">${l.kicker}</div><h1>${l.titulo}</h1>
<div class="cuerpo">${l.cuerpo}</div>
<div class="pie"><span>${l.pie}</span><span>${i + 1}</span></div></section>`).join("\n")}
</body></html>`)

;(async () => {
  const salidaDir = path.join(AQUI, "salida")
  fs.mkdirSync(salidaDir, { recursive: true })
  const htmlPath = path.join(salidaDir, `${clave}.html`)
  fs.writeFileSync(htmlPath, html)

  const pdfPath = path.join(AQUI, "..", `Abbott_${PAISES[pais].archivo}_Retail_Intelligence_${per.actual.archivo}.pdf`)
  const pag = await abrirNavegador({ ancho: 1456, alto: 819, escala: 1 })
  try {
    await pag.ir(pathToFileURL(htmlPath).href)
    // Aviso si alguna lámina se desborda: el texto quedaría cortado en el PDF.
    const desbordes = await pag.evaluar(`Array.from(document.querySelectorAll(".lamina")).map((s, i) => {
      const pie = s.querySelector(".pie"), cuerpo = s.querySelector(".cuerpo")
      if (!pie || !cuerpo) return null
      const falta = cuerpo.getBoundingClientRect().bottom - pie.getBoundingClientRect().top + 14
      return falta > 0 ? { lamina: i + 1, px: Math.round(falta) } : null
    }).filter(Boolean)`)
    await pag.pdf(pdfPath, { anchoIn: 1456 / 96, altoIn: 819 / 96 })
    if (process.argv.includes("--vista")) {
      const dirVista = path.join(salidaDir, clave)
      fs.mkdirSync(dirVista, { recursive: true })
      for (let i = 0; i < total; i++) {
        await pag.capturar({ x: 0, y: i * 819, width: 1456, height: 819 }, path.join(dirVista, `${String(i + 1).padStart(2, "0")}.png`))
      }
    }
    for (const x of desbordes) console.error(`⚠ Lámina ${x.lamina}: el contenido pisa el pie por ${x.px}px. Acortar texto o filas.`)
  } finally {
    await pag.cerrar()
  }
  console.error(`✓ ${total} láminas → ${path.relative(path.resolve(AQUI, "..", ".."), pdfPath)}`)
})().catch(e => { console.error("✗", e.message); process.exit(1) })

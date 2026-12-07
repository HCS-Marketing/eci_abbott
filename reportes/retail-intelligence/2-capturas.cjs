#!/usr/bin/env node
// Paso 2 · Capturas de la herramienta para las láminas "En la herramienta".
//
//   node reportes/retail-intelligence/2-capturas.cjs <CO|MX|PE> <AAAA-MM>
//
// Abre el dashboard (REPORTE_BASE_URL) en un navegador sin ventana, aplica el país,
// el rango del mes y fabricante Abbott, y guarda en capturas/<PAIS>_<AAAA-MM>/:
//   sos_p1_kpi.png, sos_p1_retail.png, sos_total_kpi.png, sos_total_retail.png,
//   search_p1_kpi.png, search_p1_retail.png, search_total_kpi.png, search_total_retail.png,
//   ps_<canal>.png (solo países con Perfect Store) y capturas.json con los valores leídos.

const fs = require("fs")
const path = require("path")
const { PAISES, periodo } = require("./config.cjs")
const { tokenSesion } = require("./lib/sesion.cjs")
const { abrirNavegador, dormir } = require("./lib/navegador.cjs")

const [, , paisArg, mesArg] = process.argv
const pais = String(paisArg || "").toUpperCase()
const BASE = process.env.REPORTE_BASE_URL
if (!PAISES[pais] || !mesArg || !BASE) {
  console.error("Uso: REPORTE_BASE_URL=http://localhost:3111 node reportes/retail-intelligence/2-capturas.cjs <CO|MX|PE> <AAAA-MM>")
  process.exit(1)
}
const mes = periodo(mesArg).actual
const DIR = path.join(__dirname, "capturas", `${pais}_${mes.clave}`)

// Funciones que corren dentro de la página (se inyectan como texto).
const EN_PAGINA = `
  window.__rep = {
    fijarInput(el, valor) {
      const proto = el.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, valor)
      el.dispatchEvent(new Event("input", { bubbles: true }))
      el.dispatchEvent(new Event("change", { bubbles: true }))
    },
    fechas() { return Array.from(document.querySelectorAll('input[type="date"]')) },
    boton(texto) { return Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === texto) },
    selectDe(etiqueta) {
      const span = Array.from(document.querySelectorAll("span")).find(s => s.textContent.trim() === etiqueta)
      return span ? span.parentElement.querySelector("select") : null
    },
    kpis() { return document.querySelector("main .grid.grid-cols-2, .grid.grid-cols-2") },
    tarjetaRetail() {
      const t = Array.from(document.querySelectorAll("div")).find(d => /^(SOS|Pos\\.) por retail/i.test(d.textContent.trim()) && d.children.length === 0)
      return t ? t.closest(".rounded-xl") : null
    },
    rect(el) {
      const r = el.getBoundingClientRect()
      return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height }
    },
    textoKpis() {
      const g = this.kpis()
      return g ? Array.from(g.children).map(c => c.innerText.split("\\n").map(s => s.trim()).filter(Boolean)) : []
    },
    textoRetail() {
      const c = this.tarjetaRetail()
      return c ? c.innerText.split("\\n").map(s => s.trim()).filter(Boolean) : []
    },
  }
`

;(async () => {
  const pag = await abrirNavegador()
  const leido = { pais, mes: mes.clave, base: BASE, generado: new Date().toISOString(), vistas: {} }
  try {
    const host = new URL(BASE).hostname
    await pag.cdp("Network.setCookie", { name: "auth-token", value: tokenSesion(), domain: host, path: "/" })
    await pag.cdp("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.setItem("abbott_eci_country", "${pais}") } catch (e) {}`,
    })

    const preparar = async ruta => {
      await pag.ir(`${BASE}${ruta}`)
      if (await pag.evaluar(`location.pathname.startsWith("/login")`)) {
        throw new Error("El dashboard pidió login: revisar que corra con el mismo AUTH_SECRET que usa este script.")
      }
      await pag.evaluar(EN_PAGINA)
    }

    // ── Share of Shelf y Share of Search ──
    for (const [vista, ruta] of [["sos", "/share-of-shelf"], ["search", "/search"]]) {
      console.error(`· ${vista}: abriendo ${ruta}…`)
      await preparar(ruta)
      await pag.esperar(`__rep.fechas().length >= 2 && __rep.fechas()[1].value`)
      await pag.evaluar(`__rep.fijarInput(__rep.fechas()[0], "${mes.desde}")`)
      await dormir(800)
      await pag.evaluar(`__rep.fijarInput(__rep.fechas()[1], "${mes.hasta}")`)
      for (const [modo, etiqueta] of [["p1", "Página 1"], ["total", "Total"]]) {
        const otra = modo === "p1" ? "Total" : "Página 1"
        let kpis = [], retail = []
        for (let intento = 1; ; intento++) {
          await pag.evaluar(`__rep.boton("${etiqueta}").click()`)
          await pag.esperarRed({ quieto: 2500 })
          await pag.esperar(`!document.querySelector(".animate-spin") && __rep.tarjetaRetail() && /ABBOTT/i.test(__rep.textoKpis()[0]?.[0] || "")`)
          const fechas = await pag.evaluar(`__rep.fechas().map(f => f.value)`)
          if (fechas[0] !== mes.desde || fechas[1] !== mes.hasta) throw new Error(`La página no tomó el rango del mes (${fechas.join(" a ")}).`)
          await dormir(600)
          kpis = await pag.evaluar(`__rep.textoKpis()`)
          retail = await pag.evaluar(`__rep.textoRetail()`)
          // Si el dashboard devolvió vacío (timeout de la base), se vuelve a pedir cambiando de modo y regresando.
          const vacio = !(Number(kpis[3]?.[1]) > 0) || retail.length < 3
          if (!vacio) break
          if (intento >= 4) throw new Error(`${vista} ${modo}: la herramienta devolvió datos vacíos tras ${intento} intentos.`)
          console.error(`  ${vista} ${modo}: respuesta vacía, reintento ${intento}…`)
          await pag.evaluar(`__rep.boton("${otra}").click()`)
          await pag.esperarRed({ quieto: 2500 })
        }
        await pag.capturar(await pag.evaluar(`__rep.rect(__rep.kpis())`), path.join(DIR, `${vista}_${modo}_kpi.png`), 6)
        await pag.capturar(await pag.evaluar(`__rep.rect(__rep.tarjetaRetail())`), path.join(DIR, `${vista}_${modo}_retail.png`), 6)
        leido.vistas[`${vista}_${modo}`] = { kpis, retail }
        console.error(`  ${vista} ${modo}: ${kpis.map(k => k.join(" = ")).join(" | ")}`)
      }
    }

    // ── Perfect Store (un canal por captura) ──
    const datosPath = path.join(__dirname, "datos", `${pais}_${mes.clave}.json`)
    const ps = fs.existsSync(datosPath) ? JSON.parse(fs.readFileSync(datosPath, "utf8")).perfect_store?.actual : null
    if (PAISES[pais].perfectStore && ps) {
      console.error("· Perfect Store: abriendo /catalog-content…")
      await preparar("/catalog-content")
      await pag.esperar(`__rep.selectDe("Canal") && __rep.selectDe("Canal").options.length > 1`)
      for (const canal of ps.canales) {
        await pag.evaluar(`__rep.fijarInput(__rep.selectDe("Canal"), ${JSON.stringify(canal.canal)})`)
        await pag.esperarRed({ quieto: 1500 })
        await pag.evaluar(`__rep.fijarInput(__rep.fechas()[0], "${canal.fecha}")`)
        await pag.esperarRed({ quieto: 2500 })
        const fecha = await pag.evaluar(`__rep.fechas()[0].value`)
        if (fecha !== canal.fecha) throw new Error(`Perfect Store no tomó la fecha ${canal.fecha} para ${canal.canal} (quedó ${fecha}).`)
        const kpis = await pag.evaluar(`__rep.textoKpis()`)
        const slug = canal.canal.toLowerCase().replace(/[^a-z0-9]+/g, "_")
        await pag.capturar(await pag.evaluar(`__rep.rect(__rep.kpis())`), path.join(DIR, `ps_${slug}.png`), 6)
        leido.vistas[`ps_${slug}`] = { canal: canal.canal, fecha, kpis }
        console.error(`  ${canal.canal} (${fecha}): ${kpis.map(k => k.slice(0, 2).join(" = ")).join(" | ")}`)
      }
    }

    fs.writeFileSync(path.join(DIR, "capturas.json"), JSON.stringify(leido, null, 1))
    console.error(`✓ ${path.relative(path.resolve(__dirname, "..", ".."), DIR)}`)
  } finally {
    await pag.cerrar()
  }
})().catch(e => { console.error("✗", e.message); process.exit(1) })

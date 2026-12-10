// Láminas que se repiten todos los meses y en todos los países. Se arman solas con los datos;
// el archivo de contenido del mes solo aporta la lectura (títulos, textos, llamados, prioridades).

const ABBOTT = "Abbott"
const NUMEROS = ["ninguna", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho"]
const may = s => s.charAt(0).toUpperCase() + s.slice(1)

module.exports = function estandar({ d, h, a, cfg, per }) {
  const m = per.actual, ma = per.anterior, ms = per.siguiente
  const Mes = may(m.nombre), MesAnt = may(ma.nombre), MesSig = may(ms.nombre)
  const pie = `Balloon Group | Retail Intelligence Abbott ${cfg.nombre} | ${Mes} ${m.anio}`
  const cats = Object.keys(cfg.categorias).filter(c => d.categorias.actual[c] && d.categorias.actual[c].listados > 0)
  const nombreRetail = r => cfg.retailers[r] || r
  const retailers = [...new Set(d.cobertura.actual.map(c => c.retail))].map(nombreRetail)

  // ── 1 · Portada ──
  const portada = ({ bajada }) => h.portada({
    kicker: `Retail Intelligence · ${cfg.nombre}`,
    titulo: `Abbott en el estante digital`,
    bajada,
    pie: `${Mes} ${m.anio} · comparado con ${ma.nombre}`,
  })

  // ── Resumen ejecutivo (2×2 oscuro) ──
  const resumen = ({ titulo, items }) => h.lamina({
    oscura: true, clase: "resumen", kicker: "Resumen ejecutivo", titulo, pie,
    cuerpo: h.grilla(2, items.map(h.tarjetaOsc)),
  })

  // ── Dos vistas ──
  const reglasDe = c => cfg.categorias[c].marcas
  const esDeAbbott = (c, marca) => reglasDe(c).find(r => r.marca === marca)?.dueno === ABBOTT
  /** "Nepro / Pulmocare / Prosure / Alitraq" → "Nepro y otras" (línea de varias marcas). */
  const marcaCorta = n => { const p = n.split(" / "); return p.length > 2 ? `${p[0]} y otras` : n }
  /** Categoría donde Abbott tiene más estante, entre las que tienen algún competidor relevado. */
  const mejorCategoria = () => cats
    .filter(c => d.categorias.actual[c].abbott && d.categorias.actual[c].duenos.length > 1)
    .sort((x, y) => d.categorias.actual[y].abbott.share - d.categorias.actual[x].abbott.share)[0] || cats[0]

  // La tarjeta de categoría muestra la mejor categoría de Abbott; la banda, qué pasó contra el mes anterior.
  const dosVistas = ({ categoria = mejorCategoria(), nota } = {}) => {
    const hp = a.herr("sos", "p1"), hpA = a.herr("sos", "p1", "anterior")
    const ht = a.herr("sos", "total"), htA = a.herr("sos", "total", "anterior")
    const c = a.cat(categoria), cA = a.cat(categoria, "anterior")
    const propias = c.marcas.filter(x => esDeAbbott(categoria, x.nombre)).map(x => marcaCorta(x.nombre))
    const rivales = c.marcas.filter(x => !esDeAbbott(categoria, x.nombre)).slice(0, 3).map(x => marcaCorta(x.nombre))
    const paso = (ant, act) => (ant == null ? h.p1(act) : `${h.flecha(ant, act)} (${h.dif(act, ant)} pp)`)
    const sentido = (ant, act) => Math.sign(h.difNum(act, ant) ?? 0)
    const verbo = v => (v > 0 ? "sube" : v < 0 ? "baja" : "se mantiene")
    const sP = sentido(hpA.abbott?.share, hp.abbott.share), sC = sentido(cA?.abbott?.share, c.abbott.share)
    return h.lamina({
      kicker: "Cómo leer el reporte", titulo: "Dos vistas que miden cosas distintas", pie,
      cuerpo: h.grilla(2, [
        h.tarjeta({
          etiqueta: "Vista plataforma · lo que muestra la herramienta",
          dato: h.p1(hp.abbott.share),
          titulo: "Abbott sobre todo lo relevado",
          texto: `Todos los listados de página 1 en los ${retailers.length} retailers, de todos los fabricantes (${hp.fabricantes_analizados} en ${m.nombre}), sin marcas propias. Sirve para seguir la tendencia general.`,
        }),
        h.tarjeta({
          etiqueta: `Vista categoría · ${c.nombre.toLowerCase()}`,
          dato: h.p1(c.abbott.share),
          titulo: "Abbott contra sus competidores directos",
          texto: `Es la categoría donde Abbott tiene más estante: ${propias.join(", ")} contra ${rivales.join(", ")}. Cada categoría se mide solo contra las marcas con las que compite.`,
        }),
      ]) + h.banda({
        titulo: sP === sC
          ? `Frente a ${ma.nombre}, Abbott ${verbo(sP)} en las dos vistas`
          : `Frente a ${ma.nombre}, Abbott ${verbo(sP)} en la plataforma y ${verbo(sC)} en ${c.nombre.toLowerCase()}`,
        texto: `Estante, página 1: ${paso(hpA.abbott?.share, hp.abbott.share)}. Estante, todas las páginas: ${paso(htA.abbott?.share, ht.abbott.share)}. ${c.nombre}: ${paso(cA?.abbott?.share, c.abbott.share)}.${nota ? ` ${nota}` : ""}`,
      }),
    })
  }

  // ── Marcas por categoría: Abbott y sus competidores mejor ubicados, estante contra búsqueda ──
  // Cantidades (no porcentajes): listados del estante y resultados de búsqueda, todas las páginas.
  const conSigno = v => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? h.MENOS : ""}${h.miles(Math.abs(v))}`)
  const filasMarcas = (c, competidores = 2) => {
    if (!d.marcas_busqueda) throw new Error("Faltan los datos de búsqueda por marca. Correr 1-datos.cjs con --solo-marcas.")
    const x = d.categorias.actual[c], bus = d.marcas_busqueda.actual[c] || []
    const elegidas = [
      ...x.marcas.filter(mm => esDeAbbott(c, mm.nombre)),
      ...x.marcas.filter(mm => !esDeAbbott(c, mm.nombre)).slice(0, competidores),
    ].sort((p, q) => p.puesto - q.puesto)
    return elegidas.map(mm => {
      const b = bus.find(z => z.nombre === mm.nombre)
      const nb = b && b.n > 0 ? b.n : null
      return { nombre: mm.nombre, propia: esDeAbbott(c, mm.nombre), estante: mm.n, puestoE: mm.puesto, busqueda: nb, puestoB: nb == null ? null : b.puesto, dif: nb == null ? null : nb - mm.n }
    })
  }
  const tablaMarcas = lista => {
    const cuerpo = lista.map(c => {
      const filas = filasMarcas(c)
      return filas.map((f, i) => `<tr class="${i === filas.length - 1 ? "cierre" : ""}">` +
        (i === 0 ? `<td class="cat" rowspan="${filas.length}">${d.categorias.actual[c].nombre}</td>` : "") +
        `<td class="marca ${f.propia ? "propia" : ""}">${marcaCorta(f.nombre)}</td><td class="num">${h.miles(f.estante)}</td><td class="num puesto">#${f.puestoE}</td>` +
        `<td class="num">${f.busqueda == null ? "—" : h.miles(f.busqueda)}</td><td class="num puesto">${f.puestoB == null ? "—" : `#${f.puestoB}`}</td>` +
        `<td class="num ${f.dif != null && f.dif < 0 ? "alerta" : ""}">${conSigno(f.dif)}</td></tr>`).join("")
    }).join("")
    return `<table class="marcas"><colgroup><col style="width:20%"><col style="width:24%"><col style="width:12%"><col style="width:6%"><col style="width:15%"><col style="width:6%"><col style="width:17%"></colgroup>` +
      `<thead><tr><th>Categoría</th><th>Marca</th><th class="num">Estante</th><th class="num">#</th><th class="num">Búsqueda</th><th class="num">#</th><th class="num">Dif.</th></tr></thead><tbody>${cuerpo}</tbody></table>`
  }
  const marcas = ({ titulo = "Las marcas de Abbott frente a sus competidores", notas } = {}) => {
    const mitad = Math.ceil(cats.length / 2)
    const sinBusqueda = cats.flatMap(c => filasMarcas(c)).filter(f => f.busqueda == null).map(f => f.nombre)
    return h.lamina({
      kicker: "Alcance · marcas por categoría", titulo, pie,
      cuerpo: h.fila([tablaMarcas(cats.slice(0, mitad)), tablaMarcas(cats.slice(mitad))]) +
        `<p class="nota-tabla">Cantidades de ${m.nombre}, no porcentajes: listados del estante y resultados de búsqueda en todas las páginas, en los ${retailers.length} retailers. En azul, las marcas de Abbott. # es el puesto entre las marcas de la categoría. Dif. es búsqueda menos estante.${sinBusqueda.length ? ` ${sinBusqueda.join(", ")} no ${sinBusqueda.length > 1 ? "tienen" : "tiene"} resultados de búsqueda relevados en ${m.nombre}.` : ""}</p>` +
        (notas && notas.length ? h.llamados(notas.map(t => ({ texto: t, alerta: true }))).replace('class="llamados"', 'class="llamados cerca"') : ""),
    })
  }

  // ── En la herramienta (captura + lectura) ──
  const NOMBRE_VISTA = { sos: "Share of Shelf", search: "Share of Search" }
  // sinComparar: cuando el mes anterior no es comparable (cambió la cobertura), no se muestra la variación.
  const herramienta = (vista, modo, { titulo, texto, sinComparar = false, subtitulo }) => {
    const x = a.herr(vista, modo), ant = a.herr(vista, modo, "anterior")
    const variacion = ant.abbott ? ` · ${h.dif(x.abbott.share, ant.abbott.share)} pp vs. ${ma.nombre}` : ""
    return h.herramienta({
      kicker: `En la herramienta · ${NOMBRE_VISTA[vista]} · ${modo === "p1" ? "página 1" : "total"}`,
      titulo, vista: `${vista}_${modo}`, pie,
      caja: {
        etiqueta: `Abbott · ${modo === "p1" ? "página 1" : "todas las páginas"} · ${m.nombre}`,
        dato: h.p2(x.abbott.share),
        titulo: subtitulo || (sinComparar ? `#${x.abbott.puesto} de ${x.fabricantes_analizados} fabricantes` : `${ant.abbott ? `${h.p2(ant.abbott.share)} en ${ma.nombre}` : ""}${variacion}`),
        texto,
      },
    })
  }

  // ── Estante por categoría ──
  // retailAparte: clave de un retailer (ej. "MERCADO LIBRE") para sumar su porcentaje del mes y del anterior.
  const tablaEstante = ({ titulo, llamados, kicker = "Vista categoría · estante", retailAparte, nombreAparte, nota, compacta = false, cerca = false }) => {
    const enRetail = (x, retail) => {
      const r = x?.por_retail.find(o => o.retail === retail)
      return r && r.listados > 0 ? (r.abbott?.share ?? 0) : null
    }
    const filas = cats.map(c => {
      const x = d.categorias.actual[c], y = d.categorias.anterior[c]
      const rival = x.duenos.find(o => o.nombre !== ABBOTT)
      const fila = [
        x.nombre, { t: h.p1(x.abbott.share), fuerte: true },
        { t: h.dif(x.abbott.share, y?.abbott?.share), alerta: h.difNum(x.abbott.share, y?.abbott?.share) < -1 },
        h.p1(x.abbott.share_p1),
        rival ? `${rival.nombre} ${h.p1(rival.share)}` : "Sin competidor relevado",
      ]
      if (retailAparte) {
        const ra = enRetail(x, retailAparte), rb = enRetail(y, retailAparte)
        fila.push(h.p1(rb), { t: h.p1(ra), fuerte: true }, { t: h.dif(ra, rb), alerta: h.difNum(ra, rb) < -1 })
      }
      return fila
    })
    const aparte = nombreAparte || nombreRetail(retailAparte)
    const cajaLlamados = h.llamados(llamados)
    return h.lamina({
      kicker, titulo, pie,
      cuerpo: h.tabla({
        compacta,
        columnas: ["Categoría", { t: "Total", num: true }, { t: "Dif. pp", num: true }, { t: "Pág. 1", num: true }, "Principal competidor",
          ...(retailAparte ? [{ t: `${aparte} ${ma.abrev}`, num: true }, { t: `${aparte} ${m.abrev}`, num: true }, { t: "Dif. pp", num: true }] : [])],
        filas,
      }) + (nota ? `<p class="nota-tabla">${nota}</p>` : "") + (cerca ? cajaLlamados.replace('class="llamados"', 'class="llamados cerca"') : cajaLlamados),
    })
  }

  // ── Búsqueda por categoría ──
  const tablaBusqueda = ({ titulo, llamados }) => {
    const lado = (c, tipo, mes) => {
      const x = d.busquedas[mes]?.[c]?.[tipo]
      return x && x.listados_p1 > 0 ? x : null
    }
    const filas = cats.filter(c => lado(c, "genericos", "actual") || lado(c, "marca", "actual")).map(c => {
      const g = lado(c, "genericos", "actual"), ga = lado(c, "genericos", "anterior")
      const b = lado(c, "marca", "actual"), ba = lado(c, "marca", "anterior")
      const otro = g ? g.top.find(o => o.nombre !== ABBOTT) : null
      return [
        d.categorias.actual[c].nombre,
        h.p1(ga?.abbott?.share_p1), { t: h.p1(g?.abbott?.share_p1), fuerte: true },
        g?.abbott ? { t: `#${g.abbott.puesto}`, alerta: g.abbott.puesto > 1 } : "—",
        otro ? `${otro.nombre} ${h.p1(otro.share_p1)}` : "—",
        h.p1(ba?.abbott?.share_p1), { t: h.p1(b?.abbott?.share_p1), fuerte: true },
      ]
    })
    return h.lamina({
      kicker: "Vista categoría · búsqueda en página 1", titulo, pie,
      cuerpo: h.tabla({
        columnas: ["Categoría", { t: `Genéricos ${ma.abrev}`, num: true }, { t: `Genéricos ${m.abrev}`, num: true }, { t: "Puesto", num: true },
          "Líder o siguiente", { t: `Con marca ${ma.abrev}`, num: true }, { t: `Con marca ${m.abrev}`, num: true }],
        filas,
      }) + h.llamados(llamados),
    })
  }

  // ── Prioridades del mes siguiente ──
  const prioridades = ({ titulo, items }) => h.lamina({
    oscura: true, clase: "prioridades", kicker: `Prioridades de ${ms.nombre}`, titulo, pie,
    cuerpo: h.grilla(3, items.map((x, i) => h.tarjetaOsc({ num: String(i + 1).padStart(2, "0"), ...x }))),
  })

  /** "cuatro de seis": en cuántas categorías Abbott es #1 (estante) o en cuántas búsquedas genéricas. */
  const palabra = n => NUMEROS[n] ?? String(n)
  const lideraEstante = (fuente = d.categorias) => cats.filter(c => fuente.actual[c].abbott.puesto === 1).length
  const genericas = cats.filter(c => d.busquedas.actual?.[c]?.genericos?.listados_p1 > 0)
  const lideraBusqueda = genericas.filter(c => d.busquedas.actual[c].genericos.abbott?.puesto === 1).length

  return { palabra, lideraEstante, genericas, lideraBusqueda, pie, Mes, MesAnt, MesSig, cats, retailers, portada, resumen, dosVistas, marcas, mejorCategoria, herramienta, tablaEstante, tablaBusqueda, prioridades }
}

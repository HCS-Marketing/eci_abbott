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
  const dosVistas = ({ categoriaEjemplo = cats[0], nota }) => {
    const hp = a.herr("sos", "p1"), c = a.cat(categoriaEjemplo)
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
          etiqueta: `Vista categoría · ejemplo: ${c.nombre.toLowerCase()}`,
          dato: h.p1(c.abbott.share),
          titulo: "Abbott contra sus competidores directos",
          texto: `Cada categoría se mide solo contra las marcas con las que compite (${c.marcas.slice(0, 4).map(x => x.nombre).join(", ")}…). Sirve para decidir dónde actuar.`,
        }),
      ]) + h.banda({
        titulo: "Por qué no coinciden",
        texto: nota || "La vista plataforma mezcla categorías de tamaños muy distintos y productos donde Abbott no compite. La vista categoría usa bases más chicas y comparables. Las dos salen de los mismos datos del dashboard.",
      }),
    })
  }

  // ── Alcance y metodología ──
  const metodologia = ({ notas }) => {
    const s = a.sql("sos"), b = a.sql("search")
    return h.lamina({
      kicker: "Alcance y metodología", titulo: "Qué se midió y cómo", pie,
      cuerpo: h.grilla(3, [
        h.tarjeta({ clase: "chica", titulo: "Período", texto: `${Number(m.desde.slice(8))} al ${Number(m.hasta.slice(8))} de ${m.nombre} de ${m.anio}, relevamiento diario. Se compara con ${ma.nombre} completo, recalculado hoy con el mismo método.` }),
        h.tarjeta({ clase: "chica", titulo: `${retailers.length} retailers`, texto: `${retailers.join(", ")}.` }),
        h.tarjeta({ clase: "chica", titulo: "Volumen", texto: `Estante: ${h.miles(s.listados)} listados (${h.miles(s.listados_p1)} en página 1). Búsqueda: ${h.miles(b.listados)} resultados (${h.miles(b.listados_p1)} en página 1).` }),
      ]) + h.grilla(3, [
        `<div><h4>Participación</h4><p>Listados de Abbott sobre el total de listados con fabricante identificado. Las marcas propias de los retailers quedan afuera, igual que en la herramienta.</p></div>`,
        `<div><h4>Página 1 y total</h4><p>Página 1 es lo que ve el comprador sin avanzar. Total incluye todas las páginas relevadas. El puesto de la herramienta siempre se ordena por página 1.</p></div>`,
        `<div><h4>Categorías</h4><p>Se arman por marca (ej. Similac, NAN, Enfamil en fórmula infantil). En búsqueda se separan términos genéricos de términos con marca.</p></div>`,
      ], "notas-metodo") + (notas && notas.length ? h.llamados(notas.map(t => ({ texto: t, alerta: true }))) : ""),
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
  const tablaEstante = ({ titulo, llamados, fuente = d.categorias, kicker = "Vista categoría · estante" }) => {
    const filas = cats.map(c => {
      const x = fuente.actual[c], y = fuente.anterior[c]
      const rival = x.duenos.find(o => o.nombre !== ABBOTT)
      const baja = h.difNum(x.abbott.share, y?.abbott?.share) < -1
      return [
        x.nombre, h.miles(x.listados), h.p1(y?.abbott?.share), { t: h.p1(x.abbott.share), fuerte: true },
        { t: h.dif(x.abbott.share, y?.abbott?.share), alerta: baja }, h.p1(x.abbott.share_p1), `#${x.abbott.puesto}`,
        rival ? `${rival.nombre} ${h.p1(rival.share)}` : "Sin competidor relevado",
      ]
    })
    return h.lamina({
      kicker, titulo, pie,
      cuerpo: h.tabla({
        columnas: ["Categoría", { t: "Listados", num: true }, { t: `Abbott ${ma.abrev}`, num: true }, { t: `Abbott ${m.abrev}`, num: true },
          { t: "Dif. pp", num: true }, { t: "Pág. 1", num: true }, { t: "Puesto", num: true }, "Principal competidor"],
        filas,
      }) + h.llamados(llamados),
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

  return { palabra, lideraEstante, genericas, lideraBusqueda, pie, Mes, MesAnt, MesSig, cats, retailers, portada, resumen, dosVistas, metodologia, herramienta, tablaEstante, tablaBusqueda, prioridades }
}

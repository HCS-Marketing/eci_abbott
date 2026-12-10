// México · noviembre 2026 · la lectura del mes.
// Los números salen de datos/MX_2026-11.json (d) a través de los helpers (h, a); acá solo va el texto.
// En México la cobertura del relevamiento cambió entre octubre y noviembre (se quitaron categorías que no
// correspondían). La tabla de estante compara con todos los retailers.

const estandar = require("../lib/estandar.cjs")

module.exports = ctx => {
  const { d, h, a, cfg } = ctx
  const e = estandar(ctx)
  const { p1, n1, miles, dif } = h
  const A = "Abbott"
  const sinSigno = s => s.replace(h.MENOS, "").replace("+", "")
  const lista = xs => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`)

  // Plataforma
  const sp = a.herr("sos", "p1"), st = a.herr("sos", "total")
  const bp = a.herr("search", "p1"), bpA = a.herr("search", "p1", "anterior")
  const bt = a.herr("search", "total"), btA = a.herr("search", "total", "anterior")
  const ret = (vista, modo, r, mes) => a.herrRetail(vista, modo, r, mes)?.share
  const ultimo = x => x.por_retail[x.por_retail.length - 1]
  const unificado = a.sql("sos").abbott.share_p1

  // Cobertura
  const cob = (tabla, retail) => d.alertas.find(x => x.tipo === "retailer" && x.tabla === tabla && x.retail === retail)
  const fda = cob("sos", "FARMACIA DEL AHORRO"), amz = cob("sos", "AMAZON"), ml = cob("sos", "MERCADO LIBRE")
  const alertaNan = d.alertas.find(x => x.tipo === "marca" && x.marca === "NAN")
  const alertaPed = d.alertas.find(x => x.tipo === "marca" && x.marca === "Pedialyte")

  // Categorías comparables (sin Mercado Libre)
  const cN = d.comparable.categorias.actual, cA = d.comparable.categorias.anterior
  const nanN = cN.formula.marcas.find(x => x.nombre === "NAN"), nanA = cA.formula.marcas.find(x => x.nombre === "NAN")

  // Categorías con todos los retailers (foto de noviembre)
  const f = a.cat("formula"), adu = a.cat("adulto"), ped = a.cat("pediatrica"), dia = a.cat("diabetes"), cli = a.cat("clinica"), reh = a.cat("rehidratacion")
  const boost = a.dueno("adulto", "Nestlé"), nido = a.dueno("pediatrica", "Nestlé")
  const fA = a.cat("formula", "anterior"), pedA = a.cat("pediatrica", "anterior"), nidoA = a.dueno("pediatrica", "Nestlé", "anterior")
  const abbottEn = (c, r) => a.retailCat(c, r)?.abbott?.share ?? 0
  const liderEn = (c, r) => a.retailCat(c, r)?.duenos[0]
  const retailersDonde = (c, cond) => a.cat(c).por_retail.filter(cond).map(r => r.nombre)
  const nestleGanaPed = a.cat("pediatrica").por_retail.filter(r => r.duenos[0].nombre === "Nestlé")

  // Búsqueda
  const g = (c, mes) => a.bus(c, "genericos", mes), mk = (c, mes) => a.bus(c, "marca", mes)

  // Perfect Store
  const canales = d.perfect_store.actual.canales
  const NOMBRE_CANAL = { "AMAZON": "Amazon", "FARMACIAS GUADALAJARA": "F. Guadalajara", "HEB": "HEB", "SAMS CLUB": "Sam’s Club", "WALMART": "Walmart" }
  const amazon = canales.find(c => c.canal === "AMAZON")
  const sinResenas = canales.filter(c => c.con_resenas === 0).map(c => NOMBRE_CANAL[c.canal] || c.canal)
  const fechaPs = `${Number(amazon.fecha.slice(8))} de ${ctx.per.actual.nombre}`
  const corto = t => (t.length > 62 ? `${t.slice(0, 60).trim()}…` : t)
  const unicos = xs => xs.filter((x, i) => xs.findIndex(y => corto(y.titulo) === corto(x.titulo) && y.reviews === x.reviews) === i).slice(0, 5)
  const filasPdp = xs => unicos(xs).map(x => [corto(x.titulo), n1(x.valoracion), miles(x.reviews)])

  return [
    e.portada({
      bajada: `Abbott es segundo en la página 1 del estante con ${p1(sp.abbott.share)} y primero en búsqueda con ${p1(bp.abbott.share)}. El relevamiento del estante cambió de alcance: la comparación con octubre se hace por categoría.`,
    }),

    e.resumen({
      titulo: "Segundo en el estante, primero en búsqueda",
      items: [
        { titulo: `Estante: #${sp.abbott.puesto} con ${p1(sp.abbott.share)} de la página 1`,
          texto: `${sp.top[0].nombre} es primero con ${p1(sp.top[0].share)}. Los mejores retailers de Abbott son ${sp.por_retail[0].nombre} (${p1(sp.por_retail[0].share)}) y ${sp.por_retail[1].nombre} (${p1(sp.por_retail[1].share)}).` },
        { titulo: "Nutrición: primero en las cuatro categorías",
          texto: `Adulto ${p1(adu.abbott.share)}, pediátrica ${p1(ped.abbott.share)}, diabetes ${p1(dia.abbott.share)} y clínica ${p1(cli.abbott.share)}. Nestlé es segundo en adulto (${p1(boost.share)}) y en pediátrica (${p1(nido.share)}).` },
        { titulo: `Fórmula infantil: Abbott pasa a #${cN.formula.abbott.puesto}`,
          texto: `Sin contar Mercado Libre, Similac baja de ${n1(cA.formula.abbott.share)} a ${p1(cN.formula.abbott.share)}. NAN se releva más desde el ${Number(alertaNan.salto.dia.slice(8))} de octubre (${n1(nanA.share)} → ${p1(nanN.share)}).` },
        { titulo: "Búsqueda: primero y en alza",
          texto: `Abbott sube de ${n1(bpA.abbott.share)} a ${p1(bp.abbott.share)} de la página 1 y gana ${e.palabra(e.lideraBusqueda)} de ${e.palabra(e.genericas.length)} búsquedas genéricas. La excepción es rehidratación: ${g("rehidratacion").top[0].nombre} ${p1(g("rehidratacion").top[0].share_p1)}, Abbott ${p1(g("rehidratacion").abbott.share_p1)}.` },
      ],
    }),

    e.dosVistas({ nota: "La suba de la vista plataforma responde a la quita de categorías que se relevaban y no correspondían a Abbott." }),

    e.marcas({
      notas: [
        `<b>Cambió lo relevado.</b> Se quitaron categorías que no correspondían: F. del Ahorro bajó a un décimo de las filas de octubre y Amazon a la mitad.`,
        `<b>Mercado Libre.</b> Hasta octubre traía casi solo productos Abbott; en noviembre tiene ${n1(ml.filas_actual / ml.filas_anterior)} veces más filas. Eso pesa en la comparación por categoría.`,
        `<b>Abbott 1P y 3P.</b> La herramienta separa los vendedores terceros de Amazon y Mercado Libre. Sumados, Abbott tiene ${p1(unificado)} de la página 1.`,
      ],
    }),

    e.herramienta("sos", "p1", {
      titulo: "Abbott es segundo en la página 1 del estante",
      sinComparar: true,
      texto: [
        `Detrás de ${sp.top[0].nombre} (${p1(sp.top[0].share)}), con ${miles(sp.abbott.apariciones_p1)} apariciones. Siguen ${sp.top.slice(2, 5).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `El más bajo es ${ultimo(sp).nombre} (${p1(ultimo(sp).share)}). No se compara con octubre: cambió la cobertura del relevamiento.`,
      ],
    }),

    e.herramienta("sos", "total", {
      titulo: "En todas las páginas, uno de cada diez listados",
      sinComparar: true,
      texto: [
        `${st.top[0].nombre} tiene ${p1(st.top[0].share)} y más que duplica a Abbott. Los vendedores terceros de Abbott suman otro ${p1(st.abbott_3p)}.`,
        `En F. del Ahorro Abbott tiene ${p1(ret("sos", "p1", "FARMACIA DEL AHORRO"))} de la página 1 y ${p1(ret("sos", "total", "FARMACIA DEL AHORRO"))} del total: está mejor ubicado que su surtido.`,
      ],
    }),

    e.tablaEstante({
      titulo: `Abbott lidera ${e.palabra(e.lideraEstante())} de ${e.palabra(e.cats.length)} categorías; fórmula es la excepción`,
      compacta: true, cerca: true,
      llamados: [
        { alerta: true, texto: `<b>Fórmula infantil.</b> Similac pasa de ${n1(fA.abbott.share)} a ${p1(f.abbott.share)}. Pesan Mercado Libre, que en octubre traía casi solo Abbott, y NAN, que se releva más.` },
        { texto: `<b>Pediátrica.</b> PediaSure cede ${sinSigno(dif(ped.abbott.share, pedA.abbott.share))} pp y Nido Kinder sube de ${n1(nidoA.share)} a ${p1(nido.share)}. En página 1 PediaSure mejora: ${n1(pedA.abbott.share_p1)} → ${p1(ped.abbott.share_p1)}.` },
        { texto: `<b>Rehidratación.</b> Base muy chica: ${miles(reh.listados)} listados, casi todos de Amazon. Pedialyte se releva menos desde el ${Number(alertaPed.salto.dia.slice(8))} de octubre; no leer tendencia.` },
      ],
    }),

    h.lamina({
      kicker: "Fórmula infantil · detalle", pie: e.pie,
      titulo: "Similac compite mejor en Amazon y HEB que en farmacias",
      cuerpo: h.fila([
        h.subtitulo("Por fabricante · noviembre, todos los retailers") + h.tabla({
          compacta: true,
          columnas: ["Fabricante", { t: "Estante", num: true }, { t: "Pág. 1", num: true }, { t: "En stock", num: true }, { t: "Con dto.", num: true }],
          filas: f.duenos.slice(0, 6).map(o => [{ t: o.nombre, fuerte: o.nombre === A }, p1(o.share), p1(o.share_p1), p1(o.en_stock_pct), p1(o.con_descuento_pct)]),
        }),
        h.subtitulo("Abbott por retailer") + h.tabla({
          compacta: true,
          columnas: ["Retailer", { t: "Listados", num: true }, { t: "Abbott", num: true }, "Líder"],
          filas: f.por_retail.filter(r => r.listados >= 500).map(r => [r.nombre, miles(r.listados), { t: p1(r.abbott?.share ?? 0), fuerte: true, alerta: (r.abbott?.share ?? 0) < 10 }, `${r.duenos[0].nombre} ${p1(r.duenos[0].share)}`]),
        }),
      ]) + h.llamados([
        { texto: `<b>Dónde está fuerte.</b> En Amazon (${p1(abbottEn("formula", "AMAZON"))}) y HEB (${p1(abbottEn("formula", "HEB"))}) Similac está cerca del líder.` },
        { alerta: true, texto: `<b>Dónde falta.</b> En F. San Pablo y F. del Ahorro, las dos con más listados, Similac ronda el ${Math.round(abbottEn("formula", "FARMACIA SAN PABLO"))}%. En Walmart tiene ${p1(abbottEn("formula", "WALMART"))}.` },
        { texto: `<b>Página 1.</b> Similac tiene menos página 1 (${p1(f.abbott.share_p1)}) que estante (${p1(f.abbott.share)}). A Nestlé y Reckitt les pasa lo contrario.` },
      ]).replace('class="llamados"', 'class="llamados cerca"'),
    }),

    h.lamina({
      kicker: "Nutrición adulto, pediátrica y especializada", pie: e.pie,
      titulo: "Abbott lidera con margen; Nestlé presiona en autoservicios",
      cuerpo: h.grilla(3, [
        h.tarjeta({ clase: "media", etiqueta: "Nutrición adulto · Ensure", dato: p1(adu.abbott.share), titulo: `${boost.nombre} (Boost) ${p1(boost.share)}`,
          texto: `En página 1 la distancia se achica: ${p1(adu.abbott.share_p1)} contra ${p1(boost.share_p1)}. En HEB lidera Nestlé (${p1(liderEn("adulto", "HEB").share)}).` }),
        h.tarjeta({ clase: "media", etiqueta: "Nutrición pediátrica · PediaSure", dato: p1(ped.abbott.share), titulo: `${nido.nombre} (Nido Kinder) ${p1(nido.share)}`,
          texto: `Nestlé tiene más listados que Abbott en ${lista(nestleGanaPed.map(r => r.nombre))}. Solo ${p1(ped.abbott.en_stock_pct)} de los listados de PediaSure figura en stock.` }),
        h.tarjeta({ clase: "media", etiqueta: "Diabetes y clínica", dato: `${p1(dia.abbott.share)} · ${p1(cli.abbott.share)}`, titulo: "Glucerna y línea clínica",
          texto: `Fresenius solo tiene peso en F. San Pablo: ${p1(a.retailCat("diabetes", "FARMACIA SAN PABLO").duenos.find(x => x.nombre === "Fresenius").share)} en diabetes y ${p1(a.retailCat("clinica", "FARMACIA SAN PABLO").duenos.find(x => x.nombre === "Fresenius").share)} en clínica. Enterex suma ${p1(a.dueno("clinica", "Enterex").share)} en clínica.` }),
      ]) + h.banda({
        titulo: "Dónde presiona Nestlé",
        texto: `En HEB tiene más listados que Abbott en adulto (${p1(liderEn("adulto", "HEB").share)}) y en pediátrica (${p1(liderEn("pediatrica", "HEB").share)}). En pediátrica también gana en ${lista(nestleGanaPed.filter(r => r.retail !== "HEB").map(r => `${r.nombre} (${p1(r.duenos[0].share)})`))}. En las farmacias Abbott mantiene la delantera.`,
      }),
    }),

    e.herramienta("search", "p1", {
      titulo: "En búsqueda, un tercio de la página 1 es de Abbott",
      texto: [
        `#${bp.abbott.puesto} de ${bp.fabricantes_analizados} fabricantes, con ${miles(bp.abbott.apariciones_p1)} apariciones. Siguen ${bp.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `Mercado Libre sube de ${n1(ret("search", "p1", "MERCADO LIBRE", "anterior"))} a ${p1(ret("search", "p1", "MERCADO LIBRE"))}. Los más bajos son ${bp.por_retail.slice(-2).map(r => `${r.nombre} (${p1(r.share)})`).join(" y ")}.`,
      ],
    }),

    e.herramienta("search", "total", {
      titulo: "Contando todas las páginas, Abbott también es primero",
      texto: [
        `Abbott más que triplica a ${bt.top[1].nombre} (${p1(bt.top[1].share)}). Siguen ${bt.top.slice(2, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(" y ")}.`,
        `Parte de la suba frente a octubre es de cobertura: en noviembre se relevaron menos resultados de Amazon y F. del Ahorro. La página 1 es la lectura más firme.`,
      ],
    }),

    e.tablaBusqueda({
      titulo: `Abbott gana ${e.palabra(e.lideraBusqueda)} de ${e.palabra(e.genericas.length)} búsquedas genéricas`,
      llamados: [
        { alerta: true, texto: `<b>Rehidratación.</b> ${g("rehidratacion").top[0].nombre} domina los genéricos con ${p1(g("rehidratacion").top[0].share_p1)}; Abbott tiene ${p1(g("rehidratacion").abbott.share_p1)}. Quien busca “Pedialyte” sí lo encuentra: ${p1(mk("rehidratacion").abbott.share_p1)}.` },
        { alerta: true, texto: `<b>Fórmula infantil.</b> Abbott es #${g("formula").abbott.puesto} con ${p1(g("formula").abbott.share_p1)}, detrás de ${g("formula").top[0].nombre} (${p1(g("formula").top[0].share_p1)}) y ${g("formula").top[1].nombre} (${p1(g("formula").top[1].share_p1)}).` },
        { texto: `<b>Clínica.</b> En genéricos Abbott sube ${sinSigno(dif(g("clinica").abbott.share_p1, g("clinica", "anterior").abbott.share_p1))} pp. Con marca baja de ${n1(mk("clinica", "anterior").abbott.share_p1)} a ${p1(mk("clinica").abbott.share_p1)}: es la única búsqueda con marca donde Abbott tiene menos de la mitad de la página 1.` },
      ],
    }),

    h.lamina({
      kicker: "Perfect Store · en la herramienta", pie: e.pie,
      titulo: `Fichas de producto por canal al ${fechaPs}`,
      cuerpo: h.perfectStore(canales.map(c => ({ nombre: NOMBRE_CANAL[c.canal] || c.canal, archivo: `ps_${c.canal.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.png` }))) +
        `<p class="nota-tabla">${lista(sinResenas)} no ${sinResenas.length > 1 ? "muestran" : "muestra"} reseñas en sus fichas: ahí la valoración figura en cero.</p>`,
    }),

    h.lamina({
      kicker: "Perfect Store · reseñas en Amazon", pie: e.pie,
      titulo: `Amazon concentra las reseñas: ${miles(amazon.reviews_acumuladas)} en ${amazon.productos} productos`,
      cuerpo: h.fila([
        h.subtitulo("Productos con más reseñas") + h.tabla({ compacta: true, anchos: ["70%", "12%", "18%"],
          columnas: ["Producto", { t: "Nota", num: true }, { t: "Reseñas", num: true }], filas: filasPdp(amazon.mas_resenas) }),
        h.subtitulo("Productos con menor nota") + h.tabla({ compacta: true, anchos: ["70%", "12%", "18%"],
          columnas: ["Producto", { t: "Nota", num: true }, { t: "Reseñas", num: true }], filas: filasPdp(amazon.menor_nota) }),
      ]) + h.llamados([
        { texto: `<b>Cobertura.</b> ${amazon.con_resenas} de ${amazon.productos} productos tienen reseñas. La nota promedio que muestra la herramienta es ${n1(amazon.valoracion_promedio)}.` },
        { texto: `<b>Arriba.</b> ${amazon.con_4_8_o_mas} productos tienen 4,8 o más. Ensure Advance y Glucerna en polvo reúnen la mayor cantidad de opiniones.` },
        { alerta: true, texto: `<b>Abajo.</b> ${amazon.bajo_4_5} productos con reseñas están por debajo de 4,5. Las notas más bajas se repiten en variantes de Similac.` },
      ]).replace('class="llamados"', 'class="llamados cerca"'),
    }),

    h.lamina({
      kicker: "Disponibilidad y promociones", pie: e.pie,
      titulo: "Un tercio de los listados de Ensure y PediaSure figura sin stock",
      cuerpo: h.tabla({
        columnas: ["Categoría", { t: "Abbott en stock", num: true }, "Competidor en stock", { t: "Abbott con dto.", num: true }, { t: "Dto. promedio", num: true }, "Competidor con dto."],
        filas: e.cats.map(c => {
          const x = a.cat(c), r = x.duenos.find(o => o.nombre !== A)
          return [x.nombre, { t: p1(x.abbott.en_stock_pct), fuerte: true, alerta: x.abbott.en_stock_pct < 70 }, `${r.nombre} ${p1(r.en_stock_pct)}`,
            p1(x.abbott.con_descuento_pct), p1(x.abbott.descuento_promedio_pct), `${r.nombre} ${p1(r.con_descuento_pct)}`]
        }),
      }) + h.llamados([
        { alerta: true, texto: `<b>Stock.</b> Ensure figura en stock en ${p1(adu.abbott.en_stock_pct)} de sus listados y PediaSure en ${p1(ped.abbott.en_stock_pct)}. Nido Kinder aparece siempre disponible.` },
        { texto: `<b>Promociones.</b> Glucerna tiene descuento en ${p1(dia.abbott.con_descuento_pct)} de sus listados, de ${p1(dia.abbott.descuento_promedio_pct)} en promedio. En fórmula, Similac (${p1(f.abbott.con_descuento_pct)}) está en línea con NAN (${p1(a.dueno("formula", "Nestlé").con_descuento_pct)}).` },
        { texto: `<b>Cómo leerlo.</b> Es el porcentaje de listados relevados con stock o con precio rebajado, en todos los retailers. No mide ventas ni quiebres en tienda física.` },
      ]),
    }),

    e.prioridades({
      titulo: "Tres frentes para diciembre",
      items: [
        { titulo: "Fórmula infantil en farmacias",
          texto: `Similac ronda el ${Math.round(abbottEn("formula", "FARMACIA SAN PABLO"))}% en F. San Pablo y F. del Ahorro y tiene ${p1(abbottEn("formula", "WALMART"))} en Walmart. Ganar página 1 ahí, donde hoy tiene ${p1(f.abbott.share_p1)}.` },
        { titulo: "Disponibilidad de Ensure y PediaSure",
          texto: `Uno de cada tres listados figura sin stock (${p1(adu.abbott.en_stock_pct)} y ${p1(ped.abbott.en_stock_pct)} disponibles). Revisar con los retailers antes de las fiestas.` },
        { titulo: "Rehidratación y clínica en búsqueda",
          texto: `En genéricos de rehidratación Abbott tiene ${p1(g("rehidratacion").abbott.share_p1)} contra ${p1(g("rehidratacion").top[0].share_p1)} de ${g("rehidratacion").top[0].nombre}. En clínica con marca bajó a ${p1(mk("clinica").abbott.share_p1)}.` },
      ],
    }),
  ]
}

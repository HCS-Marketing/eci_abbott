// México · noviembre 2026 · la lectura del mes.
// Los números salen de datos/MX_2026-11.json (d) a través de los helpers (h, a); acá solo va el texto.
// En México la cobertura del relevamiento cambió mucho entre octubre y noviembre: la vista plataforma
// del estante no se compara contra octubre y las categorías se comparan sin Mercado Libre (d.comparable).

const estandar = require("../lib/estandar.cjs")

module.exports = ctx => {
  const { d, h, a, cfg } = ctx
  const e = estandar(ctx)
  const { p1, p2, n1, miles, dif } = h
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
  const sinMarca = (c, marca) => { const m = c.marcas.find(x => x.nombre === marca) || { n: 0, p1: 0 }; return { share: c.abbott.n * 100 / (c.listados - m.n), share_p1: c.abbott.p1 * 100 / (c.listados_p1 - m.p1) } }
  const nanN = cN.formula.marcas.find(x => x.nombre === "NAN"), nanA = cA.formula.marcas.find(x => x.nombre === "NAN")
  const fSin = sinMarca(cN.formula, "NAN"), fSinA = sinMarca(cA.formula, "NAN")
  const nestlePed = cN.pediatrica.duenos.find(x => x.nombre === "Nestlé"), nestlePedA = cA.pediatrica.duenos.find(x => x.nombre === "Nestlé")

  // Categorías con todos los retailers (foto de noviembre)
  const f = a.cat("formula"), adu = a.cat("adulto"), ped = a.cat("pediatrica"), dia = a.cat("diabetes"), cli = a.cat("clinica"), reh = a.cat("rehidratacion")
  const boost = a.dueno("adulto", "Nestlé"), nido = a.dueno("pediatrica", "Nestlé")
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
        { titulo: "Octubre no es comparable en el estante",
          texto: `Cambió lo relevado: F. del Ahorro pasó de ${miles(fda.filas_anterior)} a ${miles(fda.filas_actual)} filas y Mercado Libre de ${miles(ml.filas_anterior)} a ${miles(ml.filas_actual)}. El mes se compara por categoría y sin Mercado Libre.` },
        { titulo: `Fórmula infantil: Abbott pasa a #${cN.formula.abbott.puesto}`,
          texto: `Similac baja de ${n1(cA.formula.abbott.share)} a ${p1(cN.formula.abbott.share)}. NAN se releva más desde el ${Number(alertaNan.salto.dia.slice(8))} de octubre (${n1(nanA.share)} → ${p1(nanN.share)}). Sin NAN, Similac pasa de ${n1(fSinA.share)} a ${p1(fSin.share)}.` },
        { titulo: "Búsqueda: primero y en alza",
          texto: `Abbott sube de ${n1(bpA.abbott.share)} a ${p1(bp.abbott.share)} de la página 1 y gana ${e.palabra(e.lideraBusqueda)} de ${e.palabra(e.genericas.length)} búsquedas genéricas. La excepción es rehidratación: ${g("rehidratacion").top[0].nombre} ${p1(g("rehidratacion").top[0].share_p1)}, Abbott ${p1(g("rehidratacion").abbott.share_p1)}.` },
      ],
    }),

    e.dosVistas({ categoriaEjemplo: "formula" }),

    e.metodologia({
      notas: [
        `<b>Cambió la cobertura del estante.</b> F. del Ahorro bajó a un décimo de las filas de octubre, Amazon a la mitad y Mercado Libre se multiplicó por ${n1(ml.filas_actual / ml.filas_anterior)}. Por eso la vista plataforma no se compara con octubre.`,
        `<b>Categorías sin Mercado Libre.</b> Hasta octubre, Mercado Libre traía casi solo productos Abbott. La comparación mensual por categoría lo excluye. NAN se releva más desde el ${Number(alertaNan.salto.dia.slice(8))} de octubre.`,
        `<b>Abbott 1P y 3P.</b> En Amazon y Mercado Libre la herramienta separa los vendedores terceros. Sumados, Abbott tiene ${p1(unificado)} de la página 1 (${p2(sp.abbott.share)} + ${p2(sp.abbott_3p)}).`,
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

    h.lamina({
      kicker: "Vista categoría · estante", pie: e.pie,
      titulo: `Abbott lidera ${e.palabra(e.lideraEstante())} de ${e.palabra(e.cats.length)} categorías; fórmula es la excepción`,
      cuerpo: h.tabla({
        compacta: true,
        columnas: ["Categoría", { t: "Listados", num: true }, { t: "Abbott nov", num: true }, { t: "Pág. 1", num: true }, { t: "Puesto", num: true },
          "Principal competidor", { t: "Sin ML oct", num: true }, { t: "Sin ML nov", num: true }, { t: "Dif. pp", num: true }],
        filas: e.cats.map(c => {
          const x = a.cat(c), rival = x.duenos.find(o => o.nombre !== A)
          return [x.nombre, miles(x.listados), { t: p1(x.abbott.share), fuerte: true }, p1(x.abbott.share_p1), `#${x.abbott.puesto}`,
            `${rival.nombre} ${p1(rival.share)}`, p1(cA[c].abbott.share), p1(cN[c].abbott.share),
            { t: dif(cN[c].abbott.share, cA[c].abbott.share), alerta: h.difNum(cN[c].abbott.share, cA[c].abbott.share) < -1 }]
        }),
      }) + `<p class="nota-tabla">Las tres últimas columnas comparan octubre y noviembre sin Mercado Libre. Las demás muestran noviembre con todos los retailers.</p>` +
      h.llamados([
        { alerta: true, texto: `<b>Fórmula infantil.</b> Sin Mercado Libre, Similac baja de ${n1(cA.formula.abbott.share)} a ${p1(cN.formula.abbott.share)}. Unos ${sinSigno(dif(fSin.share, fSinA.share))} pp son baja propia; el resto es NAN, que se releva más.` },
        { texto: `<b>Pediátrica.</b> PediaSure cede ${sinSigno(dif(cN.pediatrica.abbott.share, cA.pediatrica.abbott.share))} pp y Nido Kinder sube de ${n1(nestlePedA.share)} a ${p1(nestlePed.share)}. En página 1 PediaSure mejora: ${n1(cA.pediatrica.abbott.share_p1)} → ${p1(cN.pediatrica.abbott.share_p1)}.` },
        { texto: `<b>Rehidratación.</b> Base muy chica: ${miles(reh.listados)} listados, casi todos de Amazon. Pedialyte se releva menos desde el ${Number(alertaPed.salto.dia.slice(8))} de octubre; no leer tendencia.` },
      ]).replace('class="llamados"', 'class="llamados cerca"'),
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

// Perú · noviembre 2026 · la lectura del mes.
// Los números salen de datos/PE_2026-11.json (d) a través de los helpers (h, a); acá solo va el texto.

const estandar = require("../lib/estandar.cjs")

module.exports = ctx => {
  const { d, h, a, cfg } = ctx
  const e = estandar(ctx)
  const { p1, n1, miles, dif } = h
  const A = "Abbott"
  const sinSigno = s => s.replace(h.MENOS, "").replace("+", "")

  // Plataforma
  const sp = a.herr("sos", "p1"), spA = a.herr("sos", "p1", "anterior")
  const st = a.herr("sos", "total")
  const bp = a.herr("search", "p1"), bpA = a.herr("search", "p1", "anterior")
  const bt = a.herr("search", "total")
  const ret = (vista, modo, r, mes) => a.herrRetail(vista, modo, r, mes)?.share
  const liderTotalSql = a.sql("sos").top_total[0]
  const retailersBusqueda = [...new Set(d.cobertura.actual.filter(c => c.tabla === "search").map(c => cfg.retailers[c.retail] || c.retail))]
  // Retailer donde Abbott más cae en página 1 del estante.
  const caidas = sp.por_retail.map(r => ({ ...r, antes: ret("sos", "p1", r.retail, "anterior") })).sort((x, y) => (x.share - x.antes) - (y.share - y.antes))
  const peorRet = caidas[0]

  // NAN entró al relevamiento a mitad de mes.
  const nan = a.marca("formula", "NAN"), nanA = a.marca("formula", "NAN", "anterior")
  const alertaNan = d.alertas.find(x => x.tipo === "marca" && x.marca === "NAN")
  const diaNan = Number(alertaNan.salto.dia.slice(8))
  const sinNan = a.plataformaSin("formula", "NAN"), sinNanA = a.plataformaSin("formula", "NAN", "anterior")
  const fSin = a.catSin("formula", "NAN"), fSinA = a.catSin("formula", "NAN", "anterior")
  // Apariciones de Abbott en página 1 por categoría: dónde se perdieron.
  const perdidas = e.cats.map(c => ({ nombre: a.cat(c).nombre.toLowerCase(), dif: a.cat(c).abbott.p1 - a.cat(c, "anterior").abbott.p1 }))
    .filter(x => x.dif < 0).sort((x, y) => x.dif - y.dif).slice(0, 3)

  // Categorías
  const f = a.cat("formula"), fA = a.cat("formula", "anterior"), reckitt = a.dueno("formula", "Reckitt")
  const adu = a.cat("adulto"), aduA = a.cat("adulto", "anterior")
  const inr = a.dueno("adulto", "InRetail"), inrA = a.dueno("adulto", "InRetail", "anterior")
  const dia = a.cat("diabetes"), diaA = a.cat("diabetes", "anterior")
  const fres = a.dueno("diabetes", "Fresenius"), fresA = a.dueno("diabetes", "Fresenius", "anterior")
  const diaInka = a.retailCat("diabetes", "INKAFARMA")
  const reh = a.cat("rehidratacion"), rehA = a.cat("rehidratacion", "anterior")
  const electrolife = a.dueno("rehidratacion", "Electrolife")

  // Búsqueda
  const g = (c, mes) => a.bus(c, "genericos", mes), mk = (c, mes) => a.bus(c, "marca", mes)
  const sh = (lista, nombre) => a.enTop(lista.top, nombre)?.share_p1
  const proteina = a.termino("adulto", "genericos", "PROTEINA"), suplemento = a.termino("adulto", "genericos", "SUPLEMENTO NUTRICIONAL")

  return [
    e.portada({
      bajada: `Abbott sigue primero en la página 1 del estante con ${p1(sp.abbott.share)}, pero cede ${sinSigno(dif(sp.abbott.share, spA.abbott.share))} puntos frente a octubre. La entrada de NAN al relevamiento explica menos de un punto.`,
    }),

    e.resumen({
      titulo: "Abbott sigue primero, con menos página 1 que en octubre",
      items: [
        { titulo: `Primer puesto en página 1: ${p1(sp.abbott.share)}`,
          texto: `Eran ${p1(spA.abbott.share)} en octubre. Siguen ${sp.top[1].nombre} (${p1(sp.top[1].share)}) y ${sp.top[2].nombre} (${p1(sp.top[2].share)}). La mayor baja está en ${peorRet.nombre}: ${n1(peorRet.antes)} → ${p1(peorRet.share)}.` },
        { titulo: "NAN explica poco de la baja",
          texto: `NAN se releva desde el ${diaNan} de noviembre (${miles(nanA.n)} → ${miles(nan.n)} listados). Sin NAN, Abbott queda en ${p1(sinNan.share_p1)}. Pierde apariciones en ${perdidas.map(x => x.nombre).join(", ").replace(/, ([^,]*)$/, " y $1")}.` },
        { titulo: "Adulto: manda la marca propia de InRetail",
          texto: `InRetail tiene ${p1(inr.share)} del estante de adulto (${p1(inrA.share)} en octubre) y Ensure ${p1(adu.abbott.share)}. El ${p1(inr.con_descuento_pct)} de sus listados tiene descuento, contra ${p1(adu.abbott.con_descuento_pct)} de Ensure.` },
        { titulo: "Búsqueda: fuerte con marca, floja en genéricos",
          texto: `Abbott tiene ${p1(bp.abbott.share)} de la página 1 de búsqueda (${p1(bpA.abbott.share)} en octubre). En genéricos de diabetes cae de ${n1(g("diabetes", "anterior").abbott.share_p1)} a ${p1(g("diabetes").abbott.share_p1)} y queda #${g("diabetes").abbott.puesto}.` },
      ],
    }),

    e.dosVistas({ categoriaEjemplo: "formula" }),

    e.metodologia({
      notas: [
        `<b>NAN entró a mitad de mes.</b> No tenía listados del 1 al ${diaNan - 1} de noviembre y aparece el ${diaNan} en ${alertaNan.salto.retailers} retailers a la vez. Parte de la suba de Nestlé es un cambio de alcance del relevamiento.`,
        `<b>Octubre recalculado.</b> La base se reprocesó después del reporte anterior: las cifras de octubre que se muestran acá pueden diferir en décimas de las publicadas entonces.`,
        `<b>Búsqueda en ${retailersBusqueda.length} retailers.</b> La búsqueda se releva en ${retailersBusqueda.join(" y ")}. ${e.retailers.filter(r => !retailersBusqueda.includes(r)).join(", ")} solo tiene estante.`,
      ],
    }),

    e.herramienta("sos", "p1", {
      titulo: "Abbott lidera la página 1, con menos distancia",
      texto: [
        `#${sp.abbott.puesto} de ${sp.fabricantes_analizados} fabricantes, con ${miles(sp.abbott.apariciones_p1)} apariciones (${miles(spA.abbott.apariciones_p1)} en octubre). Siguen ${sp.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `Tottus se mantiene en ${p1(ret("sos", "p1", "TOTTUS"))}. Las bajas están en Inkafarma (${n1(ret("sos", "p1", "INKAFARMA", "anterior"))} → ${p1(ret("sos", "p1", "INKAFARMA"))}) y Mifarma (${n1(ret("sos", "p1", "MIFARMA", "anterior"))} → ${p1(ret("sos", "p1", "MIFARMA"))}).`,
      ],
    }),

    e.herramienta("sos", "total", {
      titulo: "En todas las páginas, Abbott pesa mucho menos",
      texto: [
        `Abbott tiene ${p1(st.abbott.share)} de todos los listados. En Inkafarma baja a ${p1(ret("sos", "total", "INKAFARMA"))}: el catálogo largo trae muchas categorías donde Abbott no compite.`,
        `El #1 de la herramienta se ordena por página 1. Contando todas las páginas, ${liderTotalSql.nombre} tiene más listados (${p1(liderTotalSql.share_total)}), casi todos fuera de la página 1.`,
      ],
    }),

    e.tablaEstante({
      titulo: `Abbott lidera ${e.palabra(e.lideraEstante())} de ${e.palabra(e.cats.length)} categorías del estante`,
      llamados: [
        { alerta: true, texto: `<b>Fórmula infantil.</b> ${reckitt.nombre} lidera con ${p1(reckitt.share)}. Similac baja a ${p1(f.abbott.share)}; sin contar NAN quedaría en ${p1(fSin.share)}, contra ${p1(fSinA.share)} en octubre: hay una baja propia de unos ${sinSigno(dif(fSin.share, fSinA.share))} pp.` },
        { alerta: true, texto: `<b>Diabetes.</b> Glucerna cae de ${n1(diaA.abbott.share)} a ${p1(dia.abbott.share)} y ${fres.nombre} sube de ${n1(fresA.share)} a ${p1(fres.share)}. En Inkafarma están empatados (${p1(diaInka.abbott.share)} y ${p1(diaInka.duenos.find(x => x.nombre === "Fresenius").share)}). En página 1 Abbott conserva ${p1(dia.abbott.share_p1)}.` },
        { texto: `<b>Rehidratación.</b> Pedialyte es #${reh.abbott.puesto} con ${p1(reh.abbott.share)}, pero gana página 1: ${n1(rehA.abbott.share_p1)} → ${p1(reh.abbott.share_p1)}. No tiene listados con descuento; ${electrolife.nombre} lo tiene en ${p1(electrolife.con_descuento_pct)} de los suyos.` },
      ],
    }),

    e.herramienta("search", "p1", {
      titulo: "En búsqueda, un tercio de la página 1 es de Abbott",
      texto: [
        `#${bp.abbott.puesto} de ${bp.fabricantes_analizados} fabricantes, con ${miles(bp.abbott.apariciones_p1)} apariciones (${miles(bpA.abbott.apariciones_p1)} en octubre). Siguen ${bp.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `La baja se concentra en Mifarma: ${n1(ret("search", "p1", "MIFARMA", "anterior"))} → ${p1(ret("search", "p1", "MIFARMA"))}. Inkafarma pasa de ${n1(ret("search", "p1", "INKAFARMA", "anterior"))} a ${p1(ret("search", "p1", "INKAFARMA"))}.`,
      ],
    }),

    e.herramienta("search", "total", {
      titulo: "Fuera de la página 1 aparecen otros productos",
      texto: [
        `Contando todas las páginas, Abbott baja a ${p1(bt.abbott.share)}: los resultados largos traen suplementos deportivos y cuidado personal. Siguen ${bt.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `Para decidir conviene mirar la página 1: es lo que ve quien busca.`,
      ],
    }),

    e.tablaBusqueda({
      titulo: `Abbott gana ${e.palabra(e.lideraBusqueda)} de ${e.palabra(e.genericas.length)} búsquedas genéricas`,
      llamados: [
        { alerta: true, texto: `<b>Diabetes.</b> En genéricos Abbott pasa de #${g("diabetes", "anterior").abbott.puesto} a #${g("diabetes").abbott.puesto}; lidera ${g("diabetes").top[0].nombre} con ${p1(g("diabetes").top[0].share_p1)}. La suba con marca hay que leerla con cuidado: los resultados de “Glucerna” en página 1 bajaron de ${miles(mk("diabetes", "anterior").listados_p1)} a ${miles(mk("diabetes").listados_p1)}.` },
        { texto: `<b>Fórmula infantil.</b> ${g("formula").top[0].nombre} ocupa la mitad de la página 1 (${p1(g("formula").top[0].share_p1)}). Abbott es #${g("formula").abbott.puesto} con ${p1(g("formula").abbott.share_p1)}, ${sinSigno(dif(g("formula").abbott.share_p1, g("formula", "anterior").abbott.share_p1))} pp más que en octubre.` },
        { texto: `<b>Adulto.</b> Abbott es #1 por poco: ${p1(g("adulto").abbott.share_p1)} contra ${p1(g("adulto").top[1].share_p1)} de ${g("adulto").top[1].nombre}. Lidera “suplemento nutricional” (${p1(suplemento.abbott.share_p1)}) y no aparece en la página 1 de “proteína”.` },
      ],
    }),

    e.prioridades({
      titulo: "Tres frentes para diciembre",
      items: [
        { titulo: `${peorRet.nombre}: recuperar página 1`,
          texto: `Es donde más cae Abbott (${n1(peorRet.antes)} → ${p1(peorRet.share)}). Revisar fórmula infantil y Glucerna, que ahí empata con ${fres.nombre} en listados.` },
        { titulo: "Genéricos de diabetes y fórmula",
          texto: `En diabetes Abbott quedó #${g("diabetes").abbott.puesto} con ${p1(g("diabetes").abbott.share_p1)}. En “fórmula infantil” ${g("formula").top[0].nombre} triplica a Abbott. Son las dos búsquedas con más distancia por cerrar.` },
        { titulo: "Ensure y Pedialyte frente a las promociones",
          texto: `InRetail tiene descuento en ${p1(inr.con_descuento_pct)} de sus listados de adulto y gana estante. Pedialyte no registra descuentos y compite con marcas que sí. Definir la respuesta promocional.` },
      ],
    }),
  ]
}

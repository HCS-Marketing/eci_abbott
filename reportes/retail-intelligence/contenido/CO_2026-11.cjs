// Colombia · noviembre 2026 · la lectura del mes.
// Los números salen de datos/CO_2026-11.json (d) a través de los helpers (h, a); acá solo va el texto.

const estandar = require("../lib/estandar.cjs")

module.exports = ctx => {
  const { d, h, a } = ctx
  const e = estandar(ctx)
  const { p1, p2, n1, miles, dif } = h
  const A = "Abbott"

  // Plataforma
  const sp = a.herr("sos", "p1"), spA = a.herr("sos", "p1", "anterior")
  const st = a.herr("sos", "total"), stA = a.herr("sos", "total", "anterior")
  const bp = a.herr("search", "p1"), bpA = a.herr("search", "p1", "anterior")
  const bt = a.herr("search", "total"), btA = a.herr("search", "total", "anterior")
  const seg = lista => lista.top.find(x => x.nombre !== A)
  const ret = (vista, modo, r, mes) => a.herrRetail(vista, modo, r, mes)?.share
  const mejor = x => x.por_retail[0], peor = x => x.por_retail[x.por_retail.length - 1]

  const bajas = sp.por_retail.map(r => ret("sos", "p1", r.retail, "anterior") - r.share)
  const marcas = e.cats.map(c => a.bus(c, "marca")).filter(x => x && x.listados_p1 > 0).map(x => x.abbott.share_p1)

  // NAN entró al relevamiento a mitad de mes: lecturas con y sin esa marca.
  const nan = a.marca("formula", "NAN")
  const alertaNan = d.alertas.find(x => x.tipo === "marca" && x.marca === "NAN")
  const diaNan = alertaNan ? Number(alertaNan.salto.dia.slice(8)) : null
  const fSin = a.catSin("formula", "NAN"), fSinA = a.catSin("formula", "NAN", "anterior")

  // Categorías
  const f = a.cat("formula"), fA = a.cat("formula", "anterior")
  const nestle = a.dueno("formula", "Nestlé"), nestleA = a.dueno("formula", "Nestlé", "anterior")
  const reckitt = a.dueno("formula", "Reckitt"), nutren = a.dueno("adulto", "Nestlé")
  const reh = a.cat("rehidratacion"), rehA = a.cat("rehidratacion", "anterior")
  const pisa = a.dueno("rehidratacion", "PiSA")
  const rehFarmatodo = a.retailCat("rehidratacion", "FARMATODO")
  const dia = a.cat("diabetes"), diaA = a.cat("diabetes", "anterior"), diaFarmatodo = a.retailCat("diabetes", "FARMATODO")
  const diaRival = diaFarmatodo.duenos.find(x => x.nombre !== A)
  const adu = a.cat("adulto"), aduA = a.cat("adulto", "anterior")
  const cli = a.cat("clinica"), cliA = a.cat("clinica", "anterior")

  // Búsqueda
  const g = (c, mes) => a.bus(c, "genericos", mes), mk = (c, mes) => a.bus(c, "marca", mes)
  const suero = a.termino("rehidratacion", "genericos", "SUERO")
  const diarrea = a.termino("rehidratacion", "genericos", "DIARREA"), diarreaA = a.termino("rehidratacion", "genericos", "DIARREA", "anterior")
  const sh = (lista, nombre) => a.enTop(lista.top, nombre)?.share_p1
  const rappiBus = d.alertas.find(x => x.tipo === "retailer" && x.tabla === "search" && x.retail === "RAPPI")

  return [
    e.portada({
      bajada: `Abbott mantiene el primer puesto del estante digital con ${p1(sp.abbott.share)} de la página 1. La baja frente a ${e.MesAnt.toLowerCase()} se explica en su mayor parte por la entrada de NAN al relevamiento.`,
    }),

    e.resumen({
      titulo: "Abbott lidera estante y búsqueda; fórmula y rehidratación son la excepción",
      items: [
        { titulo: "Vista total: #1 en estante y en búsqueda",
          texto: `Estante, página 1: ${p1(sp.abbott.share)} (${p1(spA.abbott.share)} en octubre), casi el triple que ${seg(sp).nombre} (${p1(seg(sp).share)}). Búsqueda, página 1: ${p1(bp.abbott.share)} (${p1(bpA.abbott.share)} en octubre).` },
        { titulo: `Fórmula infantil: Similac es #${f.abbott.puesto}`,
          texto: `Similac tiene ${p1(f.abbott.share)} del estante y ${p1(f.abbott.share_p1)} de la página 1. Nestlé, con NAN y Nestógeno, suma ${p1(nestle.share)}; Reckitt (Enfamil), ${p1(reckitt.share)}.` },
        { titulo: "Nutrición: primero en las tres categorías",
          texto: `Adulto ${p1(adu.abbott.share)} (${dif(adu.abbott.share, aduA.abbott.share)}), diabetes ${p1(dia.abbott.share)} (${dif(dia.abbott.share, diaA.abbott.share)}) y clínica ${p1(cli.abbott.share)} (${dif(cli.abbott.share, cliA.abbott.share)}). Nestlé (Nutren) tiene ${p1(nutren.share)} en adulto.` },
        { titulo: "Rehidratación: PiSA sigue adelante",
          texto: `Pedialyte tiene ${p1(reh.abbott.share)} del estante (${dif(reh.abbott.share, rehA.abbott.share)}) contra ${p1(pisa.share)} de Electrolit. En la búsqueda “suero”, ${p1(suero.abbott.share_p1)} contra ${p1(sh(suero, "PiSA"))}.` },
      ],
    }),

    e.dosVistas(),

    e.marcas({
      notas: [
        `<b>NAN entró a mitad de mes.</b> No tenía listados del 1 al ${diaNan - 1} de noviembre y aparece el ${diaNan} en los ${alertaNan.salto.retailers} retailers a la vez. La suba de Nestlé es un cambio de alcance del relevamiento.`,
        `<b>Octubre recalculado.</b> La base se reprocesó después del reporte anterior: las cifras de octubre pueden diferir en décimas de las publicadas.`,
        `<b>Rappi en búsqueda.</b> Los resultados relevados pasaron de ${miles(rappiBus.filas_anterior)} a ${miles(rappiBus.filas_actual)}. Eso pesa en la vista total de búsqueda, no en la página 1.`,
      ],
    }),

    e.herramienta("sos", "p1", {
      titulo: "Abbott ocupa un tercio de la página 1 del estante",
      texto: [
        `#${sp.abbott.puesto} de ${sp.fabricantes_analizados} fabricantes, con ${miles(sp.abbott.apariciones_p1)} apariciones. Siguen ${sp.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `Mejor retailer: ${mejor(sp).nombre} (${p1(mejor(sp).share)}). El más bajo: ${peor(sp).nombre} (${p1(peor(sp).share)}). Los ${sp.por_retail.length} bajan entre ${n1(Math.min(...bajas))} y ${n1(Math.max(...bajas))} puntos; la entrada de NAN explica la mayor parte.`,
      ],
    }),

    e.herramienta("sos", "total", {
      titulo: "Uno de cada cuatro listados del estante es de Abbott",
      texto: [
        `Abbott también es #1 contando todas las páginas. Siguen ${st.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `La página 1 (${p1(sp.abbott.share)}) rinde más que el total: Abbott está mejor ubicado que su surtido. La mayor distancia está en Farmatodo: ${p1(ret("sos", "p1", "FARMATODO"))} en página 1 contra ${p1(ret("sos", "total", "FARMATODO"))} en total.`,
      ],
    }),

    e.tablaEstante({
      titulo: `Abbott lidera ${e.palabra(e.lideraEstante())} de ${e.palabra(e.cats.length)} categorías del estante`,
      llamados: [
        { alerta: true, texto: `<b>Fórmula infantil.</b> Nestlé sube de ${n1(nestleA.share)} a ${p1(nestle.share)} porque se sumó NAN (${miles(nan.n)} listados). Sin NAN, Similac pasa de ${n1(fSinA.share)} a ${p1(fSin.share)}: no perdió espacio frente a Enfamil ni al resto.` },
        { texto: `<b>Rehidratación.</b> Pedialyte sube ${dif(reh.abbott.share, rehA.abbott.share).replace("+", "")} pp, pero ${pisa.nombre} sigue primero con ${p1(pisa.share)}. En Farmatodo Abbott ya está adelante: ${p1(rehFarmatodo.abbott.share)} contra ${p1(rehFarmatodo.duenos.find(x => x.nombre === "PiSA").share)}.` },
        { texto: `<b>Diabetes y clínica.</b> Glucerna tiene ${p1(dia.abbott.share)} del estante, pero en Farmatodo ${diaRival.nombre} tiene más listados (${p1(diaRival.share)} contra ${p1(diaFarmatodo.abbott.share)}). En clínica Abbott cede ${dif(cli.abbott.share, cliA.abbott.share).replace(h.MENOS, "")} pp.` },
      ],
    }),

    e.herramienta("search", "p1", {
      titulo: "En búsqueda, Abbott es primero con amplia ventaja",
      texto: [
        `#${bp.abbott.puesto} de ${bp.fabricantes_analizados} fabricantes, con ${miles(bp.abbott.apariciones_p1)} apariciones. Siguen ${bp.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `Mejor retailer: ${mejor(bp).nombre} (${p1(mejor(bp).share)}). El más bajo: ${peor(bp).nombre} (${p1(peor(bp).share)}), la mitad del promedio.`,
      ],
    }),

    e.herramienta("search", "total", {
      titulo: "Fuera de la página 1 aparecen otros productos",
      texto: [
        `Contando todas las páginas, Abbott baja a ${p1(bt.abbott.share)}: los resultados largos traen bebidas, lácteos y cuidado personal. Siguen ${bt.top.slice(1, 4).map(x => `${x.nombre} ${p1(x.share)}`).join(", ")}.`,
        `La caída frente a octubre viene de Rappi, que relevó ${n1(rappiBus.filas_actual / rappiBus.filas_anterior)} veces más resultados. La página 1 no se movió.`,
      ],
    }),

    e.tablaBusqueda({
      titulo: `Abbott gana ${e.palabra(e.lideraBusqueda)} de ${e.palabra(e.genericas.length)} búsquedas genéricas`,
      llamados: [
        { alerta: true, texto: `<b>Rehidratación.</b> PiSA lidera los genéricos con ${p1(sh(g("rehidratacion"), "PiSA"))}. En “diarrea” Abbott pasó de #${diarreaA.abbott.puesto} a #${diarrea.abbott.puesto} (${n1(diarreaA.abbott.share_p1)} → ${p1(diarrea.abbott.share_p1)}) y PiSA quedó primero con ${p1(sh(diarrea, "PiSA"))}.` },
        { texto: `<b>Fórmula.</b> Abbott sigue #1 en “fórmula” pero baja ${dif(g("formula").abbott.share_p1, g("formula", "anterior").abbott.share_p1).replace(h.MENOS, "")} pp. ${g("formula").top[1].nombre} (${p1(g("formula").top[1].share_p1)}) y ${g("formula").top[2].nombre} (${p1(g("formula").top[2].share_p1)}) están cerca.` },
        { texto: `<b>Con marca.</b> Quien busca una marca de Abbott encuentra Abbott en ${Math.round(Math.min(...marcas))}% a ${Math.round(Math.max(...marcas))}% de la página 1. La más baja es Pedialyte (${p1(mk("rehidratacion").abbott.share_p1)}); Glucerna cede ${dif(mk("diabetes").abbott.share_p1, mk("diabetes", "anterior").abbott.share_p1).replace(h.MENOS, "")} pp.` },
      ],
    }),

    e.prioridades({
      titulo: "Tres frentes para diciembre",
      items: [
        { titulo: "Fórmula infantil con NAN adentro",
          texto: `Diciembre será el primer mes completo con NAN. Tomar ${p1(f.abbott.share)} del estante y ${p1(f.abbott.share_p1)} de página 1 como nueva línea base de Similac y seguir la distancia con Nestlé (${p1(nestle.share_p1)} en página 1).` },
        { titulo: "Rehidratación en búsqueda",
          texto: `Recuperar el primer puesto en “diarrea” y achicar la brecha en “suero” (${p1(suero.abbott.share_p1)} contra ${p1(sh(suero, "PiSA"))} de PiSA). Farmatodo muestra que se puede: ahí Pedialyte ya lidera el estante.` },
        { titulo: "Rappi y Glucerna en Farmatodo",
          texto: `Rappi es el retailer más bajo en estante (${p1(ret("sos", "p1", "RAPPI"))}) y en búsqueda (${p1(ret("search", "p1", "RAPPI"))}). En Farmatodo, revisar el surtido de Glucerna frente a ${diaRival.nombre}.` },
      ],
    }),
  ]
}

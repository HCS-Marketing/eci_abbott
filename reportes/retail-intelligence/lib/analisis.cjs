// Cálculos sobre datos/<PAIS>_<AAAA-MM>.json que usan los archivos de contenido.
// Todo número que aparece en una lámina sale de acá o directo del JSON: no se tipea a mano.

const ABBOTT = "Abbott"
const pct = (a, b) => (b > 0 ? (a * 100) / b : null)

function analisis(d) {
  const cat = (clave, mes = "actual") => d.categorias[mes][clave]
  const dueno = (clave, nombre, mes = "actual") => cat(clave, mes).duenos.find(x => x.nombre === nombre) || null
  const marca = (clave, nombre, mes = "actual") => cat(clave, mes).marcas.find(x => x.nombre === nombre) || null
  /** Mayor competidor de Abbott en la categoría (por listados totales). */
  const rival = (clave, mes = "actual") => cat(clave, mes).duenos.find(x => x.nombre !== ABBOTT) || null
  const retailCat = (clave, retail, mes = "actual") => cat(clave, mes).por_retail.find(r => r.retail === retail) || null

  /** Estante de una categoría recalculado sin una marca (ej. una que entró al relevamiento a mitad de mes). */
  const catSin = (clave, nombreMarca, mes = "actual") => {
    const c = cat(clave, mes), m = marca(clave, nombreMarca, mes) || { n: 0, p1: 0 }
    return { share: pct(c.abbott.n, c.listados - m.n), share_p1: pct(c.abbott.p1, c.listados_p1 - m.p1) }
  }
  /** Vista plataforma (estante) recalculada sin los listados de una marca de una categoría. */
  const plataformaSin = (clave, nombreMarca, mes = "actual") => {
    const s = d.plataforma_sql[mes].sos, m = marca(clave, nombreMarca, mes) || { n: 0, p1: 0 }
    return { share_p1: pct(s.abbott.p1, s.listados_p1 - m.p1), share_total: pct(s.abbott.n, s.listados - m.n) }
  }

  // Herramienta (lo que muestra el dashboard) y su réplica en SQL.
  const herr = (vista, modo, mes = "actual") => d.herramienta[mes][vista][modo]
  const sql = (vista, mes = "actual") => d.plataforma_sql[mes][vista]
  /** ¿La herramienta y la base dan lo mismo para Abbott (total y por retailer), al centésimo? */
  const coincide = (vista, modo, mes = "actual") => {
    const h = herr(vista, modo, mes), s = sql(vista, mes)
    const campoTot = modo === "p1" ? "share_p1" : "share_total"
    const campoRet = modo === "p1" ? "abbott_share_p1" : "abbott_share_total"
    if (!h.abbott || !s.abbott || Math.abs(h.abbott.share - s.abbott[campoTot]) > 0.005) return false
    return h.por_retail.every(r => {
      const x = s.por_retail.find(y => y.retail === r.retail)
      return x && Math.abs(r.share - x[campoRet]) <= 0.005
    })
  }
  const herrRetail = (vista, modo, retail, mes = "actual") => herr(vista, modo, mes).por_retail.find(r => r.retail === retail) || null

  // Búsqueda por categoría.
  const bus = (clave, tipo, mes = "actual") => d.busquedas[mes]?.[clave]?.[tipo] ?? null
  const termino = (clave, tipo, t, mes = "actual") => bus(clave, tipo, mes)?.por_termino.find(x => x.termino === t) ?? null
  const enTop = (lista, nombre) => lista.find(x => x.nombre === nombre) || null

  return { cat, dueno, marca, rival, retailCat, catSin, plataformaSin, herr, sql, coincide, herrRetail, bus, termino, enTop }
}

module.exports = { analisis, ABBOTT }

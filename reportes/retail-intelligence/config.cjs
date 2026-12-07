// Configuración del reporte mensual "Retail Intelligence" de Abbott.
// Todo lo que define el alcance del reporte vive acá: retailers, las seis
// categorías (qué marcas entran en cada una) y los términos de búsqueda.
//
// Las reglas de marca son expresiones regulares que se aplican sobre
// UPPER(TRIM(marca)) de eci.sos. "dueno" es el nombre que se muestra en el
// reporte (ej. Enfamil → Reckitt), no el fabricante de la base.

const ABBOTT = "Abbott"

const PAISES = {
  CO: {
    nombre: "Colombia",
    archivo: "Colombia",
    retailers: {
      "CRUZ VERDE": "Cruz Verde",
      "DROGUERIA VIRTUAL": "Droguería Virtual",
      "FARMATODO": "Farmatodo",
      "RAPPI": "Rappi",
      "REBAJA VIRTUAL": "Rebaja Virtual",
    },
    categorias: {
      formula: {
        nombre: "Fórmula infantil",
        marcas: [
          { dueno: ABBOTT, marca: "Similac", re: "^(SIMILAC|NEOSURE|ISOMIL)" },
          { dueno: "Reckitt", marca: "Enfamil", re: "^(ENFAMIL|ENFAGROW|ENFALAC|NUTRAMIGEN|PURAMINO)" },
          { dueno: "Nestlé", marca: "NAN", re: "^NAN( |$)" },
          { dueno: "Nestlé", marca: "Nestógeno", re: "^(PRENAN|NESTOGENO|BABY KLIM|ALTHERA|ALFARE|ALFAMINO)" },
          { dueno: "Alter", marca: "Nutribén", re: "^NUTRIBEN" },
          { dueno: "Sanulac", marca: "Alula", re: "^ALULA" },
          { dueno: "Nutricia", marca: "Nutrilon", re: "^(NUTRILON|NEOCATE|INFATRINI)" },
          { dueno: "PiSA", marca: "Nutribaby", re: "^NUTRIBABY" },
          { dueno: "Ordesa", marca: "Blemil", re: "^BLEMIL" },
          { dueno: "Alpina", marca: "Alpina Baby", re: "^ALPINA BABY" },
          { dueno: "Maeil", marca: "MAH", re: "^MAH( |$)" },
        ],
      },
      adulto: {
        nombre: "Nutrición adulto",
        marcas: [
          { dueno: ABBOTT, marca: "Ensure", re: "^ENSURE" },
          { dueno: "Nestlé", marca: "Nutren", re: "^NUTREN" },
        ],
      },
      pediatrica: {
        nombre: "Nutrición pediátrica",
        marcas: [{ dueno: ABBOTT, marca: "PediaSure", re: "^PEDIASURE" }],
      },
      diabetes: {
        nombre: "Diabetes",
        marcas: [
          { dueno: ABBOTT, marca: "Glucerna", re: "^GLUCERNA" },
          { dueno: "Fresenius", marca: "Diben", re: "^DIBEN" },
        ],
      },
      clinica: {
        nombre: "Nutrición clínica",
        marcas: [
          { dueno: ABBOTT, marca: "Nepro / Pulmocare / Prosure", re: "^(NEPRO|PULMOCARE|PROSURE)" },
          { dueno: "Fresenius", marca: "Fresubin", re: "^FRESUBIN" },
        ],
      },
      rehidratacion: {
        nombre: "Rehidratación oral",
        marcas: [
          { dueno: ABBOTT, marca: "Pedialyte", re: "^PEDIALYTE" },
          { dueno: "PiSA", marca: "Electrolit", re: "^(ELECTROLIT( |$)|HIDRALITOS)" },
          { dueno: "Tecnoquímicas", marca: "Hidraplus", re: "^HIDRAPLUS" },
          { dueno: "Genfar", marca: "Solhidrex", re: "^SOLHIDREX" },
        ],
      },
    },
    busquedas: {
      formula: { genericos: ["FORMULA"], marca: ["SIMILAC"] },
      adulto: { genericos: ["SUPLEMENTO", "PROTEINA"], marca: ["ENSURE"] },
      pediatrica: { genericos: ["NINOS", "CRECIMIENTO", "APETITO"], marca: ["PEDIASURE"] },
      diabetes: { genericos: ["DIABETES", "GLUCOSA", "INSULINA"], marca: ["GLUCERNA"] },
      rehidratacion: { genericos: ["SUERO", "HIDRATANTE", "DIARREA"], marca: ["PEDIALYTE"] },
    },
  },

  MX: {
    nombre: "México",
    archivo: "Mexico",
    retailers: {
      "AMAZON": "Amazon",
      "BENAVIDES": "Benavides",
      "FARMACIA DEL AHORRO": "F. del Ahorro",
      "FARMACIA SAN PABLO": "F. San Pablo",
      "HEB": "HEB",
      "MERCADO LIBRE": "Mercado Libre",
      "SAMS CLUB": "Sam’s Club",
      "WALMART": "Walmart",
    },
    categorias: {
      formula: {
        nombre: "Fórmula infantil",
        marcas: [
          { dueno: ABBOTT, marca: "Similac", re: "^(SIMILAC|NEOSURE|ISOMIL)" },
          { dueno: "Reckitt", marca: "Enfamil", re: "^(ENFAMIL|ENFAGROW|ENFALAC|NUTRAMIGEN)" },
          { dueno: "Nestlé", marca: "NAN", re: "^NAN( |$)" },
          { dueno: "Genomma Lab", marca: "Novamil", re: "^NOVAMIL" },
          { dueno: "FrieslandCampina", marca: "Friso", re: "^FRISO" },
          { dueno: "Ausnutria", marca: "Kabrita", re: "^KABRITA" },
          { dueno: "Sanulac", marca: "Alula", re: "^ALULA" },
          { dueno: "HiPP", marca: "HiPP", re: "^HIPP" },
        ],
      },
      adulto: {
        nombre: "Nutrición adulto",
        marcas: [
          { dueno: ABBOTT, marca: "Ensure", re: "^ENSURE" },
          { dueno: "Nestlé", marca: "Boost", re: "^BOOST" },
          { dueno: "Enterex", marca: "Enterex", re: "^ENTEREX$" },
        ],
      },
      pediatrica: {
        nombre: "Nutrición pediátrica",
        marcas: [
          { dueno: ABBOTT, marca: "PediaSure", re: "^PEDIASURE" },
          { dueno: "Nestlé", marca: "Nido Kinder", re: "^NIDO KINDER" },
          { dueno: "Vitalica", marca: "Vitalica Kids", re: "^VITALICA KIDS" },
        ],
      },
      diabetes: {
        nombre: "Diabetes",
        marcas: [
          { dueno: ABBOTT, marca: "Glucerna", re: "^GLUCERNA" },
          { dueno: "Fresenius", marca: "Diben", re: "^DIBEN" },
        ],
      },
      clinica: {
        nombre: "Nutrición clínica",
        marcas: [
          { dueno: ABBOTT, marca: "Nepro / Pulmocare / Prosure / Alitraq", re: "^(NEPRO|PULMOCARE|PROSURE|ALITRAQ)" },
          { dueno: "Fresenius", marca: "Fresubin", re: "^(FRESUBIN|SUPPORTAN)" },
          { dueno: "Enterex", marca: "Enterex especializado", re: "^ENTEREX .+" },
        ],
      },
      rehidratacion: {
        nombre: "Rehidratación oral",
        marcas: [
          { dueno: ABBOTT, marca: "Pedialyte", re: "^PEDIALYTE" },
          { dueno: "PiSA", marca: "Electrolit / Suerox", re: "^(ELECTROLIT( |$)|SUEROX)" },
          { dueno: "Electrolife", marca: "Electrolife", re: "^ELECTROLIFE" },
        ],
      },
    },
    busquedas: {
      formula: {
        genericos: ["FORMULA INFANTIL", "FORMULA PARA BEBES", "LECHE DE FORMULA", "ALIMENTACION PARA BEBES"],
        marca: ["SIMILAC", "FORMULA SIMILAC"],
      },
      adulto: {
        genericos: [
          "SUPLEMENTO NUTRICIONAL ADULTOS", "SUPLEMENTO NUTRICIONAL PARA ADULTOS", "NUTRICION PARA ADULTOS",
          "PROTEINA PARA ADULTOS MAYORES", "SUPLEMENTO PARA ADULTOS MAYORES", "BEBIDA NUTRICIONAL",
          "BEBIDA NUTRICIONAL PARA ADULTOS MAYORES",
        ],
        marca: ["ENSURE", "ENSURE ADVANCE", "ENSURE ORIGINAL", "ENSURE PRO-CARE", "ENSURE PROCARE"],
      },
      pediatrica: {
        genericos: ["COMPLEMENTO ALIMENTICIO NINOS", "PROTEINA PARA NINOS", "NUTRICION ESPECIALIZADA INFANTIL"],
        marca: ["PEDIASURE", "PEDIASURE ORIGINAL"],
      },
      diabetes: {
        genericos: ["SUPLEMENTO PARA DIABETES", "BEBIDA PARA DIABETICOS", "PROTEINA PARA DIABETICOS", "BATIDOS PARA DIABETICOS"],
        marca: ["GLUCERNA", "GLUCERNA ORIGINAL"],
      },
      clinica: {
        genericos: [
          "ALIMENTACION ENTERAL", "NUTRICION ENTERAL", "FORMULA ENTERAL", "SUPLEMENTO NUTRICIONAL CLINICO",
          "ALIMENTACION PARA CUIDADO RENAL", "ALIMENTACION PARA DIALISIS", "ALIMENTO PARA PACIENTES RENALES",
          "FORMULA PARA ENFERMEDAD RENAL CRONICA", "FORMULA RENAL BAJA EN PROTEINA",
          "NUTRICION PARA ENFERMEDAD RENAL CRONICA", "NUTRICION PARA PACIENTES RENALES",
          "PROTEINA PARA PACIENTES EN DIALISIS", "SUPLEMENTO PARA INSUFICIENCIA RENAL",
          "ALIMENTO PARA PACIENTES ONCOLOGICOS", "NUTRICION ONCOLOGICA", "NUTRICION PARA PACIENTES CON CANCER",
          "SUPLEMENTO PARA CANCER", "SUPLEMENTO PARA QUIMIOTERAPIA", "SUPLEMENTO CON GLUTAMINA",
          "ENFERMEDAD PULMONAR", "INSUFICIENCIA RESPIRATORIA", "NUTRICION PULMONAR",
        ],
        marca: ["NEPRO HP", "NEPRO LP", "NEPRO PARA DIALISIS", "NEPRO RENAL LP", "PROSURE", "ALITRAQ", "PULMOCARE"],
      },
      rehidratacion: {
        genericos: [
          "SUERO ORAL", "SUERO PARA DESHIDRATACION", "SOLUCION DE REHIDRATACION ORAL",
          "BEBIDAS ELECTROLITICAS", "BEBIDA HIDRATANTE CON ELECTROLITOS",
        ],
        marca: ["PEDIALYTE", "PEDIALITE"],
      },
    },
    // Perfect Store (Excel de proveedores): se analiza en México.
    perfectStore: true,
    // Retailers que se dejan fuera al comparar el estante por categoría contra el mes anterior,
    // porque su relevamiento cambió de alcance. Revisar cada mes con la sección "cobertura" de los datos.
    comparable: {
      excluir: ["MERCADO LIBRE"],
      motivo: "hasta octubre 2026 el relevamiento de Mercado Libre traía casi solo productos Abbott",
    },
  },

  PE: {
    nombre: "Perú",
    archivo: "Peru",
    retailers: {
      "INKAFARMA": "Inkafarma",
      "MIFARMA": "Mifarma",
      "TOTTUS": "Tottus",
    },
    categorias: {
      formula: {
        nombre: "Fórmula infantil",
        marcas: [
          { dueno: ABBOTT, marca: "Similac", re: "^(SIMILAC|NEOSURE|ISOMIL)" },
          { dueno: "Reckitt", marca: "Enfamil", re: "^(ENFAMIL|ENFAGROW|NUTRAMIGEN)" },
          { dueno: "Sanulac", marca: "Alula", re: "^ALULA" },
          { dueno: "InRetail", marca: "Babylac", re: "^BABYLAC" },
          { dueno: "Ordesa", marca: "Blemil", re: "^BLEMIL" },
          { dueno: "Alter", marca: "Nutribén", re: "^NUTRIBEN" },
          { dueno: "Nestlé", marca: "NAN", re: "^NAN( |$)" },
        ],
      },
      adulto: {
        nombre: "Nutrición adulto",
        marcas: [
          { dueno: ABBOTT, marca: "Ensure", re: "^ENSURE" },
          { dueno: "InRetail", marca: "Vital Vitaminado / Geriaplus", re: "^(VITAL( VITAMINADO)?$|GERIAPLUS$)" },
          { dueno: "Reckitt", marca: "Sustagen", re: "^SUSTAGEN" },
          { dueno: "Enterex", marca: "Enterex", re: "^ENTEREX" },
        ],
      },
      pediatrica: {
        nombre: "Nutrición pediátrica",
        marcas: [{ dueno: ABBOTT, marca: "PediaSure", re: "^PEDIASURE" }],
      },
      diabetes: {
        nombre: "Diabetes",
        marcas: [
          { dueno: ABBOTT, marca: "Glucerna", re: "^GLUCERNA" },
          { dueno: "Fresenius", marca: "Diben", re: "^DIBEN" },
          { dueno: "InRetail", marca: "Geriaplus DB", re: "^GERIAPLUS DB" },
        ],
      },
      clinica: {
        nombre: "Nutrición clínica",
        marcas: [
          { dueno: ABBOTT, marca: "Nepro / Pulmocare / Prosure / Alitraq / Osmolite", re: "^(NEPRO|PULMOCARE|PROSURE|ALITRAQ|OSMOLITE)" },
          { dueno: "Fresenius", marca: "Fresubin", re: "^FRESUBIN" },
          { dueno: "Inmunocare", marca: "Inmunocare", re: "^INMUNOCARE" },
        ],
      },
      rehidratacion: {
        nombre: "Rehidratación oral",
        marcas: [
          { dueno: ABBOTT, marca: "Pedialyte", re: "^PEDIALYTE" },
          { dueno: "Electrolight", marca: "Electrolight", re: "^ELECTROLIGHT" },
          { dueno: "Electrolife", marca: "Electrolife", re: "^ELECTROLIFE" },
          { dueno: "PiSA", marca: "Suerox", re: "^SUEROX" },
          { dueno: "Dilyte", marca: "Dilyte", re: "^DILYTE" },
        ],
      },
    },
    busquedas: {
      formula: { genericos: ["FORMULA INFANTIL"], marca: ["SIMILAC"] },
      adulto: { genericos: ["SUPLEMENTO NUTRICIONAL", "PROTEINA"], marca: ["ENSURE"] },
      pediatrica: { genericos: [], marca: ["PEDIASURE"] },
      diabetes: { genericos: ["DIABETES"], marca: ["GLUCERNA"] },
      rehidratacion: { genericos: ["REHIDRATANTE"], marca: ["PEDIALYTE"] },
    },
  },
}

// Nombre para mostrar de los fabricantes tal como vienen en la base.
const FABRICANTES = {
  "ABBOTT": "Abbott",
  "ABBOTT 3P": "Abbott 3P",
  "NESTLE": "Nestlé",
  "MEAD JOHNSON NUTRITION": "Mead Johnson",
  "PISA FARMACEUTICA": "PiSA",
  "FRESENIUS KIBA": "Fresenius",
  "TECNOQUIMICAS": "Tecnoquímicas",
  "GENFAR": "Genfar",
  "BOYDORR": "Boydorr",
  "INRETAIL": "InRetail",
  "FARMACIAS DEL AHORRO": "F. del Ahorro (marca propia)",
  "FRIESLANDCAMPINA": "FrieslandCampina",
  "KIMBERLY CLARK": "Kimberly Clark",
  "HEB": "HEB (marca propia)",
  "SAM S CLUB": "Sam’s Club (marca propia)",
  "POSTOBON": "Postobón",
  "COCA COLA": "Coca-Cola",
  "COLGATE PALMOLIVE": "Colgate-Palmolive",
  "JOHNSON JOHNSON": "Johnson & Johnson",
  "BDF MASIVOS": "Beiersdorf",
  "LOREAL MASIVOS": "L’Oréal",
  "L OREAL": "L’Oréal",
  "FHN NUTRITION": "FHN Nutrition",
  "PROCAPS DIABETR": "Procaps",
  "DR BROWN S": "Dr. Brown’s",
  "KIMBERLY CLARK": "Kimberly-Clark",
}

// La tabla eci.search trae algunos retailers con otro nombre.
const RETAIL_SEARCH_ALIAS = {
  "FARMACIAS BENAVIDES": "BENAVIDES",
  "TU DROGUERIA VIRTUAL": "DROGUERIA VIRTUAL",
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
const MESES_ABREV = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
const MESES_ARCHIVO = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"]

/** "2026-11" → datos del mes y del mes anterior. */
function periodo(mes) {
  const m = /^(\d{4})-(\d{2})$/.exec(mes)
  if (!m) throw new Error(`Mes inválido "${mes}". Usar AAAA-MM, por ejemplo 2026-11.`)
  const y = Number(m[1]), mo = Number(m[2])
  const iso = (yy, mm, dd) => `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`
  const ultimo = (yy, mm) => new Date(Date.UTC(yy, mm, 0)).getUTCDate()
  const armar = (yy, mm) => ({
    clave: `${yy}-${String(mm).padStart(2, "0")}`,
    anio: yy,
    nombre: MESES[mm - 1],
    abrev: MESES_ABREV[mm - 1],
    archivo: `${MESES_ARCHIVO[mm - 1]}${yy}`,
    desde: iso(yy, mm, 1),
    hasta: iso(yy, mm, ultimo(yy, mm)),
    finExclusivo: mm === 12 ? iso(yy + 1, 1, 1) : iso(yy, mm + 1, 1),
  })
  const py = mo === 1 ? y - 1 : y, pm = mo === 1 ? 12 : mo - 1
  const ny = mo === 12 ? y + 1 : y, nm = mo === 12 ? 1 : mo + 1
  return { actual: armar(y, mo), anterior: armar(py, pm), siguiente: armar(ny, nm) }
}

module.exports = { ABBOTT, PAISES, FABRICANTES, RETAIL_SEARCH_ALIAS, MESES, periodo }

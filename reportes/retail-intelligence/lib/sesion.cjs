// Cookie de sesión para hablar con el dashboard cuando corre en local.
// El dashboard firma la cookie "auth-token" con AUTH_SECRET; en local lo levantamos
// con un AUTH_SECRET propio (REPORTE_AUTH_SECRET) y firmamos la cookie con el mismo valor.
// No sirve contra producción: ahí el secreto es otro y no vive en este repo.

const { createHmac } = require("crypto")

const SECRETO_LOCAL = process.env.REPORTE_AUTH_SECRET || "reporte-local-secret"

function tokenSesion() {
  // Un minuto hacia atrás: el dashboard rechaza tokens "del futuro" y su reloj puede ir unos ms detrás.
  const payload = `reporte.${Date.now() - 60000}`
  return `${payload}.${createHmac("sha256", SECRETO_LOCAL).update(payload).digest("hex")}`
}

function cookieSesion() {
  return `auth-token=${tokenSesion()}`
}

module.exports = { SECRETO_LOCAL, tokenSesion, cookieSesion }

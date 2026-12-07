// Control mínimo de Chrome/Edge sin ventana vía DevTools Protocol.
// No usa dependencias: Node 22+ ya trae WebSocket y fetch.

const fs = require("fs")
const os = require("os")
const net = require("net")
const path = require("path")
const { spawn } = require("child_process")

const CANDIDATOS = [
  process.env.REPORTE_NAVEGADOR,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean)

function rutaNavegador() {
  const hit = CANDIDATOS.find(p => fs.existsSync(p))
  if (!hit) throw new Error("No encontré Chrome ni Edge. Definir REPORTE_NAVEGADOR con la ruta al ejecutable.")
  return hit
}

function puertoLibre() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.once("error", reject)
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

const dormir = ms => new Promise(r => setTimeout(r, ms))

/** Abre el navegador y devuelve una pestaña lista para usar. */
async function abrirNavegador({ ancho = 1440, alto = 1100, escala = 2 } = {}) {
  const puerto = await puertoLibre()
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "reporte-nav-"))
  const proc = spawn(rutaNavegador(), [
    "--headless=new", `--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`,
    `--window-size=${ancho},${alto}`, "--hide-scrollbars", "--no-first-run", "--disable-extensions", "about:blank",
  ], { stdio: "ignore" })

  let version = null
  for (let i = 0; i < 60 && !version; i++) {
    await dormir(250)
    try { version = await (await fetch(`http://127.0.0.1:${puerto}/json/version`)).json() } catch {}
  }
  if (!version) { proc.kill(); throw new Error("El navegador no respondió en el puerto de depuración.") }

  const ws = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("No pude conectar al navegador.")) })

  let seq = 0
  const pendientes = new Map()
  const enVuelo = new Set()
  let ultimaActividad = Date.now()
  ws.onmessage = ev => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pendientes.has(msg.id)) {
      const { res, rej } = pendientes.get(msg.id)
      pendientes.delete(msg.id)
      msg.error ? rej(new Error(msg.error.message)) : res(msg.result)
      return
    }
    if (msg.method === "Network.requestWillBeSent") { enVuelo.add(msg.params.requestId); ultimaActividad = Date.now() }
    if (msg.method === "Network.loadingFinished" || msg.method === "Network.loadingFailed") {
      enVuelo.delete(msg.params.requestId); ultimaActividad = Date.now()
    }
  }
  const enviar = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const id = ++seq
    pendientes.set(id, { res, rej })
    ws.send(JSON.stringify({ id, method, params, sessionId }))
  })

  const { targetId } = await enviar("Target.createTarget", { url: "about:blank" })
  const { sessionId } = await enviar("Target.attachToTarget", { targetId, flatten: true })
  const cdp = (method, params) => enviar(method, params, sessionId)
  await cdp("Page.enable")
  await cdp("Runtime.enable")
  await cdp("Network.enable")
  await cdp("Emulation.setDeviceMetricsOverride", { width: ancho, height: alto, deviceScaleFactor: escala, mobile: false })

  const pagina = {
    cdp,
    /** Evalúa una expresión JS en la página y devuelve su valor. */
    async evaluar(expresion) {
      const r = await cdp("Runtime.evaluate", { expression: expresion, returnByValue: true, awaitPromise: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    },
    async ir(url) {
      await cdp("Page.navigate", { url })
      await pagina.esperarRed()
    },
    /** Espera a que no haya pedidos de red en curso durante `quieto` ms. */
    async esperarRed({ quieto = 2000, maximo = 300000 } = {}) {
      const inicio = Date.now()
      await dormir(700)
      while (Date.now() - inicio < maximo) {
        if (enVuelo.size === 0 && Date.now() - ultimaActividad >= quieto) return
        await dormir(250)
      }
      throw new Error("La página siguió cargando datos más de lo esperado.")
    },
    /** Espera a que una expresión JS sea verdadera. */
    async esperar(expresion, { maximo = 300000, cada = 400 } = {}) {
      const inicio = Date.now()
      while (Date.now() - inicio < maximo) {
        if (await pagina.evaluar(`Boolean(${expresion})`)) return
        await dormir(cada)
      }
      throw new Error(`No se cumplió a tiempo: ${expresion}`)
    },
    /** Captura PNG del rectángulo {x, y, width, height} (coordenadas de documento). */
    async capturar(rect, archivo, margen = 0) {
      const clip = {
        x: Math.max(0, rect.x - margen), y: Math.max(0, rect.y - margen),
        width: rect.width + margen * 2, height: rect.height + margen * 2, scale: 1,
      }
      const { data } = await cdp("Page.captureScreenshot", { format: "png", clip, captureBeyondViewport: true })
      fs.mkdirSync(path.dirname(archivo), { recursive: true })
      fs.writeFileSync(archivo, Buffer.from(data, "base64"))
    },
    /** Imprime la página actual a PDF con el tamaño dado en pulgadas. */
    async pdf(archivo, { anchoIn, altoIn }) {
      const { data } = await cdp("Page.printToPDF", {
        printBackground: true, preferCSSPageSize: true, paperWidth: anchoIn, paperHeight: altoIn,
        marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
      })
      fs.writeFileSync(archivo, Buffer.from(data, "base64"))
    },
    async cerrar() {
      try { await enviar("Browser.close") } catch {}
      try { ws.close() } catch {}
      await dormir(400)
      try { proc.kill() } catch {}
      try { fs.rmSync(perfil, { recursive: true, force: true }) } catch {}
    },
  }
  return pagina
}

module.exports = { abrirNavegador, dormir }

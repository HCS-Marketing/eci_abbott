# Cómo hacer el reporte mensual Retail Intelligence (Abbott)

El reporte es un PDF por país (Colombia, México, Perú) con el formato de las presentaciones
`Abbott_<País>_Retail_Intelligence_<Mes><Año>.pdf`. Sale de los mismos datos que muestra el dashboard.

Todo lo necesario está en `reportes/retail-intelligence/`. Son tres pasos automáticos y uno de redacción.

| Paso | Qué hace | Comando |
|---|---|---|
| 1 | Extrae los datos del mes y del mes anterior | `1-datos.cjs` |
| 2 | Saca las capturas del dashboard | `2-capturas.cjs` |
| 3 | Se escribe la lectura del mes | archivo en `contenido/` |
| 4 | Arma el PDF | `3-render.cjs` |

Tiempo estimado: unos 20 minutos de máquina por país y una a dos horas de redacción y revisión.

## Antes de empezar

- Node 22 o superior y Chrome o Edge instalados.
- `npm install` hecho en la raíz del repo.
- El archivo `.env.local` de la raíz con `DATABASE_URL` (el mismo que usa el dashboard).
- El mes a reportar tiene que estar completo en la base.

Los scripts solo leen de la base. No modifican nada.

## Paso 0 · Levantar el dashboard en local

En una terminal, desde la raíz del repo:

```bash
AUTH_SECRET=reporte-local-secret npx next dev -p 3111
```

En PowerShell:

```powershell
$env:AUTH_SECRET = "reporte-local-secret"; npx next dev -p 3111
```

Dejarla abierta. Los scripts entran al dashboard local con una sesión firmada con ese mismo secreto,
así que no hace falta usuario ni contraseña. Ese secreto solo sirve en local, no en producción.

En otra terminal, definir la dirección del dashboard:

```bash
export REPORTE_BASE_URL=http://localhost:3111
```

En PowerShell: `$env:REPORTE_BASE_URL = "http://localhost:3111"`.

## Paso 1 · Datos

Un comando por país. El mes va como `AAAA-MM`.

```bash
node reportes/retail-intelligence/1-datos.cjs CO 2026-12
node reportes/retail-intelligence/1-datos.cjs PE 2026-12
node reportes/retail-intelligence/1-datos.cjs MX 2026-12
```

Deja `datos/<PAIS>_<AAAA-MM>.json` con el mes pedido y el anterior. Tarda de 2 a 10 minutos por país.
México es el más lento.

Para sumar solo la búsqueda por marca a un mes ya extraído, sin recalcular el resto, agregar
`--solo-marcas` al comando. La lámina de marcas por categoría necesita ese dato.

**Leer las alertas que imprime al final.** Avisa cuando cambió lo que se releva, que es distinto de
que haya cambiado el mercado:

- un retailer con muchas más o muchas menos filas que el mes anterior;
- una marca cuyos listados se duplican o caen a la mitad, con el día en que saltó.

En noviembre de 2026 hubo dos casos que cambiaron la lectura: NAN entró al relevamiento el 10 de
noviembre en Colombia y Perú, y en México cambió la cobertura de Farmacias del Ahorro, Amazon y
Mercado Libre. Cada alerta hay que explicarla en el reporte o descartarla con motivo.

## Paso 2 · Capturas

```bash
node reportes/retail-intelligence/2-capturas.cjs CO 2026-12
node reportes/retail-intelligence/2-capturas.cjs PE 2026-12
node reportes/retail-intelligence/2-capturas.cjs MX 2026-12
```

Abre el dashboard sin ventana, elige el país y el mes, y guarda en `capturas/<PAIS>_<AAAA-MM>/` las
tarjetas y las barras por retailer de Share of Shelf y Share of Search, en Página 1 y en Total.
En México suma las tarjetas de Perfect Store de cada canal.

Si el dashboard devuelve una vista vacía, el script reintenta solo. Si falla después de cuatro
intentos, volver a correrlo: casi siempre es un corte de la base.

## Paso 3 · Escribir la lectura del mes

Copiar el archivo del mes anterior y renombrarlo:

```bash
cp reportes/retail-intelligence/contenido/CO_2026-11.cjs reportes/retail-intelligence/contenido/CO_2026-12.cjs
```

Ese archivo es la lista de láminas. Lo que cambia cada mes es el texto: títulos, resumen ejecutivo,
llamados debajo de las tablas y prioridades.

Reglas para editarlo:

- **Ningún número se escribe a mano.** Todos salen del JSON con los helpers (`a.cat("formula")`,
  `a.herr("sos", "p1")`, `p1(...)`). Así el número de la lámina siempre coincide con el dato.
- **Los títulos afirman algo.** "Abbott lidera cuatro de seis categorías", no "Estante por categoría".
- **Revisar cada frase contra el mes nuevo.** El archivo copiado trae la historia del mes anterior.
  Una frase como "NAN entró a mitad de mes" deja de ser cierta al mes siguiente y hay que sacarla.
- **Las alertas del paso 1 van como notas en la lámina de marcas por categoría** y a donde afecten la lectura.

Láminas que se arman solas (`lib/estandar.cjs`): portada, dos vistas, marcas por categoría, las cuatro
de "En la herramienta", la tabla de estante por categoría, la tabla de búsqueda y prioridades.

- **Dos vistas** elige sola la categoría donde Abbott tiene más estante (entre las que tienen
  competidor relevado) y compara las dos vistas contra el mes anterior.
- **Marcas por categoría** muestra la marca de Abbott y sus dos competidores con más listados:
  cantidad de listados en el estante, cantidad de resultados en búsqueda y la diferencia.
- **Estante por categoría** muestra Total, Dif. pp, Pág. 1 y principal competidor. Con
  `retailAparte` suma el porcentaje de un retailer en los dos meses (México: Mercado Libre).
México tiene además fórmula en detalle, nutrición, Perfect Store, reseñas de Amazon y disponibilidad.

## Paso 4 · Armar el PDF

```bash
node reportes/retail-intelligence/3-render.cjs CO 2026-12 --vista
```

Deja el PDF en `reportes/Abbott_<Pais>_Retail_Intelligence_<Mes><Año>.pdf`.

Con `--vista` guarda además una imagen por lámina en `salida/<PAIS>_<AAAA-MM>/`. Mirarlas todas antes
de enviar. Si un texto pisa el pie de página, el script avisa con el número de lámina: hay que acortarlo.

Este paso no necesita ni la base ni el dashboard. Se puede repetir las veces que haga falta mientras
se ajusta el texto.

## Qué revisar antes de enviar

1. El porcentaje de cada lámina "En la herramienta" coincide con el de la captura que tiene al lado.
2. Cada alerta del paso 1 está explicada o descartada.
3. Las frases de causa ("baja por…") tienen un número que las respalda.
4. Ninguna lámina quedó con texto del mes anterior.
5. Los nombres de fabricantes se leen bien. Si aparece uno mal escrito ("Postobon"), agregarlo a
   `FABRICANTES` en `config.cjs` y volver a correr el paso 1.

## Cómo se calcula cada cosa

- **Participación.** Listados de Abbott sobre listados con fabricante identificado. Se excluye
  `MARCA LOCAL` (marcas propias de los retailers), igual que en el dashboard.
- **Abbott.** Todo fabricante cuyo nombre contiene "ABBOT". En México el dashboard separa los
  vendedores terceros de Amazon y Mercado Libre ("Abbott 3P"); el reporte muestra el número del
  dashboard y aclara el total sumado.
- **Página 1 y total.** Página 1 son los listados de la primera página. Total son todas las páginas
  relevadas. El puesto que muestra el dashboard siempre se ordena por página 1, también en modo Total.
- **Vista categoría (estante).** Cada categoría es un conjunto de marcas definido en `config.cjs`
  (por ejemplo, fórmula infantil: Similac, NAN, Enfamil…). La participación se calcula solo contra
  esas marcas.
- **Vista categoría (búsqueda).** Cada categoría tiene una lista de términos genéricos y otra de
  términos con marca en `config.cjs`. Se mide la página 1 de esos términos.
- **En stock y con descuento.** Porcentaje de listados con stock y con precio rebajado. No mide ventas.
- **Mes anterior.** Se recalcula cada vez con el mismo método. Si la base se reprocesó, puede diferir
  en décimas del reporte ya enviado. Aclararlo en metodología cuando pase.

## Cuándo tocar `config.cjs`

- Aparece una marca competidora nueva: agregarla a la categoría que corresponda.
- Se suma un retailer: agregarlo a `retailers` del país con el nombre a mostrar.
- Cambian los términos de búsqueda relevados: actualizar `busquedas`.
- Un retailer distorsiona la comparación mensual: `comparable` calcula las categorías sin ese retailer
  (México: Mercado Libre) y quedan en `d.comparable` para citarlas en el texto.

Después de cambiar `config.cjs` hay que volver a correr el paso 1.

## Límites conocidos

- El armado de categorías por marca es una reconstrucción del reporte de octubre de 2026. Reproduce
  esas cifras de cerca en Colombia y Perú, y con más diferencia en México. Si Abbott maneja otra
  definición de categorías, hay que ajustarla en `config.cjs`.
- Perfect Store solo existe para México y sale del Excel del proveedor, con la última fecha del mes.
- El dashboard local es lento con México. Si una consulta se corta, repetir el paso.

## Estructura de la carpeta

```
reportes/retail-intelligence/
  1-datos.cjs  2-capturas.cjs  3-render.cjs
  config.cjs            países, retailers, categorías, términos de búsqueda
  contenido/            la lectura de cada mes y país (se escribe a mano)
  datos/                JSON del paso 1
  capturas/             imágenes del paso 2
  salida/               HTML e imágenes de revisión (no se versiona)
  lib/                  diseño de láminas, tablas, navegador, cálculos
```

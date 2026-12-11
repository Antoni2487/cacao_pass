/**
 * Pruebas de seguridad contra un servidor en marcha (ver docs/06-seguridad.md).
 *
 *   npm run build && npm start
 *   node scripts/pruebas-seguridad.mjs                 # http://localhost:3000
 *   node scripts/pruebas-seguridad.mjs https://cacaopass.vercel.app
 *
 * Solo hace peticiones sin sesión: no crea ni cambia datos.
 */
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const LOTE = process.argv[3] ?? "LT-26-0001";
const UUID = "00000000-0000-4000-8000-000000000000";

let fallos = 0;
async function caso(nombre, peticion, comprobar) {
  try {
    const res = await peticion();
    const cuerpo = await res.text();
    const error = comprobar(res, cuerpo);
    if (error) throw new Error(error);
    console.log(`  ok   ${nombre}`);
  } catch (e) {
    fallos++;
    console.log(`  FALLA ${nombre}: ${e.message}`);
  }
}
const estado =
  (...esperados) =>
  (res) =>
    esperados.includes(res.status) ? null : `esperaba ${esperados.join("/")}, llegó ${res.status}`;

const post = (ruta, body) => () => fetch(BASE + ruta, { method: "POST", body, redirect: "manual" });
const archivo = (bytes, nombre = "prueba.bin") => {
  const fd = new FormData();
  fd.append("archivo", new Blob([new Uint8Array(bytes)]), nombre);
  return fd;
};

console.log(`Pruebas contra ${BASE}\n\nCabeceras`);
await caso(
  "cabeceras de seguridad en la portada",
  () => fetch(BASE + "/"),
  (res) => {
    const faltan = [
      "content-security-policy",
      "x-frame-options",
      "x-content-type-options",
      "strict-transport-security",
      "referrer-policy",
      "permissions-policy",
    ].filter((h) => !res.headers.get(h));
    if (faltan.length) return `faltan ${faltan.join(", ")}`;
    if (res.headers.get("x-powered-by")) return "envía X-Powered-By";
  },
);

console.log("\nControl de acceso (sin sesión → 401)");
await caso(
  "POST /api/lotes/[codigo]/etapas/1",
  post(`/api/lotes/${LOTE}/etapas/1`, new FormData()),
  estado(401),
);
await caso(
  "POST /api/etapas/[id]/documentos",
  post(`/api/etapas/${UUID}/documentos`, new FormData()),
  estado(401),
);
await caso(
  "DELETE /api/documentos/[id]",
  () => fetch(`${BASE}/api/documentos/${UUID}`, { method: "DELETE" }),
  estado(401),
);
await caso("POST /api/etapas/[id]/sellar", post(`/api/etapas/${UUID}/sellar`), estado(401));
await caso(
  "GET /api/cron/mantener-activo",
  () => fetch(`${BASE}/api/cron/mantener-activo`),
  estado(401),
);
await caso(
  "/panel redirige al login",
  () => fetch(`${BASE}/panel`, { redirect: "manual" }),
  (res) =>
    res.status >= 300 && res.status < 400 && (res.headers.get("location") ?? "").includes("/login")
      ? null
      : `llegó ${res.status}`,
);

console.log("\nEntradas");
for (const codigo of ["LT-xx", "' OR 1=1--", "<script>", "..%2F..%2Fetc"]) {
  await caso(
    `verificar ${JSON.stringify(codigo)} → 400/404`,
    () => fetch(`${BASE}/api/lotes/${encodeURIComponent(codigo)}/verificar`),
    estado(400, 404),
  );
}
await caso(
  "verificar-documento con código inválido → 400",
  post("/api/lotes/LT-xx/verificar-documento", archivo([1, 2, 3])),
  estado(400),
);
await caso(
  "verificar-documento sin formulario → 400",
  post(`/api/lotes/${LOTE}/verificar-documento`, undefined),
  estado(400),
);
await caso(
  "verificar-documento con 5 MB → 413",
  post(`/api/lotes/${LOTE}/verificar-documento`, archivo(new Uint8Array(5 * 1024 * 1024))),
  estado(413),
);
await caso(
  "verificar-documento con un archivo cualquiera → 200 coincide:false",
  post(`/api/lotes/${LOTE}/verificar-documento`, archivo([...Buffer.from(`hola ${Date.now()}`)])),
  (res, cuerpo) => {
    if (res.status !== 200) return `llegó ${res.status}: ${cuerpo.slice(0, 120)}`;
    const json = JSON.parse(cuerpo);
    if (json.coincide !== false || !/^[0-9a-f]{64}$/.test(json.hash)) return `respuesta ${cuerpo}`;
  },
);

console.log("\nFugas");
await caso(
  "la verificación pública no expone correos ni coordenadas",
  () => fetch(`${BASE}/api/lotes/${LOTE}/verificar`),
  (res, cuerpo) => {
    if (res.status !== 200) return `llegó ${res.status}`;
    if (/@[a-z0-9-]+\.[a-z]/i.test(cuerpo)) return "aparece un correo";
    if (/latitud|longitud|historia/.test(cuerpo)) return "aparecen datos privados";
  },
);

console.log(fallos ? `\n${fallos} prueba(s) fallaron.` : "\nTodas las pruebas pasaron.");
process.exit(fallos ? 1 : 0);

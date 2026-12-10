# Cadena de sellos, documentos por etapa y verificación pública — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que cada lote pase por las 5 etapas del INIA, que cada etapa guarde documentos con su SHA-256, y que se selle en Polygon Amoy un hash encadenado al de la etapa anterior, verificable desde el QR.

**Architecture:** Se separa "registrar" de "sellar": la etapa nace como `borrador` (datos y documentos editables) y el botón *Sellar* la congela, arma el JSON canónico (con los hashes de sus documentos y el `hash_anterior`), lo hashea y envía la transacción. La verificación reconstruye el payload con los datos **actuales** de la base de datos y los bytes **actuales** de cada archivo, y recorre la cadena en orden: una etapa alterada pone en rojo esa etapa y todas las siguientes. Toda la lógica de decisión vive en funciones puras con tests; la capa de servicio solo lee, escribe y llama a la red.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Supabase (Postgres + Storage), ethers 6 en Polygon Amoy (chain ID 80002), Vitest, Tailwind v4. `pdf-lib` (nueva, solo dev) para generar los PDF de ejemplo.

**Spec:** [docs/superpowers/specs/2026-12-09-cadena-de-sellos.pdf](../specs/2026-12-09-cadena-de-sellos.pdf). Léela antes de empezar.

## Decisiones tomadas (difieren del PDF a propósito)

| PDF | Aquí | Por qué |
|---|---|---|
| `qr_token` UUID | Se sigue usando `lotes.codigo` (`LT-26-0007`) en la URL | El código ya es público y los QR impresos ya lo usan |
| `ALCHEMY_URL`, `PRIVATE_KEY` | `RPC_URL`, `WALLET_PRIVATE_KEY` | Ya configuradas en Vercel |
| Tablas `Documento` y `Sello` | Se amplían `evidencias` y `etapas` (sello 1:1 = columnas en `etapas`) | No romper consultas ni RLS existentes |
| Verificar recalculando desde `payload_canonico` | Se recalcula desde las **columnas actuales** y los **archivos actuales**; `payload_canonico` se guarda para mostrarlo y auditar | Si solo se rehashea el payload guardado, editar `datos` a mano no se detecta (el checklist exige detectarlo) |
| Contrato Solidity | Fuera de alcance | El PDF dice que basta la transacción con `data` |
| Código `CACAO-2026-001` | Formato actual `LT-AA-NNNN` | Cosmético; los QR y el patrón de URL dependen del formato |
| Python `json.dumps` | `jsonCanonico()` de `src/lib/trazabilidad/hash.ts` | Ya existe y está probado |
| "Una corrección se registra como sello nuevo" (regla 2) | Fuera de alcance: una etapa sellada simplemente no se puede cambiar | No está en el checklist de la demo; agregaría un sexto tipo de registro y su propia verificación |

## Global Constraints

- Las 5 etapas, en este orden fijo: `cosecha` (Cosecha y quiebra), `fermentacion` (Fermentación), `secado` (Secado), `calidad` (Calidad y almacenamiento), `exportacion` (Acopio, transporte y exportación).
- Hash: SHA-256 en hex minúscula de 64 caracteres. JSON canónico: claves ordenadas en todos los niveles, sin espacios.
- Génesis: `hash_anterior` de la etapa 1 = `"0".repeat(64)`.
- `hash_anterior` de la etapa N = hash de la etapa N−1 del mismo lote.
- Lista `documentos` del payload: hashes de documento ordenados alfabéticamente.
- A la blockchain va solo el hash del registro: tx de 0 POL a la propia wallet, `data = "0x" + hash`, red según `NEXT_PUBLIC_RED_BLOCKCHAIN` (hoy `amoy`, chain ID 80002).
- Archivos aceptados: PDF, JPG, PNG, WEBP; máximo 4 MB **por archivo** (límite de cuerpo de Vercel 4.5 MB); máximo 10 documentos por etapa.
- Reglas: no se crea ni se sella la etapa N si la N−1 no está sellada **y** con `tx_hash`; una etapa sellada no acepta cambios de datos ni documentos (la API responde 409); para sellar deben estar todos los documentos obligatorios del catálogo.
- Git Flow: una rama `feature/<nombre>` por tarea desde `develop`, Conventional Commits en español, merge `--no-ff` a `develop`. **Commits solo a nombre del usuario: sin línea `Co-Authored-By`.** Nada a `main` hasta la tarea 12.
- Textos de la interfaz en español, en frases normales (sin MAYÚSCULAS en etiquetas), con los tokens de diseño de `src/app/globals.css`.
- Entrega: lunes 14 de diciembre de 2026. Producción: https://cacaopass.vercel.app (se despliega solo al hacer push a `main`).

## Review Focus

1. **Doble clic en "Sellar" o dos operadores a la vez** → solo se envía una transacción. El congelado se hace con un `update … where estado = 'borrador'` condicional; si no afecta filas, 409. Lo cubre la regla `puedeSellar` (tarea 4) más el paso de prueba manual de la tarea 8.
2. **La transacción falla tras congelar (sin POL, RPC caído)** → la etapa queda `sellada` sin `tx_hash`, se puede reintentar con el mismo hash y la etapa siguiente queda bloqueada hasta entonces. Test `bloquea la etapa siguiente si la anterior no tiene tx` (tarea 4).
3. **Un archivo borrado o ilegible en Storage** → esa etapa sale "alterada: documento no encontrado" y las siguientes "cadena rota", sin error 500. Test `documento faltante cuenta como alterado` (tarea 3).
4. **Lotes reales con una etapa sellada con la fórmula vieja (v1)** → siguen verificando, y su etapa 2 nueva se encadena al hash v1. Test `encadena una etapa v2 sobre una v1` (tarea 3).
5. **Fallo de red durante la verificación** → `error_red` ("no se pudo verificar"), nunca "alterado". Test `sin respuesta de la blockchain no acusa alteración` (tarea 3).

---

## Mapa de archivos

| Archivo | Responsabilidad |
|---|---|
| `src/types/dominio.ts` | Tipos `TipoEtapa`, `Etapa`, `Documento`, `EstadoEtapaRegistro`; etiquetas |
| `src/lib/trazabilidad/catalogo.ts` *(nuevo)* | Campos por etapa, catálogo de tipos de documento, avisos de referencia INIA |
| `src/lib/validaciones/etapa.ts` | Esquema zod del borrador según la etapa; validación de archivos (ya existe la de firma de bytes) |
| `src/lib/trazabilidad/hash.ts` | Payload v2, `calcularHashRegistro`, `hashDocumento`, `GENESIS`; la v1 se conserva para lotes viejos |
| `src/lib/trazabilidad/reglas.ts` *(nuevo)* | Reglas de negocio puras: qué se puede guardar, adjuntar y sellar |
| `src/lib/trazabilidad/verificacion.ts` | `evaluarCadena()`: estado de cada etapa recorriendo la cadena |
| `src/lib/trazabilidad/resumen.ts` | Contar `cadena_rota` como alteración en el dashboard |
| `src/lib/trazabilidad/registro.ts` *(nuevo)* | Escritura: borrador, documentos, sellado, reintento |
| `src/lib/trazabilidad/servicio.ts` | Lectura y verificación (descarga y rehashea archivos), búsqueda de documento por hash |
| `supabase/migrations/20261210000000_cadena_de_sellos.sql` *(nuevo)* | Nuevas etapas, columnas del sello y de documentos |
| `src/app/api/...` | Rutas nuevas y adaptadas (tarea 7) |
| `src/app/panel/lotes/[codigo]/etapas/[numero]/*` *(nuevo)* | Pantalla de una etapa: datos, documentos, sellar |
| `src/app/lote/[codigo]/recorrido/page.tsx`, `src/components/publico/verificar-documento.tsx` *(nuevo)* | Línea de tiempo pública con cadena y verificación de documentos |
| `scripts/lotes-de-ejemplo.ts` | 4 lotes de demo con documentos PDF reales, uno con archivo alterado y otro con dato alterado |

---

### Task 1: Catálogo de etapas, campos y documentos

**Files:**
- Modify: `src/types/dominio.ts` (`TIPOS_ETAPA`, `ETIQUETAS.tipoEtapa`)
- Create: `src/lib/trazabilidad/catalogo.ts`
- Modify: `src/lib/validaciones/etapa.ts` (reemplaza `esquemaEtapa`)
- Test: `src/lib/trazabilidad/catalogo.test.ts`, `src/lib/validaciones/etapa.test.ts` (ampliar)

**Interfaces:**
- Produces:
  - `TIPOS_ETAPA = ["cosecha","fermentacion","secado","calidad","exportacion"] as const`
  - `ETIQUETAS.tipoEtapa`: `Cosecha y quiebra`, `Fermentación`, `Secado`, `Calidad y almacenamiento`, `Acopio, transporte y exportación`
  - `interface CampoEtapa { nombre: string; etiqueta: string; tipo: "texto" | "numero" | "entero" | "fecha" | "seleccion"; requerido: boolean; unidad?: string; opciones?: { valor: string; etiqueta: string }[]; min?: number; max?: number; ayuda?: string }`
  - `CAMPOS_ETAPA: Record<TipoEtapa, CampoEtapa[]>`
  - `interface TipoDocumento { id: string; etapa: TipoEtapa; nombre: string; emisor: string; obligatorio: boolean }`
  - `TIPOS_DOCUMENTO: TipoDocumento[]`, `documentosDeEtapa(tipo): TipoDocumento[]`, `faltantesObligatorios(tipo, idsAdjuntos: string[]): TipoDocumento[]`
  - `avisosDeEtapa(tipo, datos: Record<string, unknown>): string[]` (advertencias que **no bloquean**)
  - `esquemaBorrador(tipo: TipoEtapa)`: zod que valida `ubicacion`, `fecha` (como hoy) y los campos de `CAMPOS_ETAPA[tipo]`, y devuelve `{ ubicacion, fecha, datos }`

Campos (nombre → etiqueta, tipo, requerido). Sin unidad = texto libre:

| Etapa | Campos |
|---|---|
| cosecha | `fecha_cosecha` fecha ✔, `fecha_quiebra` fecha ✔, `kg_baba` numero kg ✔ |
| fermentacion | `fecha_inicio` fecha ✔, `fecha_fin` fecha ✔, `metodo` seleccion (`cajon` Cajón, `saco` Saco, `otro` Otro) ✔, `kg_masa` numero kg ✔, `remociones` entero ✔, `temp_max_c` numero °C |
| secado | `fecha_inicio` ✔, `fecha_fin` ✔, `metodo` seleccion (`solar` Solar, `tendal` Tendal, `artificial` Artificial) ✔, `humedad_final_pct` numero % 0–100 ✔, `kg_secos` numero kg ✔ |
| calidad | `pct_fermentados` ✔, `pct_violetas` ✔, `pct_pizarrosos` ✔, `pct_mohosos` ✔ (numero % 0–100), `humedad_pct` numero % ✔, `peso_100_granos_g` numero g, `cadmio_mg_kg` numero mg/kg ✔, `almacen` texto ✔, `envase` seleccion (`yute` Sacos de yute sobre parihuelas, `otro` Otro) |
| exportacion | `centro_acopio` ✔, `transportista` ✔, `guia_remision` ✔, `exportador` ✔, `destino` ✔, `partida_arancelaria` ✔ (valor por defecto en el formulario `1801.00.00`), `contenedor` ✔ |

Avisos (texto exacto):
- cosecha: quiebra más de 2 días después de la cosecha → `"La quiebra debería hacerse dentro de las 48 h de la cosecha."`
- fermentacion: `kg_masa < 100` → `"Se recomienda fermentar al menos 100 kg."`; `remociones` fuera de 4–5 → `"Lo usual son 4 o 5 remociones."`; días entre inicio y fin fuera de 5–6 → `"La fermentación suele durar 5 a 6 días."`
- secado: `humedad_final_pct > 8` → `"La humedad final debería quedar entre 7 % y 8 %."`
- calidad: `humedad_pct > 7` → `"La humedad máxima para almacenar es 7 %."`; `pct_mohosos > 3` → `"Más de 3 % de granos mohosos daña el sabor."`

Catálogo (`id` · etapa · nombre · emisor · obligatorio), copiado de la tabla "Documentos por etapa" del PDF:
`registro_parcela` · cosecha · Registro del productor y de la parcela georreferenciada · Productor / cooperativa · sí;
`fitosanitario_produccion` · cosecha · Certificado fitosanitario de lugar de producción · Senasa · no;
`foto_cosecha` · cosecha · Foto de la cosecha / registro de campo · Productor · no;
`ficha_fermentacion` · fermentacion · Ficha de fermentación · Productor / centro de beneficio · sí;
`ficha_secado` · secado · Ficha de secado · Productor / centro de beneficio · sí;
`prueba_corte` · calidad · Ficha de prueba de corte · Laboratorio de calidad · sí;
`analisis_cadmio` · calidad · Análisis de cadmio · Laboratorio acreditado · sí;
`certificado_calidad` · calidad · Ficha técnica / certificado de calidad · Laboratorio o exportador · no;
`certificacion_sostenible` · calidad · Certificación orgánica, Fairtrade o Rainforest Alliance · Certificadora · no;
`guia_remision` · exportacion · Guía de remisión y registro del transportista · Transportista / Sunat · sí;
`fitosanitario_exportacion` · exportacion · Certificado fitosanitario de exportación · Senasa, vía VUCE · sí;
`certificado_origen` · exportacion · Certificado de origen · Mincetur, vía VUCE · no;
`dam` · exportacion · Declaración Aduanera de Mercancías (DAM) · Sunat · no;
`factura_packing_bl` · exportacion · Factura comercial, packing list y bill of lading · Exportador / naviera · sí;
`diligencia_eudr` · exportacion · Declaración de diligencia debida EUDR · Exportador / importador UE · no.

- [ ] **Step 1: Write the failing tests** (`catalogo.test.ts`)

```ts
it("cada etapa tiene sus obligatorios del PDF", () => {
  const ids = (t: TipoEtapa) => documentosDeEtapa(t).filter((d) => d.obligatorio).map((d) => d.id);
  expect(ids("cosecha")).toEqual(["registro_parcela"]);
  expect(ids("fermentacion")).toEqual(["ficha_fermentacion"]);
  expect(ids("secado")).toEqual(["ficha_secado"]);
  expect(ids("calidad")).toEqual(["prueba_corte", "analisis_cadmio"]);
  expect(ids("exportacion")).toEqual(["guia_remision", "fitosanitario_exportacion", "factura_packing_bl"]);
});
it("faltantesObligatorios ignora los opcionales", () => {
  expect(faltantesObligatorios("calidad", ["prueba_corte", "certificado_calidad"]).map((d) => d.id)).toEqual(["analisis_cadmio"]);
});
it("los ids de documento son únicos", () => {
  expect(new Set(TIPOS_DOCUMENTO.map((d) => d.id)).size).toBe(TIPOS_DOCUMENTO.length);
});
it("avisa humedad de secado sobre 8 %", () => {
  expect(avisosDeEtapa("secado", { humedad_final_pct: 9 })).toContain("La humedad final debería quedar entre 7 % y 8 %.");
  expect(avisosDeEtapa("secado", { humedad_final_pct: 7.5 })).toEqual([]);
});
it("avisa quiebra fuera de 48 h", () => {
  expect(avisosDeEtapa("cosecha", { fecha_cosecha: "2026-12-01", fecha_quiebra: "2026-12-05" })).toHaveLength(1);
});
```

En `etapa.test.ts`: `esquemaBorrador("fermentacion")` rechaza `remociones: "3.5"` y acepta un borrador completo devolviendo `datos.remociones === 4` (número, no texto); `esquemaBorrador("secado")` rechaza `humedad_final_pct: 120`; campos vacíos no requeridos **no** aparecen en `datos` (no deben entrar al hash).

- [ ] **Step 2: Run** `npx vitest run src/lib/trazabilidad/catalogo.test.ts src/lib/validaciones/etapa.test.ts` → FAIL (módulo no existe).
- [ ] **Step 3: Implement** `catalogo.ts`, los cambios de `dominio.ts` y `esquemaBorrador` con las tablas de arriba. Reutiliza `textoRequerido`, `numeroOpcional` de `src/lib/validaciones/comunes.ts`. Elimina `esquemaEtapa` y `datosDeCalidad` (los reemplazan `esquemaBorrador` y `CAMPOS_ETAPA`); ajusta `src/lib/trazabilidad/etapas.ts` y su test a los tipos nuevos.
- [ ] **Step 4: Run** `npx vitest run` → PASS. `npm run typecheck` fallará en archivos de UI/servicio que usan los nombres viejos: anótalos, se arreglan en las tareas 6–9.
- [ ] **Step 5: Commit** en `feature/catalogo-etapas`: `feat(etapas): las 5 etapas del INIA, sus campos y el catálogo de documentos`.

---

### Task 2: Hash encadenado y hash de documento

**Files:**
- Modify: `src/lib/trazabilidad/hash.ts`
- Test: `src/lib/trazabilidad/hash.test.ts`

**Interfaces:**
- Consumes: `jsonCanonico`, `normalizarFecha` (ya existen).
- Produces:
  - `GENESIS = "0".repeat(64)`
  - `interface EntradaRegistro { lote: string; etapa: number; nombre_etapa: TipoEtapa; ubicacion: string; fecha: string | Date; datos: Record<string, unknown>; documentos: string[]; registrado_por: string; fecha_registro: string | Date; hash_anterior: string }`
  - `payloadCanonico(e: EntradaRegistro): string` (ordena `documentos`, normaliza ambas fechas a ISO UTC; `ubicacion` y `fecha` van **dentro** de `datos` con esas claves)
  - `calcularHashRegistro(e: EntradaRegistro): string`
  - `hashDocumento(origen: Blob | Uint8Array): Promise<string>`: lee el Blob con `stream()` por trozos y alimenta `createHash("sha256")`
  - La función actual `calcularHashEtapa` se **renombra** a `calcularHashEtapaV1` (sigue igual: la usan las etapas viejas)

- [ ] **Step 1: Write the failing tests**

```ts
it("hashDocumento da el SHA-256 conocido de 'abc'", async () => {
  expect(await hashDocumento(new TextEncoder().encode("abc")))
    .toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
it("hashDocumento de un Blob y de sus bytes coincide", async () => { /* mismo resultado */ });
it("el orden de los documentos no cambia el hash", () => {
  expect(calcularHashRegistro({ ...base, documentos: ["b".repeat(64), "a".repeat(64)] }))
    .toBe(calcularHashRegistro({ ...base, documentos: ["a".repeat(64), "b".repeat(64)] }));
});
it("cambiar hash_anterior cambia el hash", () => { /* distinto */ });
it("cambiar un documento cambia el hash", () => { /* distinto */ });
it("el payload no tiene espacios y sus claves van ordenadas", () => {
  const p = payloadCanonico(base);
  expect(p).not.toMatch(/\s(?=(?:[^"]*"[^"]*")*[^"]*$)/); // sin espacios fuera de strings
  expect(Object.keys(JSON.parse(p))).toEqual([...Object.keys(JSON.parse(p))].sort());
});
it("fechas equivalentes en distinto formato dan el mismo hash", () => {
  // "2026-12-06 18:00:00+00" (Supabase) y "2026-12-06T18:00:00.000Z"
});
it("GENESIS son 64 ceros", () => expect(GENESIS).toMatch(/^0{64}$/));
```

- [ ] **Step 2: Run** `npx vitest run src/lib/trazabilidad/hash.test.ts` → FAIL.
- [ ] **Step 3: Implement** lo de *Produces*. Los tests v1 existentes deben seguir pasando con el nombre nuevo.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** en `feature/hash-encadenado`: `feat(hash): hash del registro encadenado y SHA-256 de documentos`.

---

### Task 3: Evaluación de la cadena

**Files:**
- Modify: `src/lib/trazabilidad/verificacion.ts`, `src/lib/trazabilidad/resumen.ts`
- Test: `src/lib/trazabilidad/verificacion.test.ts`, `src/lib/trazabilidad/resumen.test.ts`

**Interfaces:**
- Consumes: `evaluarEtapa` (existente, compara con la blockchain), `GENESIS`.
- Produces:
  - `EstadoEtapa = "verificado" | "alterado" | "cadena_rota" | "pendiente" | "borrador"`
  - `interface DocumentoEvaluado { id: string; hashGuardado: string; hashActual: string | null }` (`null` = archivo no encontrado)
  - `interface EslabonEntrada { numero: number; version: 1 | 2; hashGuardado: string | null; hashRecalculado: string; hashAnteriorGuardado: string | null; documentos: DocumentoEvaluado[]; blockchain: ResultadoEtapa | null; esBorrador: boolean }` (`blockchain` = salida de `evaluarEtapa`; `null` si hubo error de red)
  - `interface ResultadoEslabon extends ResultadoEtapa { numero: number; documentosAlterados: string[] }`
  - `evaluarCadena(eslabones: EslabonEntrada[]): ResultadoEslabon[]`, en orden de `numero`:
    1. `esBorrador` → `borrador`, "Aún no se ha sellado." (no rompe la cadena; es siempre la última).
    2. Algún documento con `hashActual !== hashGuardado` → `alterado`, `"Un documento cambió después del sellado."` (o `"Falta un documento sellado."` si `hashActual === null`), con sus ids en `documentosAlterados`.
    3. `version === 2` y `hashAnteriorGuardado !==` (hash **guardado** de la etapa previa, o `GENESIS` si es la 1) → `cadena_rota`, `"No coincide con el hash de la etapa anterior."`.
    4. `hashRecalculado !== hashGuardado` → `alterado`, `"Los datos cambiaron después del sellado."`.
    5. Si no, el resultado de `blockchain` (verificado / alterado / pendiente).
    6. Si una etapa previa quedó `alterado` o `cadena_rota`, esta y las siguientes → `cadena_rota`, `"La cadena se rompió en la etapa N."`, salvo que ya sean `alterado` por sí mismas.
  - `estadoDelLote`: `alterado` si hay algún `alterado` o `cadena_rota`; `pendiente` si hay `pendiente`; `borrador` no cuenta; `sin_etapas` si no hay ninguna sellada.
  - `resumirVerificaciones` cuenta `cadena_rota` como alteración.

- [ ] **Step 1: Write the failing tests**: `cadena de 5 etapas válida → todas verificado`; `dato alterado en la 2 → 2 alterado y 3-5 cadena_rota`; `documento alterado en la 2 → motivo de documento y su id en documentosAlterados`; `documento faltante cuenta como alterado` (Review Focus 3); `hash_anterior manipulado en la 3 → 3 cadena_rota`; `la etapa 1 exige GENESIS`; `encadena una etapa v2 sobre una v1` (la 1 en v1 sin `hashAnteriorGuardado`, la 2 en v2 con `hashAnteriorGuardado` = hash v1 → ambas verificado) (Review Focus 4); `sin respuesta de la blockchain no acusa alteración` (`blockchain: null` → la función devuelve `pendiente` con motivo de red, y el servicio lo traduce a `error_red`) (Review Focus 5); `un borrador al final no cambia el estado del lote`.
- [ ] **Step 2: Run** `npx vitest run src/lib/trazabilidad/verificacion.test.ts` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** en `feature/evaluar-cadena`: `feat(verificacion): evaluar la cadena de sellos etapa por etapa`.

---

### Task 4: Reglas de negocio

**Files:**
- Create: `src/lib/trazabilidad/reglas.ts`
- Test: `src/lib/trazabilidad/reglas.test.ts`

**Interfaces:**
- Consumes: `faltantesObligatorios`, `TIPOS_ETAPA`.
- Produces (todas devuelven `null` si se puede, o el mensaje de error para el usuario):
  - `interface EtapaParaReglas { numero: number; estado: "borrador" | "sellada"; txHash: string | null; documentos: { tipo: string }[] }`
  - `puedeGuardarBorrador(numero: number, etapas: EtapaParaReglas[]): string | null`
  - `puedeAgregarDocumento(etapa: EtapaParaReglas, tipoDocumento: string, tipo: TipoEtapa): string | null` (rechaza si está sellada, si el tipo no es de esa etapa, o si ya hay 10)
  - `puedeSellar(etapa: EtapaParaReglas, tipo: TipoEtapa, etapas: EtapaParaReglas[]): string | null`

Mensajes exactos: `"Primero sella la etapa anterior."`; `"La etapa anterior se congeló pero su transacción no llegó a la blockchain: reintenta su sellado."`; `"Esta etapa ya está sellada y no se puede modificar."`; `"Ese tipo de documento no corresponde a esta etapa."`; `"Máximo 10 documentos por etapa."`; `"Faltan documentos obligatorios: <nombres separados por coma>."`

- [ ] **Step 1: Write the failing tests**: crear la 1 en un lote vacío → `null`; crear la 3 sin la 2 sellada → "Primero sella…"; `bloquea la etapa siguiente si la anterior no tiene tx` (Review Focus 2); editar una sellada → mensaje de inmutable; sellar dos veces → mensaje de inmutable (Review Focus 1); sellar sin `analisis_cadmio` → `"Faltan documentos obligatorios: Análisis de cadmio."`; adjuntar `ficha_secado` a fermentación → rechazado; adjuntar el 11.º → rechazado.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** en `feature/reglas-sellado`: `feat(reglas): orden de etapas, obligatorios e inmutabilidad`.

---

### Task 5: Migración de la base de datos

**Files:**
- Create: `supabase/migrations/20261210000000_cadena_de_sellos.sql`
- Modify: `src/types/dominio.ts` (`Etapa`, nuevo `Documento`), `docs/02-base-de-datos.md`

**Interfaces:**
- Produces (columnas nuevas):
  - `etapas`: `estado text not null default 'borrador' check (estado in ('borrador','sellada'))`, `version_hash smallint not null default 2 check (version_hash in (1,2))`, `hash_anterior char(64)` (mismo check hex), `payload_canonico text`, `registrado_por text`, `bloque bigint`. El `check` de `tipo` y el de `(tipo, orden)` se reemplazan por los 5 tipos nuevos con orden 1–5.
  - `evidencias`: `tipo_documento text`, `nombre_original text`, `mime text`, `tamano_bytes int`, `hash_sha256 char(64)` (check hex), `ruta text` (ruta en Storage, para volver a descargar y verificar). Se mantiene `tipo` (`foto`/`pdf`).
  - Filas existentes: `update etapas set version_hash = 1, estado = 'sellada' where hash is not null;`
  - Tipo TS: `Documento { id; etapa_id; url; tipo: "foto" | "pdf"; tipo_documento: string | null; nombre_original: string | null; mime: string | null; tamano_bytes: number | null; hash_sha256: string | null; ruta: string | null; created_at }`.
- **No** se agrega un trigger de inmutabilidad: la demo exige poder cambiar un dato a mano en la base de datos para que la blockchain lo detecte. La inmutabilidad la impone la API (tarea 7) y RLS (hoy ningún usuario puede hacer `update` en `etapas`). Explícalo en `docs/02-base-de-datos.md`.

- [ ] **Step 1: Borrar los lotes de ejemplo con el script ACTUAL**, antes de la migración (sus etapas usan tipos que van a desaparecer): `npm run lotes:ejemplo -- --borrar`. Comprueba que solo quedan `LT-26-0001` y `LT-26-0005`, con 1 etapa `cosecha` cada uno.
- [ ] **Step 2: Escribir la migración** con lo de *Produces*, en una transacción (`begin; … commit;`).
- [ ] **Step 3: Aplicarla.** Requiere al usuario: pegar el SQL en Supabase → SQL Editor → Run (no hay credenciales de Postgres en `.env.local`). **Para y pídeselo.**
- [ ] **Step 4: Verificar** con la service role: `GET /rest/v1/etapas?select=tipo,estado,version_hash` → las 2 filas reales salen `cosecha / sellada / 1`; `GET /rest/v1/evidencias?select=hash_sha256,ruta&limit=1` responde 200 (las columnas existen).
- [ ] **Step 5: Commit** en `feature/migracion-cadena`: `feat(db): columnas del sello encadenado y de documentos`.

---

### Task 6: Servicio de registro y verificación

**Files:**
- Create: `src/lib/trazabilidad/registro.ts`
- Modify: `src/lib/trazabilidad/servicio.ts` (queda solo lectura y verificación; `registrarEtapa` y `reintentarSellado` se mueven y se reemplazan)

**Interfaces:**
- Consumes: tareas 1–5; `sellarHash`, `esperarConfirmacion`, `leerSello` de `blockchain.ts`; `validarEvidencias`/`validarContenidoEvidencias` de `validaciones/etapa.ts`.
- Produces, en `registro.ts`:
  - `guardarBorrador(codigo: string, numero: number, entrada: unknown, usuario: { id: string; email: string }): Promise<Etapa>`: valida con `esquemaBorrador`, aplica `puedeGuardarBorrador`, hace upsert por `(lote_id, orden)` solo si `estado = 'borrador'`. En la etapa 1 agrega a `datos` `productor`, `parcela` (nombre, lat, lng) y `variedad` del lote, para que queden sellados.
  - `subirDocumento(etapaId: string, tipoDocumento: string, archivo: File): Promise<Documento>`: valida (tipo, firma de bytes, ≤ 4 MB), `puedeAgregarDocumento`, calcula `hashDocumento(archivo)`, sube a `evidencias/<codigo>/<etapaId>/<uuid>.<ext>` y guarda la fila con `ruta`, `hash_sha256`, `nombre_original`, `mime`, `tamano_bytes`.
  - `eliminarDocumento(documentoId: string): Promise<void>` (solo en borrador; borra también el objeto en Storage).
  - `sellarEtapa(etapaId: string, usuarioEmail: string): Promise<ResultadoSellado>`:
    1. `puedeSellar`. 2. `hash_anterior` = `hash` de la etapa N−1 o `GENESIS`. 3. Arma `EntradaRegistro` con `fecha_registro = new Date()`, `registrado_por = usuarioEmail`. 4. **Congela con un update condicional** `estado='sellada', version_hash=2, hash, hash_anterior, payload_canonico, registrado_por, created_at` intacto, `where id = ? and estado = 'borrador'`; 0 filas → `ErrorTrazabilidad("Esta etapa ya está sellada y no se puede modificar.", 409)`. 5. `enviarSello` (existente) y, al confirmar, guarda también `bloque` (número de bloque del recibo). 6. Actualiza `lotes.estado` con `estadoLoteTrasEtapa`.
  - `reintentarSellado(etapaId: string)`: solo para `sellada` sin `tx_hash` o sin confirmar; reenvía **el mismo** `hash` guardado.
- Produces, en `servicio.ts`:
  - `verificarLote(codigo)` devuelve, por etapa: `estado`, `motivo`, `hashActual`, `hashGuardado`, `hashAnterior`, `payloadCanonico`, `registradoPor`, `bloque`, `tx_hash`, `documentos: { id, tipoDocumento, nombre, url, hash, alterado }[]`. Para cada etapa v2 descarga cada archivo (`storage.download(ruta)`), lo rehashea y llama a `evaluarCadena`. Las v1 se recalculan con `calcularHashEtapaV1`. Si la red falla → `error_red`, como hoy.
  - `buscarDocumentoPorHash(codigo: string, hash: string): Promise<{ etapa: TipoEtapa; tipoDocumento: string; nombre: string } | null>` (solo documentos de etapas selladas).
  - `lotesDeDemostracion()` pasa a `limit(4)`.

- [ ] **Step 1: Write a test** `registro.test.ts` solo para lo puro que agregues aquí (por ejemplo, el armado de `EntradaRegistro` desde una fila: `entradaDesdeFila(etapa, lote, documentos)`). Debe incluir: los documentos entran por su `hash_sha256`; en la etapa 1, `hash_anterior === GENESIS`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4:** `npx vitest run` y `npm run typecheck` (solo quedan errores en UI y rutas).
- [ ] **Step 5: Commit** en `feature/servicio-cadena`: `feat(servicio): borrador, documentos, sellado encadenado y verificación de archivos`.

---

### Task 7: Rutas de API

**Files:**
- Create: `src/app/api/lotes/[codigo]/etapas/[numero]/route.ts` (POST), `src/app/api/etapas/[id]/documentos/route.ts` (POST), `src/app/api/documentos/[id]/route.ts` (DELETE), `src/app/api/lotes/[codigo]/verificar-documento/route.ts` (POST)
- Modify: `src/app/api/etapas/[id]/sellar/route.ts` (sellar o reintentar según el estado), `src/app/api/lotes/[codigo]/verificar/route.ts` (agrega `hash_anterior`, `documentos`, `bloque`)
- Delete: `src/app/api/etapas/route.ts`

**Interfaces:**
- Consumes: tarea 6. Patrón existente: `usuarioDeLaPeticion`, `respuestaError`, `manejarError` de `src/lib/api.ts`; `maxDuration = 30` en las que sellan.
- Produces:

| Método y ruta | Acceso | Cuerpo | Respuestas |
|---|---|---|---|
| `POST /api/lotes/[codigo]/etapas/[numero]` | sesión | form-data con `ubicacion`, `fecha` y los campos de la etapa | 200 etapa · 401 · 409 sellada / orden · 422 `{ errores }` |
| `POST /api/etapas/[id]/documentos` | sesión | form-data `tipo_documento`, `archivo` | 201 documento · 401 · 409 · 413 > 4 MB · 422 |
| `DELETE /api/documentos/[id]` | sesión | — | 204 · 401 · 409 sellada |
| `POST /api/etapas/[id]/sellar` | sesión | — | 200 `ResultadoSellado` · 401 · 409 · 422 faltan obligatorios |
| `POST /api/lotes/[codigo]/verificar-documento` | pública | form-data `archivo` (cualquier tipo, ≤ 4 MB) | 200 `{ coincide: boolean, hash, documento?: { etapa, tipoDocumento, nombre } }` · 400 código · 413 |

`verificar-documento` no guarda el archivo: solo lo hashea en memoria.

- [ ] **Step 1:** Implementa las rutas. **Step 2:** `npm run build` sin errores.
- [ ] **Step 3: Verify** con `npm start` y `curl`: sin sesión, las 4 rutas protegidas → 401; `verificar-documento` con un archivo cualquiera → 200 `coincide:false`; con 5 MB → 413; código `LT-xx` inválido → 400. Agrega estos casos al script de pruebas de seguridad descrito en `docs/06-seguridad.md`.
- [ ] **Step 4: Commit** en `feature/api-cadena`: `feat(api): etapas en borrador, documentos, sellado y verificación de documentos`.

---

### Task 8: Panel: pantalla de la etapa

**Files:**
- Create: `src/app/panel/lotes/[codigo]/etapas/[numero]/page.tsx`, `.../formulario-etapa.tsx` (cliente), `.../documentos-etapa.tsx` (cliente), `.../boton-sellar.tsx` (cliente)
- Modify: `src/app/panel/lotes/[codigo]/page.tsx` (las 5 etapas con estado y enlace a cada una), `src/app/panel/etapas/nueva/page.tsx` (lista de lotes en curso con "Continuar: etapa N")
- Delete: `src/app/panel/etapas/nueva/etapa-form.tsx`, `src/components/panel/reintentar-sellado.tsx` (lo absorbe `boton-sellar`)

**Interfaces:**
- Consumes: `CAMPOS_ETAPA`, `documentosDeEtapa`, `avisosDeEtapa`, `faltantesObligatorios`, rutas de la tarea 7.
- Pantalla (una sola columna en móvil, dos desde `lg`):
  - **Borrador:** formulario generado desde `CAMPOS_ETAPA[tipo]` (con los avisos en ámbar debajo del campo, sin bloquear) y botón *Guardar borrador*. Debajo, un hueco por cada tipo de documento de la etapa: nombre, emisor, marca "Obligatorio", archivo subido con su SHA-256 abreviado (`3fa9…7c1e`), botón *Quitar*. Botón *Sellar etapa*, deshabilitado mientras falten obligatorios, con la lista de lo que falta y una confirmación ("Al sellar ya no podrás cambiar los datos ni los documentos.").
  - **Sellada:** todo en solo lectura; `hash_anterior` y hash del registro completos en monoespaciada; enlace al explorador; si falta `tx_hash` o confirmación, botón *Reintentar sellado*.
  - Si la etapa anterior no está sellada → mensaje "Primero sella la etapa anterior" con enlace a ella.

- [ ] **Step 1:** Implementa. **Step 2:** `npm run lint && npm run typecheck && npm run build`.
- [ ] **Step 3: Verify en el navegador** con el usuario del panel (pídeselo al usuario: no crees usuarios en Supabase): crea un lote, guarda la etapa 1, intenta sellar sin el registro de parcela (botón deshabilitado), sube el PDF, sella, comprueba el enlace a PolygonScan, y que la etapa 1 sellada no deja editar. Haz doble clic rápido en *Sellar* en la etapa 2: debe salir una sola transacción (Review Focus 1). Capturas en móvil (390 px) y escritorio.
- [ ] **Step 4: Commit** en `feature/panel-etapas`: `feat(panel): etapa en borrador con documentos por tipo y botón de sellar`.

---

### Task 9: Vista pública del QR

**Files:**
- Modify: `src/app/lote/[codigo]/recorrido/page.tsx`, `src/app/lote/[codigo]/page.tsx` (mapear `cadena_rota` → sello rojo; texto de `DetalleAlteracion` según el motivo), `src/app/page.tsx` (sección "Qué pasa si alguien cambia un dato" con el nuevo motivo), `src/components/publico/datos-pasaporte.ts`
- Create: `src/components/publico/verificar-documento.tsx` (cliente)

**Interfaces:**
- Consumes: `verificarLote` (tarea 6), `POST /api/lotes/[codigo]/verificar-documento`.
- Línea de tiempo vertical de 5 etapas. Cada etapa sellada muestra: fecha, ubicación, quién la registró, 2 o 3 datos clave (etiquetas de `CAMPOS_ETAPA`), sus documentos (enlace de descarga, nombre del tipo y SHA-256 abreviado), `hash_anterior` y hash del registro abreviados con el texto completo en `title`, un sello verde (verificado), ámbar (pendiente) o rojo (alterado / cadena rota) con el motivo, y "Ver en PolygonScan". Entre etapa y etapa, una línea que muestra que el `hash_anterior` de la siguiente = el hash de la anterior (verde si coincide, roja si no). Las etapas en borrador no se muestran al público.
- Arriba: botón **Verificar documento** que abre un selector de archivo, lo envía y muestra "Coincide con *Ficha de fermentación* (etapa 2), sellado en blockchain" o "No coincide con ningún documento sellado de este lote". Se calcula en el servidor; el archivo no se guarda.

- [ ] **Step 1:** Implementa. **Step 2:** build.
- [ ] **Step 3: Verify** con capturas (390 px y 1366 px) de un lote válido y de uno alterado; descarga un documento desde la página y súbelo en *Verificar documento* → "Coincide"; súbelo modificado (un byte cambiado) → "No coincide".
- [ ] **Step 4: Commit** en `feature/qr-cadena`: `feat(publico): línea de tiempo con la cadena de sellos y verificación de documentos`.

---

### Task 10: Lotes de ejemplo

**Files:**
- Modify: `scripts/lotes-de-ejemplo.ts`, `package.json` (`pdf-lib` en `devDependencies`)

**Interfaces:**
- Consumes: `guardarBorrador`, `subirDocumento`, `sellarEtapa` (tarea 6); `MARCA_DEMO`.
- 4 lotes, todos con **todos** los documentos obligatorios y al menos uno por etapa (PDF de una página generados con `pdf-lib` con el nombre del documento, el lote y "Documento de ejemplo"; una foto de cosecha opcional generada como PNG):
  1. Completo, 5 etapas selladas → verificado.
  2. En proceso: 3 selladas y la 4 en borrador con un documento.
  3. **Archivo alterado:** 5 selladas; después se sobrescribe en Storage el PDF de la ficha de fermentación (etapa 2) con otro contenido, misma ruta (`upsert: true`) → 2 alterado (documento), 3–5 cadena rota.
  4. **Dato alterado:** 5 selladas; después se cambia `datos.humedad_pct` de la etapa 4 directo en la base de datos → 4 alterado (datos), 5 cadena rota.
- Las fechas de cada etapa respetan los valores de referencia (fermentación de 6 días, secado de 8, humedad final 7.5 %) para que no salgan avisos.
- `--borrar` y `--reiniciar` siguen funcionando (borran también los objetos de Storage de esos lotes).
- Costo: 18 sellos, ~0.11 POL. El script ya comprueba el saldo antes de empezar.

- [ ] **Step 1:** Implementa. **Step 2:** `npm run lotes:ejemplo` contra la base real y Amoy. Salida esperada: 18 líneas `✓` con su enlace y los dos avisos de alteración.
- [ ] **Step 3: Verify:** `GET /api/lotes/<codigo>/verificar` de los 4 lotes da `verificado`, `verificado` (con la 4 en borrador, que no se publica), `alterado` (etapa 2 documento, 3–5 `cadena_rota`) y `alterado` (etapa 4 datos, 5 `cadena_rota`).
- [ ] **Step 4: Commit** en `feature/lotes-ejemplo-cadena`: `feat(demo): 4 lotes con documentos, uno con archivo alterado y otro con dato alterado`.

---

### Task 11: Documentación, diagrama y guion de la demo

**Files:**
- Modify: `docs/01-conceptos-blockchain.md` (hash de documento, hash encadenado, génesis, por qué se rompe la cadena), `docs/02-base-de-datos.md`, `docs/04-arquitectura-y-codigo.md`, `docs/06-seguridad.md`, `docs/README.md`
- Create: `docs/07-guion-de-la-demo.md`, `docs/diagramas/cadena-de-sellos.svg`

**Interfaces:**
- El guion sigue, en orden, el checklist de la página 8 del PDF, con los códigos reales de los 4 lotes, qué abrir y qué decir en cada punto. Incluye cómo responder "¿por qué 64 caracteres y no 296 dígitos?" (256 bits = 64 hex).
- El diagrama es el de la página 4 del PDF (5 cajas con `ant = …` y `hash = …`, y la franja de Polygon Amoy debajo), con la paleta del sitio. Sirve para la diapositiva o la pizarra que pide el checklist.

- [ ] **Step 1:** Escribe la documentación y el SVG; abre el SVG en el navegador y revisa que se lea.
- [ ] **Step 2: Commit** en `feature/docs-cadena`: `docs: cadena de sellos, documentos y guion de la demo`.

---

### Task 12: Release y verificación en producción

**Files:** ninguno nuevo.

- [ ] **Step 1:** `npx vitest run`, `npm run lint`, `npm run typecheck`, `npm run build` → todo verde. Pega la salida.
- [ ] **Step 2:** Pruebas de seguridad (las 20 de `docs/06-seguridad.md` más las de la tarea 7) contra `npm start` → todas OK.
- [ ] **Step 3:** Merge `--no-ff` de `develop` a `main` y push. Vercel despliega solo; espera a que el despliegue esté *Ready* (`npx vercel ls cacaopass`).
- [ ] **Step 4:** Recorre el checklist de la página 8 del PDF contra https://cacaopass.vercel.app y marca cada punto con su evidencia (URL o captura). Pide al usuario que escanee el QR con su celular.
- [ ] **Step 5:** Cuando el usuario lo apruebe: tag `v1.0` en `main` y push del tag.

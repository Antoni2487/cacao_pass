# 01 · Conceptos: hash, blockchain y verificación

Esta guía explica, sin suponer conocimientos previos, cómo CacaoPass demuestra que los datos de un lote
no fueron alterados. Al final hay preguntas típicas de una exposición con sus respuestas.

---

## La idea en una frase

> Guardamos los datos del lote en nuestra base de datos, y una **huella digital** de esos datos en un
> registro público que nadie puede editar. Si alguien cambia los datos, la huella ya no coincide.

Todo lo demás son detalles de cómo se hace esa huella (el **hash**) y dónde se guarda (la
**blockchain**).

---

## 1. ¿Qué es un hash?

Un hash es una función que convierte cualquier texto, de cualquier tamaño, en un código de longitud fija.
Usamos **SHA-256**, que siempre devuelve 64 caracteres hexadecimales (0-9, a-f).

| Texto de entrada | SHA-256                                                            |
| ---------------- | ------------------------------------------------------------------ |
| `hola`           | `b221d9dbb083a7f33428d7c2a3c3198ae925614d70210e28716ccaa7cd4ddb79` |
| `Hola`           | `e633f4fc79badea1dc5db970cf397c8248bac47cc3acf9915ba60b5d76b0e88f` |

Cambiar una sola letra (h → H) cambia el resultado por completo. Tres propiedades que nos importan:

1. **Determinista:** el mismo texto siempre da el mismo hash, en cualquier computadora.
2. **Efecto avalancha:** un cambio mínimo en la entrada produce un hash totalmente distinto.
3. **Irreversible:** con el hash no se pueden reconstruir los datos. Por eso podemos publicarlo sin
   revelar información del productor.

Puedes probarlo tú mismo en Node.js:

```bash
node -e "console.log(require('crypto').createHash('sha256').update('hola').digest('hex'))"
```

### Tres niveles de hash

CacaoPass usa SHA-256 en tres niveles. Cada nivel se apoya en el anterior:

| Nivel | Qué se hashea                                                             | Dónde se guarda                                      |
| ----- | ------------------------------------------------------------------------- | ---------------------------------------------------- |
| 1     | Los **bytes exactos de cada documento** (PDF o foto)                      | `evidencias.hash_sha256` (y el archivo en Storage)   |
| 2     | El **registro de la etapa**: datos + hashes de documentos + hash anterior | `etapas.hash` y el JSON exacto en `payload_canonico` |
| 3     | Solo el hash del nivel 2 se **ancla en Polygon**                          | Campo `data` de una transacción de 0 POL             |

**Nivel 1: hash del documento.** Se calcula al subir el archivo, leyéndolo por trozos. Un solo byte
distinto da otra huella: por eso «Verificar documento» puede decir si un PDF que te enviaron es el mismo
que se selló.

**Nivel 2: hash del registro.** Este es el registro real de la etapa 2 (fermentación) del lote de
ejemplo `LT-26-0011`:

```json
{
  "datos": {
    "fecha": "2026-11-07T13:00:00.000Z",
    "fecha_fin": "2026-11-07",
    "fecha_inicio": "2026-11-01",
    "kg_masa": 3000,
    "metodo": "cajon",
    "remociones": 5,
    "temp_max_c": 47,
    "ubicacion": "Módulo de beneficio familiar, Lamas"
  },
  "documentos": ["744a15d1e70523fcc1037e65992136bcc9f8b5baabf1339ffa3553de113265d8"],
  "etapa": 2,
  "fecha_registro": "2026-12-10T06:25:54.157Z",
  "hash_anterior": "1e6a71206ae077de4354e8a201e9f798dbad998ed613ffbac6020f18c134702e",
  "lote": "LT-26-0011",
  "nombre_etapa": "fermentacion",
  "registrado_por": "Equipo CacaoPass"
}
```

SHA-256 → `05765620d69ceee913fd559a9b757b7d0f57d29839dc322640c8401bbf0d0fc9`, que es lo que quedó
grabado en Polygon (bloque 55 061 132).

- `documentos` son los hashes del nivel 1, ordenados alfabéticamente para que el resultado no dependa
  del orden en que se subieron.
- `hash_anterior` es el hash del registro de la **etapa anterior** del mismo lote. La etapa 1 usa el
  **génesis**: 64 ceros (`000…000`), porque no tiene a quién apuntar.
- `registrado_por` es el nombre de perfil de quien selló (no su correo: este JSON es público).

### La cadena: por qué cambiar una etapa rompe las siguientes

```text
Etapa 1            Etapa 2            Etapa 3            Etapa 4            Etapa 5
ant = 000…000  →   ant = 1e6a…702e →  ant = 0576…0fc9 →  ant = 0ad6…4a1c →  ant = 1eff…bdb2
hash = 1e6a…702e   hash = 0576…0fc9   hash = 0ad6…4a1c   hash = 1eff…bdb2   hash = 6863…d294
     │                  │                  │                  │                  │
═════╧══════════════════╧══════ Polygon Amoy (un sello por etapa) ══════════════╧═════
```

Si alguien cambia un dato o un documento de la etapa 2, su hash recalculado ya no es `0576…0fc9`: la
etapa 2 sale **alterada**. Y como la etapa 3 guarda `ant = 0576…0fc9`, ya no apunta a una etapa válida:
la 3, la 4 y la 5 salen con la **cadena rota**. Para «arreglarlo» habría que volver a sellar todas las
siguientes, y eso deja transacciones nuevas, con fecha, a la vista de cualquiera.

El diagrama para la exposición está en [diagramas/cadena-de-sellos.svg](diagramas/cadena-de-sellos.svg).

### ¿Por qué 64 caracteres?

SHA-256 produce **256 bits**. En hexadecimal cada carácter representa 4 bits, así que 256 / 4 = **64
caracteres** (`0-9` y `a-f`). Es el mismo número escrito en base 16; en decimal tendría hasta 78 cifras.
Cuando se habla de «un número enorme» se refiere a esto: hay 2²⁵⁶ huellas posibles, más que átomos en el
universo observable.

### ¿Por qué "JSON canónico"?

Para el ser humano estos dos textos dicen lo mismo, pero para SHA-256 son distintos:

```text
{"etapa":2,"lote":"LT-26-0011"}
{ "lote": "LT-26-0011", "etapa": 2 }
```

Si un día el código arma el JSON con otro orden de claves o con espacios, el hash cambiaría aunque los
datos no hayan cambiado, y el sistema mostraría una **falsa alerta** de "datos alterados". Para evitarlo,
siempre lo generamos de la misma forma:

- Claves en **orden alfabético** en todos los niveles (también dentro de `datos`).
- **Sin espacios** ni saltos de línea (como `json.dumps(obj, sort_keys=True, separators=(",", ":"))`).
- Fechas en **ISO 8601 UTC** con milisegundos: `2026-11-07T13:00:00.000Z`. Supabase devuelve las fechas
  con otro formato (`2026-11-07 13:00:00+00`), así que siempre se convierten antes de calcular el hash.
- Números como números (`5`, no `"5"`), y los campos opcionales vacíos no se incluyen.

Las etapas selladas antes de la cadena (versión 1) usaban un JSON más simple, solo con los datos. Se
siguen verificando con su fórmula original (`version_hash = 1`) y la etapa siguiente puede encadenarse
sobre ellas.

---

## 2. ¿Qué es una blockchain?

Una blockchain es una base de datos **pública** y **compartida** por miles de computadoras en el mundo.
Tiene dos reglas que la hacen útil para nosotros:

1. **Solo se puede agregar, nunca editar ni borrar.** Lo que se escribe queda para siempre.
2. **Cada registro tiene fecha y autor verificables.** Se sabe qué cuenta lo escribió y cuándo.

Los registros se agrupan en **bloques**, y cada bloque contiene el hash del bloque anterior (de ahí el
nombre "cadena de bloques"). Si alguien intentara modificar un bloque antiguo, su hash cambiaría, ya no
coincidiría con el del bloque siguiente y el resto de computadoras rechazaría la copia alterada.

### Analogía para la exposición

Es como **un notario público**: no guarda tu contrato, pero sella una copia de su huella con fecha. Si
mañana alguien presenta un contrato modificado, el notario compara la huella y detecta el cambio. La
blockchain es un notario que no depende de una sola persona ni de una sola empresa.

---

## 3. Polygon, Amoy y la red principal

- **Ethereum** es la blockchain pública más conocida para este uso. Escribir en ella cuesta dinero (una
  comisión llamada _gas_).
- **Polygon** es una red compatible con Ethereum, mucho más rápida y barata. Su red principal
  (_mainnet_) se llama **Polygon PoS** y su moneda es el **POL**.
- **Amoy** es la **red de pruebas (testnet)** de Polygon. Funciona igual que la real, pero sus monedas
  (POL de prueba) **no tienen valor**: se obtienen en un _faucet_ (una página que regala monedas de
  prueba).

**CacaoPass sella en la red principal de Polygon.** Los faucets de Amoy empezaron a exigir saldo en la
red real de Ethereum para evitar abusos, así que conseguir POL de prueba dejó de ser gratis. En la red
principal cada sello cuesta unos **0.006 POL** (medido en noviembre de 2026; el costo en soles depende del precio del
POL): con 2 POL alcanza para más de 150 etapas. A cambio, los sellos quedan en la blockchain pública
real, la misma que usan aplicaciones en producción.

La red se elige con la variable `NEXT_PUBLIC_RED_BLOCKCHAIN` (`polygon` o `amoy`); el código es el
mismo para las dos. **No cambies de red cuando ya hay etapas selladas**: sus transacciones quedan en la
red anterior y la verificación no las encontraría.

| Término                | Qué significa aquí                                                                                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Wallet (billetera)** | Una cuenta en la blockchain. Tiene una **dirección pública** (`0x…`, como un número de cuenta) y una **clave privada** (como la contraseña).                          |
| **Clave privada**      | Permite firmar transacciones a nombre de la wallet. **Quien la tenga controla la cuenta.** Vive solo en las variables de entorno del servidor (`WALLET_PRIVATE_KEY`). |
| **Transacción**        | Un registro que escribimos en la blockchain. La nuestra lleva el hash de la etapa en su campo `data`.                                                                 |
| **tx_hash**            | El identificador único de una transacción (`0x` + 64 caracteres). Lo guardamos en la tabla `etapas`.                                                                  |
| **Gas**                | La comisión por escribir. Se paga en POL desde la wallet que sella.                                                                                                   |
| **RPC**                | La "puerta de entrada" para hablar con la blockchain desde el código. Por defecto usamos uno público y gratuito (publicnode); no requiere cuenta.                     |
| **Explorador**         | Página web pública para ver cualquier transacción: [polygonscan.com](https://polygonscan.com) (en Amoy, amoy.polygonscan.com).                                        |

---

## 4. Cómo funciona en CacaoPass

### Sellado: borrador → documentos → sellar

Cada etapa pasa por dos pasos:

1. **Borrador.** El operador llena los datos de la etapa y adjunta los documentos. Cada documento se
   hashea al subirlo. Todo se puede corregir.
2. **Sellar.** Se habilita cuando están todos los documentos obligatorios y la etapa anterior ya está
   sellada. Al confirmar, la etapa se congela y ya no se puede cambiar.

```mermaid
sequenceDiagram
    participant O as Operador (panel)
    participant API as Servidor (Next.js)
    participant BD as Supabase
    participant BC as Polygon

    O->>API: Guardar borrador (datos de la etapa)
    O->>API: Adjuntar documentos
    API->>API: SHA-256 de cada archivo
    API->>BD: Guarda el archivo (Storage) y su hash
    O->>API: Sellar etapa
    API->>BD: Lee el hash de la etapa anterior (o génesis)
    API->>API: JSON canónico + SHA-256 = hash del registro
    API->>BD: Congela la etapa (solo si sigue en borrador)
    API->>BC: Transacción a sí misma con data = hash
    BC-->>API: tx_hash y número de bloque
    API->>BD: Guarda tx_hash, bloque y sellado_en
```

Detalles de diseño:

- **No usamos un smart contract.** La wallet se envía una transacción de 0 POL a sí misma y escribe el
  hash en el campo `data`. Es lo mínimo necesario para dejar el registro y evita escribir, desplegar y
  auditar un contrato. El encadenado se valida al verificar, porque `hash_anterior` va dentro del hash.
- **Solo el hash sale de nuestro sistema.** Los nombres, coordenadas, pesos y documentos nunca se
  publican en la blockchain. Esto protege la privacidad de los productores.
- **Congelar con un update condicional** (`where estado = 'borrador'`): si llegan dos clics a la vez,
  solo uno sella. El otro recibe «Esta etapa ya está sellada y no se puede modificar.»
- **Esperamos la confirmación como máximo 8 segundos** (Polygon suele confirmar en 2 a 5). Si el envío
  falla (por ejemplo, la wallet sin saldo), la etapa queda congelada y el botón **Reintentar sellado**
  reenvía **el mismo hash**. La etapa siguiente no se puede sellar hasta que esta tenga su transacción.

### Verificación (cuando un comprador escanea el QR)

Para cada etapa, en orden, el servidor:

1. **Documentos:** descarga cada archivo de Storage, recalcula su SHA-256 y lo compara con el guardado.
2. **Cadena:** comprueba que `hash_anterior` sea el hash de la etapa previa (o 64 ceros en la 1).
3. **Datos:** recalcula el hash del registro con los datos de hoy y lo compara con el guardado.
4. **Blockchain:** lee la transacción `tx_hash`, comprueba que la envió **nuestra wallet** y que su
   `data` sea ese hash.

El resultado de cada etapa es **verificado**, **pendiente** (aún sin confirmar), **alterado** (con el
motivo: un documento cambió, falta un documento o los datos cambiaron) o **cadena rota** (no coincide con
la etapa anterior, o una etapa previa está alterada). Si la blockchain no responde, el sistema no acusa
nada: muestra «Blockchain no disponible».

### Pruébalo tú mismo en el explorador

1. En el detalle del lote, haz clic en **Sellado** en cualquier etapa. Se abre la transacción en
   [polygonscan.com](https://polygonscan.com).
2. En **Input Data** está el hash de la etapa (después del `0x`). Compáralo con la columna Hash del
   panel (al pasar el mouse se ve completo).
3. El campo **From** es la wallet de la empresa: la misma que aparece en la página pública, en
   "Wallet emisora".

Esto es lo que puede hacer cualquier comprador, sin confiar en nosotros. La API pública
`GET /api/lotes/<codigo>/verificar` devuelve lo mismo en JSON.

### ¿Por qué no comparamos con la columna `hash` de la base de datos?

Porque quien pueda alterar los datos en la base de datos también podría actualizar el hash guardado ahí
mismo, y la verificación pasaría. La única fuente que nadie puede editar es la blockchain, así que la
comparación siempre es **datos actuales → hash recalculado → hash en blockchain**. La columna `hash`
solo sirve como referencia rápida en el panel.

¿Y si el atacante reemplaza también el `tx_hash` por una transacción nueva hecha con otra wallet? Por eso
el paso 3 comprueba que la transacción la haya enviado nuestra wallet: para falsificarla necesitaría la
clave privada.

### La demo de los lotes alterados

De los 4 lotes de ejemplo, dos se modifican a propósito **después** de sellarlos:

- `LT-26-0013`: se reemplaza en Storage el PDF de la ficha de fermentación (etapa 2). La etapa 2 sale
  alterada («Un documento cambió después del sellado.») y las etapas 3 a 5 con la cadena rota.
- `LT-26-0014`: se cambia la humedad de la etapa de calidad (4) directo en la base de datos. La etapa 4
  sale alterada («Los datos cambiaron después del sellado.») y la 5 con la cadena rota.

El guion completo de la demo está en [07-guion-de-la-demo.md](07-guion-de-la-demo.md).

---

## 5. Qué garantiza y qué NO garantiza el sistema

Es importante decirlo con honestidad en la exposición.

**Garantiza:**

- Que los datos de cada etapa **no se modificaron después** de ser sellados.
- **Cuándo** se selló cada etapa (la fecha del bloque es pública e inalterable).
- Que el sello lo hizo **la empresa** (su wallet), no un tercero.

**No garantiza:**

- Que el dato fuera **verdadero al momento de registrarlo.** Si alguien escribe una humedad falsa en el
  campo, la blockchain sella una mentira. La blockchain protege la integridad, no la veracidad. Por eso
  existen las evidencias (fotos, PDF) y las auditorías.
- Que la wallet no sea robada. Si la clave privada se filtra, se podrían sellar datos falsos con la
  identidad de la empresa. Por eso nunca se envía al navegador ni se sube a GitHub.

---

## 6. Preguntas típicas de la exposición

**¿Por qué no basta con una base de datos normal?**
Porque el dueño de la base de datos puede editarla sin dejar rastro. El comprador europeo tendría que
confiar en la palabra de la empresa. Con la blockchain puede comprobarlo él mismo, sin depender de
nadie.

**¿Se guardan los datos del productor en la blockchain?**
No. Solo un hash de 64 caracteres por etapa. A partir del hash no se pueden reconstruir los datos.

**¿Por qué el hash tiene 64 caracteres?**
SHA-256 produce 256 bits; en hexadecimal, cada carácter son 4 bits: 256 / 4 = 64.

**¿Qué pasa si alguien cambia una etapa y vuelve a calcular todos los hashes?**
Tendría que volver a sellar en Polygon esa etapa y todas las siguientes. Esas transacciones nuevas
quedan con su fecha, a la vista de cualquiera, y los sellos originales siguen ahí: la diferencia se nota.

**¿Cómo sé que un PDF que me enviaron es el original?**
En la página del lote, «Verificar documento»: se calcula su SHA-256 y se busca entre los documentos
sellados. Si alguien le cambió un solo byte, no coincide.

**¿Cuánto cuesta?**
Unos 0.006 POL por etapa en la red principal de Polygon (noviembre de 2026). Toda la demo
(4 lotes de ejemplo, 18 sellos) costó 0.04 POL en Amoy.

**¿El comprador necesita saber de blockchain o tener una wallet?**
No. Escanea el QR con la cámara del celular y ve "Verificado" o la alerta. Si quiere, puede abrir el
enlace a la transacción en el explorador público y comprobarlo por su cuenta.

**¿Cómo se relaciona con el Reglamento de la UE contra la deforestación (EUDR)?**
El reglamento exige demostrar el origen y la georreferenciación de la parcela. CacaoPass muestra esa
información al comprador y prueba, con el sello, que no se cambió después de registrarla.

**¿Qué pasa si se cae la blockchain?**
Polygon funciona con miles de nodos independientes; no depende de un solo servidor. Si nuestro proveedor
de RPC fallara, se cambia por otro sin perder nada, porque los registros siguen en la red.

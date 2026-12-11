# 04 · Arquitectura y código

## Vista general

Es un **monolito en Next.js**: el panel, la página pública y la API se despliegan juntos en Vercel.
Supabase es la base de datos y el login; Polygon es el "notario".

```mermaid
flowchart LR
    subgraph Navegador
        P[Panel interno]
        Q[Pasaporte público del lote]
    end
    subgraph Vercel["Vercel · Next.js"]
        SA[Server Actions<br/>CRUD del panel]
        API[API routes<br/>hash · sellado · verificación]
        SSR[Páginas en servidor]
    end
    P --> SA
    P --> API
    Q --> SSR
    SA -- "sesión del usuario (RLS)" --> DB[(Supabase<br/>PostgreSQL)]
    SSR -- service role --> DB
    API -- service role --> DB
    API -- "ethers.js + clave privada" --> BC[[Polygon]]
    SSR --> BC
```

### Dónde vive cada responsabilidad

| Qué                                   | Dónde                                        | Por qué                                                                   |
| ------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| CRUD de productores, parcelas y lotes | **Server Actions** con la sesión del usuario | RLS decide qué puede hacer cada rol; no hace falta un endpoint por tabla  |
| Hash, sellado y verificación          | **API routes** + `lib/trazabilidad`          | Usan la clave privada de la wallet: solo pueden ejecutarse en el servidor |
| Pasaporte público                     | **Server Components** con la service role    | El visitante no necesita sesión y no se abre ninguna tabla al público     |
| Validación de formularios             | **Zod**, en el servidor                      | Nunca confiar en lo que llega del navegador                               |

## Estructura de carpetas

```text
src/
├── app/                           Rutas (App Router de Next.js)
│   ├── login/                     01 · Login (página, formulario y acciones)
│   ├── panel/                     Panel interno (protegido por el middleware)
│   │   ├── page.tsx               02 · Dashboard
│   │   ├── productores/           Listado, alta, detalle con parcelas
│   │   ├── lotes/                 Listado, alta, 04 · Detalle del lote
│   │   │   └── [codigo]/etapas/[numero]/  Etapa: borrador, documentos y botón de sellar
│   │   ├── etapas/nueva/          Lotes en curso con «Continuar: etapa N»
│   │   └── qr/                    Códigos QR de todos los lotes
│   ├── lote/[codigo]/             05 · Pasaporte digital / 07 · Alerta (públicas)
│   │   └── recorrido/             06 · Recorrido del lote (pública)
│   └── api/                       Endpoints (ver tabla abajo)
├── components/
│   ├── ui/                        Piezas genéricas: Button, Badge, Input, Card…
│   ├── panel/                     Piezas del panel: Sidebar, TablaLotes, TarjetaQr…
│   └── publico/                   Piezas de las páginas públicas: Bloque, MapaParcela…
├── lib/
│   ├── trazabilidad/              Núcleo del sistema (con pruebas *.test.ts)
│   │   ├── hash.ts                JSON canónico, hash del registro (v1 y v2), SHA-256 de archivos, GENESIS
│   │   ├── catalogo.ts            Campos de las 5 etapas del INIA, tipos de documento y avisos
│   │   ├── reglas.ts              Orden de etapas, obligatorios e inmutabilidad (funciones puras)
│   │   ├── cadena.ts              De una fila de etapas al registro que se hashea
│   │   ├── verificacion.ts        evaluarCadena: verificado / alterado / cadena rota / pendiente
│   │   ├── registro.ts            Escritura: borrador, documentos, sellar, reintentar (solo servidor)
│   │   ├── servicio.ts            Lectura: verificar lote, buscar documento por hash, dashboard
│   │   ├── presentacion.ts        Datos clave de cada etapa para mostrar
│   │   ├── etapas.ts              Orden de etapas y estado del lote
│   │   ├── resumen.ts             Conteo de lotes verificados / alterados para el dashboard
│   │   ├── red.ts                 Redes Amoy y Polygon (NEXT_PUBLIC_RED_BLOCKCHAIN)
│   │   └── explorador.ts          Enlaces a polygonscan (seguro en el navegador)
│   ├── supabase/                  Clientes: server (sesión), admin (service role), middleware
│   ├── validaciones/              Esquemas Zod de cada formulario
│   ├── qr.ts                      URL pública del lote y PNG del QR
│   ├── api.ts                     Respuestas de error y sesión en las API routes
│   ├── acciones.ts                Estado de formularios y traducción de errores de BD
│   ├── auth.ts                    Usuario actual y su rol
│   ├── env.ts                     Lectura de variables de entorno con mensajes claros
│   └── use-form-action.ts         Hook para formularios que no se vacían ante errores
├── types/dominio.ts               Tipos de las tablas y textos para mostrar
└── middleware.ts                  Refresca la sesión y protege /panel
scripts/                           lotes-de-ejemplo, pruebas-seguridad, wallet-nueva y wallet-saldo
supabase/migrations/               Esquema SQL con RLS
docs/                              Esta documentación
```

## API

| Método | Endpoint                                  | Acceso        | Qué hace                                                                   |
| ------ | ----------------------------------------- | ------------- | -------------------------------------------------------------------------- |
| POST   | `/api/lotes/[codigo]/etapas/[numero]`     | Sesión        | Crea o actualiza el borrador de la etapa 1-5 (form-data)                   |
| POST   | `/api/etapas/[id]/documentos`             | Sesión        | Adjunta un documento (tipo del catálogo + archivo ≤ 4 MB) y su SHA-256     |
| DELETE | `/api/documentos/[id]`                    | Sesión        | Quita un documento de una etapa en borrador                                |
| POST   | `/api/etapas/[id]/sellar`                 | Sesión        | Sella el borrador encadenado; si ya estaba congelado, reintenta el envío   |
| POST   | `/api/lotes/[codigo]/verificar-documento` | Público       | ¿Este archivo es uno de los sellados? (lo hashea en memoria, no lo guarda) |
| GET    | `/api/lotes/[codigo]/verificar`           | Público       | Recalcula hashes, los compara con la blockchain y devuelve el resultado    |
| GET    | `/api/lotes/[codigo]/qr`                  | Público       | PNG del QR (`?descargar=1` lo descarga como archivo)                       |
| GET    | `/api/cron/mantener-activo`               | `CRON_SECRET` | Cron diario de Vercel: consulta liviana para que Supabase no se pause      |

Los errores siempre responden `{ "error": "mensaje" }` con el código HTTP adecuado (401 sin sesión,
404 lote inexistente, 409 etapa sellada o fuera de orden, 413 archivo de más de 4 MB, 422 validación,
con `errores` por campo). La verificación pública no incluye las etapas en borrador. La creación de lotes es una Server Action
del panel, por eso no tiene endpoint propio.

## Flujo de registro de una etapa

1. El operador abre `/panel/lotes/<codigo>/etapas/<n>`. Si la etapa anterior no está sellada, la
   pantalla lo dice y enlaza a ella (`puedeGuardarBorrador`).
2. **Guardar borrador:** `FormularioEtapa` envía los campos de `CAMPOS_ETAPA[tipo]`; `guardarBorrador`
   los valida con Zod y hace insert o update **solo si la etapa sigue en borrador**. En la etapa 1 añade
   a `datos` el productor, la parcela (con coordenadas) y la variedad, para que queden sellados.
3. **Documentos:** cada archivo va a `subirDocumento`: se revisan su tipo y sus primeros bytes, se calcula
   su SHA-256, se sube a Storage (`evidencias/<codigo>/<etapa>/<uuid>.<ext>`) y se guarda su fila.
4. **Sellar:** `sellarEtapa` aplica `puedeSellar` (orden y obligatorios), toma el hash de la etapa
   anterior o el génesis, arma el registro con `entradaDesdeFila`, lo hashea y **congela** la etapa con
   un update condicional. Luego envía el hash a Polygon y espera la confirmación hasta 8 segundos.
5. Si el envío falla, la etapa queda congelada sin `tx_hash` y la pantalla ofrece **Reintentar
   sellado**, que reenvía el mismo hash (y se niega si los datos cambiaron desde que se congeló).

## Alertas del dashboard

La tarjeta **Alertas de integridad** y el panel **Integridad en blockchain** llaman a
`resumenIntegridad()`: una sola consulta trae los 100 lotes más recientes con sus etapas, cada etapa se
compara con su sello en la blockchain (igual que la página pública) y `resumirVerificaciones()` cuenta
verificados, alterados y pendientes. Como esa comprobación tarda unos segundos, va dentro de
`<Suspense>`: los demás indicadores se muestran al instante y las alertas aparecen cuando terminan.

## Flujo de un formulario (ejemplo: crear lote)

1. `LoteForm` (componente de cliente) envía el formulario con `useFormAction`.
2. La Server Action `crearLote` comprueba que el usuario sea admin.
3. Zod valida y convierte los datos (texto → número, casillas → arreglo).
4. Se inserta con el cliente de Supabase **del usuario**: RLS vuelve a comprobar el permiso en la base.
5. Si hay error, se traduce a un mensaje en español; si no, redirige al detalle del lote.

Los permisos se revisan **dos veces** (en la acción y en RLS) a propósito: la primera da un mensaje
claro y la segunda es la garantía real.

## Decisiones técnicas

| Decisión                                                         | Motivo                                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Next.js con App Router                                           | Panel, página pública y API en un solo proyecto y un solo despliegue                         |
| Supabase                                                         | PostgreSQL + login + archivos en un plan gratuito; RLS para la seguridad                     |
| Sellado sin smart contract                                       | Transacción a sí misma con el hash en `data`: menos código, nada que auditar                 |
| Verificar contra la blockchain, no contra la columna `hash`      | La base de datos es editable; la blockchain no                                               |
| Comprobar la wallet emisora                                      | Evita que se reemplace el `tx_hash` por una transacción de otra cuenta                       |
| Esperar la confirmación como máximo 8 s                          | Vercel corta las funciones lentas; la verificación completa el resto                         |
| `getClaims()` / `getUser()` en el servidor, nunca `getSession()` | `getSession()` no verifica la firma del token                                                |
| `import "server-only"` en los clientes con secretos              | El build falla si alguien los importa desde el navegador                                     |
| Mapa con OpenStreetMap embebido                                  | Gratis, sin claves; el mapa interactivo quedó fuera de alcance                               |
| `after()` para registrar escaneos                                | El escaneo se guarda después de responder: no demora la página pública                       |
| Alertas del dashboard verificadas en vivo con `<Suspense>`       | El conteo sale de la blockchain, no de una columna editable; el resto de la página no espera |

## Pruebas

```bash
npm test
```

Hay 110 pruebas con Vitest sobre las piezas que no pueden fallar: el JSON canónico, el hash del registro
y el de archivos (vector conocido de SHA-256, archivos de 3 MB), la evaluación de la cadena (dato o
documento alterado, documento faltante, `hash_anterior` manipulado, etapa v2 sobre v1, red caída), las
reglas de orden, obligatorios e inmutabilidad, el catálogo de las 5 etapas, las validaciones (archivos
disfrazados, límite por archivo), la elección de red y el resumen de alertas del dashboard.
`node scripts/pruebas-seguridad.mjs` prueba el control de acceso y las entradas contra un servidor en
marcha. Además, el flujo sellar → leer → verificar → alterar se probó contra una
blockchain local (Ganache con el chainId de Amoy).

## Convenciones de código

- **TypeScript estricto.** Nada de `any`.
- **Nombres en español** para el dominio (lote, parcela, etapa), igual que la base de datos.
- **Prettier** formatea todo el código: `npm run format`. Antes de cada commit: `npm run lint` y
  `npm run typecheck`.
- **Componentes de servidor por defecto.** `"use client"` solo cuando hay interacción (formularios,
  sidebar móvil).

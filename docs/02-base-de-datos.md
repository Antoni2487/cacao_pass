# 02 · Base de datos

La base de datos es PostgreSQL, administrada por Supabase. Todo el esquema está en un único archivo:
[`supabase/migrations/20261115000000_esquema_inicial.sql`](../supabase/migrations/20261115000000_esquema_inicial.sql).

## Diagrama entidad-relación

```mermaid
erDiagram
    usuarios ||--o{ etapas : "registra"
    productores ||--o{ parcelas : "tiene"
    productores ||--o{ lotes : "produce"
    parcelas ||--o{ lotes : "origina"
    lotes ||--o{ etapas : "recorre (máx. 5)"
    etapas ||--o{ evidencias : "adjunta"
    lotes ||--o{ escaneos : "recibe"
```

## Tablas

| Tabla         | Qué guarda                                                                           | Notas importantes                                                                        |
| ------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `usuarios`    | Perfil y rol (`admin` u `operador`) de quien entra al panel                          | Se crea **sola** cuando se crea el usuario en Supabase Auth (trigger `al_crear_usuario`) |
| `productores` | Familia, cooperativa o asociación                                                    | `historia` se muestra en el pasaporte público                                            |
| `parcelas`    | Terreno del productor: hectáreas, altitud, GPS, libre de deforestación               | Pertenece a un productor                                                                 |
| `lotes`       | El lote de cacao que se exporta                                                      | `codigo` se genera solo: `LT-26-0001`                                                    |
| `etapas`      | Cada paso del recorrido: borrador o sellada, con `hash`, `hash_anterior` y `tx_hash` | Núcleo del sistema: lo que se sella en blockchain                                        |
| `evidencias`  | Documentos por etapa con su tipo del catálogo y su SHA-256                           | Archivos en el bucket `evidencias`; `ruta` permite volver a descargarlos y verificarlos  |
| `escaneos`    | Cada vez que alguien abre el QR                                                      | Para el dashboard (país y resultado)                                                     |

## Reglas de integridad en la base de datos

Estas reglas están en el SQL, así que se cumplen aunque el código tenga un error:

- **La parcela del lote debe ser del mismo productor.** Se logra con una clave foránea compuesta
  `(parcela_id, productor_id) → parcelas(id, productor_id)`.
- **Una etapa de cada tipo por lote** (`unique (lote_id, orden)`), y el orden va amarrado al tipo:
  cosecha = 1, fermentación = 2, secado = 3, calidad = 4, exportación = 5 (las 5 etapas del INIA).
- **Formato del hash, del hash_anterior, del SHA-256 de cada documento y del tx_hash** validado con
  expresiones regulares: los hashes son 64 caracteres hexadecimales; el tx_hash es `0x` + 64.
- **Estado de la etapa**: `borrador` (editable, sin hash) o `sellada` (congelada). Una etapa sellada
  con `tx_hash` nulo es una que se congeló pero cuyo envío a la blockchain falló: se puede reintentar.
- **Versión del hash** (`version_hash`): `1` para las etapas selladas antes de la cadena (solo datos),
  `2` para el registro encadenado (datos + documentos + `hash_anterior`).
- **No se puede borrar un productor o una parcela que ya tenga lotes** (`on delete restrict`): se
  perdería la trazabilidad.
- Rangos válidos para latitud (−90 a 90), longitud (−180 a 180), altitud (0 a 6000 m) y pesos (> 0).

## Seguridad: Row Level Security (RLS)

RLS son reglas que PostgreSQL revisa **en cada consulta**, fila por fila. Aunque alguien obtenga la
clave pública (`anon key`) que viaja en el navegador, solo puede hacer lo que las políticas permiten.

| Quién                               | Cómo se conecta | Qué puede hacer                                                |
| ----------------------------------- | --------------- | -------------------------------------------------------------- |
| Visitante sin sesión (`anon`)       | Clave pública   | **Nada.** No lee ninguna tabla directamente.                   |
| Operador (`authenticated`)          | Su sesión       | Leer todo. Las etapas las registra a través de la API.         |
| Admin (`authenticated` + rol admin) | Su sesión       | Lo anterior, más crear y editar productores, parcelas y lotes. |
| Servidor (`service_role`)           | Clave secreta   | Todo (salta RLS). Solo en el servidor.                         |

¿Cómo ve entonces el comprador el pasaporte del lote? La página pública se genera **en el servidor**
con la `service role` y solo muestra los campos necesarios. Así no hay que abrir ninguna tabla al
público.

¿Por qué las etapas no se insertan directo desde el panel? Porque cada etapa necesita su hash y su
sellado en blockchain. Si el navegador pudiera insertar etapas, alguien podría guardar una sin sellar o
con un hash inventado. Por eso solo la API (con la service role) las escribe, después de calcular el hash.

### ¿Por qué no hay un trigger que impida editar una etapa sellada?

A propósito. La demo de la cadena de sellos consiste en cambiar un dato **a mano** en la base de datos
(como lo haría alguien con acceso indebido) y ver que la verificación lo detecta: la etapa sale
`alterado` y las siguientes `cadena_rota`. Un trigger impediría justamente esa prueba.

La inmutabilidad la imponen dos capas:

1. **RLS:** ningún usuario del panel tiene política de `update` sobre `etapas` ni `evidencias`.
2. **La API:** solo guarda borradores; al sellar congela la etapa y después rechaza cualquier cambio
   con «Esta etapa ya está sellada y no se puede modificar.» (`src/lib/trazabilidad/reglas.ts`).

Y si aun así alguien la cambia, la blockchain lo delata: el hash sellado en Polygon ya no coincide.

La función `es_admin()` se usa en las políticas para saber si el usuario de la sesión es administrador.

## Probado

El SQL se probó en un PostgreSQL local (PGlite) con los esquemas de Supabase simulados. Resultados:

- El admin crea productores, parcelas y lotes; el código del lote sale `LT-26-0001`.
- El operador recibe "violates row-level security policy" al intentar crear un productor o insertar
  una etapa.
- No se puede crear un lote con la parcela de otro productor.
- Una etapa "cosecha" con orden 3 es rechazada.
- Un visitante anónimo cuenta 0 lotes aunque existan.

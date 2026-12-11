-- =============================================================================
-- Cadena de sellos (especificación del 2026-12-09)
--
-- * Las 5 etapas del INIA: cosecha, fermentacion, secado, calidad, exportacion.
-- * Cada etapa es un borrador hasta que se sella; al sellarse guarda el hash
--   de la etapa anterior (hash_anterior) y el payload canónico que se selló.
-- * Cada documento guarda su propio SHA-256 y su ruta en Storage para poder
--   descargarlo otra vez y verificarlo.
--
-- No hay trigger de inmutabilidad a propósito: la demo exige poder cambiar un
-- dato a mano en la base de datos para que la verificación lo detecte. La
-- inmutabilidad la impone la API y RLS (ningún usuario puede hacer update en
-- etapas). Ver docs/02-base-de-datos.md.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Etapas: tipos nuevos y su orden
-- -----------------------------------------------------------------------------

-- Los checks originales se crearon sin nombre: se buscan y se borran los que
-- hablan de "tipo" (el de los valores y el de tipo/orden).
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.etapas'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%tipo%'
  loop
    execute format('alter table public.etapas drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.etapas
  add constraint etapas_tipo_check check (
    tipo in ('cosecha', 'fermentacion', 'secado', 'calidad', 'exportacion')),
  add constraint etapas_tipo_orden_check check (
    (tipo = 'cosecha' and orden = 1) or
    (tipo = 'fermentacion' and orden = 2) or
    (tipo = 'secado' and orden = 3) or
    (tipo = 'calidad' and orden = 4) or
    (tipo = 'exportacion' and orden = 5));

-- -----------------------------------------------------------------------------
-- 2. Etapas: borrador / sellada y registro encadenado
-- -----------------------------------------------------------------------------

alter table public.etapas
  add column estado text not null default 'borrador'
    check (estado in ('borrador', 'sellada')),
  add column version_hash smallint not null default 2
    check (version_hash in (1, 2)),
  add column hash_anterior char(64)
    check (hash_anterior ~ '^[0-9a-f]{64}$'),
  add column payload_canonico text,
  add column registrado_por text,
  add column registrado_en timestamptz,
  add column bloque bigint;

comment on column public.etapas.estado is
  'borrador = editable, aún sin hash; sellada = congelada (tx_hash null si el envío falló).';
comment on column public.etapas.version_hash is
  '1 = hash antiguo (solo datos), 2 = registro encadenado con documentos.';
comment on column public.etapas.hash_anterior is
  'Hash de la etapa previa del lote; 64 ceros en la primera (génesis).';
comment on column public.etapas.payload_canonico is
  'JSON canónico exacto que se selló (para mostrarlo y auditarlo).';
comment on column public.etapas.registrado_por is 'Nombre de quien selló la etapa.';
comment on column public.etapas.registrado_en is
  'Momento del sellado (fecha_registro del payload); entra al hash.';
comment on column public.etapas.bloque is 'Bloque de Polygon que incluye la transacción.';

-- Las etapas que ya existen se sellaron con el hash antiguo.
update public.etapas
  set version_hash = 1, estado = 'sellada'
  where hash is not null;

-- -----------------------------------------------------------------------------
-- 3. Evidencias: catálogo de documentos y SHA-256 por archivo
-- -----------------------------------------------------------------------------

alter table public.evidencias
  add column tipo_documento text,
  add column nombre_original text,
  add column mime text,
  add column tamano_bytes int check (tamano_bytes >= 0),
  add column hash_sha256 char(64) check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  add column ruta text;

comment on column public.evidencias.tipo_documento is
  'Id del catálogo de documentos (src/lib/trazabilidad/catalogo.ts).';
comment on column public.evidencias.hash_sha256 is 'SHA-256 (hex) del archivo tal como se subió.';
comment on column public.evidencias.ruta is 'Ruta en el bucket evidencias, para descargarlo y verificarlo.';

commit;

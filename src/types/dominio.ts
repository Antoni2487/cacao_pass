/**
 * Tipos del dominio, espejo de las tablas de supabase/migrations.
 * Si cambias una tabla, actualiza aquí el tipo correspondiente.
 *
 * Nota: Supabase devuelve las columnas `numeric` como number y las `date` /
 * `timestamptz` como string ISO.
 */

export type Rol = "admin" | "operador";

export interface Usuario {
  id: string;
  nombre: string;
  rol: Rol;
  created_at: string;
}

export const TIPOS_PRODUCTOR = ["familia", "cooperativa", "asociacion"] as const;
export type TipoProductor = (typeof TIPOS_PRODUCTOR)[number];

export interface Productor {
  id: string;
  nombre: string;
  tipo: TipoProductor;
  region: string;
  anio_inicio: number | null;
  historia: string | null;
  created_at: string;
  updated_at: string;
}

export interface Parcela {
  id: string;
  productor_id: string;
  nombre: string;
  hectareas: number | null;
  altitud_msnm: number | null;
  latitud: number | null;
  longitud: number | null;
  libre_deforestacion: boolean;
  created_at: string;
}

export const ESTADOS_LOTE = ["registrado", "en_transito", "exportado"] as const;
export type EstadoLote = (typeof ESTADOS_LOTE)[number];

export const CERTIFICACIONES = ["Orgánico", "Comercio justo", "Rainforest Alliance"] as const;

export interface Lote {
  id: string;
  codigo: string;
  productor_id: string;
  parcela_id: string;
  variedad: string;
  peso_kg: number;
  fecha_cosecha: string;
  destino: string;
  certificaciones: string[];
  estado: EstadoLote;
  created_at: string;
  updated_at: string;
}

/** Las 5 etapas del beneficio y la exportación del cacao (INIA), en orden. */
export const TIPOS_ETAPA = ["cosecha", "fermentacion", "secado", "calidad", "exportacion"] as const;
export type TipoEtapa = (typeof TIPOS_ETAPA)[number];

export interface Etapa {
  id: string;
  lote_id: string;
  tipo: TipoEtapa;
  orden: number;
  responsable_id: string | null;
  ubicacion: string;
  fecha: string;
  datos: Record<string, unknown>;
  hash: string | null;
  tx_hash: string | null;
  sellado_en: string | null;
  estado: "borrador" | "sellada";
  /** 1 = hash antiguo (solo datos), 2 = registro encadenado. */
  version_hash: 1 | 2;
  hash_anterior: string | null;
  payload_canonico: string | null;
  registrado_por: string | null;
  /** Momento del sellado: es la fecha_registro que entra al hash. */
  registrado_en: string | null;
  bloque: number | null;
  created_at: string;
}

/** Documento adjunto a una etapa (tabla `evidencias`). */
export interface Documento {
  id: string;
  etapa_id: string;
  url: string;
  tipo: "foto" | "pdf";
  /** Id del catálogo de documentos (null en evidencias antiguas). */
  tipo_documento: string | null;
  nombre_original: string | null;
  mime: string | null;
  tamano_bytes: number | null;
  hash_sha256: string | null;
  /** Ruta en el bucket `evidencias`. */
  ruta: string | null;
  created_at: string;
}

/** Textos para mostrar en pantalla. */
export const ETIQUETAS = {
  tipoProductor: {
    familia: "Familia",
    cooperativa: "Cooperativa",
    asociacion: "Asociación",
  } satisfies Record<TipoProductor, string>,
  estadoLote: {
    registrado: "Registrado",
    en_transito: "En tránsito",
    exportado: "Exportado",
  } satisfies Record<EstadoLote, string>,
  tipoEtapa: {
    cosecha: "Cosecha y quiebra",
    fermentacion: "Fermentación",
    secado: "Secado",
    calidad: "Calidad y almacenamiento",
    exportacion: "Acopio, transporte y exportación",
  } satisfies Record<TipoEtapa, string>,
} as const;

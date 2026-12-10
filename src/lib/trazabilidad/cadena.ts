/**
 * Piezas puras de la cadena de sellos: de una fila de `etapas` (y sus
 * documentos) al registro que se hashea. Las usan el sellado y la
 * verificación, así ambos calculan exactamente lo mismo.
 */
import type { Etapa } from "@/types/dominio";
import { calcularHashEtapaV1, calcularHashRegistro, GENESIS, type EntradaRegistro } from "./hash";

/** Hash de la etapa N−1 (o GENESIS en la 1): el eslabón al que apunta la N. */
export function hashAnteriorPara(
  numero: number,
  etapas: { orden: number; hash: string | null }[],
): string {
  if (numero === 1) return GENESIS;
  const previa = etapas.find((e) => e.orden === numero - 1);
  if (!previa?.hash) throw new Error(`La etapa ${numero - 1} no tiene hash.`);
  return previa.hash;
}

type FilaRegistro = Pick<
  Etapa,
  | "tipo"
  | "orden"
  | "ubicacion"
  | "fecha"
  | "datos"
  | "hash_anterior"
  | "registrado_por"
  | "registrado_en"
  | "created_at"
>;

export function entradaDesdeFila(
  etapa: FilaRegistro,
  codigoLote: string,
  documentos: { hash_sha256: string | null }[],
): EntradaRegistro {
  return {
    lote: codigoLote,
    etapa: etapa.orden,
    nombre_etapa: etapa.tipo,
    ubicacion: etapa.ubicacion,
    fecha: etapa.fecha,
    datos: etapa.datos,
    documentos: documentos.flatMap((d) => (d.hash_sha256 ? [d.hash_sha256] : [])),
    registrado_por: etapa.registrado_por ?? "",
    fecha_registro: etapa.registrado_en ?? etapa.created_at,
    hash_anterior: etapa.hash_anterior ?? GENESIS,
  };
}

/** Hash que corresponde HOY a la fila, según la versión con que se selló. */
export function recalcularHash(
  etapa: FilaRegistro & Pick<Etapa, "version_hash">,
  codigoLote: string,
  documentos: { hash_sha256: string | null }[],
): string {
  if (etapa.version_hash === 1) {
    return calcularHashEtapaV1({
      lote_codigo: codigoLote,
      tipo: etapa.tipo,
      orden: etapa.orden,
      ubicacion: etapa.ubicacion,
      fecha: etapa.fecha,
      datos: etapa.datos,
    });
  }
  return calcularHashRegistro(entradaDesdeFila(etapa, codigoLote, documentos));
}

/** Origen del lote que queda sellado dentro de la etapa 1. */
export function datosDeOrigen(lote: {
  variedad: string;
  productores: { nombre: string } | null;
  parcelas: { nombre: string; latitud: number | null; longitud: number | null } | null;
}): Record<string, unknown> {
  return {
    productor: lote.productores?.nombre ?? null,
    parcela: lote.parcelas
      ? { nombre: lote.parcelas.nombre, lat: lote.parcelas.latitud, lng: lote.parcelas.longitud }
      : null,
    variedad: lote.variedad,
  };
}

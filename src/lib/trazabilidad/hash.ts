import { createHash } from "node:crypto";
import type { TipoEtapa } from "@/types/dominio";

/**
 * Cálculo del hash de una etapa (RF07, RNF03).
 *
 * Este archivo es la pieza más delicada del sistema: si el mismo dato produjera
 * un hash distinto en dos momentos, la página pública mostraría una falsa alerta
 * de "datos alterados". Por eso todo pasa por un JSON canónico y está cubierto
 * por pruebas en hash.test.ts. Ver docs/01-conceptos-blockchain.md.
 */

/** v1: campos de la etapa que entraban al hash. No cambiar: invalidaría los sellos v1. */
export interface EntradaHashEtapa {
  lote_codigo: string;
  tipo: string;
  orden: number;
  ubicacion: string;
  /** Acepta el formato de Supabase ("2026-09-20 14:00:00+00") o ISO; se normaliza a UTC. */
  fecha: string | Date;
  datos: Record<string, unknown>;
}

type ValorJson = string | number | boolean | null | ValorJson[] | { [clave: string]: ValorJson };

/**
 * Serializa un valor a JSON con las claves ordenadas alfabéticamente (en todos
 * los niveles) y sin espacios. Las propiedades `undefined` se omiten, igual que
 * en JSON.stringify.
 */
export function jsonCanonico(valor: unknown): string {
  if (valor === null) return "null";

  switch (typeof valor) {
    case "string":
    case "boolean":
      return JSON.stringify(valor);
    case "number":
      if (!Number.isFinite(valor)) throw new Error(`Número no válido para el hash: ${valor}`);
      return JSON.stringify(valor);
    case "object": {
      if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(",")}]`;
      const objeto = valor as Record<string, unknown>;
      const pares = Object.keys(objeto)
        .filter((clave) => objeto[clave] !== undefined)
        .sort()
        .map((clave) => `${JSON.stringify(clave)}:${jsonCanonico(objeto[clave])}`);
      return `{${pares.join(",")}}`;
    }
    default:
      throw new Error(`Tipo no soportado en el hash: ${typeof valor}`);
  }
}

/** Convierte cualquier fecha válida a ISO 8601 UTC con milisegundos. */
export function normalizarFecha(fecha: string | Date): string {
  const valor = fecha instanceof Date ? fecha : new Date(fecha);
  if (Number.isNaN(valor.getTime())) throw new Error(`Fecha no válida para el hash: ${fecha}`);
  return valor.toISOString();
}

/** Texto exacto que se hashea. Útil para mostrarlo o depurarlo. */
export function textoCanonicoEtapa(etapa: EntradaHashEtapa): string {
  const entrada: { [clave: string]: ValorJson } = {
    lote_codigo: etapa.lote_codigo,
    tipo: etapa.tipo,
    orden: etapa.orden,
    ubicacion: etapa.ubicacion,
    fecha: normalizarFecha(etapa.fecha),
    datos: etapa.datos as ValorJson,
  };
  return jsonCanonico(entrada);
}

/**
 * v1: hash de las etapas selladas antes del 10/12/2026 (sin documentos ni
 * encadenado). Se conserva para que esos sellos sigan verificando.
 */
export function calcularHashEtapaV1(etapa: EntradaHashEtapa): string {
  return createHash("sha256").update(textoCanonicoEtapa(etapa), "utf8").digest("hex");
}

// ---------------------------------------------------------------------------
// v2: registro encadenado (especificación del 9/12/2026)
// ---------------------------------------------------------------------------

/** hash_anterior de la primera etapa de cada lote. */
export const GENESIS = "0".repeat(64);

/** Lo que se sella de una etapa. Cambiar esta forma invalida los sellos v2. */
export interface EntradaRegistro {
  lote: string;
  etapa: number;
  nombre_etapa: TipoEtapa;
  ubicacion: string;
  fecha: string | Date;
  datos: Record<string, unknown>;
  /** SHA-256 de cada documento adjunto; se ordenan al armar el payload. */
  documentos: string[];
  registrado_por: string;
  fecha_registro: string | Date;
  /** Hash del registro de la etapa anterior, o GENESIS. */
  hash_anterior: string;
}

/**
 * JSON canónico exacto que se hashea y se guarda en etapas.payload_canonico.
 * Ubicación y fecha del evento van dentro de `datos`.
 */
export function payloadCanonico(e: EntradaRegistro): string {
  return jsonCanonico({
    lote: e.lote,
    etapa: e.etapa,
    nombre_etapa: e.nombre_etapa,
    datos: { ...e.datos, ubicacion: e.ubicacion, fecha: normalizarFecha(e.fecha) },
    documentos: [...e.documentos].sort(),
    registrado_por: e.registrado_por,
    fecha_registro: normalizarFecha(e.fecha_registro),
    hash_anterior: e.hash_anterior,
  });
}

export function calcularHashRegistro(e: EntradaRegistro): string {
  return createHash("sha256").update(payloadCanonico(e), "utf8").digest("hex");
}

/** SHA-256 de los bytes exactos de un archivo, leído por trozos. */
export async function hashDocumento(origen: Blob | Uint8Array): Promise<string> {
  const hash = createHash("sha256");
  if (origen instanceof Uint8Array) return hash.update(origen).digest("hex");

  const lector = origen.stream().getReader();
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    hash.update(value);
  }
  return hash.digest("hex");
}

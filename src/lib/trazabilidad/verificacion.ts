/**
 * Reglas de verificación (RF10). Funciones puras, sin red ni base de datos,
 * para poder probarlas a fondo en verificacion.test.ts.
 */

import { GENESIS } from "./hash";

export type EstadoEtapa = "verificado" | "alterado" | "cadena_rota" | "pendiente" | "borrador";
export type EstadoLoteVerificado = "verificado" | "alterado" | "pendiente" | "sin_etapas";

export interface EntradaEvaluacion {
  /** Hash recalculado con los datos que hay HOY en la base de datos. */
  hashActual: string;
  /** tx_hash guardado en la etapa (null = nunca se envió a la blockchain). */
  txHash: string | null;
  /** La etapa ya figuraba como sellada (sellado_en no nulo). */
  marcadaComoSellada: boolean;
  /** Lo que devuelve la blockchain para ese tx_hash (null = no existe). */
  sello: { hash: string | null; emisor: string; confirmado: boolean } | null;
  /** Dirección de nuestra wallet. */
  walletEsperada: string;
}

export interface ResultadoEtapa {
  estado: EstadoEtapa;
  /** Motivo legible para el panel y la página pública. */
  motivo: string;
}

export function evaluarEtapa(e: EntradaEvaluacion): ResultadoEtapa {
  if (!e.txHash) return { estado: "pendiente", motivo: "Aún no se envió a la blockchain." };

  if (!e.sello) {
    // Si ya estaba confirmada y ahora no aparece, alguien cambió el tx_hash.
    return e.marcadaComoSellada
      ? { estado: "alterado", motivo: "La transacción registrada no existe en la blockchain." }
      : { estado: "pendiente", motivo: "La transacción aún no aparece en la blockchain." };
  }

  if (e.sello.emisor.toLowerCase() !== e.walletEsperada.toLowerCase()) {
    return { estado: "alterado", motivo: "El sello no fue emitido por la wallet de la empresa." };
  }

  if (e.sello.hash !== e.hashActual) {
    return {
      estado: "alterado",
      motivo: "Los datos actuales no coinciden con el hash sellado.",
    };
  }

  if (!e.sello.confirmado) {
    return { estado: "pendiente", motivo: "La transacción espera confirmación." };
  }

  return { estado: "verificado", motivo: "El hash coincide con el sellado en blockchain." };
}

export interface DocumentoEvaluado {
  id: string;
  hashGuardado: string;
  /** SHA-256 del archivo que hay hoy en Storage (null = no se encontró). */
  hashActual: string | null;
}

export interface EslabonEntrada {
  numero: number;
  /** 1 = sello antiguo (sin cadena ni documentos), 2 = registro encadenado. */
  version: 1 | 2;
  /** Hash guardado al sellar (null en un borrador). */
  hashGuardado: string | null;
  /** Hash recalculado con los datos de hoy. */
  hashRecalculado: string;
  hashAnteriorGuardado: string | null;
  documentos: DocumentoEvaluado[];
  /** Salida de evaluarEtapa; null si la blockchain no respondió. */
  blockchain: ResultadoEtapa | null;
  esBorrador: boolean;
}

export interface ResultadoEslabon extends ResultadoEtapa {
  numero: number;
  documentosAlterados: string[];
}

/** Evalúa un eslabón por sí mismo, sin mirar si la cadena ya venía rota. */
function evaluarEslabon(
  e: EslabonEntrada,
  hashPrevio: string,
): ResultadoEtapa & { documentosAlterados: string[] } {
  const malos = e.documentos.filter((d) => d.hashActual !== d.hashGuardado);
  if (malos.length > 0) {
    const falta = malos.some((d) => d.hashActual === null);
    return {
      estado: "alterado",
      motivo: falta ? "Falta un documento sellado." : "Un documento cambió después del sellado.",
      documentosAlterados: malos.map((d) => d.id),
    };
  }
  if (e.version === 2 && e.hashAnteriorGuardado !== hashPrevio) {
    return {
      estado: "cadena_rota",
      motivo: "No coincide con el hash de la etapa anterior.",
      documentosAlterados: [],
    };
  }
  if (e.hashRecalculado !== e.hashGuardado) {
    return {
      estado: "alterado",
      motivo: "Los datos cambiaron después del sellado.",
      documentosAlterados: [],
    };
  }
  if (!e.blockchain) {
    return {
      estado: "pendiente",
      motivo: "No se pudo consultar la blockchain (error de red).",
      documentosAlterados: [],
    };
  }
  return { ...e.blockchain, documentosAlterados: [] };
}

/**
 * Recorre la cadena en orden. Una etapa alterada o con el enlace roto
 * arrastra a las siguientes a `cadena_rota`, salvo que estén alteradas
 * por sí mismas. Los borradores no se sellaron y no rompen nada.
 */
export function evaluarCadena(eslabones: EslabonEntrada[]): ResultadoEslabon[] {
  const ordenados = [...eslabones].sort((a, b) => a.numero - b.numero);
  let hashPrevio = GENESIS;
  let rotaEn: number | null = null;

  return ordenados.map((e) => {
    if (e.esBorrador) {
      return {
        numero: e.numero,
        estado: "borrador",
        motivo: "Aún no se ha sellado.",
        documentosAlterados: [],
      };
    }
    let r: ResultadoEtapa & { documentosAlterados: string[] } = evaluarEslabon(e, hashPrevio);
    if (rotaEn !== null && r.estado !== "alterado") {
      r = { ...r, estado: "cadena_rota", motivo: `La cadena se rompió en la etapa ${rotaEn}.` };
    }
    if (rotaEn === null && (r.estado === "alterado" || r.estado === "cadena_rota"))
      rotaEn = e.numero;
    hashPrevio = e.hashGuardado ?? hashPrevio;
    return { numero: e.numero, ...r };
  });
}

/**
 * Un lote está alterado si cualquier etapa lo está o rompe la cadena;
 * verificado solo si todas las selladas lo están. Los borradores no cuentan.
 */
export function estadoDelLote(estados: EstadoEtapa[]): EstadoLoteVerificado {
  const sellados = estados.filter((e) => e !== "borrador");
  if (sellados.length === 0) return "sin_etapas";
  if (sellados.some((e) => e === "alterado" || e === "cadena_rota")) return "alterado";
  if (sellados.includes("pendiente")) return "pendiente";
  return "verificado";
}

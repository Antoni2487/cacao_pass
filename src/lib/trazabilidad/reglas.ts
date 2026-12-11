/**
 * Reglas de negocio de la cadena de sellos: orden de las etapas, documentos
 * obligatorios e inmutabilidad. Funciones puras: devuelven `null` si la
 * acción está permitida o el mensaje que verá el usuario.
 */
import type { TipoEtapa } from "@/types/dominio";
import { TIPOS_ETAPA } from "@/types/dominio";
import { faltantesObligatorios, tipoDocumento } from "./catalogo";
import { MAX_EVIDENCIAS } from "@/lib/validaciones/etapa";

export interface EtapaParaReglas {
  numero: number;
  estado: "borrador" | "sellada";
  txHash: string | null;
  documentos: { tipo: string }[];
}

const INMUTABLE = "Esta etapa ya está sellada y no se puede modificar.";

/** La etapa `numero - 1` debe estar sellada y con su transacción enviada. */
function revisarAnterior(numero: number, etapas: EtapaParaReglas[]): string | null {
  if (numero === 1) return null;
  const previa = etapas.find((e) => e.numero === numero - 1);
  if (!previa || previa.estado !== "sellada") return "Primero sella la etapa anterior.";
  if (!previa.txHash) {
    return "La etapa anterior se congeló pero su transacción no llegó a la blockchain: reintenta su sellado.";
  }
  return null;
}

export function puedeGuardarBorrador(numero: number, etapas: EtapaParaReglas[]): string | null {
  if (!Number.isInteger(numero) || numero < 1 || numero > TIPOS_ETAPA.length) {
    return "Esa etapa no existe.";
  }
  if (etapas.find((e) => e.numero === numero)?.estado === "sellada") return INMUTABLE;
  return revisarAnterior(numero, etapas);
}

export function puedeAgregarDocumento(
  etapa: EtapaParaReglas,
  tipoDoc: string,
  tipo: TipoEtapa,
): string | null {
  if (etapa.estado === "sellada") return INMUTABLE;
  if (tipoDocumento(tipoDoc)?.etapa !== tipo)
    return "Ese tipo de documento no corresponde a esta etapa.";
  if (etapa.documentos.length >= MAX_EVIDENCIAS)
    return `Máximo ${MAX_EVIDENCIAS} documentos por etapa.`;
  return null;
}

export function puedeSellar(
  etapa: EtapaParaReglas,
  tipo: TipoEtapa,
  etapas: EtapaParaReglas[],
): string | null {
  if (etapa.estado === "sellada") {
    // Congelada sin tx: se permite reintentar el envío a la blockchain.
    return etapa.txHash ? INMUTABLE : null;
  }
  const anterior = revisarAnterior(etapa.numero, etapas);
  if (anterior) return anterior;
  const faltan = faltantesObligatorios(
    tipo,
    etapa.documentos.map((d) => d.tipo),
  );
  if (faltan.length > 0) {
    return `Faltan documentos obligatorios: ${faltan.map((d) => d.nombre).join(", ")}.`;
  }
  return null;
}

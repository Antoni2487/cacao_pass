import "server-only";
import { randomUUID } from "node:crypto";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import {
  esquemaBorrador,
  validarContenidoEvidencias,
  validarEvidencias,
} from "@/lib/validaciones/etapa";
import { TIPOS_ETAPA, type Documento, type Etapa, type TipoEtapa } from "@/types/dominio";
import { esperarConfirmacion, sellarHash } from "./blockchain";
import { datosDeOrigen, entradaDesdeFila, hashAnteriorPara, recalcularHash } from "./cadena";
import { ErrorTrazabilidad } from "./errores";
import { estadoLoteTrasEtapa } from "./etapas";
import { calcularHashRegistro, hashDocumento, payloadCanonico } from "./hash";
import {
  puedeAgregarDocumento,
  puedeGuardarBorrador,
  puedeSellar,
  type EtapaParaReglas,
} from "./reglas";

/**
 * Escritura de la cadena de sellos: borradores, documentos y sellado.
 * Usa la service role (RLS no deja escribir etapas desde el navegador);
 * quien llame debe haber comprobado antes la sesión del usuario.
 */

const INMUTABLE = "Esta etapa ya está sellada y no se puede modificar.";

/** Tiempo que esperamos la confirmación dentro de la petición (Polygon confirma en ~2-5 s). */
const ESPERA_CONFIRMACION_MS = 8_000;

const EXTENSIONES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export interface ResultadoSellado {
  etapaId: string;
  hash: string;
  txHash: string | null;
  selladoEn: string | null;
  /** Mensaje si el envío falló; la etapa quedó congelada y se puede reintentar. */
  errorSellado: string | null;
}

type FilaReglas = Pick<Etapa, "orden" | "estado" | "tx_hash"> & {
  evidencias: { tipo_documento: string | null }[];
};

function paraReglas(e: FilaReglas): EtapaParaReglas {
  return {
    numero: e.orden,
    estado: e.estado,
    txHash: e.tx_hash,
    documentos: e.evidencias.map((d) => ({ tipo: d.tipo_documento ?? "" })),
  };
}

/** Una regla rota: 409 si choca con la inmutabilidad o el orden, 422 si es de datos. */
function rechazar(mensaje: string, etapaSellada: boolean): never {
  throw new ErrorTrazabilidad(mensaje, etapaSellada || mensaje.startsWith("Primero") ? 409 : 422);
}

// ---------------------------------------------------------------------------
// Borrador
// ---------------------------------------------------------------------------

type LoteParaBorrador = {
  id: string;
  codigo: string;
  variedad: string;
  productores: { nombre: string } | null;
  parcelas: { nombre: string; latitud: number | null; longitud: number | null } | null;
  etapas: (FilaReglas & { id: string })[];
};

export async function guardarBorrador(
  codigo: string,
  numero: number,
  entrada: unknown,
  usuario: { id: string; email: string },
): Promise<Etapa> {
  const tipo: TipoEtapa | undefined = TIPOS_ETAPA[numero - 1];
  if (!tipo) throw new ErrorTrazabilidad("Esa etapa no existe.", 404);

  const db = crearClienteAdmin();
  const { data: lote } = await db
    .from("lotes")
    .select(
      "id, codigo, variedad, productores(nombre), parcelas(nombre, latitud, longitud), etapas(id, orden, estado, tx_hash, evidencias(tipo_documento))",
    )
    .eq("codigo", codigo)
    .maybeSingle<LoteParaBorrador>();
  if (!lote) throw new ErrorTrazabilidad("El lote no existe.", 404);

  const regla = puedeGuardarBorrador(numero, lote.etapas.map(paraReglas));
  if (regla) throw new ErrorTrazabilidad(regla, 409);

  const validado = esquemaBorrador(tipo).safeParse(entrada);
  if (!validado.success) {
    const errores: Record<string, string[]> = {};
    for (const issue of validado.error.issues) {
      (errores[String(issue.path[0])] ??= []).push(issue.message);
    }
    throw new ErrorTrazabilidad("Revisa los campos marcados.", 422, errores);
  }
  const { ubicacion, fecha } = validado.data;
  // La etapa 1 sella también el origen del lote.
  const datos =
    numero === 1 ? { ...validado.data.datos, ...datosDeOrigen(lote) } : validado.data.datos;

  const existente = lote.etapas.find((e) => e.orden === numero);
  if (existente) {
    const { data } = await db
      .from("etapas")
      .update({ ubicacion, fecha, datos })
      .eq("id", existente.id)
      .eq("estado", "borrador")
      .select("*")
      .throwOnError();
    if (!data?.length) throw new ErrorTrazabilidad(INMUTABLE, 409);
    return data[0] as Etapa;
  }

  const { data, error } = await db
    .from("etapas")
    .insert({
      lote_id: lote.id,
      tipo,
      orden: numero,
      responsable_id: usuario.id,
      ubicacion,
      fecha,
      datos,
      estado: "borrador",
      version_hash: 2,
    })
    .select("*")
    .single<Etapa>();
  if (error) {
    if (error.code === "23505") {
      throw new ErrorTrazabilidad("Alguien más acaba de crear esta etapa. Recarga la página.", 409);
    }
    throw error;
  }
  return data;
}

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------

type EtapaConDocumentos = Etapa & {
  lotes: { id: string; codigo: string };
  evidencias: Documento[];
};

async function cargarEtapa(etapaId: string): Promise<EtapaConDocumentos> {
  const { data } = await crearClienteAdmin()
    .from("etapas")
    .select("*, lotes(id, codigo), evidencias(*)")
    .eq("id", etapaId)
    .maybeSingle<EtapaConDocumentos>();
  if (!data) throw new ErrorTrazabilidad("La etapa no existe.", 404);
  return data;
}

export async function subirDocumento(
  etapaId: string,
  tipoDocumento: string,
  archivo: File,
): Promise<Documento> {
  const errorArchivo =
    validarEvidencias([archivo]) ?? (await validarContenidoEvidencias([archivo]));
  if (errorArchivo) throw new ErrorTrazabilidad(errorArchivo, 422, { archivo: [errorArchivo] });

  const etapa = await cargarEtapa(etapaId);
  const regla = puedeAgregarDocumento(paraReglas(etapa), tipoDocumento, etapa.tipo);
  if (regla) rechazar(regla, etapa.estado === "sellada");

  const hash = await hashDocumento(archivo);
  const db = crearClienteAdmin();
  const ruta = `${etapa.lotes.codigo}/${etapaId}/${randomUUID()}.${EXTENSIONES[archivo.type]}`;
  const { error: errorSubida } = await db.storage
    .from("evidencias")
    .upload(ruta, archivo, { contentType: archivo.type });
  if (errorSubida) throw errorSubida;

  const { data: publica } = db.storage.from("evidencias").getPublicUrl(ruta);
  const { data: documento, error } = await db
    .from("evidencias")
    .insert({
      etapa_id: etapaId,
      url: publica.publicUrl,
      tipo: archivo.type === "application/pdf" ? "pdf" : "foto",
      tipo_documento: tipoDocumento,
      nombre_original: archivo.name.slice(0, 200),
      mime: archivo.type,
      tamano_bytes: archivo.size,
      hash_sha256: hash,
      ruta,
    })
    .select("*")
    .single<Documento>();
  if (error) {
    await db.storage.from("evidencias").remove([ruta]);
    throw error;
  }

  // Si la etapa se selló mientras subíamos, el documento no entró al hash: se retira.
  const { data: ahora } = await db.from("etapas").select("estado").eq("id", etapaId).single();
  if (ahora?.estado !== "borrador") {
    await db.from("evidencias").delete().eq("id", documento.id);
    await db.storage.from("evidencias").remove([ruta]);
    throw new ErrorTrazabilidad(INMUTABLE, 409);
  }
  return documento;
}

export async function eliminarDocumento(documentoId: string): Promise<void> {
  const db = crearClienteAdmin();
  const { data: doc } = await db
    .from("evidencias")
    .select("id, ruta, etapas(estado)")
    .eq("id", documentoId)
    .maybeSingle<{ id: string; ruta: string | null; etapas: { estado: Etapa["estado"] } }>();
  if (!doc) throw new ErrorTrazabilidad("El documento no existe.", 404);
  if (doc.etapas.estado !== "borrador") throw new ErrorTrazabilidad(INMUTABLE, 409);

  await db.from("evidencias").delete().eq("id", documentoId).throwOnError();
  if (doc.ruta) {
    const { error } = await db.storage.from("evidencias").remove([doc.ruta]);
    if (error) console.error("[documentos] no se pudo borrar el archivo", error);
  }
}

// ---------------------------------------------------------------------------
// Sellado
// ---------------------------------------------------------------------------

/** Envía el hash a la blockchain y guarda tx_hash y, si confirma a tiempo, sellado_en y bloque. */
async function enviarSello(etapaId: string, hash: string) {
  const db = crearClienteAdmin();
  try {
    const txHash = await sellarHash(hash);
    await db.from("etapas").update({ tx_hash: txHash }).eq("id", etapaId).throwOnError();

    const recibo = await esperarConfirmacion(txHash, ESPERA_CONFIRMACION_MS);
    const selladoEn = recibo?.fecha.toISOString() ?? null;
    if (recibo) {
      await db
        .from("etapas")
        .update({ sellado_en: selladoEn, bloque: recibo.bloque })
        .eq("id", etapaId)
        .throwOnError();
    }
    return { txHash, selladoEn, errorSellado: null };
  } catch (error) {
    console.error("[sellado]", error);
    const sinFondos = (error as { code?: string }).code === "INSUFFICIENT_FUNDS";
    return {
      txHash: null,
      selladoEn: null,
      errorSellado: sinFondos
        ? "La wallet no tiene POL suficiente para pagar el sello. Recárgala y reintenta."
        : "No se pudo enviar el sello a la blockchain. La etapa quedó congelada: reintenta el sellado.",
    };
  }
}

/**
 * Congela la etapa con su hash encadenado y lo envía a Polygon.
 * El update condicional (`estado = 'borrador'`) impide sellar dos veces
 * aunque lleguen dos peticiones a la vez.
 */
export async function sellarEtapa(
  etapaId: string,
  usuarioEmail: string,
): Promise<ResultadoSellado> {
  const etapa = await cargarEtapa(etapaId);
  const db = crearClienteAdmin();
  const { data: delLote } = await db
    .from("etapas")
    .select("orden, estado, hash, tx_hash, evidencias(tipo_documento)")
    .eq("lote_id", etapa.lote_id)
    .returns<(FilaReglas & { hash: string | null })[]>()
    .throwOnError();
  const etapasLote = delLote ?? [];

  const regla = puedeSellar(paraReglas(etapa), etapa.tipo, etapasLote.map(paraReglas));
  if (regla) rechazar(regla, etapa.estado === "sellada");
  // Congelada pero sin tx: se reenvía el mismo hash.
  if (etapa.estado === "sellada") return reintentarSellado(etapaId);

  const fila = {
    ...etapa,
    hash_anterior: hashAnteriorPara(etapa.orden, etapasLote),
    registrado_por: usuarioEmail,
    registrado_en: new Date().toISOString(),
  };
  const entrada = entradaDesdeFila(fila, etapa.lotes.codigo, etapa.evidencias);
  const hash = calcularHashRegistro(entrada);

  const { data: congelada } = await db
    .from("etapas")
    .update({
      estado: "sellada",
      version_hash: 2,
      hash,
      hash_anterior: fila.hash_anterior,
      payload_canonico: payloadCanonico(entrada),
      registrado_por: fila.registrado_por,
      registrado_en: fila.registrado_en,
    })
    .eq("id", etapaId)
    .eq("estado", "borrador")
    .select("id")
    .throwOnError();
  if (!congelada?.length) throw new ErrorTrazabilidad(INMUTABLE, 409);

  await db
    .from("lotes")
    .update({ estado: estadoLoteTrasEtapa(etapa.orden) })
    .eq("id", etapa.lote_id)
    .throwOnError();

  return { etapaId, hash, ...(await enviarSello(etapaId, hash)) };
}

/** Reenvía el hash ya congelado de una etapa sellada cuyo envío falló o no confirmó. */
export async function reintentarSellado(etapaId: string): Promise<ResultadoSellado> {
  const etapa = await cargarEtapa(etapaId);
  if (etapa.estado !== "sellada" || !etapa.hash) {
    throw new ErrorTrazabilidad("Primero sella la etapa.", 409);
  }
  if (etapa.sellado_en)
    throw new ErrorTrazabilidad("Esta etapa ya está sellada en blockchain.", 409);

  // Si los datos cambiaron desde que se congeló, no se sella la versión alterada.
  if (recalcularHash(etapa, etapa.lotes.codigo, etapa.evidencias) !== etapa.hash) {
    throw new ErrorTrazabilidad(
      "Los datos cambiaron desde que se congeló; no se pueden sellar.",
      409,
    );
  }

  // Ya se envió antes: primero se espera su confirmación.
  if (etapa.tx_hash) {
    const recibo = await esperarConfirmacion(etapa.tx_hash, ESPERA_CONFIRMACION_MS);
    if (recibo) {
      const selladoEn = recibo.fecha.toISOString();
      await crearClienteAdmin()
        .from("etapas")
        .update({ sellado_en: selladoEn, bloque: recibo.bloque })
        .eq("id", etapaId)
        .throwOnError();
      return { etapaId, hash: etapa.hash, txHash: etapa.tx_hash, selladoEn, errorSellado: null };
    }
  }
  return { etapaId, hash: etapa.hash, ...(await enviarSello(etapaId, etapa.hash)) };
}

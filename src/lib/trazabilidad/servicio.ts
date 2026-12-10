import "server-only";
import { MARCA_DEMO } from "@/lib/demo";
import { cache } from "react";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import type { Documento, Etapa, Lote, Parcela, Productor, TipoEtapa } from "@/types/dominio";
import { direccionWallet, leerSello, type SelloEnCadena } from "./blockchain";
import { recalcularHash } from "./cadena";
import { tipoDocumento } from "./catalogo";
import { hashDocumento } from "./hash";
import { resumirVerificaciones, type ResumenIntegridad } from "./resumen";
import {
  estadoDelLote,
  evaluarCadena,
  evaluarEtapa,
  type DocumentoEvaluado,
  type EstadoEtapa,
  type EstadoLoteVerificado,
} from "./verificacion";

/**
 * Lectura y verificación de la trazabilidad (la escritura está en registro.ts).
 * Usa la service role: la página pública se genera en el servidor.
 */

export { ErrorTrazabilidad } from "./errores";
export type { ResultadoSellado } from "./registro";

// ---------------------------------------------------------------------------
// Verificación (RF10, RF11)
// ---------------------------------------------------------------------------

export interface DocumentoVerificado {
  id: string;
  tipoDocumento: string | null;
  /** Nombre del catálogo o, en evidencias antiguas, el del archivo. */
  nombre: string;
  url: string;
  tipo: "foto" | "pdf";
  hash: string | null;
  alterado: boolean;
}

export interface EtapaVerificada extends Omit<Etapa, "estado"> {
  /** Estado del registro en la base de datos. */
  estadoRegistro: Etapa["estado"];
  evidencias: Documento[];
  documentos: DocumentoVerificado[];
  /** Hash recalculado con los datos (y archivos) actuales. */
  hashActual: string;
  /** Hash grabado en la blockchain (null si no hay sello legible). */
  hashEnCadena: string | null;
  hashGuardado: string | null;
  hashAnterior: string | null;
  payloadCanonico: string | null;
  registradoPor: string | null;
  /** Resultado de la verificación. */
  estado: EstadoEtapa;
  motivo: string;
}

export interface LoteVerificado {
  lote: Lote & { productores: Productor; parcelas: Parcela };
  etapas: EtapaVerificada[];
  /** "error_red": no se pudo consultar la blockchain; no se afirma ni niega nada. */
  estado: EstadoLoteVerificado | "error_red";
  /** Dirección de la wallet emisora, para enlazarla en el explorador. */
  wallet: string | null;
  verificadoEn: string;
}

type FilaLoteCompleto = LoteVerificado["lote"] & {
  etapas: (Etapa & { evidencias: Documento[] })[];
};

const SELECT_LOTE_COMPLETO = "*, productores(*), parcelas(*), etapas(*, evidencias(*))";

/**
 * Recalcula el hash de cada etapa con los datos y archivos actuales, revisa
 * la cadena y lo compara con la blockchain. Devuelve null si el lote no existe.
 * `cache` evita repetir la verificación si la página y sus metadatos la piden.
 */
export const verificarLote = cache(async (codigo: string): Promise<LoteVerificado | null> => {
  const db = crearClienteAdmin();
  const { data: fila } = await db
    .from("lotes")
    .select(SELECT_LOTE_COMPLETO)
    .eq("codigo", codigo)
    .order("orden", { referencedTable: "etapas" })
    .maybeSingle<FilaLoteCompleto>();
  if (!fila) return null;

  return verificarFila(db, fila, walletOError());
});

/** Dirección de nuestra wallet, o null si WALLET_PRIVATE_KEY no está bien configurada. */
function walletOError(): string | null {
  try {
    return direccionWallet();
  } catch (error) {
    console.error("[verificacion] wallet no configurada", error);
    return null;
  }
}

type Db = ReturnType<typeof crearClienteAdmin>;

/** El archivo no está en Storage (frente a un fallo de red, que no acusa nada). */
function esNoEncontrado(error: { status?: number; statusCode?: string; message: string }) {
  return error.status === 404 || error.statusCode === "404" || /not.?found/i.test(error.message);
}

/**
 * SHA-256 del archivo que hay hoy en Storage. `null` si ya no existe;
 * `undefined` si no se pudo descargar por un fallo de red.
 */
async function hashEnStorage(db: Db, ruta: string | null): Promise<string | null | undefined> {
  if (!ruta) return null;
  const { data, error } = await db.storage.from("evidencias").download(ruta);
  if (error) {
    if (esNoEncontrado(error as never)) return null;
    console.error("[verificacion] Storage", error);
    return undefined;
  }
  return hashDocumento(data);
}

async function verificarFila(
  db: Db,
  fila: FilaLoteCompleto,
  wallet: string | null,
): Promise<LoteVerificado> {
  const { etapas: filas, ...lote } = fila;
  const etapas = [...filas].sort((a, b) => a.orden - b.orden);
  let errorRed = wallet === null;

  const preparadas = await Promise.all(
    etapas.map(async (etapa) => {
      const esBorrador = etapa.estado === "borrador";

      // Documentos: solo los v2 sellados entran al hash y se rehashean.
      const documentos: DocumentoEvaluado[] = [];
      if (!esBorrador && etapa.version_hash === 2) {
        for (const doc of etapa.evidencias) {
          if (!doc.hash_sha256) continue;
          let actual = await hashEnStorage(db, doc.ruta);
          if (actual === undefined) {
            errorRed = true;
            actual = doc.hash_sha256; // sin respuesta no se acusa alteración
          }
          documentos.push({ id: doc.id, hashGuardado: doc.hash_sha256, hashActual: actual });
        }
      }

      const hashActual = recalcularHash(etapa, lote.codigo, etapa.evidencias);

      let sello: SelloEnCadena | null = null;
      let sinRespuesta = !wallet;
      if (!esBorrador && etapa.tx_hash && wallet) {
        try {
          sello = await leerSello(etapa.tx_hash);
        } catch (error) {
          console.error("[verificacion] RPC", error);
          sinRespuesta = true;
          errorRed = true;
        }
      }
      const blockchain =
        sinRespuesta && etapa.tx_hash
          ? null
          : evaluarEtapa({
              hashActual,
              txHash: etapa.tx_hash,
              marcadaComoSellada: Boolean(etapa.sellado_en),
              sello,
              walletEsperada: wallet ?? "",
            });

      return { etapa, documentos, hashActual, sello, blockchain, esBorrador };
    }),
  );

  const resultados = evaluarCadena(
    preparadas.map((p) => ({
      numero: p.etapa.orden,
      version: p.etapa.version_hash,
      hashGuardado: p.etapa.hash,
      hashRecalculado: p.hashActual,
      hashAnteriorGuardado: p.etapa.hash_anterior,
      documentos: p.documentos,
      blockchain: p.blockchain,
      esBorrador: p.esBorrador,
    })),
  );

  const verificadas = await Promise.all(
    preparadas.map(async (p, i): Promise<EtapaVerificada> => {
      const { estado, motivo, documentosAlterados } = resultados[i];
      const { etapa, sello } = p;

      // Confirmación tardía: el bloque llegó después de responder al operador.
      if (estado === "verificado" && !etapa.sellado_en && sello?.fecha) {
        etapa.sellado_en = sello.fecha.toISOString();
        etapa.bloque = sello.bloque;
        await db
          .from("etapas")
          .update({ sellado_en: etapa.sellado_en, bloque: sello.bloque })
          .eq("id", etapa.id);
      }

      const { estado: estadoRegistro, ...resto } = etapa;
      return {
        ...resto,
        estadoRegistro,
        documentos: etapa.evidencias.map((d) => ({
          id: d.id,
          tipoDocumento: d.tipo_documento,
          nombre:
            (d.tipo_documento && tipoDocumento(d.tipo_documento)?.nombre) ??
            d.nombre_original ??
            "Evidencia",
          url: d.url,
          tipo: d.tipo,
          hash: d.hash_sha256,
          alterado: documentosAlterados.includes(d.id),
        })),
        hashActual: p.hashActual,
        hashEnCadena: sello?.hash ?? null,
        hashGuardado: etapa.hash,
        hashAnterior: etapa.hash_anterior,
        payloadCanonico: etapa.payload_canonico,
        registradoPor: etapa.registrado_por,
        estado,
        motivo,
      };
    }),
  );

  const estados = verificadas.map((e) => e.estado);
  const hayAlteracion = estados.some((e) => e === "alterado" || e === "cadena_rota");
  return {
    lote,
    etapas: verificadas,
    // Una alteración detectada se informa aunque otra etapa haya fallado por red.
    estado: hayAlteracion ? "alterado" : errorRed ? "error_red" : estadoDelLote(estados),
    wallet,
    verificadoEn: new Date().toISOString(),
  };
}

/**
 * «Verificar documento»: busca en las etapas selladas del lote un archivo con
 * ese SHA-256 (calculado en el navegador; el archivo nunca se sube).
 */
export async function buscarDocumentoPorHash(
  codigo: string,
  hash: string,
): Promise<{ etapa: TipoEtapa; tipoDocumento: string; nombre: string } | null> {
  if (!/^[0-9a-f]{64}$/.test(hash)) return null;
  const { data, error } = await crearClienteAdmin()
    .from("evidencias")
    .select("tipo_documento, nombre_original, etapas!inner(tipo, estado, lotes!inner(codigo))")
    .eq("hash_sha256", hash)
    .eq("etapas.estado", "sellada")
    .eq("etapas.lotes.codigo", codigo)
    .limit(1)
    .returns<
      {
        tipo_documento: string | null;
        nombre_original: string | null;
        etapas: { tipo: TipoEtapa };
      }[]
    >();
  // Un error de la base de datos no es un "no coincide".
  if (error) throw error;
  const doc = data?.[0];
  if (!doc) return null;
  const id = doc.tipo_documento ?? "";
  return {
    etapa: doc.etapas.tipo,
    tipoDocumento: id,
    nombre: tipoDocumento(id)?.nombre ?? doc.nombre_original ?? "Documento",
  };
}

// ---------------------------------------------------------------------------
// Resumen de integridad para el dashboard
// ---------------------------------------------------------------------------

/** Máximo de lotes que el dashboard verifica en cada carga. */
const LIMITE_RESUMEN = 100;

/**
 * Verifica contra la blockchain los lotes más recientes (una sola consulta a la
 * base de datos y una lectura de la blockchain por etapa sellada).
 */
export async function resumenIntegridad(): Promise<ResumenIntegridad> {
  const db = crearClienteAdmin();
  const { data, count, error } = await db
    .from("lotes")
    .select(SELECT_LOTE_COMPLETO, { count: "exact" })
    .order("updated_at", { ascending: false })
    .order("orden", { referencedTable: "etapas" })
    .limit(LIMITE_RESUMEN)
    .returns<FilaLoteCompleto[]>();
  if (error) throw error;

  const wallet = walletOError();
  const lotes = await Promise.all((data ?? []).map((fila) => verificarFila(db, fila, wallet)));

  return resumirVerificaciones(lotes, count ?? lotes.length);
}

/** RF14: guarda un escaneo del QR para las estadísticas. Nunca rompe la página. */
export async function registrarEscaneo(
  loteId: string,
  pais: string | null,
  estado: LoteVerificado["estado"],
) {
  if (estado !== "verificado" && estado !== "alterado") return;
  const { error } = await crearClienteAdmin()
    .from("escaneos")
    .insert({ lote_id: loteId, pais, resultado: estado });
  if (error) console.error("[escaneos]", error);
}

/**
 * Lotes creados por `npm run lotes:ejemplo`, verificados contra la blockchain.
 * Los usa la portada para mostrar el sistema funcionando con datos reales.
 */
export async function lotesDeDemostracion(): Promise<LoteVerificado[]> {
  const db = crearClienteAdmin();
  const { data, error } = await db
    .from("lotes")
    .select("*, productores!inner(*), parcelas(*), etapas(*, evidencias(*))")
    .ilike("productores.historia", `%${MARCA_DEMO}%`)
    .order("codigo")
    .order("orden", { referencedTable: "etapas" })
    .limit(4)
    .returns<FilaLoteCompleto[]>();
  if (error) throw error;

  const wallet = walletOError();
  return Promise.all((data ?? []).map((fila) => verificarFila(db, fila, wallet)));
}

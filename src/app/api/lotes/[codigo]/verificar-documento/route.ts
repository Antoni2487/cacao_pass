import { NextResponse } from "next/server";
import { leerFormulario } from "@/lib/formulario";
import { manejarError, respuestaError } from "@/lib/api";
import { PATRON_CODIGO_LOTE } from "@/lib/qr";
import { hashDocumento } from "@/lib/trazabilidad/hash";
import { buscarDocumentoPorHash } from "@/lib/trazabilidad/servicio";
import { MAX_BYTES_EVIDENCIAS } from "@/lib/validaciones/etapa";

/**
 * POST /api/lotes/[codigo]/verificar-documento (form-data: archivo) — público.
 * Calcula el SHA-256 del archivo en memoria (no se guarda) y dice si coincide
 * con algún documento sellado del lote.
 */
export async function POST(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  if (!PATRON_CODIGO_LOTE.test(codigo)) return respuestaError("Código de lote no válido.", 400);

  const largo = Number(request.headers.get("content-length") ?? 0);
  if (largo > MAX_BYTES_EVIDENCIAS + 64 * 1024) {
    return respuestaError("El archivo pesa más de 4 MB.", 413);
  }

  try {
    const archivo = (await leerFormulario(request)).get("archivo");
    if (!(archivo instanceof File) || archivo.size === 0) {
      return respuestaError("Elige un archivo.", 422);
    }
    if (archivo.size > MAX_BYTES_EVIDENCIAS)
      return respuestaError("El archivo pesa más de 4 MB.", 413);

    const hash = await hashDocumento(archivo);
    const documento = await buscarDocumentoPorHash(codigo, hash);
    return NextResponse.json(
      documento ? { coincide: true, hash, documento } : { coincide: false, hash },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return manejarError(error);
  }
}

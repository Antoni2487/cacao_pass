import { NextResponse } from "next/server";
import { z } from "zod";
import { leerFormulario } from "@/lib/formulario";
import { manejarError, respuestaError, usuarioDeLaPeticion } from "@/lib/api";
import { subirDocumento } from "@/lib/trazabilidad/registro";
import { MAX_BYTES_EVIDENCIAS } from "@/lib/validaciones/etapa";

/**
 * POST /api/etapas/[id]/documentos (form-data: tipo_documento, archivo)
 * Adjunta un documento a una etapa en borrador y guarda su SHA-256.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await usuarioDeLaPeticion())) return respuestaError("Inicia sesión.", 401);

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return respuestaError("Etapa no válida.", 400);

  try {
    const formData = await leerFormulario(request);
    const tipoDocumento = formData.get("tipo_documento");
    const archivo = formData.get("archivo");
    if (typeof tipoDocumento !== "string" || !(archivo instanceof File) || archivo.size === 0) {
      return respuestaError("Elige el tipo de documento y el archivo.", 422);
    }
    if (archivo.size > MAX_BYTES_EVIDENCIAS) {
      return respuestaError(`"${archivo.name}" pesa más de 4 MB.`, 413);
    }
    return NextResponse.json(await subirDocumento(id, tipoDocumento, archivo), { status: 201 });
  } catch (error) {
    return manejarError(error);
  }
}

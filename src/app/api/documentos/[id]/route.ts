import { z } from "zod";
import { manejarError, respuestaError, usuarioDeLaPeticion } from "@/lib/api";
import { eliminarDocumento } from "@/lib/trazabilidad/registro";

/** DELETE /api/documentos/[id] — quita un documento de una etapa en borrador. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await usuarioDeLaPeticion())) return respuestaError("Inicia sesión.", 401);

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return respuestaError("Documento no válido.", 400);

  try {
    await eliminarDocumento(id);
    return new Response(null, { status: 204 });
  } catch (error) {
    return manejarError(error);
  }
}

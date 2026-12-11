import { NextResponse } from "next/server";
import { z } from "zod";
import { manejarError, respuestaError, usuarioConNombre } from "@/lib/api";
import { sellarEtapa } from "@/lib/trazabilidad/registro";

// El sellado espera unos segundos la confirmación del bloque.
export const maxDuration = 30;

/**
 * POST /api/etapas/[id]/sellar — congela el borrador con su hash encadenado y
 * lo envía a Polygon. Si ya estaba congelado sin transacción, reintenta el envío.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const usuario = await usuarioConNombre();
  if (!usuario) return respuestaError("Inicia sesión.", 401);

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return respuestaError("Etapa no válida.", 400);

  try {
    return NextResponse.json(await sellarEtapa(id, usuario.nombre));
  } catch (error) {
    return manejarError(error);
  }
}

import { NextResponse } from "next/server";
import { leerFormulario } from "@/lib/formulario";
import { manejarError, respuestaError, usuarioConNombre } from "@/lib/api";
import { PATRON_CODIGO_LOTE } from "@/lib/qr";
import { guardarBorrador } from "@/lib/trazabilidad/registro";

type Params = { params: Promise<{ codigo: string; numero: string }> };

/**
 * POST /api/lotes/[codigo]/etapas/[numero] (form-data)
 * Crea o actualiza el borrador de la etapa `numero` (1-5). No sella nada.
 * Campos: ubicacion, fecha y los propios de la etapa (ver catalogo.ts).
 */
export async function POST(request: Request, { params }: Params) {
  const usuario = await usuarioConNombre();
  if (!usuario) return respuestaError("Inicia sesión para registrar etapas.", 401);

  const { codigo, numero } = await params;
  if (!PATRON_CODIGO_LOTE.test(codigo)) return respuestaError("Código de lote no válido.", 400);
  if (!/^[1-5]$/.test(numero)) return respuestaError("Esa etapa no existe.", 404);

  try {
    const formData = await leerFormulario(request);
    const campos = Object.fromEntries(
      [...formData.entries()].filter(([, valor]) => typeof valor === "string"),
    );
    return NextResponse.json(await guardarBorrador(codigo, Number(numero), campos, usuario));
  } catch (error) {
    return manejarError(error);
  }
}

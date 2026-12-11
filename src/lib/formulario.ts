import { ErrorTrazabilidad } from "./trazabilidad/errores";

/**
 * Lee el cuerpo como form-data. Si no lo es (sin cuerpo, JSON, multipart roto),
 * `request.formData()` lanza un TypeError: lo convertimos en un 400 claro en vez
 * de dejar que acabe como "Error interno" (500).
 */
export async function leerFormulario(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new ErrorTrazabilidad("Envía los datos como formulario.", 400);
  }
}

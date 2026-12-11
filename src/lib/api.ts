import "server-only";
import { NextResponse } from "next/server";
import { ErrorTrazabilidad } from "@/lib/trazabilidad/errores";
import { crearClienteServidor } from "@/lib/supabase/server";

/** Respuesta de error uniforme para las API routes: { error: "mensaje" }. */
export function respuestaError(mensaje: string, status: number, extra?: object) {
  return NextResponse.json({ error: mensaje, ...extra }, { status });
}

/** Devuelve el id del usuario con sesión, o null. */
export async function usuarioDeLaPeticion(): Promise<string | null> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

/**
 * Usuario con sesión y el nombre con que firma sus sellos (el de su perfil,
 * no el correo: el payload sellado es público). Null sin sesión.
 */
export async function usuarioConNombre(): Promise<{
  id: string;
  email: string;
  nombre: string;
} | null> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: perfil } = await supabase
    .from("usuarios")
    .select("nombre")
    .eq("id", data.user.id)
    .maybeSingle<{ nombre: string }>();
  const email = data.user.email ?? "";
  return { id: data.user.id, email, nombre: perfil?.nombre || email.split("@")[0] || "Operador" };
}

/** Convierte cualquier excepción en una respuesta JSON sin filtrar detalles internos. */
export function manejarError(error: unknown) {
  if (error instanceof ErrorTrazabilidad) {
    return respuestaError(error.message, error.status, error.errores && { errores: error.errores });
  }
  console.error("[api]", error);
  return respuestaError("Error interno. Inténtalo de nuevo.", 500);
}

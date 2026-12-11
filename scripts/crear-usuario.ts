/**
 * Crea un usuario del panel (Supabase Auth) con su perfil.
 *
 *   npm run usuario:crear -- <correo> <contraseña> "<nombre>" [--admin]
 *
 * El nombre es el que firma los sellos ("registró …" en la página pública).
 * Sin --admin el usuario es operador: registra y sella etapas, pero no crea
 * productores ni lotes. El correo queda confirmado: puede entrar al momento.
 */
import { crearClienteAdmin } from "@/lib/supabase/admin";

const [correo, contrasena, nombre] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const rol = process.argv.includes("--admin") ? "admin" : "operador";

async function main() {
  if (!correo || !contrasena || !nombre) {
    throw new Error('Uso: npm run usuario:crear -- <correo> <contraseña> "<nombre>" [--admin]');
  }
  if (contrasena.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres.");

  const { data, error } = await crearClienteAdmin().auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
    // El trigger al_crear_usuario copia nombre y rol a la tabla usuarios.
    user_metadata: { nombre, rol },
  });
  if (error) throw new Error(error.message);
  console.log(`✓ Usuario creado: ${data.user.email} (${rol}, firma como "${nombre}")`);
}

main().catch((error) => {
  console.error(`✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});

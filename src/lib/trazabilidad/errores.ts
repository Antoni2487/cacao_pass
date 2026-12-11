/** Error con mensaje apto para mostrar al usuario y su código HTTP. */
export class ErrorTrazabilidad extends Error {
  constructor(
    mensaje: string,
    readonly status = 400,
    /** Errores por campo del formulario (422). */
    readonly errores?: Record<string, string[]>,
  ) {
    super(mensaje);
  }
}

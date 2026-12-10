import { z } from "zod";
import { CAMPOS_ETAPA, type CampoEtapa } from "@/lib/trazabilidad/catalogo";
import type { TipoEtapa } from "@/types/dominio";
import { textoRequerido } from "./comunes";

/** Lima no tiene horario de verano: siempre UTC-5. */
const ZONA_LIMA = "-05:00";

/** Documentos por etapa. */
export const MAX_EVIDENCIAS = 10;
/** Por archivo: Vercel limita el cuerpo de la petición a 4.5 MB; dejamos margen. */
export const MAX_BYTES_EVIDENCIAS = 4 * 1024 * 1024;
export const TIPOS_ARCHIVO_EVIDENCIA = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

/** <input type="datetime-local"> envía "2026-11-10T09:15", en hora de Lima. */
const fechaEvento = z
  .string({ error: "Ingresa fecha y hora." })
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Ingresa fecha y hora.")
  .transform((v) => new Date(`${v}:00${ZONA_LIMA}`))
  .refine((d) => !Number.isNaN(d.getTime()), "Fecha no válida.")
  .refine((d) => d.getTime() <= Date.now() + 10 * 60_000, "La fecha no puede ser futura.")
  .transform((d) => d.toISOString());

const vacio = (v: unknown) => v === "" || v === null || v === undefined;

/** Validación de un campo de CAMPOS_ETAPA. Un valor vacío llega como undefined. */
function esquemaCampo(campo: CampoEtapa) {
  const obligatorio = `${campo.etiqueta} es obligatorio.`;
  const error = (mensaje: string) => ({
    error: (iss: { input?: unknown }) => (iss.input === undefined ? obligatorio : mensaje),
  });

  let base: z.ZodType;
  switch (campo.tipo) {
    case "texto":
      base = z
        .string(error("Texto no válido."))
        .trim()
        .min(1, obligatorio)
        .max(200, "Máximo 200 caracteres.");
      break;
    case "fecha":
      base = z
        .string(error("Usa el formato AAAA-MM-DD."))
        .refine(
          (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)),
          "Usa el formato AAAA-MM-DD.",
        );
      break;
    case "seleccion":
      base = z.enum(
        (campo.opciones ?? []).map((o) => o.valor) as [string, ...string[]],
        error("Elige una opción de la lista."),
      );
      break;
    case "numero":
    case "entero": {
      let numero = z.number(error("Debe ser un número."));
      if (campo.tipo === "entero") numero = numero.int("Debe ser un número entero.");
      if (campo.min !== undefined) numero = numero.min(campo.min, `Mínimo ${campo.min}.`);
      if (campo.max !== undefined) numero = numero.max(campo.max, `Máximo ${campo.max}.`);
      return z.preprocess(
        (v) => (vacio(v) ? undefined : Number(v)),
        campo.requerido ? numero : numero.optional(),
      );
    }
  }
  return z.preprocess((v) => (vacio(v) ? undefined : v), campo.requerido ? base : base.optional());
}

/**
 * Valida el formulario de una etapa en borrador y separa lo común (ubicación y
 * fecha) de los datos propios de la etapa. Los campos opcionales vacíos no
 * aparecen en `datos`, para que no entren al hash.
 */
export function esquemaBorrador(tipo: TipoEtapa) {
  const campos = Object.fromEntries(CAMPOS_ETAPA[tipo].map((c) => [c.nombre, esquemaCampo(c)]));
  return z
    .object({ ubicacion: textoRequerido("La ubicación"), fecha: fechaEvento, ...campos })
    .transform(({ ubicacion, fecha, ...resto }) => ({
      ubicacion,
      fecha,
      datos: Object.fromEntries(
        Object.entries(resto).filter(([, valor]) => valor !== undefined),
      ) as Record<string, string | number>,
    }));
}

export type DatosBorrador = z.infer<ReturnType<typeof esquemaBorrador>>;

/** Valida los archivos adjuntos. Devuelve un mensaje de error o null. */
export function validarEvidencias(archivos: File[]): string | null {
  if (archivos.length > MAX_EVIDENCIAS) return `Máximo ${MAX_EVIDENCIAS} archivos.`;
  const total = archivos.reduce((suma, a) => suma + a.size, 0);
  if (total > MAX_BYTES_EVIDENCIAS) return "Los archivos superan 4 MB en total.";
  if (archivos.some((a) => !TIPOS_ARCHIVO_EVIDENCIA.includes(a.type))) {
    return "Solo se aceptan fotos (JPG, PNG, WEBP) o PDF.";
  }
  return null;
}

/** Primeros bytes ("firma") de cada formato aceptado. */
const FIRMAS: Record<string, number[][]> = {
  "image/jpeg": [[0xff, 0xd8, 0xff]],
  "image/png": [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  "image/webp": [[0x52, 0x49, 0x46, 0x46]], // "RIFF" (+ "WEBP" en el byte 8)
  "application/pdf": [[0x25, 0x50, 0x44, 0x46]], // "%PDF"
};

/**
 * Comprueba que el contenido de cada archivo sea realmente del tipo declarado.
 * El tipo MIME lo envía el navegador y se puede falsificar (p. ej. un HTML
 * disfrazado de imagen), así que se leen los primeros bytes. Solo en el servidor.
 */
export async function validarContenidoEvidencias(archivos: File[]): Promise<string | null> {
  for (const archivo of archivos) {
    const cabecera = new Uint8Array(await archivo.slice(0, 12).arrayBuffer());
    const firmas = FIRMAS[archivo.type] ?? [];
    const coincide = firmas.some((firma) => firma.every((byte, i) => cabecera[i] === byte));
    const esWebp =
      archivo.type !== "image/webp" || String.fromCharCode(...cabecera.slice(8, 12)) === "WEBP";
    if (!coincide || !esWebp) {
      return `"${archivo.name}" no es una imagen o PDF válido.`;
    }
  }
  return null;
}

import { formatearFecha, formatearNumero } from "@/lib/utils";
import type { TipoEtapa } from "@/types/dominio";
import { CAMPOS_ETAPA } from "./catalogo";

/** Valor de un campo de la etapa listo para mostrar ("820 kg", "Cajón", "2 nov 2026"). */
export function valorDeCampo(tipo: TipoEtapa, datos: Record<string, unknown>, nombre: string) {
  const campo = CAMPOS_ETAPA[tipo].find((c) => c.nombre === nombre);
  const v = datos[nombre];
  if (v === undefined || v === null || v === "") return "—";
  if (campo?.tipo === "seleccion") {
    return campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? String(v);
  }
  if (campo?.tipo === "fecha") return formatearFecha(String(v));
  if (typeof v === "number")
    return `${formatearNumero(v)}${campo?.unidad ? ` ${campo.unidad}` : ""}`;
  return String(v);
}

/** Los primeros `n` campos con valor: los "datos clave" de la etapa. */
export function datosClave(tipo: TipoEtapa, datos: Record<string, unknown>, n = 3) {
  return CAMPOS_ETAPA[tipo]
    .filter((c) => datos[c.nombre] !== undefined && datos[c.nombre] !== "")
    .slice(0, n)
    .map((c) => ({ etiqueta: c.etiqueta, valor: valorDeCampo(tipo, datos, c.nombre) }));
}

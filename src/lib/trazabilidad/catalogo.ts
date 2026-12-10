import type { TipoEtapa } from "@/types/dominio";

/**
 * Qué se registra en cada etapa y qué documentos la respaldan.
 * Fuente: especificación del profesor (docs/superpowers/specs/2026-12-09-cadena-de-sellos.pdf),
 * con valores de referencia del INIA y las NTP-ISO 1114 y 2451.
 *
 * Cambiar un `nombre` de campo cambia el hash de las etapas nuevas, no el de
 * las ya selladas (su payload ya quedó grabado).
 */

export interface CampoEtapa {
  nombre: string;
  etiqueta: string;
  tipo: "texto" | "numero" | "entero" | "fecha" | "seleccion";
  requerido: boolean;
  unidad?: string;
  opciones?: { valor: string; etiqueta: string }[];
  min?: number;
  max?: number;
  ayuda?: string;
  /** Valor con el que arranca el formulario. */
  porDefecto?: string;
}

const porcentaje = { tipo: "numero", unidad: "%", min: 0, max: 100 } as const;

export const CAMPOS_ETAPA: Record<TipoEtapa, CampoEtapa[]> = {
  cosecha: [
    { nombre: "fecha_cosecha", etiqueta: "Fecha de cosecha", tipo: "fecha", requerido: true },
    {
      nombre: "fecha_quiebra",
      etiqueta: "Fecha de quiebra",
      tipo: "fecha",
      requerido: true,
      ayuda: "Dentro de las 48 h de la cosecha.",
    },
    {
      nombre: "kg_baba",
      etiqueta: "Cacao en baba",
      tipo: "numero",
      unidad: "kg",
      min: 0.01,
      requerido: true,
    },
  ],
  fermentacion: [
    { nombre: "fecha_inicio", etiqueta: "Inicio", tipo: "fecha", requerido: true },
    { nombre: "fecha_fin", etiqueta: "Fin", tipo: "fecha", requerido: true },
    {
      nombre: "metodo",
      etiqueta: "Método",
      tipo: "seleccion",
      requerido: true,
      opciones: [
        { valor: "cajon", etiqueta: "Cajón" },
        { valor: "saco", etiqueta: "Saco" },
        { valor: "otro", etiqueta: "Otro" },
      ],
    },
    {
      nombre: "kg_masa",
      etiqueta: "Masa fermentada",
      tipo: "numero",
      unidad: "kg",
      min: 0.01,
      requerido: true,
    },
    { nombre: "remociones", etiqueta: "Remociones", tipo: "entero", min: 0, requerido: true },
    {
      nombre: "temp_max_c",
      etiqueta: "Temperatura máxima",
      tipo: "numero",
      unidad: "°C",
      min: 0,
      max: 80,
      requerido: false,
    },
  ],
  secado: [
    { nombre: "fecha_inicio", etiqueta: "Inicio", tipo: "fecha", requerido: true },
    { nombre: "fecha_fin", etiqueta: "Fin", tipo: "fecha", requerido: true },
    {
      nombre: "metodo",
      etiqueta: "Método",
      tipo: "seleccion",
      requerido: true,
      opciones: [
        { valor: "solar", etiqueta: "Solar" },
        { valor: "tendal", etiqueta: "Tendal" },
        { valor: "artificial", etiqueta: "Artificial" },
      ],
    },
    {
      nombre: "humedad_final_pct",
      etiqueta: "Humedad final",
      ...porcentaje,
      requerido: true,
      ayuda: "Entre 7 % y 8 %.",
    },
    {
      nombre: "kg_secos",
      etiqueta: "Cacao seco",
      tipo: "numero",
      unidad: "kg",
      min: 0.01,
      requerido: true,
    },
  ],
  calidad: [
    { nombre: "pct_fermentados", etiqueta: "Granos fermentados", ...porcentaje, requerido: true },
    { nombre: "pct_violetas", etiqueta: "Granos violetas", ...porcentaje, requerido: true },
    { nombre: "pct_pizarrosos", etiqueta: "Granos pizarrosos", ...porcentaje, requerido: true },
    { nombre: "pct_mohosos", etiqueta: "Granos mohosos", ...porcentaje, requerido: true },
    { nombre: "humedad_pct", etiqueta: "Humedad", ...porcentaje, requerido: true },
    {
      nombre: "peso_100_granos_g",
      etiqueta: "Peso de 100 granos",
      tipo: "numero",
      unidad: "g",
      min: 0,
      requerido: false,
    },
    {
      nombre: "cadmio_mg_kg",
      etiqueta: "Cadmio",
      tipo: "numero",
      unidad: "mg/kg",
      min: 0,
      requerido: true,
    },
    { nombre: "almacen", etiqueta: "Almacén", tipo: "texto", requerido: true },
    {
      nombre: "envase",
      etiqueta: "Envase",
      tipo: "seleccion",
      requerido: false,
      opciones: [
        { valor: "yute", etiqueta: "Sacos de yute sobre parihuelas" },
        { valor: "otro", etiqueta: "Otro" },
      ],
    },
  ],
  exportacion: [
    { nombre: "centro_acopio", etiqueta: "Centro de acopio", tipo: "texto", requerido: true },
    { nombre: "transportista", etiqueta: "Transportista", tipo: "texto", requerido: true },
    { nombre: "guia_remision", etiqueta: "Guía de remisión", tipo: "texto", requerido: true },
    { nombre: "exportador", etiqueta: "Exportador", tipo: "texto", requerido: true },
    { nombre: "destino", etiqueta: "Destino", tipo: "texto", requerido: true },
    {
      nombre: "partida_arancelaria",
      etiqueta: "Partida arancelaria",
      tipo: "texto",
      requerido: true,
      porDefecto: "1801.00.00",
    },
    { nombre: "contenedor", etiqueta: "Número de contenedor", tipo: "texto", requerido: true },
  ],
};

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------

export interface TipoDocumento {
  id: string;
  etapa: TipoEtapa;
  nombre: string;
  emisor: string;
  obligatorio: boolean;
}

export const TIPOS_DOCUMENTO: TipoDocumento[] = [
  {
    id: "registro_parcela",
    etapa: "cosecha",
    nombre: "Registro del productor y de la parcela georreferenciada",
    emisor: "Productor / cooperativa",
    obligatorio: true,
  },
  {
    id: "fitosanitario_produccion",
    etapa: "cosecha",
    nombre: "Certificado fitosanitario de lugar de producción",
    emisor: "Senasa",
    obligatorio: false,
  },
  {
    id: "foto_cosecha",
    etapa: "cosecha",
    nombre: "Foto de la cosecha / registro de campo",
    emisor: "Productor",
    obligatorio: false,
  },
  {
    id: "ficha_fermentacion",
    etapa: "fermentacion",
    nombre: "Ficha de fermentación",
    emisor: "Productor / centro de beneficio",
    obligatorio: true,
  },
  {
    id: "ficha_secado",
    etapa: "secado",
    nombre: "Ficha de secado",
    emisor: "Productor / centro de beneficio",
    obligatorio: true,
  },
  {
    id: "prueba_corte",
    etapa: "calidad",
    nombre: "Ficha de prueba de corte",
    emisor: "Laboratorio de calidad",
    obligatorio: true,
  },
  {
    id: "analisis_cadmio",
    etapa: "calidad",
    nombre: "Análisis de cadmio",
    emisor: "Laboratorio acreditado",
    obligatorio: true,
  },
  {
    id: "certificado_calidad",
    etapa: "calidad",
    nombre: "Ficha técnica / certificado de calidad",
    emisor: "Laboratorio o exportador",
    obligatorio: false,
  },
  {
    id: "certificacion_sostenible",
    etapa: "calidad",
    nombre: "Certificación orgánica, Fairtrade o Rainforest Alliance",
    emisor: "Certificadora",
    obligatorio: false,
  },
  {
    id: "guia_remision",
    etapa: "exportacion",
    nombre: "Guía de remisión y registro del transportista",
    emisor: "Transportista / Sunat",
    obligatorio: true,
  },
  {
    id: "fitosanitario_exportacion",
    etapa: "exportacion",
    nombre: "Certificado fitosanitario de exportación",
    emisor: "Senasa, vía VUCE",
    obligatorio: true,
  },
  {
    id: "certificado_origen",
    etapa: "exportacion",
    nombre: "Certificado de origen",
    emisor: "Mincetur, vía VUCE",
    obligatorio: false,
  },
  {
    id: "dam",
    etapa: "exportacion",
    nombre: "Declaración Aduanera de Mercancías (DAM)",
    emisor: "Sunat",
    obligatorio: false,
  },
  {
    id: "factura_packing_bl",
    etapa: "exportacion",
    nombre: "Factura comercial, packing list y bill of lading",
    emisor: "Exportador / naviera",
    obligatorio: true,
  },
  {
    id: "diligencia_eudr",
    etapa: "exportacion",
    nombre: "Declaración de diligencia debida EUDR",
    emisor: "Exportador / importador UE",
    obligatorio: false,
  },
];

export function documentosDeEtapa(tipo: TipoEtapa): TipoDocumento[] {
  return TIPOS_DOCUMENTO.filter((d) => d.etapa === tipo);
}

export function tipoDocumento(id: string): TipoDocumento | undefined {
  return TIPOS_DOCUMENTO.find((d) => d.id === id);
}

/** Documentos obligatorios de la etapa que todavía no se adjuntaron. */
export function faltantesObligatorios(tipo: TipoEtapa, idsAdjuntos: string[]): TipoDocumento[] {
  const adjuntos = new Set(idsAdjuntos);
  return documentosDeEtapa(tipo).filter((d) => d.obligatorio && !adjuntos.has(d.id));
}

// ---------------------------------------------------------------------------
// Avisos: valores de referencia que no bloquean el registro
// ---------------------------------------------------------------------------

const DIA_MS = 86_400_000;

function diasEntre(desde: unknown, hasta: unknown): number | null {
  if (typeof desde !== "string" || typeof hasta !== "string") return null;
  const a = Date.parse(`${desde}T00:00:00Z`);
  const b = Date.parse(`${hasta}T00:00:00Z`);
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / DIA_MS);
}

const numero = (v: unknown) => (typeof v === "number" ? v : null);

export function avisosDeEtapa(tipo: TipoEtapa, datos: Record<string, unknown>): string[] {
  const avisos: string[] = [];
  const aviso = (condicion: boolean | null, texto: string) => condicion && avisos.push(texto);

  switch (tipo) {
    case "cosecha": {
      const dias = diasEntre(datos.fecha_cosecha, datos.fecha_quiebra);
      aviso(
        dias !== null && dias > 2,
        "La quiebra debería hacerse dentro de las 48 h de la cosecha.",
      );
      break;
    }
    case "fermentacion": {
      const dias = diasEntre(datos.fecha_inicio, datos.fecha_fin);
      const kg = numero(datos.kg_masa);
      const remociones = numero(datos.remociones);
      aviso(dias !== null && (dias < 5 || dias > 6), "La fermentación suele durar 5 a 6 días.");
      aviso(kg !== null && kg < 100, "Se recomienda fermentar al menos 100 kg.");
      aviso(
        remociones !== null && (remociones < 4 || remociones > 5),
        "Lo usual son 4 o 5 remociones.",
      );
      break;
    }
    case "secado": {
      const humedad = numero(datos.humedad_final_pct);
      aviso(humedad !== null && humedad > 8, "La humedad final debería quedar entre 7 % y 8 %.");
      break;
    }
    case "calidad": {
      const humedad = numero(datos.humedad_pct);
      const mohosos = numero(datos.pct_mohosos);
      aviso(humedad !== null && humedad > 7, "La humedad máxima para almacenar es 7 %.");
      aviso(mohosos !== null && mohosos > 3, "Más de 3 % de granos mohosos daña el sabor.");
      break;
    }
    case "exportacion":
      break;
  }
  return avisos;
}

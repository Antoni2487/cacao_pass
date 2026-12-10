import { describe, expect, it } from "vitest";
import { TIPOS_ETAPA, type TipoEtapa } from "@/types/dominio";
import {
  CAMPOS_ETAPA,
  TIPOS_DOCUMENTO,
  avisosDeEtapa,
  documentosDeEtapa,
  faltantesObligatorios,
} from "./catalogo";

const obligatorios = (t: TipoEtapa) =>
  documentosDeEtapa(t)
    .filter((d) => d.obligatorio)
    .map((d) => d.id);

describe("catálogo de documentos", () => {
  it("cada etapa tiene sus obligatorios del PDF", () => {
    expect(obligatorios("cosecha")).toEqual(["registro_parcela"]);
    expect(obligatorios("fermentacion")).toEqual(["ficha_fermentacion"]);
    expect(obligatorios("secado")).toEqual(["ficha_secado"]);
    expect(obligatorios("calidad")).toEqual(["prueba_corte", "analisis_cadmio"]);
    expect(obligatorios("exportacion")).toEqual([
      "guia_remision",
      "fitosanitario_exportacion",
      "factura_packing_bl",
    ]);
  });

  it("tiene los 15 tipos del PDF", () => {
    expect(TIPOS_DOCUMENTO).toHaveLength(15);
  });

  it("faltantesObligatorios ignora los opcionales", () => {
    const faltan = faltantesObligatorios("calidad", ["prueba_corte", "certificado_calidad"]);
    expect(faltan.map((d) => d.id)).toEqual(["analisis_cadmio"]);
  });

  it("los ids de documento son únicos", () => {
    expect(new Set(TIPOS_DOCUMENTO.map((d) => d.id)).size).toBe(TIPOS_DOCUMENTO.length);
  });
});

describe("campos por etapa", () => {
  it("las 5 etapas tienen campos", () => {
    for (const tipo of TIPOS_ETAPA) expect(CAMPOS_ETAPA[tipo].length).toBeGreaterThan(0);
  });

  it("los nombres de campo son únicos dentro de cada etapa", () => {
    for (const tipo of TIPOS_ETAPA) {
      const nombres = CAMPOS_ETAPA[tipo].map((c) => c.nombre);
      expect(new Set(nombres).size).toBe(nombres.length);
    }
  });
});

describe("avisos de referencia (INIA / NTP)", () => {
  it("avisa humedad de secado sobre 8 %", () => {
    expect(avisosDeEtapa("secado", { humedad_final_pct: 9 })).toContain(
      "La humedad final debería quedar entre 7 % y 8 %.",
    );
    expect(avisosDeEtapa("secado", { humedad_final_pct: 7.5 })).toEqual([]);
  });

  it("avisa quiebra fuera de 48 h", () => {
    expect(
      avisosDeEtapa("cosecha", { fecha_cosecha: "2026-12-01", fecha_quiebra: "2026-12-05" }),
    ).toEqual(["La quiebra debería hacerse dentro de las 48 h de la cosecha."]);
    expect(
      avisosDeEtapa("cosecha", { fecha_cosecha: "2026-12-01", fecha_quiebra: "2026-12-02" }),
    ).toEqual([]);
  });

  it("avisa fermentación corta, poca masa y remociones fuera de rango", () => {
    expect(
      avisosDeEtapa("fermentacion", {
        fecha_inicio: "2026-12-01",
        fecha_fin: "2026-12-03",
        kg_masa: 80,
        remociones: 2,
      }),
    ).toEqual([
      "La fermentación suele durar 5 a 6 días.",
      "Se recomienda fermentar al menos 100 kg.",
      "Lo usual son 4 o 5 remociones.",
    ]);
  });

  it("avisa humedad de almacén y mohosos", () => {
    expect(avisosDeEtapa("calidad", { humedad_pct: 7.5, pct_mohosos: 4 })).toEqual([
      "La humedad máxima para almacenar es 7 %.",
      "Más de 3 % de granos mohosos daña el sabor.",
    ]);
  });

  it("no avisa si faltan los datos", () => {
    expect(avisosDeEtapa("fermentacion", {})).toEqual([]);
  });
});

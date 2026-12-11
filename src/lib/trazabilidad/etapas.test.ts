import { describe, expect, it } from "vitest";
import { estadoLoteTrasEtapa, ordenDeEtapa, siguienteEtapa } from "./etapas";

describe("orden de etapas", () => {
  it("asigna el orden que exige la base de datos", () => {
    expect(ordenDeEtapa("cosecha")).toBe(1);
    expect(ordenDeEtapa("secado")).toBe(3);
    expect(ordenDeEtapa("exportacion")).toBe(5);
  });

  it("calcula la siguiente etapa", () => {
    expect(siguienteEtapa(0)).toBe("cosecha");
    expect(siguienteEtapa(3)).toBe("calidad");
    expect(siguienteEtapa(5)).toBeNull();
  });

  it("actualiza el estado del lote", () => {
    expect(estadoLoteTrasEtapa(2)).toBe("registrado");
    expect(estadoLoteTrasEtapa(3)).toBe("en_transito");
    expect(estadoLoteTrasEtapa(5)).toBe("exportado");
  });
});

import { describe, expect, it } from "vitest";
import { datosClave } from "./presentacion";

describe("datosClave", () => {
  it("en calidad muestra primero la humedad y el cadmio", () => {
    const datos = { pct_fermentados: 82, pct_violetas: 12, humedad_pct: 7, cadmio_mg_kg: 0.42 };
    expect(datosClave("calidad", datos).map((d) => d.etiqueta)).toEqual([
      "Humedad",
      "Cadmio",
      "Granos fermentados",
    ]);
  });

  it("omite los campos sin valor", () => {
    expect(datosClave("calidad", { pct_violetas: 12 }).map((d) => d.etiqueta)).toEqual([
      "Granos violetas",
    ]);
  });
});

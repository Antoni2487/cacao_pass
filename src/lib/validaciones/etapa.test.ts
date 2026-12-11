import { describe, expect, it } from "vitest";
import { esquemaBorrador, validarContenidoEvidencias, validarEvidencias } from "./etapa";

const archivo = (bytes: number[], tipo: string, nombre = "f") =>
  new File([new Uint8Array(bytes)], nombre, { type: tipo });

describe("validarContenidoEvidencias", () => {
  it("acepta JPG, PNG, WEBP y PDF reales", async () => {
    const validos = [
      archivo([0xff, 0xd8, 0xff, 0xe0], "image/jpeg"),
      archivo([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "image/png"),
      archivo([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], "image/webp"),
      archivo([0x25, 0x50, 0x44, 0x46, 0x2d], "application/pdf"),
    ];
    expect(await validarContenidoEvidencias(validos)).toBeNull();
  });

  it("rechaza un HTML disfrazado de imagen", async () => {
    const html = [...new TextEncoder().encode("<script>alert(1)</script>")];
    const error = await validarContenidoEvidencias([archivo(html, "image/png", "foto.png")]);
    expect(error).toContain("foto.png");
  });

  it("rechaza un RIFF que no es WEBP", async () => {
    const wav = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45];
    expect(await validarContenidoEvidencias([archivo(wav, "image/webp")])).not.toBeNull();
  });
});

describe("esquemaBorrador", () => {
  const comunes = { ubicacion: "Tocache", fecha: "2026-09-18T09:15" };
  const fermentacion = {
    ...comunes,
    fecha_inicio: "2026-09-10",
    fecha_fin: "2026-09-16",
    metodo: "cajon",
    kg_masa: "350",
    remociones: "4",
    temp_max_c: "",
  };

  it("interpreta la fecha del formulario como hora de Lima", () => {
    expect(esquemaBorrador("fermentacion").parse(fermentacion).fecha).toBe(
      "2026-09-18T14:15:00.000Z",
    );
  });

  it("convierte los números y separa ubicación y fecha de los datos", () => {
    const r = esquemaBorrador("fermentacion").parse(fermentacion);
    expect(r.ubicacion).toBe("Tocache");
    expect(r.datos).toEqual({
      fecha_inicio: "2026-09-10",
      fecha_fin: "2026-09-16",
      metodo: "cajon",
      kg_masa: 350,
      remociones: 4,
    });
  });

  it("los campos opcionales vacíos no entran a los datos (ni al hash)", () => {
    const r = esquemaBorrador("fermentacion").parse(fermentacion);
    expect("temp_max_c" in r.datos).toBe(false);
  });

  it("rechaza remociones con decimales", () => {
    const r = esquemaBorrador("fermentacion").safeParse({ ...fermentacion, remociones: "3.5" });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["remociones"]);
  });

  it("rechaza una opción que no está en la lista", () => {
    const r = esquemaBorrador("fermentacion").safeParse({ ...fermentacion, metodo: "balde" });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["metodo"]);
  });

  it("rechaza humedad fuera de 0-100 y campos obligatorios vacíos", () => {
    const r = esquemaBorrador("secado").safeParse({
      ...comunes,
      fecha_inicio: "2026-09-17",
      fecha_fin: "2026-09-25",
      metodo: "solar",
      humedad_final_pct: "120",
      kg_secos: "",
    });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["humedad_final_pct", "kg_secos"]);
  });

  it("rechaza fechas futuras y fechas de campo mal escritas", () => {
    const r = esquemaBorrador("fermentacion").safeParse({
      ...fermentacion,
      fecha: "2099-01-01T00:00",
      fecha_fin: "16/09/2026",
    });
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(["fecha", "fecha_fin"]);
  });
});

describe("validarEvidencias", () => {
  const grande = (mb: number, nombre = "a.pdf") =>
    new File([new Uint8Array(mb * 1024 * 1024)], nombre, { type: "application/pdf" });

  it("el límite de 4 MB es por archivo, no en total", () => {
    expect(validarEvidencias([grande(3), grande(3)])).toBeNull();
  });

  it("rechaza un archivo de más de 4 MB nombrándolo", () => {
    expect(validarEvidencias([grande(5, "acta.pdf")])).toBe('"acta.pdf" pesa más de 4 MB.');
  });
});

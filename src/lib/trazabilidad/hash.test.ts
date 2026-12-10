import { describe, expect, it } from "vitest";
import {
  GENESIS,
  calcularHashEtapaV1,
  calcularHashRegistro,
  hashDocumento,
  jsonCanonico,
  normalizarFecha,
  payloadCanonico,
  textoCanonicoEtapa,
  type EntradaRegistro,
} from "./hash";

const etapa = {
  lote_codigo: "LT-26-0457",
  tipo: "fermentacion_secado",
  orden: 2,
  ubicacion: "Tocache, San Martín",
  fecha: "2026-09-20T14:00:00.000Z",
  datos: { humedad_pct: 7, peso_kg: 1180, notas: "Fermentación 6 días" },
};

// Valor de referencia publicado en docs/01-conceptos-blockchain.md.
const HASH_DOCUMENTADO = "5041366202b81266332c8aac605ca6106445c7104be1b2d696c8d4b741ad3bcb";

describe("jsonCanonico", () => {
  it("ordena las claves en todos los niveles y no deja espacios", () => {
    expect(jsonCanonico({ b: 1, a: { d: [2, { z: 1, y: 2 }], c: "x" } })).toBe(
      '{"a":{"c":"x","d":[2,{"y":2,"z":1}]},"b":1}',
    );
  });

  it("da el mismo texto sin importar el orden original de las claves", () => {
    expect(jsonCanonico({ orden: 2, tipo: "cosecha" })).toBe(
      jsonCanonico({ tipo: "cosecha", orden: 2 }),
    );
  });

  it("omite propiedades undefined pero conserva null", () => {
    expect(jsonCanonico({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it("rechaza valores que JSON no puede representar", () => {
    expect(() => jsonCanonico({ a: Number.NaN })).toThrow();
    expect(() => jsonCanonico({ a: () => 1 })).toThrow();
  });
});

describe("normalizarFecha", () => {
  it("convierte el formato de Supabase y otras zonas horarias al mismo ISO UTC", () => {
    const esperado = "2026-09-20T14:00:00.000Z";
    expect(normalizarFecha("2026-09-20 14:00:00+00")).toBe(esperado);
    expect(normalizarFecha("2026-09-20T14:00:00+00:00")).toBe(esperado);
    expect(normalizarFecha("2026-09-20T09:00:00-05:00")).toBe(esperado); // hora de Lima
    expect(normalizarFecha(new Date(esperado))).toBe(esperado);
  });

  it("rechaza fechas inválidas", () => {
    expect(() => normalizarFecha("no es fecha")).toThrow();
  });
});

describe("calcularHashEtapaV1", () => {
  it("coincide con el valor documentado", () => {
    expect(calcularHashEtapaV1(etapa)).toBe(HASH_DOCUMENTADO);
  });

  it("devuelve 64 caracteres hexadecimales", () => {
    expect(calcularHashEtapaV1(etapa)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("no cambia si los datos vuelven de la base con otro formato de fecha u orden de claves", () => {
    const desdeSupabase = {
      ...etapa,
      fecha: "2026-09-20 14:00:00+00",
      datos: { peso_kg: 1180, notas: "Fermentación 6 días", humedad_pct: 7 },
    };
    expect(calcularHashEtapaV1(desdeSupabase)).toBe(HASH_DOCUMENTADO);
  });

  it("cambia si se altera cualquier dato (demo del lote alterado)", () => {
    const alterada = { ...etapa, datos: { ...etapa.datos, humedad_pct: 6.5 } };
    expect(calcularHashEtapaV1(alterada)).toBe(
      "c8023ac92e28aa12e35c1da226f3860e1f2a4de0deb6bf794bf3f438fa345064",
    );
    expect(calcularHashEtapaV1({ ...etapa, ubicacion: "Tocache" })).not.toBe(HASH_DOCUMENTADO);
    expect(calcularHashEtapaV1({ ...etapa, fecha: "2026-09-20T14:00:01.000Z" })).not.toBe(
      HASH_DOCUMENTADO,
    );
  });

  it("solo usa los campos documentados", () => {
    expect(textoCanonicoEtapa(etapa)).toBe(
      '{"datos":{"humedad_pct":7,"notas":"Fermentación 6 días","peso_kg":1180},"fecha":"2026-09-20T14:00:00.000Z","lote_codigo":"LT-26-0457","orden":2,"tipo":"fermentacion_secado","ubicacion":"Tocache, San Martín"}',
    );
  });
});

// ---------------------------------------------------------------------------
// v2: registro encadenado (especificación del 9/12/2026)
// ---------------------------------------------------------------------------

const H1 = "a".repeat(64);
const DOC_A = "1".repeat(64);
const DOC_B = "2".repeat(64);

const registro: EntradaRegistro = {
  lote: "LT-26-0007",
  etapa: 2,
  nombre_etapa: "fermentacion",
  ubicacion: "Tocache, San Martín",
  fecha: "2026-12-06T18:00:00.000Z",
  datos: { fecha_inicio: "2026-12-01", fecha_fin: "2026-12-06", remociones: 4, temp_max_c: 49 },
  documentos: [DOC_B, DOC_A],
  registrado_por: "productor@ejemplo.com",
  fecha_registro: "2026-12-06T18:05:00.000Z",
  hash_anterior: H1,
};

describe("hashDocumento", () => {
  it("da el SHA-256 conocido de 'abc'", async () => {
    expect(await hashDocumento(new TextEncoder().encode("abc"))).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("da lo mismo para un Blob que para sus bytes", async () => {
    const bytes = new TextEncoder().encode("ficha de fermentación");
    expect(await hashDocumento(new Blob([bytes]))).toBe(await hashDocumento(bytes));
  });

  it("procesa archivos grandes por trozos con el mismo resultado", async () => {
    const grande = new Uint8Array(3 * 1024 * 1024).map((_, i) => i % 251);
    expect(await hashDocumento(new Blob([grande]))).toBe(await hashDocumento(grande));
  });
});

describe("calcularHashRegistro", () => {
  it("devuelve 64 caracteres hex", () => {
    expect(calcularHashRegistro(registro)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("el orden de los documentos no cambia el hash", () => {
    expect(calcularHashRegistro({ ...registro, documentos: [DOC_A, DOC_B] })).toBe(
      calcularHashRegistro(registro),
    );
  });

  it("cambiar hash_anterior cambia el hash", () => {
    expect(calcularHashRegistro({ ...registro, hash_anterior: GENESIS })).not.toBe(
      calcularHashRegistro(registro),
    );
  });

  it("cambiar un documento cambia el hash", () => {
    expect(calcularHashRegistro({ ...registro, documentos: [DOC_A, "3".repeat(64)] })).not.toBe(
      calcularHashRegistro(registro),
    );
  });

  it("cambiar un dato cambia el hash", () => {
    const otro = { ...registro, datos: { ...registro.datos, remociones: 5 } };
    expect(calcularHashRegistro(otro)).not.toBe(calcularHashRegistro(registro));
  });

  it("fechas equivalentes en distinto formato dan el mismo hash", () => {
    expect(
      calcularHashRegistro({
        ...registro,
        fecha: "2026-12-06 18:00:00+00",
        fecha_registro: new Date("2026-12-06T18:05:00Z"),
      }),
    ).toBe(calcularHashRegistro(registro));
  });

  it("es determinista para el mismo registro", () => {
    expect(calcularHashRegistro(structuredClone(registro))).toBe(calcularHashRegistro(registro));
  });
});

describe("payloadCanonico", () => {
  it("tiene la forma de la especificación, con ubicación y fecha dentro de datos", () => {
    const p = JSON.parse(payloadCanonico(registro));
    expect(Object.keys(p)).toEqual([
      "datos",
      "documentos",
      "etapa",
      "fecha_registro",
      "hash_anterior",
      "lote",
      "nombre_etapa",
      "registrado_por",
    ]);
    expect(p.documentos).toEqual([DOC_A, DOC_B]);
    expect(p.datos.ubicacion).toBe("Tocache, San Martín");
    expect(p.datos.fecha).toBe("2026-12-06T18:00:00.000Z");
  });

  it("no tiene espacios fuera de los textos", () => {
    const sinTextos = payloadCanonico(registro).replace(/"(?:[^"\\]|\\.)*"/g, '""');
    expect(sinTextos).not.toMatch(/\s/);
  });
});

it("GENESIS son 64 ceros", () => {
  expect(GENESIS).toMatch(/^0{64}$/);
});

import { describe, expect, it } from "vitest";
import type { Etapa } from "@/types/dominio";
import { datosDeOrigen, entradaDesdeFila, hashAnteriorPara, recalcularHash } from "./cadena";
import { calcularHashEtapaV1, calcularHashRegistro, GENESIS } from "./hash";

const H1 = "1".repeat(64);
const H2 = "2".repeat(64);

function etapa(parcial: Partial<Etapa> = {}): Etapa {
  return {
    id: "e1",
    lote_id: "l1",
    tipo: "cosecha",
    orden: 1,
    responsable_id: null,
    ubicacion: "Tocache, San Martín",
    fecha: "2026-11-02T14:00:00+00:00",
    datos: { kg_baba: 820 },
    hash: null,
    tx_hash: null,
    sellado_en: null,
    estado: "sellada",
    version_hash: 2,
    hash_anterior: GENESIS,
    payload_canonico: null,
    registrado_por: "ana@ejemplo.pe",
    registrado_en: "2026-11-02T15:00:00.000Z",
    bloque: null,
    created_at: "2026-11-02T14:30:00.000Z",
    ...parcial,
  };
}

describe("hashAnteriorPara", () => {
  it("en la etapa 1 devuelve GENESIS", () => {
    expect(hashAnteriorPara(1, [])).toBe(GENESIS);
  });
  it("en la etapa N devuelve el hash guardado de la N-1", () => {
    expect(
      hashAnteriorPara(3, [
        { orden: 1, hash: H1 },
        { orden: 2, hash: H2 },
      ]),
    ).toBe(H2);
  });
  it("lanza si la etapa previa no tiene hash", () => {
    expect(() => hashAnteriorPara(2, [{ orden: 1, hash: null }])).toThrow();
  });
});

describe("entradaDesdeFila", () => {
  it("los documentos entran por su hash_sha256", () => {
    const e = entradaDesdeFila(etapa(), "LT-26-0007", [
      { hash_sha256: "b".repeat(64) },
      { hash_sha256: "a".repeat(64) },
    ]);
    expect(e.documentos).toEqual(["b".repeat(64), "a".repeat(64)]);
  });

  it("en la etapa 1, hash_anterior === GENESIS", () => {
    expect(entradaDesdeFila(etapa(), "LT-26-0007", []).hash_anterior).toBe(GENESIS);
  });

  it("copia lote, número, nombre, registrado_por y fecha_registro de la fila", () => {
    const e = entradaDesdeFila(
      etapa({ orden: 2, tipo: "fermentacion", hash_anterior: H1 }),
      "LT-26-0007",
      [],
    );
    expect(e).toMatchObject({
      lote: "LT-26-0007",
      etapa: 2,
      nombre_etapa: "fermentacion",
      registrado_por: "ana@ejemplo.pe",
      fecha_registro: "2026-11-02T15:00:00.000Z",
      hash_anterior: H1,
      ubicacion: "Tocache, San Martín",
      datos: { kg_baba: 820 },
    });
  });

  it("ignora documentos sin hash (evidencias antiguas)", () => {
    expect(entradaDesdeFila(etapa(), "LT-1", [{ hash_sha256: null }]).documentos).toEqual([]);
  });
});

describe("recalcularHash", () => {
  it("una etapa v2 usa el registro encadenado", () => {
    const fila = etapa();
    const docs = [{ hash_sha256: "c".repeat(64) }];
    expect(recalcularHash(fila, "LT-1", docs)).toBe(
      calcularHashRegistro(entradaDesdeFila(fila, "LT-1", docs)),
    );
  });

  it("una etapa v1 usa el hash antiguo", () => {
    const fila = etapa({ version_hash: 1, hash_anterior: null, registrado_en: null });
    expect(recalcularHash(fila, "LT-1", [])).toBe(
      calcularHashEtapaV1({
        lote_codigo: "LT-1",
        tipo: fila.tipo,
        orden: fila.orden,
        ubicacion: fila.ubicacion,
        fecha: fila.fecha,
        datos: fila.datos,
      }),
    );
  });

  it("cambia si alguien altera un dato", () => {
    const antes = recalcularHash(etapa(), "LT-1", []);
    expect(recalcularHash(etapa({ datos: { kg_baba: 821 } }), "LT-1", [])).not.toBe(antes);
  });
});

describe("datosDeOrigen", () => {
  it("toma productor, parcela y variedad del lote para sellarlos en la etapa 1", () => {
    expect(
      datosDeOrigen({
        variedad: "CCN-51",
        productores: { nombre: "Familia Quispe" },
        parcelas: { nombre: "El Mirador", latitud: -8.19, longitud: -76.51 },
      }),
    ).toEqual({
      productor: "Familia Quispe",
      parcela: { nombre: "El Mirador", lat: -8.19, lng: -76.51 },
      variedad: "CCN-51",
    });
  });
});

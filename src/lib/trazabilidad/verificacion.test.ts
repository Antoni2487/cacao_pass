import { describe, expect, it } from "vitest";
import {
  estadoDelLote,
  evaluarCadena,
  evaluarEtapa,
  type EntradaEvaluacion,
  type EslabonEntrada,
} from "./verificacion";
import { GENESIS } from "./hash";

const WALLET = "0xAbC0000000000000000000000000000000000001";
const HASH = "a".repeat(64);
const TX = `0x${"1".repeat(64)}`;

const base: EntradaEvaluacion = {
  hashActual: HASH,
  txHash: TX,
  marcadaComoSellada: true,
  sello: { hash: HASH, emisor: WALLET, confirmado: true },
  walletEsperada: WALLET,
};

describe("evaluarEtapa", () => {
  it("verifica cuando el hash recalculado coincide con el de la blockchain", () => {
    expect(evaluarEtapa(base).estado).toBe("verificado");
  });

  it("compara la wallet sin importar mayúsculas", () => {
    const sello = { ...base.sello!, emisor: WALLET.toLowerCase() };
    expect(evaluarEtapa({ ...base, sello }).estado).toBe("verificado");
  });

  it("detecta datos alterados en la base de datos", () => {
    expect(evaluarEtapa({ ...base, hashActual: "b".repeat(64) }).estado).toBe("alterado");
  });

  it("detecta un sello emitido por otra wallet", () => {
    const sello = { ...base.sello!, emisor: "0x9990000000000000000000000000000000000009" };
    expect(evaluarEtapa({ ...base, sello }).estado).toBe("alterado");
  });

  it("detecta un tx_hash reemplazado por una transacción inexistente", () => {
    expect(evaluarEtapa({ ...base, sello: null }).estado).toBe("alterado");
  });

  it("marca como pendiente lo que aún no se envió o no se confirma", () => {
    expect(evaluarEtapa({ ...base, txHash: null }).estado).toBe("pendiente");
    expect(evaluarEtapa({ ...base, sello: null, marcadaComoSellada: false }).estado).toBe(
      "pendiente",
    );
    const sello = { ...base.sello!, confirmado: false };
    expect(evaluarEtapa({ ...base, sello }).estado).toBe("pendiente");
  });

  it("prioriza la alteración aunque la transacción no esté confirmada", () => {
    const sello = { ...base.sello!, confirmado: false };
    expect(evaluarEtapa({ ...base, sello, hashActual: "c".repeat(64) }).estado).toBe("alterado");
  });
});

describe("estadoDelLote", () => {
  it("combina los estados de las etapas", () => {
    expect(estadoDelLote([])).toBe("sin_etapas");
    expect(estadoDelLote(["verificado", "verificado"])).toBe("verificado");
    expect(estadoDelLote(["verificado", "pendiente"])).toBe("pendiente");
    expect(estadoDelLote(["pendiente", "alterado", "verificado"])).toBe("alterado");
  });
});

describe("evaluarCadena", () => {
  const h = (n: number) => String(n).repeat(64).slice(0, 64);
  const OK = {
    estado: "verificado" as const,
    motivo: "El hash coincide con el sellado en blockchain.",
  };

  /** Cadena v2 válida de `n` etapas: cada una apunta al hash guardado de la previa. */
  function cadena(n = 5): EslabonEntrada[] {
    return Array.from({ length: n }, (_, i) => ({
      numero: i + 1,
      version: 2 as const,
      hashGuardado: h(i + 1),
      hashRecalculado: h(i + 1),
      hashAnteriorGuardado: i === 0 ? GENESIS : h(i),
      documentos: [
        { id: `doc-${i + 1}`, hashGuardado: "d".repeat(64), hashActual: "d".repeat(64) },
      ],
      blockchain: OK,
      esBorrador: false,
    }));
  }
  const estados = (c: EslabonEntrada[]) => evaluarCadena(c).map((r) => r.estado);

  it("cadena de 5 etapas válida → todas verificado", () => {
    expect(estados(cadena())).toEqual(Array(5).fill("verificado"));
  });

  it("dato alterado en la 2 → 2 alterado y 3-5 cadena_rota", () => {
    const c = cadena();
    c[1].hashRecalculado = "f".repeat(64);
    const r = evaluarCadena(c);
    expect(r.map((x) => x.estado)).toEqual([
      "verificado",
      "alterado",
      "cadena_rota",
      "cadena_rota",
      "cadena_rota",
    ]);
    expect(r[1].motivo).toBe("Los datos cambiaron después del sellado.");
    expect(r[3].motivo).toBe("La cadena se rompió en la etapa 2.");
  });

  it("documento alterado en la 2 → motivo de documento y su id en documentosAlterados", () => {
    const c = cadena();
    c[1].documentos = [
      { id: "doc-ok", hashGuardado: "d".repeat(64), hashActual: "d".repeat(64) },
      { id: "doc-mal", hashGuardado: "d".repeat(64), hashActual: "e".repeat(64) },
    ];
    const r = evaluarCadena(c);
    expect(r[1]).toMatchObject({
      estado: "alterado",
      motivo: "Un documento cambió después del sellado.",
      documentosAlterados: ["doc-mal"],
    });
    expect(r[0].documentosAlterados).toEqual([]);
    expect(r[2].estado).toBe("cadena_rota");
  });

  it("documento faltante cuenta como alterado", () => {
    const c = cadena();
    c[0].documentos[0].hashActual = null;
    const r = evaluarCadena(c);
    expect(r[0]).toMatchObject({
      estado: "alterado",
      motivo: "Falta un documento sellado.",
      documentosAlterados: ["doc-1"],
    });
  });

  it("hash_anterior manipulado en la 3 → 3 cadena_rota", () => {
    const c = cadena();
    c[2].hashAnteriorGuardado = "9".repeat(64);
    const r = evaluarCadena(c);
    expect(r.map((x) => x.estado)).toEqual([
      "verificado",
      "verificado",
      "cadena_rota",
      "cadena_rota",
      "cadena_rota",
    ]);
    expect(r[2].motivo).toBe("No coincide con el hash de la etapa anterior.");
    expect(r[3].motivo).toBe("La cadena se rompió en la etapa 3.");
  });

  it("la etapa 1 exige GENESIS", () => {
    const c = cadena(1);
    c[0].hashAnteriorGuardado = h(7);
    expect(estados(c)).toEqual(["cadena_rota"]);
  });

  it("encadena una etapa v2 sobre una v1", () => {
    const v1: EslabonEntrada = {
      numero: 1,
      version: 1,
      hashGuardado: h(1),
      hashRecalculado: h(1),
      hashAnteriorGuardado: null,
      documentos: [],
      blockchain: OK,
      esBorrador: false,
    };
    const v2: EslabonEntrada = { ...cadena(2)[1], hashAnteriorGuardado: h(1) };
    expect(estados([v1, v2])).toEqual(["verificado", "verificado"]);
  });

  it("sin respuesta de la blockchain no acusa alteración", () => {
    const c = cadena(2);
    c[1].blockchain = null;
    const r = evaluarCadena(c);
    expect(r[1].estado).toBe("pendiente");
    expect(r[1].motivo).toMatch(/red|blockchain/i);
    expect(estadoDelLote(r.map((x) => x.estado))).toBe("pendiente");
  });

  it("un borrador al final no cambia el estado del lote", () => {
    const c = cadena(3);
    c.push({
      numero: 4,
      version: 2,
      hashGuardado: null,
      hashRecalculado: "0".repeat(64),
      hashAnteriorGuardado: null,
      documentos: [],
      blockchain: null,
      esBorrador: true,
    });
    const r = evaluarCadena(c);
    expect(r[3]).toMatchObject({ estado: "borrador", motivo: "Aún no se ha sellado." });
    expect(estadoDelLote(r.map((x) => x.estado))).toBe("verificado");
  });

  it("ordena por número aunque lleguen desordenadas", () => {
    const c = cadena(3).reverse();
    expect(evaluarCadena(c).map((r) => r.numero)).toEqual([1, 2, 3]);
  });
});

describe("estadoDelLote con la cadena", () => {
  it("cadena_rota cuenta como alterado", () => {
    expect(estadoDelLote(["verificado", "cadena_rota"])).toBe("alterado");
  });
  it("solo borradores → sin_etapas", () => {
    expect(estadoDelLote(["borrador"])).toBe("sin_etapas");
  });
});

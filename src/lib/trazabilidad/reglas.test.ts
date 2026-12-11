import { describe, expect, it } from "vitest";
import {
  puedeAgregarDocumento,
  puedeGuardarBorrador,
  puedeSellar,
  type EtapaParaReglas,
} from "./reglas";

const TX = `0x${"1".repeat(64)}`;

function sellada(numero: number, documentos: string[] = []): EtapaParaReglas {
  return {
    numero,
    estado: "sellada",
    txHash: TX,
    documentos: documentos.map((tipo) => ({ tipo })),
  };
}
function borrador(numero: number, documentos: string[] = []): EtapaParaReglas {
  return {
    numero,
    estado: "borrador",
    txHash: null,
    documentos: documentos.map((tipo) => ({ tipo })),
  };
}

const PREVIA = "Primero sella la etapa anterior.";
const SIN_TX =
  "La etapa anterior se congeló pero su transacción no llegó a la blockchain: reintenta su sellado.";
const INMUTABLE = "Esta etapa ya está sellada y no se puede modificar.";

describe("puedeGuardarBorrador", () => {
  it("crear la 1 en un lote vacío → null", () => {
    expect(puedeGuardarBorrador(1, [])).toBeNull();
  });

  it("crear la 2 con la 1 sellada → null", () => {
    expect(puedeGuardarBorrador(2, [sellada(1)])).toBeNull();
  });

  it("crear la 3 sin la 2 sellada → Primero sella…", () => {
    expect(puedeGuardarBorrador(3, [sellada(1)])).toBe(PREVIA);
    expect(puedeGuardarBorrador(3, [sellada(1), borrador(2)])).toBe(PREVIA);
  });

  it("bloquea la etapa siguiente si la anterior no tiene tx", () => {
    const congelada = { ...sellada(1), txHash: null };
    expect(puedeGuardarBorrador(2, [congelada])).toBe(SIN_TX);
  });

  it("editar una sellada → mensaje de inmutable", () => {
    expect(puedeGuardarBorrador(1, [sellada(1)])).toBe(INMUTABLE);
  });

  it("editar un borrador existente → null", () => {
    expect(puedeGuardarBorrador(1, [borrador(1)])).toBeNull();
  });

  it("rechaza números fuera de las 5 etapas", () => {
    expect(puedeGuardarBorrador(0, [])).not.toBeNull();
    expect(
      puedeGuardarBorrador(
        6,
        [1, 2, 3, 4, 5].map((n) => sellada(n)),
      ),
    ).not.toBeNull();
  });
});

describe("puedeAgregarDocumento", () => {
  it("acepta un tipo de la etapa en un borrador", () => {
    expect(puedeAgregarDocumento(borrador(2), "ficha_fermentacion", "fermentacion")).toBeNull();
  });

  it("rechaza adjuntar a una etapa sellada", () => {
    expect(puedeAgregarDocumento(sellada(2), "ficha_fermentacion", "fermentacion")).toBe(INMUTABLE);
  });

  it("adjuntar ficha_secado a fermentación → rechazado", () => {
    expect(puedeAgregarDocumento(borrador(2), "ficha_secado", "fermentacion")).toBe(
      "Ese tipo de documento no corresponde a esta etapa.",
    );
  });

  it("rechaza un tipo que no existe", () => {
    expect(puedeAgregarDocumento(borrador(2), "inventado", "fermentacion")).toBe(
      "Ese tipo de documento no corresponde a esta etapa.",
    );
  });

  it("adjuntar el 11.º → rechazado", () => {
    const llena = borrador(1, Array(10).fill("foto_cosecha"));
    expect(puedeAgregarDocumento(llena, "foto_cosecha", "cosecha")).toBe(
      "Máximo 10 documentos por etapa.",
    );
  });
});

describe("puedeSellar", () => {
  const calidadCompleta = ["prueba_corte", "analisis_cadmio"];
  const previas = [1, 2, 3].map((n) => sellada(n));

  it("sella cuando el orden y los obligatorios están bien", () => {
    const e = borrador(4, calidadCompleta);
    expect(puedeSellar(e, "calidad", [...previas, e])).toBeNull();
  });

  it("sellar sin analisis_cadmio → Faltan documentos obligatorios", () => {
    const e = borrador(4, ["prueba_corte"]);
    expect(puedeSellar(e, "calidad", [...previas, e])).toBe(
      "Faltan documentos obligatorios: Análisis de cadmio.",
    );
  });

  it("lista todos los faltantes separados por coma", () => {
    const e = borrador(4);
    expect(puedeSellar(e, "calidad", [...previas, e])).toBe(
      "Faltan documentos obligatorios: Ficha de prueba de corte, Análisis de cadmio.",
    );
  });

  it("sellar dos veces → mensaje de inmutable", () => {
    const e = sellada(4, calidadCompleta);
    expect(puedeSellar(e, "calidad", [...previas, e])).toBe(INMUTABLE);
  });

  it("permite reintentar el envío de una etapa congelada sin tx", () => {
    const e = { ...sellada(4, calidadCompleta), txHash: null };
    expect(puedeSellar(e, "calidad", [...previas, e])).toBeNull();
  });

  it("no sella si la anterior no está sellada", () => {
    const e = borrador(4, calidadCompleta);
    expect(puedeSellar(e, "calidad", [sellada(1), sellada(2), borrador(3), e])).toBe(PREVIA);
  });

  it("no sella si la anterior quedó sin tx", () => {
    const e = borrador(4, calidadCompleta);
    const etapas = [sellada(1), sellada(2), { ...sellada(3), txHash: null }, e];
    expect(puedeSellar(e, "calidad", etapas)).toBe(SIN_TX);
  });
});

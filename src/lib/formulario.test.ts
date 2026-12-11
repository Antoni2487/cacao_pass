import { describe, expect, it } from "vitest";
import { leerFormulario } from "./formulario";
import { ErrorTrazabilidad } from "./trazabilidad/errores";

const URL_PRUEBA = "http://localhost/api/prueba";

describe("leerFormulario", () => {
  it("devuelve los campos de un form-data válido", async () => {
    const datos = new FormData();
    datos.set("archivo", new File(["hola"], "a.txt"));
    const formulario = await leerFormulario(new Request(URL_PRUEBA, { method: "POST", body: datos }));
    expect(formulario.get("archivo")).toBeInstanceOf(File);
  });

  it("rechaza con 400 una petición sin cuerpo", async () => {
    const promesa = leerFormulario(new Request(URL_PRUEBA, { method: "POST" }));
    await expect(promesa).rejects.toBeInstanceOf(ErrorTrazabilidad);
    await expect(promesa).rejects.toMatchObject({ status: 400 });
  });

  it("rechaza con 400 un cuerpo JSON", async () => {
    const peticion = new Request(URL_PRUEBA, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"archivo":"x"}',
    });
    await expect(leerFormulario(peticion)).rejects.toMatchObject({
      status: 400,
      message: "Envía los datos como formulario.",
    });
  });
});

"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { MensajesFormulario } from "@/components/ui/form-mensajes";
import type { EstadoFormulario } from "@/lib/acciones";
import { avisosDeEtapa, CAMPOS_ETAPA, type CampoEtapa } from "@/lib/trazabilidad/catalogo";
import type { TipoEtapa } from "@/types/dominio";

/** "AAAA-MM-DDTHH:mm" en hora de Lima, para un <input type="datetime-local">. */
export function enHoraDeLima(fecha: Date = new Date()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Lima",
    dateStyle: "short",
    timeStyle: "short",
  })
    .format(fecha)
    .replace(" ", "T");
}

/** Datos del formulario con los números convertidos, para calcular los avisos. */
function datosDelFormulario(form: HTMLFormElement, campos: CampoEtapa[]) {
  const fd = new FormData(form);
  const datos: Record<string, unknown> = {};
  for (const c of campos) {
    const v = fd.get(c.nombre);
    if (typeof v !== "string" || v === "") continue;
    datos[c.nombre] = c.tipo === "numero" || c.tipo === "entero" ? Number(v) : v;
  }
  return datos;
}

export function FormularioEtapa({
  codigo,
  numero,
  tipo,
  inicial,
}: {
  codigo: string;
  numero: number;
  tipo: TipoEtapa;
  /** Valores del borrador guardado (si existe). */
  inicial: { ubicacion: string; fecha: string; datos: Record<string, unknown> } | null;
}) {
  const router = useRouter();
  const campos = CAMPOS_ETAPA[tipo];
  const [enviando, setEnviando] = useState(false);
  const [estado, setEstado] = useState<EstadoFormulario>({});
  const [avisos, setAvisos] = useState(() => avisosDeEtapa(tipo, inicial?.datos ?? {}));
  const e = estado.errores ?? {};

  async function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setEstado({});
    try {
      const res = await fetch(`/api/lotes/${codigo}/etapas/${numero}`, {
        method: "POST",
        body: new FormData(evento.currentTarget),
      });
      const cuerpo = await res.json();
      if (!res.ok) {
        setEstado({ error: cuerpo.error, errores: cuerpo.errores });
        return;
      }
      setEstado({ exito: "Borrador guardado. Ya puedes adjuntar los documentos." });
      router.refresh();
    } catch {
      setEstado({ error: "No hay conexión con el servidor. Inténtalo de nuevo." });
    } finally {
      setEnviando(false);
    }
  }

  const valorInicial = (c: CampoEtapa) => {
    const v = inicial?.datos[c.nombre];
    return v === undefined || v === null ? (c.porDefecto ?? "") : String(v);
  };

  return (
    <form
      onSubmit={guardar}
      onChange={(ev) =>
        setAvisos(avisosDeEtapa(tipo, datosDelFormulario(ev.currentTarget, campos)))
      }
      className="flex flex-col gap-5"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Input
          etiqueta="Ubicación"
          name="ubicacion"
          placeholder="Tocache, San Martín"
          defaultValue={inicial?.ubicacion}
          errores={e.ubicacion}
          required
        />
        <Input
          etiqueta="Fecha y hora del registro"
          name="fecha"
          type="datetime-local"
          defaultValue={enHoraDeLima(inicial ? new Date(inicial.fecha) : undefined)}
          errores={e.fecha}
          required
        />
        {campos.map((c) => {
          const etiqueta = `${c.etiqueta}${c.unidad ? ` (${c.unidad})` : ""}${c.requerido ? "" : " · opcional"}`;
          if (c.tipo === "seleccion") {
            return (
              <Select
                key={c.nombre}
                etiqueta={etiqueta}
                name={c.nombre}
                defaultValue={valorInicial(c)}
                errores={e[c.nombre]}
                ayuda={c.ayuda}
                required={c.requerido}
              >
                <option value="">Elige una opción</option>
                {c.opciones?.map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </Select>
            );
          }
          return (
            <Input
              key={c.nombre}
              etiqueta={etiqueta}
              name={c.nombre}
              type={c.tipo === "fecha" ? "date" : c.tipo === "texto" ? "text" : "number"}
              step={c.tipo === "entero" ? 1 : c.tipo === "numero" ? "any" : undefined}
              min={c.min}
              max={c.max}
              defaultValue={valorInicial(c)}
              errores={e[c.nombre]}
              ayuda={c.ayuda}
              required={c.requerido}
            />
          );
        })}
      </div>

      {avisos.length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-lg bg-aviso-50 px-4 py-3 text-sm text-aviso-700">
          {avisos.map((a) => (
            <li key={a} className="flex gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {a}
            </li>
          ))}
          <li className="text-xs text-aviso-700/80">
            Son valores de referencia: no impiden sellar.
          </li>
        </ul>
      )}

      <MensajesFormulario estado={estado} />

      <div className="flex justify-end">
        <Button type="submit" variante="secundario" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar borrador"}
        </Button>
      </div>
    </form>
  );
}

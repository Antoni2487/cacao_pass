"use client";

import { useRef, useState } from "react";
import { FileSearch, ShieldCheck, ShieldX } from "lucide-react";
import { abreviarHash } from "@/lib/trazabilidad/explorador";
import { cn } from "@/lib/utils";
import { ETIQUETAS, TIPOS_ETAPA, type TipoEtapa } from "@/types/dominio";

type Respuesta =
  | { coincide: true; hash: string; documento: { etapa: TipoEtapa; nombre: string } }
  | { coincide: false; hash: string };

/**
 * «Verificar documento»: el comprador sube un PDF o foto y el servidor dice si
 * su SHA-256 coincide con algún documento sellado del lote. No se guarda.
 */
export function VerificarDocumento({ codigo }: { codigo: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [revisando, setRevisando] = useState(false);
  const [resultado, setResultado] = useState<(Respuesta & { archivo: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function verificar(archivo: File) {
    setRevisando(true);
    setResultado(null);
    setError(null);
    const fd = new FormData();
    fd.append("archivo", archivo);
    try {
      const res = await fetch(`/api/lotes/${codigo}/verificar-documento`, {
        method: "POST",
        body: fd,
      });
      const cuerpo = await res.json();
      if (!res.ok) setError(cuerpo.error ?? "No se pudo verificar el archivo.");
      else setResultado({ ...cuerpo, archivo: archivo.name });
    } catch {
      setError("No hay conexión con el servidor.");
    } finally {
      setRevisando(false);
    }
  }

  return (
    <section className="rounded-2xl border border-borde bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">¿Te enviaron un documento de este lote?</h2>
          <p className="text-sm text-tenue">
            Compruébalo aquí: comparamos su huella SHA-256 con la sellada. El archivo no se guarda.
          </p>
        </div>
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          disabled={revisando}
          className="inline-flex items-center gap-2 rounded-lg bg-cacao-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cacao-600 disabled:opacity-60"
        >
          <FileSearch className="size-4" aria-hidden />
          {revisando ? "Verificando…" : "Verificar documento"}
        </button>
        <input
          ref={entrada}
          type="file"
          className="sr-only"
          aria-label="Documento a verificar"
          onChange={(ev) => {
            const archivo = ev.target.files?.[0];
            ev.target.value = "";
            if (archivo) verificar(archivo);
          }}
        />
      </div>

      {resultado && (
        <div
          role="status"
          className={cn(
            "mt-4 flex items-start gap-3 rounded-xl px-4 py-3 text-sm",
            resultado.coincide ? "bg-exito-50 text-exito-700" : "bg-error-50 text-error-700",
          )}
        >
          {resultado.coincide ? (
            <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
          ) : (
            <ShieldX className="mt-0.5 size-5 shrink-0" aria-hidden />
          )}
          <div className="min-w-0">
            <p className="font-semibold">
              {resultado.coincide
                ? `Coincide con «${resultado.documento.nombre}» (etapa ${
                    TIPOS_ETAPA.indexOf(resultado.documento.etapa) + 1
                  }: ${ETIQUETAS.tipoEtapa[resultado.documento.etapa]}), sellado en blockchain.`
                : "No coincide con ningún documento sellado de este lote."}
            </p>
            <p className="mt-0.5 truncate text-xs text-tinta/70">
              {resultado.archivo} · SHA-256 {abreviarHash(resultado.hash, 8, 8)}
            </p>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-error-700">
          {error}
        </p>
      )}
    </section>
  );
}

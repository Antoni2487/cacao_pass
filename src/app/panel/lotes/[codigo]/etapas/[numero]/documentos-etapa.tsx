"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileText, Image as Imagen, Upload, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { documentosDeEtapa } from "@/lib/trazabilidad/catalogo";
import { abreviarHash } from "@/lib/trazabilidad/explorador";
import { cn } from "@/lib/utils";
import type { Documento, TipoEtapa } from "@/types/dominio";

/** Un hueco por cada tipo de documento de la etapa, con su SHA-256. */
export function DocumentosEtapa({
  etapaId,
  tipo,
  documentos,
  editable,
}: {
  /** null mientras la etapa no tenga un borrador guardado. */
  etapaId: string | null;
  tipo: TipoEtapa;
  documentos: Documento[];
  editable: boolean;
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<{ tipo: string; mensaje: string } | null>(null);

  async function subir(tipoDocumento: string, archivo: File) {
    if (!etapaId) return;
    setOcupado(tipoDocumento);
    setError(null);
    const fd = new FormData();
    fd.append("tipo_documento", tipoDocumento);
    fd.append("archivo", archivo);
    try {
      const res = await fetch(`/api/etapas/${etapaId}/documentos`, { method: "POST", body: fd });
      if (!res.ok) setError({ tipo: tipoDocumento, mensaje: (await res.json()).error });
      router.refresh();
    } catch {
      setError({ tipo: tipoDocumento, mensaje: "No hay conexión con el servidor." });
    } finally {
      setOcupado(null);
    }
  }

  async function quitar(doc: Documento) {
    setOcupado(doc.id);
    setError(null);
    try {
      const res = await fetch(`/api/documentos/${doc.id}`, { method: "DELETE" });
      if (!res.ok) {
        setError({ tipo: doc.tipo_documento ?? "", mensaje: (await res.json()).error });
      }
      router.refresh();
    } catch {
      setError({ tipo: doc.tipo_documento ?? "", mensaje: "No hay conexión con el servidor." });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <ul className="flex flex-col divide-y divide-borde">
      {documentosDeEtapa(tipo).map((td) => {
        const adjuntos = documentos.filter((d) => d.tipo_documento === td.id);
        return (
          <li key={td.id} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{td.nombre}</p>
                <p className="text-xs text-tenue">{td.emisor}</p>
              </div>
              {td.obligatorio ? (
                <Badge tono={adjuntos.length ? "exito" : "aviso"}>Obligatorio</Badge>
              ) : (
                <Badge tono="neutro">Opcional</Badge>
              )}
            </div>

            {adjuntos.map((d) => (
              <div
                key={d.id}
                className="flex items-center gap-3 rounded-lg border border-borde bg-crema px-3 py-2"
              >
                {d.tipo === "pdf" ? (
                  <FileText className="size-4 shrink-0 text-cacao-700" aria-hidden />
                ) : (
                  <Imagen className="size-4 shrink-0 text-cacao-700" aria-hidden />
                )}
                <a
                  href={d.url}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate text-sm hover:underline"
                >
                  {d.nombre_original ?? "Documento"}
                </a>
                {d.hash_sha256 && (
                  <code className="font-mono text-xs text-tenue" title={`SHA-256 ${d.hash_sha256}`}>
                    {abreviarHash(d.hash_sha256, 4, 4)}
                  </code>
                )}
                {editable && (
                  <button
                    type="button"
                    onClick={() => quitar(d)}
                    disabled={ocupado !== null}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-error-700 hover:underline disabled:opacity-50"
                  >
                    <X className="size-3.5" aria-hidden />{" "}
                    {ocupado === d.id ? "Quitando…" : "Quitar"}
                  </button>
                )}
              </div>
            ))}

            {editable && (
              <label
                className={cn(
                  "flex items-center gap-2 rounded-lg border border-dashed border-cacao-700/40 px-3 py-2 text-sm",
                  etapaId && ocupado === null
                    ? "cursor-pointer hover:bg-crema"
                    : "cursor-not-allowed opacity-60",
                )}
              >
                <Upload className="size-4 text-cacao-700" aria-hidden />
                <span>
                  {ocupado === td.id
                    ? "Subiendo y calculando SHA-256…"
                    : etapaId
                      ? adjuntos.length
                        ? "Adjuntar otro"
                        : "Adjuntar PDF o foto (máx. 4 MB)"
                      : "Guarda el borrador para adjuntar"}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="sr-only"
                  disabled={!etapaId || ocupado !== null}
                  onChange={(ev) => {
                    const archivo = ev.target.files?.[0];
                    ev.target.value = "";
                    if (archivo) subir(td.id, archivo);
                  }}
                />
              </label>
            )}
            {error?.tipo === td.id && (
              <p role="alert" className="text-xs text-error-700">
                {error.mensaje}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Lock, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Sella la etapa (o reintenta el envío de una ya congelada). Pide confirmación
 * y se bloquea al primer clic; el servidor además impide sellar dos veces.
 */
export function BotonSellar({
  etapaId,
  faltantes,
  modo,
}: {
  etapaId: string | null;
  /** Nombres de los documentos obligatorios que faltan. */
  faltantes: string[];
  modo: "sellar" | "reintentar";
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const bloqueado = !etapaId || faltantes.length > 0;

  async function sellar() {
    if (!etapaId || enviando) return;
    setEnviando(true);
    setMensaje(null);
    try {
      const res = await fetch(`/api/etapas/${etapaId}/sellar`, { method: "POST" });
      const cuerpo = await res.json();
      if (!res.ok) setMensaje(cuerpo.error);
      else if (cuerpo.errorSellado) setMensaje(cuerpo.errorSellado);
      else if (!cuerpo.selladoEn)
        setMensaje("Enviado. Espera confirmación; recarga en unos segundos.");
      router.refresh();
    } catch {
      setMensaje("No hay conexión con el servidor.");
    } finally {
      setEnviando(false);
      setConfirmando(false);
    }
  }

  if (modo === "reintentar") {
    return (
      <div className="flex flex-col gap-2">
        <Button type="button" variante="secundario" onClick={sellar} disabled={enviando}>
          <RotateCw className={enviando ? "size-4 animate-spin" : "size-4"} aria-hidden />
          {enviando ? "Enviando a la blockchain…" : "Reintentar sellado"}
        </Button>
        {mensaje && <p className="text-xs text-tenue">{mensaje}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {faltantes.length > 0 && (
        <div className="rounded-lg bg-aviso-50 px-4 py-3 text-sm text-aviso-700">
          <p className="font-semibold">Para sellar falta:</p>
          <ul className="mt-1 list-disc pl-5">
            {faltantes.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {!etapaId && <p className="text-sm text-tenue">Guarda el borrador para poder sellarlo.</p>}

      {confirmando ? (
        <div className="flex flex-col gap-3 rounded-lg border border-cacao-700/30 bg-cacao-100 p-4">
          <p className="text-sm font-medium">
            Al sellar ya no podrás cambiar los datos ni los documentos.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={sellar} disabled={enviando}>
              <Lock className="size-4" aria-hidden />
              {enviando ? "Sellando en blockchain…" : "Sí, sellar"}
            </Button>
            <Button
              type="button"
              variante="secundario"
              onClick={() => setConfirmando(false)}
              disabled={enviando}
            >
              Cancelar
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" onClick={() => setConfirmando(true)} disabled={bloqueado}>
          <Lock className="size-4" aria-hidden /> Sellar etapa
        </Button>
      )}
      {mensaje && (
        <p role="alert" className="text-sm text-error-700">
          {mensaje}
        </p>
      )}
    </div>
  );
}

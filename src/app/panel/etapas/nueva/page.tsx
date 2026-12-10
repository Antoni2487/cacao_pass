import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, EstadoVacio } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { crearClienteServidor } from "@/lib/supabase/server";
import { ETIQUETAS, TIPOS_ETAPA, type Etapa } from "@/types/dominio";

export const metadata: Metadata = { title: "Registrar etapa" };

type LoteEnCurso = {
  codigo: string;
  productores: { nombre: string } | null;
  etapas: Pick<Etapa, "orden" | "estado">[];
};

/** Lotes con etapas por sellar, cada uno con su "Continuar: etapa N". */
export default async function NuevaEtapaPage() {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("lotes")
    .select("codigo, productores(nombre), etapas(orden, estado)")
    .order("created_at", { ascending: false })
    .returns<LoteEnCurso[]>();
  if (error) throw new Error("No se pudo cargar la lista de lotes.");

  const enCurso = data
    .map((lote) => {
      const indice = TIPOS_ETAPA.findIndex(
        (_, i) => lote.etapas.find((e) => e.orden === i + 1)?.estado !== "sellada",
      );
      const borrador = lote.etapas.some((e) => e.orden === indice + 1);
      return { lote, numero: indice + 1, borrador };
    })
    .filter((l) => l.numero > 0);

  return (
    <>
      <PageHeader
        titulo="Registrar etapa"
        subtitulo="Cada etapa se guarda como borrador, se le adjuntan sus documentos y luego se sella"
      />
      <Card>
        {enCurso.length === 0 ? (
          <EstadoVacio>
            Todos los lotes completaron sus 5 etapas.{" "}
            <Link href="/panel/lotes/nuevo" className="font-semibold text-cacao-700">
              Crear un lote
            </Link>
          </EstadoVacio>
        ) : (
          <ul className="divide-y divide-borde">
            {enCurso.map(({ lote, numero, borrador }) => (
              <li key={lote.codigo}>
                <Link
                  href={`/panel/lotes/${lote.codigo}/etapas/${numero}`}
                  className="flex flex-wrap items-center gap-3 px-6 py-4 hover:bg-crema"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{lote.codigo}</span>
                    <span className="block text-sm text-tenue">{lote.productores?.nombre}</span>
                  </span>
                  {borrador && <Badge tono="aviso">Borrador</Badge>}
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-cacao-700">
                    Continuar: etapa {numero} · {ETIQUETAS.tipoEtapa[TIPOS_ETAPA[numero - 1]]}
                    <ArrowRight className="size-4" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

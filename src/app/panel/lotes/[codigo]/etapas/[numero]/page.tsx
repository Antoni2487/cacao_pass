import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Check, Link2, Lock, PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { PATRON_CODIGO_LOTE } from "@/lib/qr";
import { crearClienteServidor } from "@/lib/supabase/server";
import { CAMPOS_ETAPA, faltantesObligatorios } from "@/lib/trazabilidad/catalogo";
import { RED_BLOCKCHAIN, urlExplorador } from "@/lib/trazabilidad/explorador";
import { puedeGuardarBorrador, type EtapaParaReglas } from "@/lib/trazabilidad/reglas";
import { cn, formatearFecha, formatearNumero } from "@/lib/utils";
import { ETIQUETAS, TIPOS_ETAPA, type Documento, type Etapa } from "@/types/dominio";
import { BotonSellar } from "./boton-sellar";
import { DocumentosEtapa } from "./documentos-etapa";
import { FormularioEtapa } from "./formulario-etapa";

type Props = { params: Promise<{ codigo: string; numero: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { codigo, numero } = await params;
  return { title: `Etapa ${numero} · Lote ${codigo}` };
}

type EtapaConDocumentos = Etapa & { evidencias: Documento[] };
type LoteDeEtapa = {
  codigo: string;
  productores: { nombre: string } | null;
  etapas: EtapaConDocumentos[];
};

/** Pantalla de una etapa: borrador con documentos → sellar; o la etapa sellada en lectura. */
export default async function EtapaPage({ params }: Props) {
  const { codigo, numero: n } = await params;
  if (!PATRON_CODIGO_LOTE.test(codigo) || !/^[1-5]$/.test(n)) notFound();
  const numero = Number(n);
  const tipo = TIPOS_ETAPA[numero - 1];

  const supabase = await crearClienteServidor();
  const { data: lote } = await supabase
    .from("lotes")
    .select("codigo, productores(nombre), etapas(*, evidencias(*))")
    .eq("codigo", codigo)
    .maybeSingle<LoteDeEtapa>();
  if (!lote) notFound();

  const etapa = lote.etapas.find((e) => e.orden === numero) ?? null;
  const reglas: EtapaParaReglas[] = lote.etapas.map((e) => ({
    numero: e.orden,
    estado: e.estado,
    txHash: e.tx_hash,
    documentos: e.evidencias.map((d) => ({ tipo: d.tipo_documento ?? "" })),
  }));
  const bloqueo = etapa ? null : puedeGuardarBorrador(numero, reglas);
  const documentos = etapa?.evidencias ?? [];
  const sellada = etapa?.estado === "sellada";

  return (
    <>
      <Link
        href={`/panel/lotes/${codigo}`}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-tenue hover:text-cacao-700"
      >
        <ArrowLeft className="size-4" aria-hidden /> Lote {codigo}
      </Link>
      <PageHeader
        titulo={`Etapa ${numero} · ${ETIQUETAS.tipoEtapa[tipo]}`}
        subtitulo={`${lote.productores?.nombre ?? ""} · ${
          sellada
            ? "Sellada: ya no se puede modificar"
            : "Borrador: guarda los datos, adjunta los documentos y sella"
        }`}
        acciones={
          sellada ? (
            <Badge tono="exito">Sellada</Badge>
          ) : etapa ? (
            <Badge tono="aviso">Borrador</Badge>
          ) : null
        }
      />

      <Pasos codigo={codigo} actual={numero} etapas={lote.etapas} />

      {bloqueo ? (
        <Card className="p-6">
          <p className="font-semibold">{bloqueo}</p>
          {numero > 1 && (
            <ButtonLink href={`/panel/lotes/${codigo}/etapas/${numero - 1}`} className="mt-4">
              Ir a la etapa {numero - 1}
            </ButtonLink>
          )}
        </Card>
      ) : sellada && etapa ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader titulo="Datos sellados" />
              <DatosSellados etapa={etapa} />
            </Card>
            <Card>
              <CardHeader titulo="Documentos sellados" />
              <div className="p-6">
                <DocumentosEtapa
                  etapaId={etapa.id}
                  tipo={tipo}
                  documentos={documentos}
                  editable={false}
                />
              </div>
            </Card>
          </div>
          <Sello etapa={etapa} />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader titulo="Datos de la etapa" />
            <div className="p-6">
              <FormularioEtapa
                codigo={codigo}
                numero={numero}
                tipo={tipo}
                inicial={
                  etapa && { ubicacion: etapa.ubicacion, fecha: etapa.fecha, datos: etapa.datos }
                }
              />
            </div>
          </Card>
          <div className="flex min-w-0 flex-col gap-6">
            <Card>
              <CardHeader titulo="Documentos" />
              <div className="p-6">
                <DocumentosEtapa
                  etapaId={etapa?.id ?? null}
                  tipo={tipo}
                  documentos={documentos}
                  editable
                />
              </div>
            </Card>
            <Card className="p-6">
              <BotonSellar
                etapaId={etapa?.id ?? null}
                modo="sellar"
                faltantes={faltantesObligatorios(
                  tipo,
                  documentos.map((d) => d.tipo_documento ?? ""),
                ).map((d) => d.nombre)}
              />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

/** Las 5 etapas del lote, con su estado y enlace. */
function Pasos({ codigo, actual, etapas }: { codigo: string; actual: number; etapas: Etapa[] }) {
  return (
    <nav aria-label="Etapas del lote" className="mb-6 overflow-x-auto">
      <ol className="flex min-w-max gap-2">
        {TIPOS_ETAPA.map((t, i) => {
          const e = etapas.find((x) => x.orden === i + 1);
          const Icono = e?.estado === "sellada" ? Check : e ? PenLine : null;
          return (
            <li key={t}>
              <Link
                href={`/panel/lotes/${codigo}/etapas/${i + 1}`}
                aria-current={actual === i + 1 ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold",
                  actual === i + 1
                    ? "border-cacao-700 bg-cacao-700 text-white"
                    : "border-borde bg-white text-tenue hover:text-cacao-700",
                )}
              >
                <span
                  className={cn(
                    "grid size-5 place-items-center rounded-full text-[10px]",
                    e?.estado === "sellada"
                      ? "bg-exito-700 text-white"
                      : e
                        ? "bg-aviso-50 text-aviso-700"
                        : "border border-current",
                  )}
                >
                  {Icono ? <Icono className="size-3" aria-hidden /> : i + 1}
                </span>
                {ETIQUETAS.tipoEtapa[t]}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function valorLegible(etapa: Etapa, nombre: string) {
  const campo = CAMPOS_ETAPA[etapa.tipo].find((c) => c.nombre === nombre);
  const v = etapa.datos[nombre];
  if (v === undefined || v === null || v === "") return "—";
  if (campo?.tipo === "seleccion")
    return campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? String(v);
  if (campo?.tipo === "fecha") return formatearFecha(String(v));
  if (typeof v === "number")
    return `${formatearNumero(v)}${campo?.unidad ? ` ${campo.unidad}` : ""}`;
  return String(v);
}

function DatosSellados({ etapa }: { etapa: Etapa }) {
  return (
    <dl className="grid gap-2 p-6 sm:grid-cols-2">
      <Dato etiqueta="Ubicación" valor={etapa.ubicacion} />
      <Dato etiqueta="Fecha y hora" valor={formatearFecha(etapa.fecha)} />
      {CAMPOS_ETAPA[etapa.tipo].map((c) => (
        <Dato key={c.nombre} etiqueta={c.etiqueta} valor={valorLegible(etapa, c.nombre)} />
      ))}
    </dl>
  );
}

function Sello({ etapa }: { etapa: Etapa }) {
  const confirmada = Boolean(etapa.tx_hash && etapa.sellado_en);
  return (
    <Card className="h-fit">
      <CardHeader
        titulo="Sello en blockchain"
        accion={<Lock className="size-4 text-tenue" aria-hidden />}
      />
      <dl className="flex flex-col gap-4 p-6 text-sm">
        <Hash etiqueta="Hash de la etapa anterior" valor={etapa.hash_anterior} />
        <Hash etiqueta="Hash de este registro (SHA-256)" valor={etapa.hash} />
        <div className="grid grid-cols-2 gap-2">
          <Dato etiqueta="Sellada por" valor={etapa.registrado_por ?? "—"} />
          <Dato etiqueta="Sellada el" valor={formatearFecha(etapa.registrado_en)} />
          <Dato etiqueta="Red" valor={RED_BLOCKCHAIN} />
          <Dato etiqueta="Bloque" valor={etapa.bloque ? formatearNumero(etapa.bloque) : "—"} />
        </div>
        {etapa.tx_hash && (
          <a
            href={urlExplorador(etapa.tx_hash)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-exito-700 hover:underline"
          >
            <Link2 className="size-4" aria-hidden /> Ver la transacción en el explorador
          </a>
        )}
        {!confirmada && (
          <>
            <p className="rounded-lg bg-aviso-50 px-3 py-2 text-aviso-700">
              {etapa.tx_hash
                ? "La transacción aún no se confirma."
                : "La etapa se congeló pero el envío a la blockchain falló."}
            </p>
            <BotonSellar etapaId={etapa.id} modo="reintentar" faltantes={[]} />
          </>
        )}
      </dl>
    </Card>
  );
}

function Hash({ etiqueta, valor }: { etiqueta: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-xs text-tenue">{etiqueta}</dt>
      <dd className="mt-1 rounded-lg bg-crema px-3 py-2 font-mono text-xs break-all">
        {valor ?? "—"}
      </dd>
    </div>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-crema px-3 py-2">
      <dt className="text-xs text-tenue">{etiqueta}</dt>
      <dd className="mt-0.5 text-sm font-semibold break-words">{valor}</dd>
    </div>
  );
}

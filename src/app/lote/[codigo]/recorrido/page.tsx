import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Clock,
  ExternalLink,
  FileText,
  Image as Imagen,
  Link2,
  Unlink,
  X,
} from "lucide-react";
import { soloSelladas } from "@/components/publico/datos-pasaporte";
import { Bloque, CabeceraPublica } from "@/components/publico/piezas";
import { VerificarDocumento } from "@/components/publico/verificar-documento";
import { PATRON_CODIGO_LOTE } from "@/lib/qr";
import {
  RED_BLOCKCHAIN,
  abreviarHash,
  urlDireccion,
  urlExplorador,
} from "@/lib/trazabilidad/explorador";
import { datosClave } from "@/lib/trazabilidad/presentacion";
import { verificarLote, type EtapaVerificada } from "@/lib/trazabilidad/servicio";
import { cn, formatearFecha } from "@/lib/utils";
import { ETIQUETAS, TIPOS_ETAPA } from "@/types/dominio";

type Props = { params: Promise<{ codigo: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Recorrido · Lote ${(await params).codigo}`, robots: { index: false } };
}

const sellos = {
  verificado: {
    icono: Check,
    clase: "bg-exito-700 text-white",
    texto: "Verificado",
    tono: "text-exito-700",
  },
  pendiente: {
    icono: Clock,
    clase: "bg-aviso-700 text-white",
    texto: "Sellado en proceso",
    tono: "text-aviso-700",
  },
  alterado: {
    icono: X,
    clase: "bg-error-700 text-white",
    texto: "Alterado",
    tono: "text-error-700",
  },
  cadena_rota: {
    icono: Unlink,
    clase: "bg-error-700 text-white",
    texto: "Cadena rota",
    tono: "text-error-700",
  },
  borrador: { icono: Clock, clase: "bg-borde text-tenue", texto: "Sin sellar", tono: "text-tenue" },
} as const;

/** 06 · Recorrido del lote: la cadena de sellos, etapa por etapa. */
export default async function RecorridoPage({ params }: Props) {
  const { codigo } = await params;
  if (!PATRON_CODIGO_LOTE.test(codigo)) notFound();
  const verificado = await verificarLote(codigo);
  if (!verificado) notFound();

  const { lote, etapas, wallet } = soloSelladas(verificado);
  const ultimaSellada = [...etapas].reverse().find((e) => e.tx_hash);

  return (
    <div className="min-h-dvh">
      <CabeceraPublica>
        <Link
          href={`/lote/${lote.codigo}`}
          className="-ml-2 rounded-lg p-1.5 hover:bg-white"
          aria-label="Volver al pasaporte"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="font-serif text-xl font-semibold">
          Recorrido del lote <span className="text-tenue">{lote.codigo}</span>
        </h1>
      </CabeceraPublica>

      <main className="mx-auto grid max-w-md gap-4 px-4 pt-5 pb-10 lg:max-w-5xl lg:grid-cols-[1fr_22rem] lg:items-start lg:gap-10 lg:px-8 lg:pt-10">
        <div className="flex min-w-0 flex-col gap-4">
          <p className="text-[15px] leading-relaxed text-tenue">
            De la parcela en {lote.productores.region.split(",")[0]} a {lote.destino}. Cada etapa se
            sella en blockchain junto con el hash de la anterior: si alguien cambia una, la cadena
            se rompe desde ahí.
          </p>

          <VerificarDocumento codigo={lote.codigo} />

          <Bloque className="p-5 sm:p-6">
            <ol>
              {TIPOS_ETAPA.map((tipo, i) => {
                const etapa = etapas.find((e) => e.orden === i + 1);
                const previa = etapas.find((e) => e.orden === i);
                const ultima = i === TIPOS_ETAPA.length - 1;
                return (
                  <li key={tipo} className="relative flex gap-4 pb-7 last:pb-0">
                    {!ultima && (
                      <span
                        aria-hidden
                        className={cn(
                          "absolute top-8 bottom-1 left-[13px] w-0.5 rounded-full",
                          etapa ? "bg-exito-700/60" : "bg-borde",
                        )}
                      />
                    )}
                    {etapa ? (
                      <EtapaSellada etapa={etapa} previa={previa ?? null} />
                    ) : (
                      <>
                        <span className="z-[1] grid size-7 shrink-0 place-items-center rounded-full border-2 border-borde bg-white text-xs font-semibold text-tenue">
                          {i + 1}
                        </span>
                        <div>
                          <p className="font-semibold text-tenue">{ETIQUETAS.tipoEtapa[tipo]}</p>
                          <p className="text-sm text-tenue">
                            {tipo === "exportacion"
                              ? `Pendiente. Destino: ${lote.destino}`
                              : "Pendiente"}
                          </p>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ol>
          </Bloque>
        </div>

        {ultimaSellada?.tx_hash && (
          <section className="rounded-2xl bg-cacao-900 p-5 text-sm text-white lg:sticky lg:top-20 lg:mt-12">
            <h2 className="font-serif text-lg font-semibold">Cómo se verifica</h2>
            <ol className="mt-2 mb-4 list-decimal space-y-1.5 pl-5 text-white/75">
              <li>Cada documento tiene su propia huella SHA-256.</li>
              <li>
                Los datos de la etapa, las huellas de sus documentos y el hash de la etapa anterior
                forman un registro; su SHA-256 se graba en {RED_BLOCKCHAIN}.
              </li>
              <li>Al abrir esta página se recalcula todo y se compara con la blockchain.</li>
            </ol>
            <dl className="flex flex-col gap-2">
              <div className="flex justify-between gap-4">
                <dt className="text-white/70">Último hash</dt>
                <dd className="font-mono font-semibold" title={ultimaSellada.hashGuardado ?? ""}>
                  {abreviarHash(ultimaSellada.hashGuardado ?? ultimaSellada.hashActual)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-white/70">Transacción</dt>
                <dd className="font-mono font-semibold">{abreviarHash(ultimaSellada.tx_hash)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-white/70">Red</dt>
                <dd className="font-semibold">{RED_BLOCKCHAIN}</dd>
              </div>
            </dl>
            {wallet && (
              <a
                href={urlDireccion(wallet)}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-xs text-white/60 hover:text-white hover:underline"
              >
                Wallet emisora: {abreviarHash(wallet, 8, 6)}{" "}
                <ExternalLink className="size-3" aria-hidden />
              </a>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

/** El enlace con la etapa anterior: su hash_anterior debe ser el hash de la previa. */
function Enlace({ etapa, previa }: { etapa: EtapaVerificada; previa: EtapaVerificada | null }) {
  if (etapa.version_hash === 1 || !etapa.hashAnterior) return null;
  const esGenesis = etapa.orden === 1;
  const coincide = esGenesis
    ? /^0{64}$/.test(etapa.hashAnterior)
    : previa?.hashGuardado === etapa.hashAnterior;
  return (
    <p
      className={cn(
        "mt-2 inline-flex flex-wrap items-center gap-1.5 rounded-lg px-2 py-1 text-xs",
        coincide ? "bg-exito-50 text-exito-700" : "bg-error-50 text-error-700",
      )}
    >
      {coincide ? (
        <Link2 className="size-3.5" aria-hidden />
      ) : (
        <Unlink className="size-3.5" aria-hidden />
      )}
      <span>Hash anterior</span>
      <code className="font-mono" title={etapa.hashAnterior}>
        {abreviarHash(etapa.hashAnterior, 4, 4)}
      </code>
      <span>
        {esGenesis
          ? "· inicio de la cadena"
          : coincide
            ? `= hash de la etapa ${etapa.orden - 1}`
            : `≠ hash de la etapa ${etapa.orden - 1}`}
      </span>
    </p>
  );
}

function EtapaSellada({
  etapa,
  previa,
}: {
  etapa: EtapaVerificada;
  previa: EtapaVerificada | null;
}) {
  const sello = sellos[etapa.estado];
  const Icono = sello.icono;
  const datos = datosClave(etapa.tipo, etapa.datos);

  return (
    <>
      <span
        className={cn("z-[1] grid size-7 shrink-0 place-items-center rounded-full", sello.clase)}
      >
        <Icono className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="font-semibold">
            {etapa.orden}. {ETIQUETAS.tipoEtapa[etapa.tipo]}
          </p>
          <span className={cn("text-xs font-semibold", sello.tono)}>{sello.texto}</span>
        </div>
        <p className="text-sm text-tenue">
          <time dateTime={etapa.fecha}>{formatearFecha(etapa.fecha)}</time>, {etapa.ubicacion}
          {etapa.registradoPor && ` · registró ${etapa.registradoPor}`}
        </p>

        {datos.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {datos.map((d) => (
              <div key={d.etiqueta} className="flex gap-1.5">
                <dt className="text-tenue">{d.etiqueta}:</dt>
                <dd className="font-medium">{d.valor}</dd>
              </div>
            ))}
          </dl>
        )}

        {etapa.estado !== "verificado" && (
          <p className={cn("mt-1 text-xs font-semibold", sello.tono)}>{etapa.motivo}</p>
        )}

        {etapa.documentos.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {etapa.documentos.map((d) => (
              <li key={d.id}>
                <a
                  href={d.url}
                  target="_blank"
                  rel="noreferrer"
                  download
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs hover:bg-crema",
                    d.alterado ? "border-error-700/40 text-error-700" : "border-borde",
                  )}
                >
                  {d.tipo === "pdf" ? (
                    <FileText className="size-3.5 shrink-0" aria-hidden />
                  ) : (
                    <Imagen className="size-3.5 shrink-0" aria-hidden />
                  )}
                  <span className="min-w-0 flex-1 truncate font-medium">{d.nombre}</span>
                  {d.hash && (
                    <code className="font-mono text-tenue" title={`SHA-256 ${d.hash}`}>
                      {abreviarHash(d.hash, 4, 4)}
                    </code>
                  )}
                  {d.alterado && <span className="font-semibold">alterado</span>}
                </a>
              </li>
            ))}
          </ul>
        )}

        <Enlace etapa={etapa} previa={previa} />

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {etapa.hashGuardado && (
            <span className="text-tenue">
              Hash del registro{" "}
              <code className="font-mono" title={etapa.hashGuardado}>
                {abreviarHash(etapa.hashGuardado, 4, 4)}
              </code>
            </span>
          )}
          {etapa.tx_hash && (
            <a
              href={urlExplorador(etapa.tx_hash)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-exito-700 hover:underline"
            >
              Ver en PolygonScan <ExternalLink className="size-3" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </>
  );
}

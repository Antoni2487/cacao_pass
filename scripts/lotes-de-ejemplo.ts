/**
 * Crea 4 lotes de ejemplo con la cadena de sellos completa: cada etapa con sus
 * datos y sus documentos (PDF generados), sellada en la blockchain configurada.
 *
 *   1. Completo: 5 etapas selladas → verificado.
 *   2. En proceso: 3 selladas y la 4 en borrador (no se publica).
 *   3. Archivo alterado: se reemplaza en Storage la ficha de fermentación.
 *   4. Dato alterado: se cambia la humedad de la etapa de calidad en la base de datos.
 *
 * Los productores llevan la marca de demostración en su historia.
 *
 *   npm run lotes:ejemplo                 crea los lotes (falla si ya existen)
 *   npm run lotes:ejemplo -- --reiniciar  borra los de ejemplo y los vuelve a crear
 *   npm run lotes:ejemplo -- --borrar     solo borra los de ejemplo
 */
import { deflateSync } from "node:zlib";
import { formatEther, parseEther } from "ethers";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import { MARCA_DEMO } from "@/lib/demo";
import { crearClienteAdmin } from "@/lib/supabase/admin";
import { direccionWallet, saldoWallet } from "@/lib/trazabilidad/blockchain";
import { documentosDeEtapa, tipoDocumento } from "@/lib/trazabilidad/catalogo";
import { urlExplorador } from "@/lib/trazabilidad/explorador";
import { RED } from "@/lib/trazabilidad/red";
import {
  guardarBorrador,
  reintentarSellado,
  sellarEtapa,
  subirDocumento,
} from "@/lib/trazabilidad/registro";
import { TIPOS_ETAPA, type TipoEtapa } from "@/types/dominio";

/** Tope de gas por sello con margen (hoy se pagan ~0.006 POL). */
const COSTO_MAXIMO_POR_SELLO = parseEther("0.015");
const MARCA = MARCA_DEMO;

const db = crearClienteAdmin();
const argumentos = new Set(process.argv.slice(2));

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

const DIA_MS = 86_400_000;

/** "AAAA-MM-DD" de hace `dias` días, en Lima. */
function dia(dias: number) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" }).format(
    new Date(Date.now() - dias * DIA_MS),
  );
}

/** "AAAA-MM-DDTHH:mm" (lo que envía el formulario) de hace `dias` días. */
function momento(dias: number, hora = "09:00") {
  return `${dia(dias)}T${hora}`;
}

// ---------------------------------------------------------------------------
// Datos de ejemplo (ficticios)
// ---------------------------------------------------------------------------

interface LoteEjemplo {
  descripcion: string;
  productor: {
    nombre: string;
    tipo: "familia" | "cooperativa" | "asociacion";
    region: string;
    anio_inicio: number;
    historia: string;
  };
  parcela: {
    nombre: string;
    hectareas: number;
    altitud_msnm: number;
    latitud: number;
    longitud: number;
    libre_deforestacion: boolean;
  };
  lote: { variedad: string; peso_kg: number; destino: string; certificaciones: string[] };
  /** Días atrás de la cosecha; el resto de fechas se calcula desde ahí. */
  cosechaHaceDias: number;
  lugares: { parcela: string; beneficio: string; almacen: string; acopio: string };
  kgBaba: number;
  /** Etapas que se sellan (1-5). La siguiente, si existe, queda en borrador. */
  selladas: number;
  alteracion?: "archivo" | "dato";
}

const LOTES: LoteEjemplo[] = [
  {
    descripcion: "completo y verificado",
    productor: {
      nombre: "Familia Huamán Torres",
      tipo: "familia",
      region: "San Martín",
      anio_inicio: 1998,
      historia: `Tres generaciones cultivando cacao fino de aroma en el valle del Huallaga. ${MARCA}`,
    },
    parcela: {
      nombre: "Parcela El Mirador",
      hectareas: 4.5,
      altitud_msnm: 520,
      latitud: -6.4865,
      longitud: -76.3612,
      libre_deforestacion: true,
    },
    lote: {
      variedad: "Fino de aroma",
      peso_kg: 1200,
      destino: "Hamburgo, Alemania",
      certificaciones: ["Orgánico", "Comercio justo"],
    },
    cosechaHaceDias: 40,
    lugares: {
      parcela: "Parcela El Mirador, Lamas, San Martín",
      beneficio: "Módulo de beneficio familiar, Lamas",
      almacen: "Almacén de la cooperativa, Tarapoto",
      acopio: "Centro de acopio Tarapoto",
    },
    kgBaba: 3000,
    selladas: 5,
  },
  {
    descripcion: "en proceso: 3 etapas selladas y la 4 en borrador",
    productor: {
      nombre: "Cooperativa Agraria Selva Central",
      tipo: "cooperativa",
      region: "Junín",
      anio_inicio: 2007,
      historia: `Cooperativa de pequeños productores de Pichanaki y Satipo. ${MARCA}`,
    },
    parcela: {
      nombre: "Sector Alto Kuviriari",
      hectareas: 12,
      altitud_msnm: 780,
      latitud: -10.9271,
      longitud: -74.8742,
      libre_deforestacion: true,
    },
    lote: {
      variedad: "Trinitario",
      peso_kg: 2400,
      destino: "Róterdam, Países Bajos",
      certificaciones: ["Rainforest Alliance"],
    },
    cosechaHaceDias: 22,
    lugares: {
      parcela: "Sector Alto Kuviriari, Pichanaki, Junín",
      beneficio: "Planta de beneficio de la cooperativa, Pichanaki",
      almacen: "Almacén central, La Merced",
      acopio: "Almacén central, La Merced",
    },
    kgBaba: 6000,
    selladas: 3,
  },
  {
    descripcion: "ARCHIVO ALTERADO: se reemplazó la ficha de fermentación",
    productor: {
      nombre: "Asociación Cacao Fino Quillabamba",
      tipo: "asociacion",
      region: "Cusco",
      anio_inicio: 2012,
      historia: `Productores de cacao chuncho nativo en La Convención. ${MARCA}`,
    },
    parcela: {
      nombre: "Parcela Santa Ana",
      hectareas: 3,
      altitud_msnm: 1050,
      latitud: -12.8634,
      longitud: -72.6921,
      libre_deforestacion: true,
    },
    lote: {
      variedad: "Chuncho",
      peso_kg: 800,
      destino: "Tokio, Japón",
      certificaciones: ["Orgánico"],
    },
    cosechaHaceDias: 35,
    lugares: {
      parcela: "Parcela Santa Ana, Quillabamba, Cusco",
      beneficio: "Centro de beneficio de la asociación, Quillabamba",
      almacen: "Almacén de la asociación, Quillabamba",
      acopio: "Centro de acopio Quillabamba",
    },
    kgBaba: 2000,
    selladas: 5,
    alteracion: "archivo",
  },
  {
    descripcion: "DATO ALTERADO: se cambió la humedad en la etapa de calidad",
    productor: {
      nombre: "Familia Ccahuana Quispe",
      tipo: "familia",
      region: "Amazonas",
      anio_inicio: 2004,
      historia: `Cacao nativo de Bagua cultivado bajo sombra de bosque. ${MARCA}`,
    },
    parcela: {
      nombre: "Parcela Copallín",
      hectareas: 2.8,
      altitud_msnm: 640,
      latitud: -5.6712,
      longitud: -78.4231,
      libre_deforestacion: true,
    },
    lote: {
      variedad: "Nativo de Bagua",
      peso_kg: 950,
      destino: "Zúrich, Suiza",
      certificaciones: ["Orgánico"],
    },
    cosechaHaceDias: 30,
    lugares: {
      parcela: "Parcela Copallín, Bagua, Amazonas",
      beneficio: "Módulo de beneficio comunal, Copallín",
      almacen: "Almacén de la asociación, Bagua Grande",
      acopio: "Centro de acopio Bagua Grande",
    },
    kgBaba: 2400,
    selladas: 5,
    alteracion: "dato",
  },
];

const TOTAL_SELLOS = LOTES.reduce((suma, l) => suma + l.selladas, 0);

/**
 * Formulario de cada etapa, como lo enviaría el panel. Respeta los valores de
 * referencia (fermentación de 6 días, secado de 8, humedad 7.5 % y 7 %).
 */
function formularioDeEtapa(
  ej: LoteEjemplo,
  codigo: string,
  numero: number,
): Record<string, string> {
  const c = ej.cosechaHaceDias;
  const kgSecos = Math.round(ej.kgBaba * 0.38);
  switch (TIPOS_ETAPA[numero - 1]) {
    case "cosecha":
      return {
        ubicacion: ej.lugares.parcela,
        fecha: momento(c - 1, "16:00"),
        fecha_cosecha: dia(c),
        fecha_quiebra: dia(c - 1),
        kg_baba: String(ej.kgBaba),
      };
    case "fermentacion":
      return {
        ubicacion: ej.lugares.beneficio,
        fecha: momento(c - 7, "08:00"),
        fecha_inicio: dia(c - 1),
        fecha_fin: dia(c - 7),
        metodo: "cajon",
        kg_masa: String(ej.kgBaba),
        remociones: "5",
        temp_max_c: "47",
      };
    case "secado":
      return {
        ubicacion: ej.lugares.beneficio,
        fecha: momento(c - 15, "17:00"),
        fecha_inicio: dia(c - 7),
        fecha_fin: dia(c - 15),
        metodo: "solar",
        humedad_final_pct: "7.5",
        kg_secos: String(kgSecos),
      };
    case "calidad":
      return {
        ubicacion: ej.lugares.almacen,
        fecha: momento(c - 17, "10:30"),
        pct_fermentados: "82",
        pct_violetas: "12",
        pct_pizarrosos: "2",
        pct_mohosos: "1",
        humedad_pct: "7",
        peso_100_granos_g: "135",
        cadmio_mg_kg: "0.42",
        almacen: ej.lugares.almacen,
        envase: "yute",
      };
    case "exportacion":
      return {
        ubicacion: "Puerto del Callao",
        fecha: momento(c - 20, "14:00"),
        centro_acopio: ej.lugares.acopio,
        transportista: "Transportes Andinos S.A.C.",
        guia_remision: `T001-${codigo.slice(-4)}`,
        exportador: "CacaoPass Export S.A.C. (ejemplo)",
        destino: ej.lote.destino,
        partida_arancelaria: "1801.00.00",
        contenedor: `MSKU${codigo.replace(/\D/g, "").slice(-7)}`,
      };
  }
}

// ---------------------------------------------------------------------------
// Documentos de ejemplo
// ---------------------------------------------------------------------------

/** PDF de una página con el nombre del documento, el lote y "Documento de ejemplo". */
async function pdfDeEjemplo(tipoDoc: string, codigo: string, extra = "") {
  const td = tipoDocumento(tipoDoc)!;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${td.nombre} · ${codigo}`);
  const pagina = pdf.addPage([595, 842]);
  const fuente = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cacao = rgb(0.42, 0.23, 0.13);

  pagina.drawRectangle({ x: 0, y: 782, width: 595, height: 60, color: cacao });
  pagina.drawText("CacaoPass", { x: 48, y: 805, size: 20, font: negrita, color: rgb(1, 1, 1) });
  pagina.drawText(td.nombre, { x: 48, y: 720, size: 22, font: negrita, color: cacao });
  const lineas = [
    `Lote: ${codigo}`,
    `Emisor: ${td.emisor}`,
    `Emitido: ${new Date().toLocaleDateString("es-PE", { timeZone: "America/Lima" })}`,
    extra,
  ].filter(Boolean);
  lineas.forEach((texto, i) =>
    pagina.drawText(texto, { x: 48, y: 680 - i * 22, size: 12, font: fuente }),
  );
  pagina.drawText("Documento de ejemplo", {
    x: 120,
    y: 380,
    size: 44,
    font: negrita,
    color: rgb(0.85, 0.8, 0.75),
    rotate: degrees(30),
  });
  return new File([new Uint8Array(await pdf.save())], `${tipoDoc}-${codigo}.pdf`, { type: "application/pdf" });
}

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Buffer) {
  let c = 0xffffffff;
  for (const b of bytes) c = TABLA_CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function trozo(tipo: string, datos: Buffer) {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, "ascii"), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** "Foto" de cosecha: un PNG de 320×200 con franjas de color cacao (única por lote). */
function fotoDeEjemplo(codigo: string) {
  const ancho = 320;
  const alto = 200;
  const semilla = [...codigo].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const filas = Buffer.alloc((ancho * 3 + 1) * alto);
  for (let y = 0; y < alto; y++) {
    const fila = y * (ancho * 3 + 1);
    for (let x = 0; x < ancho; x++) {
      const franja = Math.floor((x + y + semilla) / 24) % 3;
      const color = [
        [107, 58, 34],
        [200, 144, 30],
        [47, 107, 58],
      ][franja];
      filas.set(color, fila + 1 + x * 3);
    }
  }
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    trozo("IHDR", cabecera),
    trozo("IDAT", deflateSync(filas)),
    trozo("IEND", Buffer.alloc(0)),
  ]);
  return new File([png], `cosecha-${codigo}.png`, { type: "image/png" });
}

/** Documentos de una etapa: todos los obligatorios, y la foto en la cosecha. */
async function documentosDeEjemplo(tipo: TipoEtapa, codigo: string) {
  const archivos: { tipoDoc: string; archivo: File }[] = [];
  for (const td of documentosDeEtapa(tipo).filter((d) => d.obligatorio)) {
    archivos.push({ tipoDoc: td.id, archivo: await pdfDeEjemplo(td.id, codigo) });
  }
  if (tipo === "cosecha")
    archivos.push({ tipoDoc: "foto_cosecha", archivo: fotoDeEjemplo(codigo) });
  return archivos;
}

// ---------------------------------------------------------------------------
// Pasos
// ---------------------------------------------------------------------------

async function productoresDeEjemplo() {
  const { data } = await db
    .from("productores")
    .select("id")
    .in(
      "nombre",
      LOTES.map((l) => l.productor.nombre),
    )
    .throwOnError();
  return (data ?? []).map((p) => p.id as string);
}

async function borrarEjemplos() {
  const productores = await productoresDeEjemplo();
  if (productores.length === 0) return 0;

  const { data: lotes } = await db
    .from("lotes")
    .select("id, etapas(id, evidencias(ruta))")
    .in("productor_id", productores)
    .throwOnError();
  const filas = (lotes ?? []) as {
    id: string;
    etapas: { evidencias: { ruta: string | null }[] }[];
  }[];
  const idsLotes = filas.map((l) => l.id);
  const rutas = filas.flatMap((l) =>
    l.etapas.flatMap((e) => e.evidencias.flatMap((d) => (d.ruta ? [d.ruta] : []))),
  );

  // Orden por las claves foráneas: etapas (y sus evidencias en cascada) → lotes →
  // productores. Los sellos en blockchain quedan: son permanentes.
  if (idsLotes.length) {
    await db.from("etapas").delete().in("lote_id", idsLotes).throwOnError();
    await db.from("lotes").delete().in("id", idsLotes).throwOnError();
  }
  await db.from("productores").delete().in("id", productores).throwOnError();
  if (rutas.length) {
    const { error } = await db.storage.from("evidencias").remove(rutas);
    if (error) console.warn(`No se pudieron borrar algunos archivos: ${error.message}`);
  }
  return idsLotes.length;
}

async function responsable() {
  const { data } = await db
    .from("usuarios")
    .select("id, nombre, rol")
    .order("rol") // "admin" va antes que "operador"
    .limit(1)
    .maybeSingle()
    .throwOnError();
  if (!data) {
    throw new Error("No hay usuarios en el panel. Crea uno (docs/03-guia-de-instalacion.md).");
  }
  return data as { id: string; nombre: string };
}

async function comprobarSaldo() {
  const saldo = await saldoWallet();
  const necesario = COSTO_MAXIMO_POR_SELLO * BigInt(TOTAL_SELLOS);
  console.log(`Wallet    : ${direccionWallet()}`);
  console.log(`Red       : ${RED.nombre}`);
  console.log(
    `Saldo     : ${formatEther(saldo)} POL (se necesitan hasta ${formatEther(necesario)} para ${TOTAL_SELLOS} sellos)`,
  );
  if (saldo < necesario) {
    throw new Error(
      `Saldo insuficiente para ${TOTAL_SELLOS} sellos. Carga POL en la wallet y vuelve a intentar.`,
    );
  }
}

/** Reintenta las etapas selladas que no confirmaron dentro de la petición. */
async function esperarConfirmaciones(loteId: string) {
  for (let intento = 0; intento < 4; intento++) {
    const { data } = await db
      .from("etapas")
      .select("id")
      .eq("lote_id", loteId)
      .eq("estado", "sellada")
      .is("sellado_en", null)
      .throwOnError();
    if (!data?.length) return true;
    for (const { id } of data) await reintentarSellado(id).catch(() => null);
  }
  return false;
}

async function crearLote(ej: LoteEjemplo, usuario: { id: string; nombre: string }) {
  const { data: productor } = await db
    .from("productores")
    .insert(ej.productor)
    .select("id")
    .single()
    .throwOnError();
  const { data: parcela } = await db
    .from("parcelas")
    .insert({ ...ej.parcela, productor_id: productor.id })
    .select("id")
    .single()
    .throwOnError();
  const { data: lote } = await db
    .from("lotes")
    .insert({
      ...ej.lote,
      productor_id: productor.id,
      parcela_id: parcela.id,
      fecha_cosecha: dia(ej.cosechaHaceDias),
    })
    .select("id, codigo")
    .single()
    .throwOnError();
  const codigo = lote.codigo as string;

  console.log(`\n${codigo} · ${ej.productor.nombre} (${ej.descripcion})`);

  const ultima = Math.min(ej.selladas + 1, 5);
  for (let numero = 1; numero <= ultima; numero++) {
    const tipo = TIPOS_ETAPA[numero - 1];
    const etapa = await guardarBorrador(codigo, numero, formularioDeEtapa(ej, codigo, numero), {
      id: usuario.id,
      email: "",
    });

    if (numero > ej.selladas) {
      // Borrador a medias: solo la prueba de corte, sin el análisis de cadmio.
      await subirDocumento(etapa.id, "prueba_corte", await pdfDeEjemplo("prueba_corte", codigo));
      console.log(`  … ${numero}. ${tipo.padEnd(13)} en borrador (no se publica)`);
      break;
    }

    for (const { tipoDoc, archivo } of await documentosDeEjemplo(tipo, codigo)) {
      await subirDocumento(etapa.id, tipoDoc, archivo);
    }
    const resultado = await sellarEtapa(etapa.id, usuario.nombre);
    if (resultado.errorSellado || !resultado.txHash) {
      throw new Error(
        `${tipo}: ${resultado.errorSellado}\nLa etapa quedó congelada; reintenta el sellado ` +
          "desde el panel o corre el script con --reiniciar.",
      );
    }
    console.log(`  ✓ ${numero}. ${tipo.padEnd(13)} ${urlExplorador(resultado.txHash)}`);
  }

  if (!(await esperarConfirmaciones(lote.id))) {
    console.log(
      "  … algunas etapas aún esperan confirmación; la verificación las completará sola.",
    );
  }

  if (ej.alteracion === "archivo") await alterarArchivo(lote.id, codigo);
  if (ej.alteracion === "dato") await alterarDato(lote.id);
  return codigo;
}

/** Reemplaza en Storage la ficha de fermentación sellada (misma ruta, otro contenido). */
async function alterarArchivo(loteId: string, codigo: string) {
  const { data } = await db
    .from("evidencias")
    .select("ruta, etapas!inner(lote_id, orden)")
    .eq("tipo_documento", "ficha_fermentacion")
    .eq("etapas.lote_id", loteId)
    .single()
    .throwOnError();
  const ruta = (data as { ruta: string }).ruta;
  const falsa = await pdfDeEjemplo(
    "ficha_fermentacion",
    codigo,
    "Fermentación: 3 días (corregido)",
  );
  const { error } = await db.storage
    .from("evidencias")
    .upload(ruta, falsa, { contentType: "application/pdf", upsert: true });
  if (error) throw error;
  console.log("  ⚠ Se reemplazó el PDF de la ficha de fermentación (etapa 2) sin volver a sellar");
}

/** Cambia la humedad de la etapa de calidad directo en la base de datos. */
async function alterarDato(loteId: string) {
  const { data: etapa } = await db
    .from("etapas")
    .select("id, datos")
    .eq("lote_id", loteId)
    .eq("tipo", "calidad")
    .single()
    .throwOnError();
  const datos = etapa.datos as Record<string, unknown>;
  const nueva = 6.2;
  console.log(
    `  ⚠ Se cambió calidad.humedad_pct: ${datos.humedad_pct} → ${nueva} en la base de datos, sin volver a sellar`,
  );
  await db
    .from("etapas")
    .update({ datos: { ...datos, humedad_pct: nueva } })
    .eq("id", etapa.id)
    .throwOnError();
}

// ---------------------------------------------------------------------------

async function main() {
  if (argumentos.has("--borrar") || argumentos.has("--reiniciar")) {
    const borrados = await borrarEjemplos();
    console.log(`Se borraron ${borrados} lotes de ejemplo.`);
    if (argumentos.has("--borrar")) return;
  } else if ((await productoresDeEjemplo()).length > 0) {
    console.log("Los lotes de ejemplo ya existen. Usa --reiniciar para volver a crearlos.");
    return;
  }

  await comprobarSaldo();
  const usuario = await responsable();
  console.log(`Responsable de las etapas: ${usuario.nombre}`);

  const codigos: string[] = [];
  for (const ejemplo of LOTES) codigos.push(await crearLote(ejemplo, usuario));

  const sitio = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  console.log("\nListo. Páginas públicas (las mismas que abre el QR):");
  codigos.forEach((codigo, i) => {
    console.log(`  ${sitio}/lote/${codigo}   ${LOTES[i].descripcion}`);
  });
  console.log(`\nSaldo restante: ${formatEther(await saldoWallet())} POL`);
}

main().catch((error) => {
  console.error(`\n✗ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});

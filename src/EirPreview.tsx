import { useEffect, useMemo, useRef, useState } from 'react';
import { SAMPLE_PHOTOS, VISUAL_POINTS_DRY, VISUAL_POINTS_REEFER, VISUAL_POINTS_REEFER_FRONT_SUBS } from './samplePhotos';

/* ------------------------------------------------------------------ */
/* Mapeo: tipo de daño -> nombre humano                                */
/* ------------------------------------------------------------------ */
const DAMAGE_TYPE_LABEL: Record<string, string> = {
  HO: 'Hueco',
  H: 'Hueco',
  C: 'Corte',
  CD: 'Hendidura / Corte',
  IR: 'Roto / Irregular',
  D: 'Hendidura',
  B: 'Doblado',
  F: 'Fisura',
  S: 'Manchado',
  M: 'Faltante',
};

/**
 * Devuelve 2 fotos representativas para un daño según su componente.
 * Reusa las muestras de inspección para mostrar segmentos con imágenes reales.
 */
function pickDamagePhotos(componente: string, idx: number): string[] {
  const c = componente.toUpperCase();
  if (c.startsWith('POC') || c.startsWith('PNL')) return [SAMPLE_PHOTOS.right[1] ?? SAMPLE_PHOTOS.right[0], SAMPLE_PHOTOS.right[2] ?? SAMPLE_PHOTOS.right[0]];
  if (c.startsWith('TFF')) return [SAMPLE_PHOTOS.floor[0], SAMPLE_PHOTOS.subfloor[0] ?? SAMPLE_PHOTOS.floor[0]];
  if (c.startsWith('RIV')) return [SAMPLE_PHOTOS.door[0], SAMPLE_PHOTOS.door[1] ?? SAMPLE_PHOTOS.door[0]];
  if (c.startsWith('RF')) return [SAMPLE_PHOTOS.roof[0], SAMPLE_PHOTOS.roof[2] ?? SAMPLE_PHOTOS.roof[0]];
  if (c.startsWith('DR')) return [SAMPLE_PHOTOS.door[0], SAMPLE_PHOTOS.door[1] ?? SAMPLE_PHOTOS.door[0]];
  const pool = [...SAMPLE_PHOTOS.right, ...SAMPLE_PHOTOS.left, ...SAMPLE_PHOTOS.door];
  return [pool[idx % pool.length], pool[(idx + 1) % pool.length]];
}

/* ------------------------------------------------------------------ */
/* Datos exactos del EIR (orden y nombres conservados del PDF)        */
/* ------------------------------------------------------------------ */

type Damage = {
  /** Código corto del tipo de daño (HO, IR, CD, F, B, S, M, D…). */
  tipoDano: string;
  componente: string;
  reparacion: string;
  ubicacion: string;
  largo: string;
  ancho: string;
  area: string;
  longitud: string;
  cargo: string;
  cantidad: string;
};

type Seal = { tipo: string; sello: string };

type EirData = {
  eirNumber: string;
  movementType: 'Importación' | 'Exportación';
  fechaEntrada: string;
  codigoContenedor: string;
  deposito: string;
  tipoContenedor: string;
  importador: string;
  naviera: string;
  empresaTransporte: string;
  vehiculo: string;
  estadoContenedor: string;
  clase: string;
  sietePuntos: 'SI' | 'NO';
  tipoGate: string;
  nave: string;
  booking: string;
  tipoDano: string;
  observaciones: string;
  anioFabricacion: string;
  fechaImpresion: string;
  ultimoLavado: string;
  tipoRefrigerado: string;
  estadoInspeccion: string;
  nivelDano: string;
  sellos: Seal[];
  inspeccion: {
    maxGross: string;
    tare: string;
    payload: string;
    fabricacion: string;
  };
  damages: Damage[];
  chofer: { nombre: string; cedula: string };
  inspector: { nombre: string; cedula: string; fechaFirma: string };
  anexo: string[];
};

const SAMPLE: EirData = {
  eirNumber: '1125534',
  movementType: 'Importación',
  fechaEntrada: '08/05/2026 05:19',
  codigoContenedor: 'ONEU6417744',
  deposito: 'RFS 3',
  tipoContenedor: '40HC',
  importador: 'INDUSTRIAL Y COMERCIAL MMONTANERO S.A.',
  naviera: 'ONE',
  empresaTransporte: 'COMPAÑIA DE TRANSPORTE PESADO SELECTRUCK S.A.',
  vehiculo: 'PZO-0579',
  estadoContenedor: 'OPERATIVO',
  clase: 'ABB',
  sietePuntos: 'SI',
  tipoGate: 'GATE IN',
  nave: 'ORINOCO 2010S',
  booking: 'BK-EC-208744',
  tipoDano: 'OPERATIVO',
  observaciones: 'residuo polvo balsa',
  anioFabricacion: '2025',
  fechaImpresion: '08 DE MAYO DEL 2026 - 05:44 A. M.',
  ultimoLavado: 'LAVADO ESPECIAL—',
  tipoRefrigerado: 'DEFAULT',
  estadoInspeccion: 'OPERATIVO',
  nivelDano: 'OPERATIVO',
  sellos: [],
  inspeccion: {
    maxGross: '32500.00',
    tare: '3700.00',
    payload: '28800.00',
    fabricacion: '2025',
  },
  damages: [],
  chofer: { nombre: 'Edwin Molina', cedula: '0502667322' },
  inspector: {
    nombre: 'Luis Macías',
    cedula: '1714562389',
    fechaFirma: '08/05/2026 05:23',
  },
  anexo: [],
};

/**
 * Sellos colocados al cerrar el contenedor en una exportación.
 * Aplica solo cuando el movimiento es Exportación (en Importación llega vacío).
 */
const EXPORT_SEALS: Seal[] = [
  { tipo: 'CABLE',            sello: 'ONE-CB-0085421' },
  { tipo: 'PLASTICO',         sello: 'ONE-PL-0098774' },
  { tipo: 'KIT DE SEGURIDAD', sello: 'KIT-SEG-001245' },
];

/**
 * Segmento único de "Fotos de Lavado" para el Anexo Fotográfico del EIR
 * en Exportación — un solo bloque general con varias fotos.
 */
const WASH_BLOCKS: { id: string; label: string; photos: string[] }[] = [
  {
    id: 'wash',
    label: 'Lavado',
    photos: [
      SAMPLE_PHOTOS.right[0],
      SAMPLE_PHOTOS.left[0],
      SAMPLE_PHOTOS.front[0],
      SAMPLE_PHOTOS.floor[0],
      SAMPLE_PHOTOS.subfloor[0],
      SAMPLE_PHOTOS.roof[0],
    ],
  },
];

/** Componentes de Machine en el anexo (RFS 1 · importación y exportación). */
const MACHINE_SUBS: { id: string; label: string; partePresente: 'Sí' | 'No'; photos: string[] }[] = [
  { id: 'm-coil',   label: 'Coil Condenser',       partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[0]] },
  { id: 'm-plug',   label: 'Plug',                 partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[1]] },
  { id: 'm-comp',   label: 'Compresor — FC',       partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[2]] },
  { id: 'm-cable',  label: 'Cable',                partePresente: 'No', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.left[0]] },
  { id: 'm-puerto', label: 'Puerto Panel',         partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.left[1]] },
  { id: 'm-micro',  label: 'Micro',                partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.left[2]] },
  { id: 'm-otros',  label: 'Otros · Filtro de aire', partePresente: 'Sí', photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[0]] },
];

/** Tapas de acceso a motores evaporadores (RFS 1 · importación y exportación). */
const TAPA_SUBS: { id: string; label: string; sello: 'Sí' | 'No'; photos: string[] }[] = [
  { id: 'tap-l', label: 'Tapa Left',  sello: 'Sí', photos: [SAMPLE_PHOTOS.door[0], SAMPLE_PHOTOS.door[1]] },
  { id: 'tap-r', label: 'Tapa Right', sello: 'Sí', photos: [SAMPLE_PHOTOS.door[1], SAMPLE_PHOTOS.door[0]] },
];

const DAMAGE_CODES: { code: string; name: string }[] = [
  { code: 'H', name: 'Hueco' },
  { code: 'C', name: 'Corte' },
  { code: 'D', name: 'Hendidura' },
  { code: 'B', name: 'Doblado' },
  { code: 'F', name: 'Fisura' },
  { code: 'S', name: 'Manchado' },
  { code: 'M', name: 'Faltante' },
];

/** Rayados importación (siluetas). Exportación: `export-rayado-*.png` en public. */
const SCRATCH_IMAGES_IMPORT: { label: string; src: string }[] = [
  { label: 'Frente · Izquierdo · Piso',    src: '/img/scratch/izquierda.png' },
  { label: 'Techo · Derecho · Sello',      src: '/img/scratch/derecho.png' },
  { label: 'Puerta · Tapones · Subfloor',  src: '/img/scratch/puerta.png' },
];

const SCRATCH_IMAGES_EXPORT: { label: string; src: string }[] = [
  { label: 'Frente · Izquierdo · Piso',    src: '/img/scratch/export-rayado-izquierda.png' },
  { label: 'Techo · Derecho · Sello',      src: '/img/scratch/export-rayado-derecha.png' },
  { label: 'Puerta · Tapones · Subfloor',  src: '/img/scratch/export-rayado-puerta.png' },
];

const PARTES_PRESENTES: { label: string; value: string }[] = [
  { label: 'CoilCondenser', value: 'SI' },
  { label: 'Compresor',     value: 'SI' },
  { label: 'Plug',          value: 'SI' },
  { label: 'Cable',         value: 'SI' },
  { label: 'Micro',         value: 'SI' },
  { label: 'PuertaPanel',   value: 'SI' },
];

/**
 * Sellos de Tapas de Ventoleras — relacionado al campo
 * "Tapa de acceso a motores evaporadores" del Anexo Fotográfico.
 * Reporta si la tapa derecha e izquierda tienen su sello colocado.
 */
const SELLOS_TAPAS_VENTOLERAS: { label: string; value: 'SI' | 'NO' }[] = [
  { label: 'Derecho',   value: 'SI' },
  { label: 'Izquierdo', value: 'SI' },
];

const REEFER_SETTINGS: { label: string; value: string; unit?: string }[] = [
  { label: 'CelTemperature',     value: '13.50' },
  { label: 'FarTemperature',     value: '56.30' },
  { label: 'HumiditySetting',    value: '0.00' },
  { label: 'VentilationSetting', value: '53', unit: 'cbm' },
  { label: 'O2Setting',          value: '0.00' },
  { label: 'CO2Setting',         value: '0.00' },
];

/** Daños tomados del PDF de muestra (TCLU1358846 — DAÑO 2). */
const SAMPLE_DAMAGES: Damage[] = [
  { tipoDano: 'HO', componente: 'POC',   reparacion: 'PX', ubicacion: 'TL10', largo: '25.00', ancho: '25.00', area: '625.00', longitud: '0.00', cargo: 'Linea', cantidad: '2.00'  },
  { tipoDano: 'IR', componente: 'TFF',   reparacion: 'RP', ubicacion: 'FB23', largo: '0.00',  ancho: '0.00',  area: '0.00',   longitud: '0.00', cargo: 'Linea', cantidad: '1.00'  },
  { tipoDano: 'CD', componente: 'TFF-B', reparacion: 'RP', ubicacion: 'FB23', largo: '0.00',  ancho: '0.00',  area: '0.00',   longitud: '0.00', cargo: 'Linea', cantidad: '2.00'  },
  { tipoDano: 'CD', componente: 'RIV-1', reparacion: 'RP', ubicacion: 'FB23', largo: '0.00',  ancho: '0.00',  area: '0.00',   longitud: '0.00', cargo: 'Linea', cantidad: '12.00' },
];

/* ------------------------------------------------------------------ */
/* Atoms                                                               */
/* ------------------------------------------------------------------ */

function StatusTag({ value }: { value: string }) {
  const v = value.toUpperCase();
  const tone =
    v.includes('NO OPERA') || v.includes('DAÑO') || v.includes('SEVERO') ? 'danger' :
    v.includes('REPARAD') ? 'info' :
    v.includes('OPERATIV') ? 'ok' :
    v.includes('PENDIENTE') || v.includes('ATENC') ? 'warn' : 'neutral';
  return <span className={`eir-tag tone-${tone}`}>{value}</span>;
}

/* ------------------------------------------------------------------ */
/* Modal del EIR (estilo documental)                                  */
/* ------------------------------------------------------------------ */

export default function EirPreview({
  open,
  onClose,
  isReefer = false,
  hasDamage = false,
  isImport = true,
  /** Se incrementa al pulsar «Descargar EIR» en el reporte; abre impresión automática (misma escala que el botón PDF). */
  printGeneration = 0,
}: {
  open: boolean;
  onClose: () => void;
  /** Si true, muestra columnas de Partes Presentes y Reefer Settings junto al contenedor. */
  isReefer?: boolean;
  /** Si true, muestra la tabla de "OBSERVACIONES SOBRE LOS EQUIPOS" llena con daños. */
  hasDamage?: boolean;
  /** Si true (Importación), oculta el card de "Reefer Settings". */
  isImport?: boolean;
  printGeneration?: number;
}) {
  /**
   * Tipo Refrigerado:
   * - Dry (RFS 3) → "DRY"
   * - Reefer (RFS 1) sin daños → "NORMAL"
   * - Reefer (RFS 1) con daños → "CA" (Controlled Atmosphere)
   */
  const tipoRefrigerado = isReefer ? (hasDamage ? 'CA' : 'NORMAL') : 'DRY';

  /**
   * Nivel Daño:
   * - Sin daños → "OPERATIVO"
   * - 1-2 daños → "DAÑO 1"  (leve)
   * - 3-5 daños → "DAÑO 2"  (medio)
   * - 6+ daños  → "DAÑO 3"  (severo)
   */
  const nivelDano = !hasDamage
    ? 'OPERATIVO'
    : SAMPLE_DAMAGES.length <= 2
      ? 'DAÑO 1'
      : SAMPLE_DAMAGES.length <= 5
        ? 'DAÑO 2'
        : 'DAÑO 3';
  /**
   * Estado Inspección:
   * - Importación + daños → "NO OPERATIVO" (contenedor entró con daños sin reparar)
   * - Exportación + daños → "REPARADO"     (contenedor sale ya reparado, listo para embarque)
   * - Sin daños           → "OPERATIVO"
   */
  const estadoInspeccion = hasDamage
    ? (isImport ? 'NO OPERATIVO' : 'REPARADO')
    : 'OPERATIVO';

  /**
   * Tipo Gate:
   * - Importación → "GATE IN"  (ingreso del contenedor al depósito)
   * - Exportación → "GATE OUT" (salida del contenedor del depósito)
   */
  const tipoGate = isImport ? 'GATE IN' : 'GATE OUT';

  /**
   * Depósito:
   * - Reefer → "RFS 1"
   * - Dry    → "RFS 3"
   */
  const deposito = isReefer ? 'RFS 1' : 'RFS 3';

  /**
   * Tipo de Contenedor:
   * - Reefer (RFS 1) + sin daños → "40RC"   (Reefer Standard)
   * - Reefer (RFS 1) + con daños → "40RCA"  (Reefer Controlled Atmosphere)
   * - Dry    (RFS 3)             → "40HC"   (Dry High Cube, conserva el tipo original)
   */
  const tipoContenedor = isReefer ? (hasDamage ? '40RCA' : '40RC') : SAMPLE.tipoContenedor;

  const data = useMemo(
    () => ({
      ...SAMPLE,
      movementType: isImport ? ('Importación' as const) : ('Exportación' as const),
      tipoRefrigerado,
      nivelDano,
      estadoInspeccion,
      tipoGate,
      deposito,
      tipoContenedor,
      damages: isImport && hasDamage ? SAMPLE_DAMAGES : [],
      sellos: isImport ? [] : EXPORT_SEALS,
    }),
    [hasDamage, isImport, tipoRefrigerado, nivelDano, estadoInspeccion, tipoGate, deposito, tipoContenedor],
  );
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const lastAutoPrintId = useRef(0);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  /**
   * Puntos de inspección del Anexo Fotográfico.
   * Los hallazgos de daño quedan en "Fotos de Daños" / observaciones, no como estado en cada foto.
   */
  const visualPoints = useMemo(
    () =>
      (isReefer ? VISUAL_POINTS_REEFER : VISUAL_POINTS_DRY).map((p) => ({
        ...p,
        status: 'ok' as const,
      })),
    [isReefer],
  );

  /** Sub-componentes del Front Panel de Reefer (después de los 8 puntos en el EIR). */
  const scratchImages = useMemo(
    () => (isImport ? SCRATCH_IMAGES_IMPORT : SCRATCH_IMAGES_EXPORT),
    [isImport],
  );

  const partesPresentesRows = useMemo(
    () => (isImport ? PARTES_PRESENTES : PARTES_PRESENTES.filter((p) => p.label !== 'Micro')),
    [isImport],
  );

  const machineSubsForEir = useMemo(
    () => (isImport ? MACHINE_SUBS : MACHINE_SUBS.filter((m) => m.id !== 'm-micro')),
    [isImport],
  );

  const reeferFrontPanelPoints = useMemo(
    () =>
      VISUAL_POINTS_REEFER_FRONT_SUBS.map((p) => ({
        ...p,
        status: 'ok' as const,
      })),
    [],
  );

  /**
   * Zoom solo al imprimir/PDF sobre la hoja 1 (cabecera → firmas): una sola página A4
   * manteniendo la misma estructura visual; el anexo fotográfico va aparte.
   */
  const sheetPrintZoom = useMemo(() => {
    let z = isReefer ? (hasDamage ? 0.56 : 0.62) : 0.66;
    if (!isImport) z -= 0.02;
    return Math.max(0.5, Math.round(z * 1000) / 1000);
  }, [isReefer, hasDamage, isImport]);

  useEffect(() => {
    if (!open) return;

    const applyPrintZoom = () => {
      const el = sheetRef.current;
      if (!el) return;
      el.style.setProperty('--eir-print-sheet-zoom', String(sheetPrintZoom));
    };

    const clearPrintZoom = () => {
      const el = sheetRef.current;
      if (!el) return;
      el.style.removeProperty('--eir-print-sheet-zoom');
    };

    window.addEventListener('beforeprint', applyPrintZoom);
    window.addEventListener('afterprint', clearPrintZoom);
    return () => {
      window.removeEventListener('beforeprint', applyPrintZoom);
      window.removeEventListener('afterprint', clearPrintZoom);
      clearPrintZoom();
    };
  }, [open, sheetPrintZoom]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightbox) setLightbox(null);
        else onClose();
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=')) { e.preventDefault(); setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2))); }
      if ((e.ctrlKey || e.metaKey) && e.key === '-')                    { e.preventDefault(); setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2))); }
      if ((e.ctrlKey || e.metaKey) && e.key === '0')                    { e.preventDefault(); setZoom(1); }
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose, lightbox]);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  /** «Descargar EIR» en el reporte: abre el diálogo de impresión del navegador (misma apariencia que la previsualización). */
  useEffect(() => {
    if (!open || printGeneration === 0) return;
    if (printGeneration <= lastAutoPrintId.current) return;
    lastAutoPrintId.current = printGeneration;

    let cancelled = false;
    const run = async () => {
      try {
        await document.fonts?.load('700 28px "Caveat"');
        await document.fonts?.load('500 14px "JetBrains Mono"');
        await document.fonts?.ready;
      } catch { /* ignore */ }
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      await new Promise<void>((r) => requestAnimationFrame(() => r()));
      if (cancelled) return;
      window.print();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, printGeneration]);

  if (!open) return null;

  const onPrint = async () => {
    try {
      await document.fonts?.load('700 28px "Caveat"');
      await document.fonts?.load('500 14px "JetBrains Mono"');
      await document.fonts?.ready;
    } catch { /* ignore */ }
    window.print();
  };
  const onFullscreen = async () => {
    const el = dialogRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) await el.requestFullscreen();
      else await document.exitFullscreen();
    } catch { /* ignore */ }
  };

  return (
    <div className="eir-backdrop" role="dialog" aria-modal="true" aria-labelledby="eir-title" onClick={onClose}>
      <div ref={dialogRef} className={`eir-dialog ${isFullscreen ? 'fs' : ''}`} onClick={(e) => e.stopPropagation()}>
        {/* Toolbar */}
        <div className="eir-toolbar">
          <div className="eir-toolbar-left">
            <span className="eir-toolbar-pill">EIR #{data.eirNumber}</span>
            <span className="eir-toolbar-pill primary">{data.movementType}</span>
            <span className="eir-toolbar-meta">{data.codigoContenedor} · {data.tipoContenedor}</span>
          </div>
          <div className="eir-toolbar-right">
            <div className="eir-zoom">
              <button type="button" className="eir-icon-btn" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.1).toFixed(2)))} title="Disminuir zoom">−</button>
              <button type="button" className="eir-zoom-label" onClick={() => setZoom(1)} title="Restablecer zoom (Ctrl+0)">{Math.round(zoom * 100)}%</button>
              <button type="button" className="eir-icon-btn" onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))} title="Aumentar zoom">+</button>
            </div>
            <button type="button" className="eir-icon-btn" onClick={onPrint} title={`Imprimir / PDF — hoja 1 (cabecera→firmas) al ${Math.round(sheetPrintZoom * 100)} % para caber en una página A4`}>⬇  PDF</button>
            <button type="button" className="eir-icon-btn" onClick={onFullscreen} title="Pantalla completa">{isFullscreen ? '⤺' : '⛶'}</button>
            <button type="button" className="eir-icon-btn close" onClick={onClose} title="Cerrar (Esc)">✕</button>
          </div>
        </div>

        {/* Documento */}
        <div className="eir-paper-wrap">
          <div className="eir-paper" style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}>

            <div ref={sheetRef} className="eir-print-sheet1">
            {/* HEADER */}
            <header className="eir-doc-head">
              <div className="eir-doc-logo" aria-hidden>
                <img src="/img/rfs-logo.jpg" alt="R.F.S. Road Feeder Services" />
              </div>
              <div className="eir-doc-titles">
                <h1 id="eir-title">EQUIPMENT INTERCHANGE RECEIPT</h1>
                <p className="eir-doc-sub">R.F.S. ROAD FEEDER SERVICES</p>
              </div>
              <div className="eir-doc-num">
                <span>EIR</span>
                <strong>{data.eirNumber}</strong>
                <span className="eir-doc-num-meta">
                  <em>{data.movementType}</em>
                  <span className="eir-doc-num-sep">·</span>
                  <span className="mono">{data.codigoContenedor}</span>
                  <span className="eir-doc-num-sep">·</span>
                  <span className="mono">{data.tipoContenedor}</span>
                </span>
              </div>
            </header>

            {/* INFORMACIÓN GENERAL — tabla 4 columnas (label/valor x2) */}
            <section className="eir-section">
              <table className="eir-info-table">
                <colgroup>
                  <col className="lbl" /><col className="val" />
                  <col className="lbl" /><col className="val" />
                </colgroup>
                <tbody>
                  <tr>
                    <th>Fecha de Entrada</th><td className="mono">{data.fechaEntrada}</td>
                    <th>Codigo de Contenedor</th><td className="mono">{data.codigoContenedor}</td>
                  </tr>
                  <tr>
                    <th>Depósito</th><td>{data.deposito}</td>
                    <th>Tipo de Contenedor</th><td>{data.tipoContenedor}</td>
                  </tr>
                  <tr>
                    <th>{isImport ? 'Importador' : 'Exportador'}</th><td>{data.importador}</td>
                    <th>Naviera</th><td>{data.naviera}</td>
                  </tr>
                  <tr>
                    <th>Empresa de Transporte</th><td>{data.empresaTransporte}</td>
                    <th>Vehículo</th><td className="mono">{data.vehiculo}</td>
                  </tr>
                  <tr>
                    <th>Estado del contenedor</th><td><StatusTag value={data.estadoContenedor} /></td>
                    <th>Clase</th><td className="mono">{data.clase}</td>
                  </tr>
                  <tr>
                    <th>Siete puntos inspeccionados</th><td><StatusTag value={data.sietePuntos} /></td>
                    <th>Tipo Gate</th><td><span className="eir-tag tone-info">{data.tipoGate}</span></td>
                  </tr>
                  {isImport ? (
                    <tr>
                      <th>Nave</th><td colSpan={3}>{data.nave}</td>
                    </tr>
                  ) : (
                    <tr>
                      <th>Nave</th><td>{data.nave}</td>
                      <th>Booking</th><td className="mono">{data.booking}</td>
                    </tr>
                  )}
                  <tr>
                    <th>Tipo Daño</th><td colSpan={3}><StatusTag value={data.tipoDano} /></td>
                  </tr>
                  <tr>
                    <th>Observaciones</th><td>{data.observaciones || <span className="muted">—</span>}</td>
                    <th>Año Fabricación</th><td className="mono">{data.anioFabricacion}</td>
                  </tr>
                  <tr>
                    <th>Fecha de Impresión</th><td colSpan={3}>{data.fechaImpresion}</td>
                  </tr>
                  <tr>
                    <th>Último Lavado</th><td colSpan={3}>{data.ultimoLavado}</td>
                  </tr>
                  <tr>
                    <th>Tipo Refrigerado</th><td colSpan={3}>{data.tipoRefrigerado}</td>
                  </tr>
                  <tr>
                    <th>Estado Inspección</th><td><StatusTag value={data.estadoInspeccion} /></td>
                    <th>Nivel Daño</th><td><StatusTag value={data.nivelDano} /></td>
                  </tr>
                </tbody>
              </table>
            </section>

            {/* SELLOS */}
            <section className="eir-section">
              <h2 className="eir-h2">SELLOS</h2>
              <table className="eir-block-table">
                <thead>
                  <tr><th>TIPO DE SELLO</th><th>SELLO</th></tr>
                </thead>
                <tbody>
                  {data.sellos.length === 0 ? (
                    <tr><td colSpan={2} className="eir-empty-cell">Sin sellos registrados.</td></tr>
                  ) : (
                    data.sellos.map((s, i) => (
                      <tr key={i}><td>{s.tipo}</td><td className="mono">{s.sello}</td></tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>

            {/* INSPECCIÓN DE LOS EQUIPOS */}
            <section className="eir-section">
              <h2 className="eir-h2">INSPECCIÓN DE LOS EQUIPOS</h2>
              <div className={`eir-inspect-layout ${isReefer ? 'cols-3' : 'cols-2'}`}>
                {/* Columna 1 — Fotos de rayado (siluetas con anotaciones). */}
                <div className="eir-inspect-col eir-scratch-col">
                  <div className="eir-scratch-grid">
                    {scratchImages.map((s) => (
                      <button
                        key={s.src}
                        type="button"
                        className="eir-scratch-cell"
                        onClick={() => setLightbox(s.src)}
                        aria-label={`Rayado ${s.label}`}
                      >
                        <img src={s.src} alt={s.label} loading="lazy" />
                        <span className="eir-scratch-label">{s.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Columna 2 — Contenedor + Códigos de Daño. */}
                <div className="eir-inspect-col">
                  <div className="eir-inspect-card">
                    <div className="eir-inspect-card-head">Contenedor</div>
                    <div className="eir-inspect-rows">
                      <div className="eir-inspect-row"><span>Max Gross</span><strong className="mono">{data.inspeccion.maxGross}</strong></div>
                      <div className="eir-inspect-row"><span>Tare</span><strong className="mono">{data.inspeccion.tare}</strong></div>
                      <div className="eir-inspect-row"><span>Payload</span><strong className="mono">{data.inspeccion.payload}</strong></div>
                      <div className="eir-inspect-row"><span>Fabricación</span><strong className="mono">{data.inspeccion.fabricacion}</strong></div>
                    </div>
                  </div>

                  <div className="eir-inspect-card">
                    <div className="eir-inspect-card-head">N. de Daño</div>
                    <div className="eir-inspect-rows">
                      {DAMAGE_CODES.map((c) => (
                        <div key={c.code} className="eir-inspect-row eir-code-row">
                          <span className="eir-code-letter">{c.code}</span>
                          <strong>{c.name}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Columna 3 — Solo Reefer: Partes Presentes + Sellos Tapas + Reefer Settings. */}
                {isReefer ? (
                  <div className="eir-inspect-col">
                    <div className="eir-inspect-card">
                      <div className="eir-inspect-card-head">Partes Presentes</div>
                      <div className="eir-inspect-rows">
                        {partesPresentesRows.map((p) => (
                          <div key={p.label} className="eir-inspect-row">
                            <span>{p.label}</span>
                            <strong className="eir-tag tone-ok">{p.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="eir-inspect-card">
                      <div className="eir-inspect-card-head">Sellos de Tapas de Ventoleras</div>
                      <div className="eir-inspect-rows">
                        {SELLOS_TAPAS_VENTOLERAS.map((s) => (
                          <div key={s.label} className="eir-inspect-row">
                            <span>{s.label}</span>
                            <strong className={`eir-tag tone-${s.value === 'SI' ? 'ok' : 'danger'}`}>{s.value}</strong>
                          </div>
                        ))}
                      </div>
                    </div>

                    {isImport ? null : (
                    <div className="eir-inspect-card">
                      <div className="eir-inspect-card-head">Reefer Settings</div>
                      <div className="eir-inspect-rows">
                        {REEFER_SETTINGS.map((s) => (
                          <div key={s.label} className="eir-inspect-row">
                            <span>{s.label}</span>
                            <strong className="mono">
                              {s.value}
                              {s.unit ? <em className="muted unit"> {s.unit}</em> : null}
                            </strong>
                          </div>
                        ))}
                      </div>
                    </div>
                    )}
                  </div>
                ) : null}
              </div>
            </section>

            {/* OBSERVACIONES SOBRE LOS EQUIPOS */}
            <section className="eir-section">
              <h2 className="eir-h2">OBSERVACIONES SOBRE LOS EQUIPOS</h2>
              <table className="eir-block-table">
                <thead>
                  <tr>
                    <th>TipoDaño</th>
                    <th>Componente</th>
                    <th>Reparación</th>
                    <th>Ubicación</th>
                    <th>Largo</th>
                    <th>Ancho</th>
                    <th>Área</th>
                    <th>Longitud</th>
                    <th>Cargo</th>
                    <th>Cantidad</th>
                  </tr>
                </thead>
                <tbody>
                  {data.damages.length === 0 ? (
                    <tr><td colSpan={10} className="eir-empty-cell">Sin observaciones registradas.</td></tr>
                  ) : (
                    data.damages.map((d, i) => (
                      <tr key={i}>
                        <td className="mono"><strong>{d.tipoDano}</strong></td>
                        <td className="mono">{d.componente}</td>
                        <td className="mono">{d.reparacion}</td>
                        <td className="mono">{d.ubicacion}</td>
                        <td className="mono">{d.largo}</td>
                        <td className="mono">{d.ancho}</td>
                        <td className="mono">{d.area}</td>
                        <td className="mono">{d.longitud}</td>
                        <td>{d.cargo}</td>
                        <td className="mono">{d.cantidad}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>

            {/* FIRMAS */}
            <section className="eir-section eir-signatures">
              <div className="eir-sig">
                <div className="eir-sig-name">{data.chofer.nombre}</div>
                <div className="eir-sig-rule" />
                <div className="eir-sig-caption">Nombre del Chofer</div>
              </div>
              <div className="eir-sig eir-sig-firma">
                <div className="eir-sig-sign-area" aria-hidden="true">
                  <div className="eir-sig-dash" />
                  <div className="eir-sig-rule" />
                </div>
                <div className="eir-sig-caption">
                  Firma del Chofer
                  <span className="muted">Responsable por la recepción del contenedor arriba indicado</span>
                </div>
              </div>
              <div className="eir-sig">
                <div className="eir-sig-name mono">{data.chofer.cedula}</div>
                <div className="eir-sig-rule" />
                <div className="eir-sig-caption">Cedula de Identidad</div>
              </div>
            </section>
            </div>

            {/* ANEXO FOTOGRÁFICO — al imprimir: nueva página; no forma parte de la hoja 1 (cabecera → firmas). */}
            <section className="eir-section eir-visual-section">
              <h2 className="eir-h2 eir-h2-center">ANEXO FOTOGRÁFICO</h2>

              {/* Daños — segmentados, ANTES de los puntos (solo si hay daños). */}
              {data.damages.length > 0 ? (
                <>
                  <h3 className="eir-h3 eir-h3-center">Fotos de Daños</h3>
                  <div className="eir-visual">
                    {data.damages.map((d, i) => {
                      const photos = pickDamagePhotos(d.componente, i);
                      const tipoLabel = DAMAGE_TYPE_LABEL[d.tipoDano.toUpperCase()] ?? d.tipoDano;
                      return (
                        <article key={`dmg-${i}`} className="eir-visual-cell st-danger">
                          <header className="eir-visual-head">
                            <span className="eir-visual-title">Daño {i + 1} — {d.tipoDano} {tipoLabel ? `(${tipoLabel})` : ''} · {d.componente} · {d.ubicacion}</span>
                            <span className="eir-tag tone-danger">Daño</span>
                          </header>
                          <div className="eir-visual-photos">
                            {photos.map((src, j) => (
                              <button
                                key={`${src}-${j}`}
                                type="button"
                                className="eir-visual-photo"
                                onClick={() => setLightbox(src)}
                                aria-label={`Daño ${i + 1} foto ${j + 1}`}
                              >
                                <img src={src} alt={`Daño ${i + 1} foto ${j + 1}`} loading="lazy" />
                              </button>
                            ))}
                          </div>
                          <footer className="eir-visual-foot">
                            <span className="muted">Reparación: {d.reparacion} · Cantidad: {d.cantidad} · Cargo: {d.cargo}</span>
                          </footer>
                        </article>
                      );
                    })}
                  </div>
                </>
              ) : null}

              {/* Fotos de Lavado — segmentadas, solo en Exportación, antes de los puntos. */}
              {!isImport ? (
                <>
                  <h3 className="eir-h3 eir-h3-center">Fotos de Lavado</h3>
                  <div className="eir-visual eir-visual-full">
                    {WASH_BLOCKS.map((w) => (
                      <article key={w.id} className="eir-visual-cell st-ok">
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{w.label}</span>
                          <span className="eir-tag tone-info">Lavado</span>
                        </header>
                        <div className="eir-visual-photos">
                          {w.photos.map((src, i) => (
                            <button
                              key={`${src}-${i}`}
                              type="button"
                              className="eir-visual-photo"
                              onClick={() => setLightbox(src)}
                              aria-label={`${w.label} foto ${i + 1}`}
                            >
                              <img src={src} alt={`${w.label} foto ${i + 1}`} loading="lazy" />
                            </button>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              ) : null}

              {isReefer ? (
                <>
                  <h3 className="eir-h3 eir-h3-center">8 Puntos de Inspección</h3>
                  <div className="eir-visual">
                    {visualPoints.map((p) => (
                      <article key={p.id} className={`eir-visual-cell st-${p.status}`}>
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{p.label}</span>
                        </header>
                        {p.photos.length === 0 ? (
                          <div className="eir-visual-empty">Sin fotografías.</div>
                        ) : (
                          <div className="eir-visual-photos">
                            {p.photos.map((src, i) => (
                              <button key={src + i} type="button" className="eir-visual-photo" onClick={() => setLightbox(src)} aria-label={`${p.label} foto ${i + 1}`}>
                                <img src={src} alt={`${p.label} foto ${i + 1}`} loading="lazy" />
                              </button>
                            ))}
                          </div>
                        )}
                        <footer className="eir-visual-foot">
                          <span className="muted">{p.photos.length} {p.photos.length === 1 ? 'foto' : 'fotos'}</span>
                        </footer>
                      </article>
                    ))}
                  </div>

                  <h3 className="eir-h3 eir-h3-center">Front Panel de Reefer — sub-componentes</h3>
                  <div className="eir-visual">
                    {reeferFrontPanelPoints.map((p) => (
                      <article key={p.id} className={`eir-visual-cell st-${p.status}`}>
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{p.label}</span>
                          <span className="eir-tag tone-info">Front Panel</span>
                        </header>
                        {p.photos.length === 0 ? (
                          <div className="eir-visual-empty">Sin fotografías.</div>
                        ) : (
                          <div className="eir-visual-photos">
                            {p.photos.map((src, i) => (
                              <button key={src + i} type="button" className="eir-visual-photo" onClick={() => setLightbox(src)} aria-label={`${p.label} foto ${i + 1}`}>
                                <img src={src} alt={`${p.label} foto ${i + 1}`} loading="lazy" />
                              </button>
                            ))}
                          </div>
                        )}
                        <footer className="eir-visual-foot">
                          <span className="muted">{p.photos.length} {p.photos.length === 1 ? 'foto' : 'fotos'}</span>
                        </footer>
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <h3 className="eir-h3 eir-h3-center">{visualPoints.length} Puntos de Inspección</h3>
                  <div className="eir-visual">
                    {visualPoints.map((p) => (
                      <article key={p.id} className={`eir-visual-cell st-${p.status}`}>
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{p.label}</span>
                        </header>
                        {p.photos.length === 0 ? (
                          <div className="eir-visual-empty">Sin fotografías.</div>
                        ) : (
                          <div className="eir-visual-photos">
                            {p.photos.map((src, i) => (
                              <button key={src + i} type="button" className="eir-visual-photo" onClick={() => setLightbox(src)} aria-label={`${p.label} foto ${i + 1}`}>
                                <img src={src} alt={`${p.label} foto ${i + 1}`} loading="lazy" />
                              </button>
                            ))}
                          </div>
                        )}
                        <footer className="eir-visual-foot">
                          <span className="muted">{p.photos.length} {p.photos.length === 1 ? 'foto' : 'fotos'}</span>
                        </footer>
                      </article>
                    ))}
                  </div>
                </>
              )}

              {/* Machine y Tapas — RFS 1 (Reefer), importación y exportación. */}
              {isReefer ? (
                <>
                  <h3 className="eir-h3 eir-h3-center">Machine · Componentes</h3>
                  <div className="eir-visual">
                    {machineSubsForEir.map((m) => (
                      <article key={m.id} className="eir-visual-cell st-ok">
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{m.label}</span>
                          <span className={`eir-tag tone-${m.partePresente === 'Sí' ? 'ok' : 'warn'}`}>
                            Parte presente: {m.partePresente}
                          </span>
                        </header>
                        <div className="eir-visual-photos">
                          {m.photos.map((src, i) => (
                            <button
                              key={`${src}-${i}`}
                              type="button"
                              className="eir-visual-photo"
                              onClick={() => setLightbox(src)}
                              aria-label={`${m.label} foto ${i + 1}`}
                            >
                              <img src={src} alt={`${m.label} foto ${i + 1}`} loading="lazy" />
                            </button>
                          ))}
                        </div>
                        <footer className="eir-visual-foot">
                          <span className="muted">{m.photos.length} {m.photos.length === 1 ? 'foto' : 'fotos'}</span>
                        </footer>
                      </article>
                    ))}
                  </div>

                  <h3 className="eir-h3 eir-h3-center">Tapa de acceso a motores evaporadores</h3>
                  <div className="eir-visual">
                    {TAPA_SUBS.map((t) => (
                      <article key={t.id} className="eir-visual-cell st-ok">
                        <header className="eir-visual-head">
                          <span className="eir-visual-title">{t.label}</span>
                          <span className={`eir-tag tone-${t.sello === 'Sí' ? 'ok' : 'warn'}`}>
                            Sello: {t.sello}
                          </span>
                        </header>
                        <div className="eir-visual-photos">
                          {t.photos.map((src, i) => (
                            <button
                              key={`${src}-${i}`}
                              type="button"
                              className="eir-visual-photo"
                              onClick={() => setLightbox(src)}
                              aria-label={`${t.label} foto ${i + 1}`}
                            >
                              <img src={src} alt={`${t.label} foto ${i + 1}`} loading="lazy" />
                            </button>
                          ))}
                        </div>
                        <footer className="eir-visual-foot">
                          <span className="muted">{t.photos.length} {t.photos.length === 1 ? 'foto' : 'fotos'}</span>
                        </footer>
                      </article>
                    ))}
                  </div>
                </>
              ) : null}
            </section>
          </div>
        </div>
      </div>

      {lightbox ? (
        <div className="eir-lightbox" role="dialog" aria-modal="true" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" onClick={(e) => e.stopPropagation()} />
          <button className="eir-lightbox-close" type="button" onClick={() => setLightbox(null)}>Cerrar ✕</button>
        </div>
      ) : null}
    </div>
  );
}

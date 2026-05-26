import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import EirPreview from './EirPreview';
import ReportScreen, { type ReportRow } from './ReportScreen';
import {
  computeDownloadPreview,
  downloadFilesAsZip,
  filterFilesByKind,
  formatBytes,
  type BulkMediaKind,
  type DownloadPreviewStats,
} from './mediaBulkDownload';
import { SAMPLE_PHOTOS, pickVideo, type PointKey } from './samplePhotos';

const MediaWatermarkContext = createContext('');

function formatDmsMediaWatermark(container: string, at: Date): string {
  const d = new Date(at.getTime());
  const dateStr = d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  return `${container} - ${dateStr} - ${timeStr}`;
}

function MediaWatermark() {
  const text = useContext(MediaWatermarkContext);
  if (!text) return null;
  return <span className="media-watermark">{text}</span>;
}

/* ------------------------------------------------------------------ */
/* Tipos & datos                                                      */
/* ------------------------------------------------------------------ */

type Side = 'interno' | 'externo' | 'left' | 'right' | 'unica';
type FileKind = 'photo' | 'video' | 'drawing' | 'signature';
type Quality = 'compressed' | 'original';

type FileItem = {
  id: string;
  kind: FileKind;
  /** Nombre lógico del archivo (lo que se mostrará y descargará). */
  name: string;
  /** URL de la miniatura / poster. Para fotos es la imagen final. */
  thumb: string;
  /** URL del archivo a reproducir (solo para videos). */
  src?: string;
  /** Código corto de daño (sólo para SECTION_DANOS): IR, HO, CD, F, B, S, M, D. */
  damageCode?: string;
};

type Bucket = {
  id: string;
  side: Side;
  files: FileItem[];
};

type PointBlock = {
  id: string;
  /** Título centrado, e.g. "Right Panel". */
  title: string;
  /** Imagen de referencia (dibujo del contenedor con el punto resaltado). */
  diagram: string;
  /** Comentario opcional debajo del título (e.g. "Parte presente: Sí"). */
  note?: string;
  buckets: Bucket[];
};

type SectionBlock = {
  id: string;
  title: string;
  description?: string;
  points: PointBlock[];
};

const POINT_IMG = {
  rp: '/img/points/right-panel.png',
  lp: '/img/points/left-panel.png',
  tf: '/img/points/t-floor.png',
  plywood: '/img/points/plywood.png',
  sub: '/img/points/subfloor.png',
  door: '/img/points/door-panel.png',
  roof: '/img/points/roof-panel.png',
  fpReefer: '/img/points/front-panel-reefer.png',
  fpDry: '/img/points/front-panel-dry.png',
} as const;

/** Rayados de importación (siluetas). */
const SCRATCH_IMG_IMPORT = {
  izq: '/img/scratch/izquierda.png',
  der: '/img/scratch/derecho.png',
  puerta: '/img/scratch/puerta.png',
} as const;

/** Rayados solo exportación (fotos reales del depósito). Reefer y Dry. */
const SCRATCH_IMG_EXPORT = {
  izq: '/img/scratch/export-rayado-izquierda.png',
  der: '/img/scratch/export-rayado-derecha.png',
  puerta: '/img/scratch/export-rayado-puerta.png',
} as const;

// Contador global para que cada video apunte a una URL distinta de la lista.
let _videoCursor = 0;

function genFiles(prefix: string, count: number, kind: FileKind, thumb: string | string[]): FileItem[] {
  const thumbs = Array.isArray(thumb) ? thumb : [thumb];
  return Array.from({ length: count }, (_, i) => {
    const isVideo = kind === 'video';
    const item: FileItem = {
      id: `${prefix}-${kind}-${i + 1}`,
      kind,
      name:
        kind === 'video'
          ? `${prefix}-video-${i + 1}.mp4`
          : kind === 'drawing'
          ? `${prefix}-rayado.png`
          : kind === 'signature'
          ? `${prefix}-firma.png`
          : `${prefix}-foto-${i + 1}.jpg`,
      thumb: thumbs[i % thumbs.length],
    };
    if (isVideo) {
      item.src = pickVideo(_videoCursor++);
    }
    return item;
  });
}

/** Mapea cada punto de inspección a su pool de fotos reales. */
const POINT_PHOTOS: Record<string, PointKey> = {
  rp: 'right', lp: 'left', tf: 'floor', sub: 'subfloor', door: 'door', roof: 'roof', fp: 'front',
};

/* ----- Inspección visual (firma + 3 lados rayados — render tipo galería) ----- */

type VisualCard = {
  id: string;
  /** Encabezado superior con borde (Firma, Puerta, Derecha, Izquierda) */
  header: string;
  /** Título grande dentro de la tarjeta */
  name: string;
  /** Subtítulo descriptivo */
  description: string;
  /** URL de la imagen */
  image: string;
  isSignature?: boolean;
};

function buildSectionVisual(scratch: { izq: string; der: string; puerta: string }): SectionBlock {
  const cards: VisualCard[] = [
    { id: 'firma',   header: 'Firma',     name: 'Firma',     description: 'Firma del Inspector',   image: '/img/signature.svg', isSignature: true },
    { id: 'puerta',  header: 'Puerta',    name: 'Puerta',    description: 'Daños puerta',          image: scratch.puerta },
    { id: 'derecha', header: 'Derecha',   name: 'Derecha',   description: 'Daños pared derecha',   image: scratch.der },
    { id: 'izq',     header: 'Izquierda', name: 'Izquierda', description: 'Daños pared izquierda', image: scratch.izq },
  ];
  return {
    id: 'visual',
    title: 'Inspección visual del contenedor',
    description: 'Rayado de daños sobre la silueta · nomenclatura H/C/D/B/F/S/M',
    points: cards.map((c) => ({
      id: `sc-${c.id}`,
      title: c.header,
      diagram: c.image,
      buckets: [{
        id: `sc-${c.id}-u`,
        side: 'unica',
        files: [{
          id: `visual-${c.id}`,
          kind: c.isSignature ? 'signature' : 'drawing',
          name: c.isSignature ? 'firma-inspector.svg' : `${c.id}-rayado.png`,
          thumb: c.image,
        }],
      }],
    })),
  };
}

const SECTION_VISUAL_IMPORT = buildSectionVisual(SCRATCH_IMG_IMPORT);
const SECTION_VISUAL_EXPORT = buildSectionVisual(SCRATCH_IMG_EXPORT);

/** Metadatos fijos de cada tarjeta de “Fotos de la Inspección” (imagen viene del `section`). */
const VISUAL_CARD_META: Record<string, { name: string; description: string }> = {
  firma:   { name: 'Firma',     description: 'Firma del Inspector' },
  puerta:  { name: 'Puerta',    description: 'Daños puerta' },
  derecha: { name: 'Derecha',   description: 'Daños pared derecha' },
  izq:     { name: 'Izquierda', description: 'Daños pared izquierda' },
};

function visualCardsFromSection(section: SectionBlock): VisualCard[] {
  return section.points.map((p) => {
    const id = p.id.startsWith('sc-') ? p.id.slice(3) : p.id;
    const meta = VISUAL_CARD_META[id] ?? { name: p.title, description: '' };
    const file = p.buckets.flatMap((b) => b.files)[0];
    return {
      id,
      header: p.title,
      name: meta.name,
      description: meta.description,
      image: p.diagram,
      isSignature: file?.kind === 'signature',
    };
  });
}

function pointBlock(
  id: string,
  title: string,
  diagram: string,
  internoPhotos: number,
  internoVideos: number,
  externoPhotos: number,
  externoVideos: number,
): PointBlock {
  const slug = id;
  const buckets: Bucket[] = [];
  const pool = POINT_PHOTOS[id];
  const photos = pool ? SAMPLE_PHOTOS[pool] : [diagram];
  if (internoPhotos > 0 || internoVideos > 0) {
    buckets.push({
      id: `${slug}-i`,
      side: 'interno',
      files: [
        ...genFiles(`${slug}-int`, internoPhotos, 'photo', photos),
        ...genFiles(`${slug}-int`, internoVideos, 'video', photos),
      ],
    });
  }
  if (externoPhotos > 0 || externoVideos > 0) {
    buckets.push({
      id: `${slug}-e`,
      side: 'externo',
      files: [
        ...genFiles(`${slug}-ext`, externoPhotos, 'photo', photos),
        ...genFiles(`${slug}-ext`, externoVideos, 'video', photos),
      ],
    });
  }
  return { id, title, diagram, buckets };
}

const SECTION_8_POINTS: SectionBlock = {
  id: 'puntos',
  title: '8 Puntos de Inspección',
  description: 'Capturas Interno · Externo de cada punto estructural',
  points: [
    /* Solo fotos salvo donde el flujo admite video opcional (buildSections define el demo real). */
    pointBlock('rp', 'Right Panel', POINT_IMG.rp, 4, 0, 3, 0),
    pointBlock('lp', 'Left Panel', POINT_IMG.lp, 4, 0, 3, 0),
    pointBlock('tf', 'T-Floor', POINT_IMG.tf, 5, 0, 0, 0),
    pointBlock('sub', 'Subfloor', POINT_IMG.sub, 0, 0, 3, 0),
    pointBlock('door', 'Door Panel', POINT_IMG.door, 3, 0, 2, 1),
    pointBlock('roof', 'Roof Panel', POINT_IMG.roof, 2, 0, 2, 0),
  ],
};

// Front Panel sub-componentes usan también las fotos reales del frente.
const FRONT_POOL = SAMPLE_PHOTOS.front.concat(SAMPLE_PHOTOS.right.slice(0, 1));
function fpBlock(id: string, title: string, internoPhotos: number, internoVideos: number, externoPhotos: number, externoVideos: number): PointBlock {
  const buckets: Bucket[] = [];
  if (internoPhotos > 0 || internoVideos > 0) {
    buckets.push({
      id: `${id}-i`,
      side: 'interno',
      files: [
        ...genFiles(`${id}-int`, internoPhotos, 'photo', FRONT_POOL),
        ...genFiles(`${id}-int`, internoVideos, 'video', FRONT_POOL),
      ],
    });
  }
  if (externoPhotos > 0 || externoVideos > 0) {
    buckets.push({
      id: `${id}-e`,
      side: 'externo',
      files: [
        ...genFiles(`${id}-ext`, externoPhotos, 'photo', FRONT_POOL),
        ...genFiles(`${id}-ext`, externoVideos, 'video', FRONT_POOL),
      ],
    });
  }
  return { id, title, diagram: POINT_IMG.fpReefer, buckets };
}

const SECTION_FRONT_PANEL: SectionBlock = {
  id: 'frontPanel',
  title: 'Front Panel — sub-componentes',
  description: 'USDA · Conductos · Otras · Externo',
  points: [
    /* Video obligatorio en app — en DMS solo evidencias fotográficas. */
    fpBlock('fp-usda',  'Puerto USDA Cerrado',    2, 0, 0, 0),
    fpBlock('fp-cond',  'Conductos del Espejo',   3, 0, 0, 0),
    fpBlock('fp-otras', 'Otras Fotos',            2, 0, 0, 0),
    fpBlock('fp-ext',   'Externo Panel Frontal',  0, 0, 4, 0),
  ],
};

// Pools auxiliares — para que cada miniatura use una foto real.
const MACHINE_POOL  = SAMPLE_PHOTOS.front.concat(SAMPLE_PHOTOS.right);
const TAPA_POOL     = SAMPLE_PHOTOS.door;
const SELLO_POOL    = SAMPLE_PHOTOS.door.concat(SAMPLE_PHOTOS.right);
const ANEXO_POOL    = SAMPLE_PHOTOS.front.concat(SAMPLE_PHOTOS.right, SAMPLE_PHOTOS.left);
const VIDEO_POOL    = SAMPLE_PHOTOS.roof;

function machineBlock(id: string, title: string, partePresente: 'Sí' | 'No', photos: number, videos = 0): PointBlock {
  return {
    id,
    title,
    diagram: '',
    note: `Parte presente: ${partePresente}`,
    buckets: [{
      id: `${id}-u`,
      side: 'unica',
      files: [
        ...genFiles(id, photos, 'photo', MACHINE_POOL),
        ...genFiles(id, videos, 'video', MACHINE_POOL),
      ],
    }],
  };
}

const SECTION_MACHINE: SectionBlock = {
  id: 'machine',
  title: 'Machine',
  description: 'Componentes de máquina · parte presente (Sí / No)',
  points: [
    /* Videos de máquina con reglas obligatorias en app — DMS solo fotos. */
    machineBlock('m-coil',   'Coil Condenser',  'Sí', 3, 0),
    machineBlock('m-plug',   'Plug',            'Sí', 2, 0),
    machineBlock('m-comp',   'Compresor — FC',  'Sí', 3, 0),
    machineBlock('m-cable',  'Cable',           'No', 2, 0),
    machineBlock('m-puerto', 'Puerto Panel',    'Sí', 2, 0),
    machineBlock('m-micro',  'Micro',           'Sí', 2, 0),
    { id: 'm-otros', title: 'Otros · Filtro de aire', note: 'Parte presente: Sí', diagram: '', buckets: [{ id: 'm-otros-u', side: 'unica', files: genFiles('m-otros', 2, 'photo', MACHINE_POOL) }] },
  ],
};

const SECTION_TAPA: SectionBlock = {
  id: 'tapa',
  title: 'Tapa de acceso a motores evaporadores',
  description: 'Lados Left · Right · Sello Sí/No · video opcional',
  points: [
    {
      id: 'tap-l', title: 'Tapa Left',  diagram: '', note: 'Sello: Sí',
      buckets: [{
        id: 'tap-l-u', side: 'left',
        files: [
          ...genFiles('tap-l', 2, 'photo', TAPA_POOL),
          ...genFiles('tap-l', 1, 'video', TAPA_POOL),
        ],
      }],
    },
    {
      id: 'tap-r', title: 'Tapa Right', diagram: '', note: 'Sello: Sí',
      buckets: [{
        id: 'tap-r-u', side: 'right',
        files: [
          ...genFiles('tap-r', 2, 'photo', TAPA_POOL),
          ...genFiles('tap-r', 1, 'video', TAPA_POOL),
        ],
      }],
    },
  ],
};

const SECTION_SELLOS: SectionBlock = {
  id: 'sellos',
  title: 'Sellos',
  description: 'Sellos colocados en la unidad',
  points: [
    { id: 'sello-1', title: 'Sello 1', diagram: '', note: 'Lateral · 9087743', buckets: [{ id: 'sello-1-u', side: 'unica', files: genFiles('sello-1', 1, 'photo', SELLO_POOL) }] },
    { id: 'sello-2', title: 'Sello 2', diagram: '', note: 'Puerta · 9087744', buckets: [{ id: 'sello-2-u', side: 'unica', files: genFiles('sello-2', 1, 'photo', SELLO_POOL.slice(1)) }] },
  ],
};

/** Gate-in: Turno, ECA, Cédula. Gate-out: + Carta de temperatura y Booking. */
function buildAnexoSection(isGateIn: boolean): SectionBlock {
  const segments: Array<{ id: string; title: string; prefix: string; poolAt: number }> = [
    { id: 'an-turno', title: 'Turno', prefix: 'turno', poolAt: 0 },
    { id: 'an-eca', title: 'ECA', prefix: 'eca', poolAt: 1 },
    { id: 'an-cedula', title: 'Cédula', prefix: 'cedula', poolAt: 2 },
  ];
  if (!isGateIn) {
    segments.push(
      { id: 'an-carta', title: 'Carta de temperatura', prefix: 'carta', poolAt: 3 },
      { id: 'an-booking', title: 'Booking', prefix: 'booking', poolAt: 4 },
    );
  }
  return {
    id: 'anexo',
    title: 'Anexo de Respaldo Fotográfico · Respaldo de Documentación',
    description: isGateIn
      ? 'Gate-in · Turno · ECA · Cédula'
      : 'Gate-out · Turno · ECA · Cédula · Carta de temperatura · Booking',
    points: segments.map((s) => ({
      id: s.id,
      title: s.title,
      diagram: '',
      buckets: [{
        id: `${s.id}-u`,
        side: 'unica' as Side,
        files: genFiles(s.prefix, 1, 'photo', ANEXO_POOL.slice(s.poolAt)),
      }],
    })),
  };
}

/**
 * Cada daño es una foto independiente con su código corto.
 * Códigos usados: IR (Interno Derecho), HO (Hueco), CD (Center Door),
 * F (Fisura), B (Doblado), S (Manchado), M (Faltante), D (Hendidura).
 */
const DANOS_FILES: FileItem[] = [
  { id: 'd-ir-1', kind: 'photo', name: 'dano-IR-1.jpg', thumb: SAMPLE_PHOTOS.right[0],     damageCode: 'IR' },
  { id: 'd-ho-1', kind: 'photo', name: 'dano-HO-1.jpg', thumb: SAMPLE_PHOTOS.door[0],      damageCode: 'HO' },
  { id: 'd-cd-1', kind: 'photo', name: 'dano-CD-1.jpg', thumb: SAMPLE_PHOTOS.right[1],     damageCode: 'CD' },
  { id: 'd-cd-2', kind: 'photo', name: 'dano-CD-2.jpg', thumb: SAMPLE_PHOTOS.right[2],     damageCode: 'CD' },
  { id: 'd-ho-2', kind: 'photo', name: 'dano-HO-2.jpg', thumb: SAMPLE_PHOTOS.door[1],      damageCode: 'HO' },
  { id: 'd-f-1',  kind: 'photo', name: 'dano-F-1.jpg',  thumb: SAMPLE_PHOTOS.left[0],      damageCode: 'F'  },
  { id: 'd-s-1',  kind: 'photo', name: 'dano-S-1.jpg',  thumb: SAMPLE_PHOTOS.subfloor[0],  damageCode: 'S'  },
];

const SECTION_DANOS: SectionBlock = {
  id: 'danos',
  title: 'Fotos de Daños',
  description: 'Cada daño con su código y evidencia fotográfica',
  points: [{
    id: 'danos-all', title: 'Fotos de Daños', diagram: '',
    buckets: [{ id: 'danos-all-u', side: 'unica', files: DANOS_FILES }],
  }],
};

const SECTION_VIDEO: SectionBlock = {
  id: 'video',
  title: 'Video General',
  description: 'Recorrido completo de la unidad',
  points: [
    { id: 'vg', title: 'Video General', diagram: '', note: '00:42 · MP4', buckets: [{ id: 'vg-u', side: 'unica', files: genFiles('video-general', 1, 'video', VIDEO_POOL) }] },
  ],
};

const SECTION_FIRMA: SectionBlock = {
  id: 'firma',
  title: 'Firma del Inspector',
  description: 'Validación firmada al cierre',
  points: [
    { id: 'firma', title: 'Firma del Inspector', diagram: '', buckets: [{ id: 'firma-u', side: 'unica', files: genFiles('firma', 1, 'signature', SAMPLE_PHOTOS.front) }] },
  ],
};

/** Construye la lista de secciones según patio (Reefer/Dry), movimiento (Imp/Exp) y daño. */
function buildSections(
  profile: 'RFS 1' | 'RFS 3',
  movement: 'IMPORTACION' | 'EXPORTACION',
  hasDamage: boolean,
): SectionBlock[] {
  const isReefer = profile === 'RFS 1';
  const isImp = movement === 'IMPORTACION';

  /**
   * Cada punto estructural tiene 1 video opcional. Aplica para Importación y Exportación,
   * tanto en Reefer (7 puntos, sin Plywood) como en Dry (7 puntos, con Plywood).
   */
  const plywoodBlock = (suffix: string): PointBlock => ({
    id: 'plywood',
    title: 'Plywood',
    diagram: POINT_IMG.plywood,
    buckets: [{
      id: 'plywood-u',
      side: 'unica',
      files: [
        ...genFiles(`plywood-${suffix}`, 3, 'photo', SAMPLE_PHOTOS.floor),
        ...genFiles(`plywood-${suffix}`, 1, 'video', SAMPLE_PHOTOS.floor),
      ],
    }],
  });

  const pointsBlocks: PointBlock[] = isReefer
    ? [
        /* Reefer = 7 puntos (sin Plywood — exclusivo de Dry) — todos con 1 video opcional. */
        pointBlock('rp', 'Right Panel', POINT_IMG.rp, 4, 0, 3, 1),
        { ...pointBlock('fp', 'Front Panel', POINT_IMG.fpReefer, 3, 0, 3, 1), diagram: POINT_IMG.fpReefer },
        pointBlock('lp', 'Left Panel', POINT_IMG.lp, 4, 0, 3, 1),
        pointBlock('tf', 'T-Floor', POINT_IMG.tf, 5, 1, 0, 0),
        pointBlock('roof', 'Roof Panel', POINT_IMG.roof, 2, 0, 2, 1),
        pointBlock('sub', 'Subfloor', POINT_IMG.sub, 0, 0, 3, 1),
        pointBlock('door', 'Door Panel', POINT_IMG.door, 3, 0, 2, 1),
      ]
    : [
        /* Dry = 7 puntos (incluye Plywood — propio de Dry) — todos con 1 video opcional. */
        pointBlock('rp', 'Right Panel', POINT_IMG.rp, 0, 0, 3, 1),
        { ...pointBlock('fp', 'Front Panel', POINT_IMG.fpDry, 0, 0, 3, 1), diagram: POINT_IMG.fpDry },
        pointBlock('lp', 'Left Panel', POINT_IMG.lp, 0, 0, 3, 1),
        plywoodBlock('dry'),
        pointBlock('roof', 'Roof Panel', POINT_IMG.roof, 0, 0, 2, 1),
        pointBlock('sub', 'Subfloor', POINT_IMG.sub, 0, 0, 2, 1),
        pointBlock('door', 'Door Panel', POINT_IMG.door, 0, 0, 2, 1),
      ];

  const pointsCount = pointsBlocks.length;
  const operationLabel = isImp ? 'Inspección de Registro · Ingreso' : 'Inspección de Despacho';

  const sectionPuntos: SectionBlock = {
    id: 'puntos',
    title: `${operationLabel} · ${pointsCount} Puntos`,
    description: isImp
      ? 'Capturas tomadas en el ingreso (gate-in) del contenedor'
      : 'Capturas tomadas durante el despacho del contenedor (gate-out)',
    points: pointsBlocks,
  };

  const out: SectionBlock[] = [isImp ? SECTION_VISUAL_IMPORT : SECTION_VISUAL_EXPORT, sectionPuntos];
  if (isReefer) {
    const machineSection =
      isImp
        ? SECTION_MACHINE
        : { ...SECTION_MACHINE, points: SECTION_MACHINE.points.filter((p) => p.id !== 'm-micro') };
    out.push(SECTION_FRONT_PANEL, machineSection);
    if (hasDamage) out.push(SECTION_DANOS);
    out.push(SECTION_TAPA);
    out.push(SECTION_VIDEO);
  } else {
    if (hasDamage) out.push(SECTION_DANOS);
    out.push(SECTION_VIDEO);
  }
  out.push(SECTION_SELLOS, buildAnexoSection(isImp), SECTION_FIRMA);
  return out;
}

/* ------------------------------------------------------------------ */
/* Vista previa de descarga (Visualizar)                               */
/* ------------------------------------------------------------------ */

function DownloadPreviewModal({
  open,
  loading,
  stats,
  error,
  containerCode,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  stats: DownloadPreviewStats | null;
  error: string | null;
  containerCode: string;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const qualityLabel = stats?.quality === 'compressed' ? 'Comprimido' : 'Original';

  return (
    <div className="bulk-preview-backdrop" role="presentation" onClick={onClose}>
      <div
        className="bulk-preview-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-preview-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="bulk-preview-title" className="bulk-preview-title">Resumen de descarga</h2>
        <p className="bulk-preview-sub">
          Contenedor <strong>{containerCode}</strong> · Calidad <strong>{qualityLabel}</strong>
        </p>

        {loading ? (
          <p className="bulk-preview-loading">Calculando archivos y tamaño…</p>
        ) : error ? (
          <p className="bulk-preview-error">{error}</p>
        ) : stats ? (
          <ul className="bulk-preview-stats">
            <li>
              <span className="bulk-preview-stat-label">Archivos a descargar</span>
              <span className="bulk-preview-stat-value">{stats.totalFiles}</span>
            </li>
            <li>
              <span className="bulk-preview-stat-label">Fotos</span>
              <span className="bulk-preview-stat-value">{stats.photoCount + stats.otherCount}</span>
            </li>
            <li>
              <span className="bulk-preview-stat-label">Videos</span>
              <span className="bulk-preview-stat-value">{stats.videoCount}</span>
            </li>
            <li className="bulk-preview-stat-total">
              <span className="bulk-preview-stat-label">Tamaño estimado</span>
              <span className="bulk-preview-stat-value">{formatBytes(stats.totalBytes)}</span>
            </li>
          </ul>
        ) : null}

        <div className="bulk-preview-actions">
          <button type="button" className="btn btn-cyan" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Tabla de descargas masivas                                          */
/* ------------------------------------------------------------------ */

function BulkDownloadTable({
  selectedCount,
  totalCount,
  selectedQuality, setSelectedQuality,
  selectedKind,    setSelectedKind,
  allQuality,      setAllQuality,
  allKind,         setAllKind,
  onDownloadSelected,
  onViewSelected,
  onDownloadAll,
  onViewAll,
  busy,
}: {
  selectedCount: number;
  totalCount: number;
  selectedQuality: Quality; setSelectedQuality: (q: Quality) => void;
  selectedKind: 'all' | 'photo' | 'video'; setSelectedKind: (k: 'all' | 'photo' | 'video') => void;
  allQuality: Quality; setAllQuality: (q: Quality) => void;
  allKind: 'all' | 'photo' | 'video'; setAllKind: (k: 'all' | 'photo' | 'video') => void;
  onDownloadSelected: () => void;
  onViewSelected: () => void;
  onDownloadAll: () => void;
  onViewAll: () => void;
  busy?: boolean;
}) {
  return (
    <div className="bulk-card">
      <table className="bulk-table">
        <thead>
          <tr>
            <th>Archivos</th>
            <th>Calidad</th>
            <th>Tipo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <span className="bulk-label">{selectedCount} archivos seleccionados</span>
              <span className="bulk-sub">de {totalCount} totales</span>
            </td>
            <td>
              <div className="seg">
                <button className={`seg-btn ${selectedQuality === 'compressed' ? 'active' : ''}`} onClick={() => setSelectedQuality('compressed')}>Comprimido</button>
                <button className={`seg-btn ${selectedQuality === 'original' ? 'active' : ''}`}  onClick={() => setSelectedQuality('original')}>Original</button>
              </div>
            </td>
            <td>
              <div className="seg">
                <button className={`seg-btn ${selectedKind === 'all'   ? 'active' : ''}`} onClick={() => setSelectedKind('all')}>Todos</button>
                <button className={`seg-btn ${selectedKind === 'photo' ? 'active' : ''}`} onClick={() => setSelectedKind('photo')}>Foto</button>
                <button className={`seg-btn ${selectedKind === 'video' ? 'active' : ''}`} onClick={() => setSelectedKind('video')}>Video</button>
              </div>
            </td>
            <td>
              <div className="actions">
                <button className="btn btn-purple" disabled={selectedCount === 0 || busy} onClick={onDownloadSelected}>Descargar</button>
                <button className="btn btn-cyan"   disabled={selectedCount === 0 || busy} onClick={onViewSelected}>Visualizar</button>
              </div>
            </td>
          </tr>
          <tr>
            <td>
              <span className="bulk-label">Todos los archivos</span>
              <span className="bulk-sub">{totalCount} archivos</span>
            </td>
            <td>
              <div className="seg">
                <button className={`seg-btn ${allQuality === 'compressed' ? 'active' : ''}`} onClick={() => setAllQuality('compressed')}>Comprimido</button>
                <button className={`seg-btn ${allQuality === 'original' ? 'active' : ''}`}  onClick={() => setAllQuality('original')}>Original</button>
              </div>
            </td>
            <td>
              <div className="seg">
                <button className={`seg-btn ${allKind === 'all'   ? 'active' : ''}`} onClick={() => setAllKind('all')}>Todos</button>
                <button className={`seg-btn ${allKind === 'photo' ? 'active' : ''}`} onClick={() => setAllKind('photo')}>Foto</button>
                <button className={`seg-btn ${allKind === 'video' ? 'active' : ''}`} onClick={() => setAllKind('video')}>Video</button>
              </div>
            </td>
            <td>
              <div className="actions">
                <button className="btn btn-purple" disabled={busy} onClick={onDownloadAll}>Descargar</button>
                <button className="btn btn-cyan"   disabled={busy} onClick={onViewAll}>Visualizar</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* File item card                                                      */
/* ------------------------------------------------------------------ */

function FileCard({
  file, selected, onToggle, onZoom,
}: {
  file: FileItem;
  selected: boolean;
  onToggle: () => void;
  onZoom: (file: FileItem) => void;
}) {
  const isVideo = file.kind === 'video';
  return (
    <div className={`file-card ${selected ? 'selected' : ''}`}>
      <input
        type="checkbox"
        className="file-chk"
        checked={selected}
        onChange={onToggle}
        aria-label={`Seleccionar ${file.name}`}
      />
      <button
        type="button"
        className={`file-thumb ${file.kind}`}
        onClick={() => onZoom(file)}
        aria-label={`Ampliar ${file.name}`}
      >
        <img src={file.thumb} alt={file.name} loading="lazy" />
        {isVideo ? <span className="play-overlay">▶</span> : null}
        <span className={`kind-badge tone-${isVideo ? 'info' : file.kind === 'drawing' ? 'warning' : file.kind === 'signature' ? 'success' : 'neutral'}`}>
          {isVideo ? 'Video' : file.kind === 'drawing' ? 'Trazo' : file.kind === 'signature' ? 'Firma' : 'Foto'}
        </span>
        <MediaWatermark />
      </button>
      <div className="file-name" title={file.name}>{file.name}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Bucket (Interno / Externo / única)                                  */
/* ------------------------------------------------------------------ */

const SIDE_LABEL: Record<Side, string> = {
  interno: 'Interno',
  externo: 'Externo',
  left: 'Left',
  right: 'Right',
  unica: 'Evidencia',
};

function BucketBox({
  bucket,
  selected, toggleSelected, toggleAll, onZoom,
}: {
  bucket: Bucket;
  selected: Set<string>;
  toggleSelected: (id: string) => void;
  toggleAll: (ids: string[], next: boolean) => void;
  onZoom: (file: FileItem) => void;
}) {
  const ids = bucket.files.map((f) => f.id);
  const allChecked = ids.every((id) => selected.has(id));
  const someChecked = ids.some((id) => selected.has(id));
  const ref = (el: HTMLInputElement | null) => {
    if (el) el.indeterminate = !allChecked && someChecked;
  };
  const photos = bucket.files.filter((f) => f.kind === 'photo' || f.kind === 'drawing' || f.kind === 'signature').length;
  const videos = bucket.files.filter((f) => f.kind === 'video').length;

  return (
    <div className={`bucket bucket-${bucket.side}`}>
      <header className="bucket-head">
        <label className="bucket-title">
          <input
            type="checkbox"
            ref={ref}
            checked={allChecked && ids.length > 0}
            onChange={(e) => toggleAll(ids, e.target.checked)}
          />
          <span className="side-label">{SIDE_LABEL[bucket.side]}</span>
        </label>
        <span className="bucket-meta">
          {photos > 0 ? <span className="pill sm tone-neutral">{photos} fotos</span> : null}
          {videos > 0 ? <span className="pill sm tone-info">{videos} videos</span> : null}
        </span>
      </header>
      <div className="file-grid">
        {bucket.files.map((f) => (
          <FileCard
            key={f.id}
            file={f}
            selected={selected.has(f.id)}
            onToggle={() => toggleSelected(f.id)}
            onZoom={onZoom}
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Punto                                                                */
/* ------------------------------------------------------------------ */

function PointCard({
  point,
  selected, toggleSelected, toggleAll, onZoom,
}: {
  point: PointBlock;
  selected: Set<string>;
  toggleSelected: (id: string) => void;
  toggleAll: (ids: string[], next: boolean) => void;
  onZoom: (file: FileItem) => void;
}) {
  const totalFiles = point.buckets.flatMap((b) => b.files).length;
  return (
    <article className="point-card">
      <header className="point-head">
        <h3 className="point-title">{point.title}</h3>
        {point.note ? <p className="point-note">{point.note}</p> : null}
      </header>
      <div className="point-body">
        {point.buckets.map((b) => (
          <BucketBox
            key={b.id}
            bucket={b}
            selected={selected}
            toggleSelected={toggleSelected}
            toggleAll={toggleAll}
            onZoom={onZoom}
          />
        ))}
      </div>
      <footer className="point-foot">
        <span className="muted">{totalFiles} archivos</span>
      </footer>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Sección                                                              */
/* ------------------------------------------------------------------ */

function VisualGallerySection({
  section,
  selected, toggleSelected, toggleAll, onZoom,
}: {
  section: SectionBlock;
  selected: Set<string>;
  toggleSelected: (id: string) => void;
  toggleAll: (ids: string[], next: boolean) => void;
  onZoom: (file: FileItem) => void;
}) {
  const cards = useMemo(() => visualCardsFromSection(section), [section]);
  const allIds = section.points.flatMap((p) => p.buckets.flatMap((b) => b.files.map((f) => f.id)));
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));

  const fileFor = (cardId: string) =>
    section.points
      .flatMap((p) => p.buckets.flatMap((b) => b.files))
      .find((f) => f.id === `visual-${cardId}`);

  return (
    <section className="section section-gallery">
      <header className="section-head">
        <label className="section-title">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => toggleAll(allIds, e.target.checked)}
          />
          <h2>Fotos de la Inspección</h2>
        </label>
        {section.description ? <div className="desc">{section.description}</div> : null}
      </header>
      <div className="section-body">
        <div className="vg-row">
          {cards.map((card) => {
            const file = fileFor(card.id);
            const isSelected = file ? selected.has(file.id) : false;
            return (
              <article key={card.id} className={`vg-card ${isSelected ? 'selected' : ''}`}>
                <div className="vg-header">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => file && toggleSelected(file.id)}
                    aria-label={`Seleccionar ${card.name}`}
                  />
                  <span className="vg-header-title">{card.header}</span>
                </div>
                <button
                  type="button"
                  className={`vg-image ${card.isSignature ? 'is-sig' : ''}`}
                  onClick={() => file && onZoom(file)}
                  aria-label={`Ampliar ${card.name}`}
                >
                  <span className="media-watermark-wrap">
                    <img src={card.image} alt={card.name} loading="lazy" />
                    <MediaWatermark />
                  </span>
                </button>
                <div className="vg-meta">
                  <strong className="vg-name">{card.name}</strong>
                  <span className="vg-desc">{card.description}</span>
                </div>
                <div className="vg-actions">
                  <button
                    type="button"
                    className="vg-btn vg-btn-purple"
                    onClick={() => alert(`Descargando ${card.name} en calidad Original`)}
                  >
                    ⬇ Descargar Original
                  </button>
                  <button
                    type="button"
                    className="vg-btn vg-btn-cyan"
                    onClick={() => alert(`Convirtiendo ${card.name} a JPG`)}
                  >
                    ⇄ Convertir JPG
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function DamagesGallery({
  section,
  selected, toggleSelected, toggleAll, onZoom,
}: {
  section: SectionBlock;
  selected: Set<string>;
  toggleSelected: (id: string) => void;
  toggleAll: (ids: string[], next: boolean) => void;
  onZoom: (file: FileItem) => void;
}) {
  const files = section.points.flatMap((p) => p.buckets.flatMap((b) => b.files));
  const allIds = files.map((f) => f.id);
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));

  return (
    <section className="section dmg-section">
      <header className="section-head">
        <label className="section-title">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => toggleAll(allIds, e.target.checked)}
          />
          <h2>{section.title}</h2>
        </label>
        {section.description ? <div className="desc">{section.description}</div> : null}
      </header>
      <div className="section-body">
        <div className="dmg-row">
          {files.map((f) => {
            const code = f.damageCode ?? '—';
            const isSel = selected.has(f.id);
            return (
              <article key={f.id} className={`dmg-card ${isSel ? 'selected' : ''}`}>
                <header className="dmg-head">{code}</header>
                <button
                  type="button"
                  className="dmg-thumb"
                  onClick={() => onZoom(f)}
                  aria-label={`Ampliar daño ${code}`}
                >
                  <img src={f.thumb} alt={f.name} loading="lazy" />
                  <MediaWatermark />
                  <input
                    type="checkbox"
                    className="dmg-chk"
                    checked={isSel}
                    onChange={(e) => { e.stopPropagation(); toggleSelected(f.id); }}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Seleccionar ${f.name}`}
                  />
                </button>
                <footer className="dmg-foot">{code}</footer>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function SectionView({
  section,
  selected, toggleSelected, toggleAll, onZoom,
}: {
  section: SectionBlock;
  selected: Set<string>;
  toggleSelected: (id: string) => void;
  toggleAll: (ids: string[], next: boolean) => void;
  onZoom: (file: FileItem) => void;
}) {
  if (section.id === 'visual') {
    return (
      <VisualGallerySection
        section={section}
        selected={selected}
        toggleSelected={toggleSelected}
        toggleAll={toggleAll}
        onZoom={onZoom}
      />
    );
  }
  if (section.id === 'danos') {
    return (
      <DamagesGallery
        section={section}
        selected={selected}
        toggleSelected={toggleSelected}
        toggleAll={toggleAll}
        onZoom={onZoom}
      />
    );
  }
  const allIds = section.points.flatMap((p) => p.buckets.flatMap((b) => b.files.map((f) => f.id)));
  const allChecked = allIds.length > 0 && allIds.every((id) => selected.has(id));
  return (
    <section className="section">
      <header className="section-head">
        <label className="section-title">
          <input
            type="checkbox"
            checked={allChecked}
            onChange={(e) => toggleAll(allIds, e.target.checked)}
          />
          <h2>{section.title}</h2>
        </label>
        {section.description ? <div className="desc">{section.description}</div> : null}
      </header>
      <div className="section-body">
        <div className="point-grid">
          {section.points.map((p) => (
            <PointCard
              key={p.id}
              point={p}
              selected={selected}
              toggleSelected={toggleSelected}
              toggleAll={toggleAll}
              onZoom={onZoom}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* App                                                                  */
/* ------------------------------------------------------------------ */

type SetUpdater<T> = T | ((prev: T) => T);
function usePersistedSet(key: string): [Set<string>, (next: SetUpdater<Set<string>>) => void] {
  const [v, setV] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? new Set<string>(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify([...v])); } catch { /* ignore */ }
  }, [key, v]);
  return [v, setV];
}

export default function App() {
  const [selected, setSelected] = usePersistedSet('dms.selectedFiles');
  const [selQuality, setSelQuality] = useState<Quality>('original');
  const [selKind, setSelKind] = useState<'all' | 'photo' | 'video'>('all');
  const [allQuality, setAllQuality] = useState<Quality>('original');
  const [allKind, setAllKind] = useState<'all' | 'photo' | 'video'>('all');
  const [bulkDownloading, setBulkDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewStats, setPreviewStats] = useState<DownloadPreviewStats | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [eirOpen, setEirOpen] = useState(false);
  /** Solo sube al pulsar «Descargar EIR»; no se resetea al volver (evita colisión con el ref interno del modal). */
  const [eirPrintGeneration, setEirPrintGeneration] = useState(0);
  const [zoomFile, setZoomFile] = useState<FileItem | null>(null);
  const [view, setView] = useState<'report' | 'fotos'>('report');
  const [activeRow, setActiveRow] = useState<ReportRow | null>(null);
  const [watermarkAt, setWatermarkAt] = useState(() => new Date());

  useEffect(() => {
    if (activeRow?.id) setWatermarkAt(new Date());
  }, [activeRow?.id]);

  // Patio + tipo de operación + daño efectivos (default Reefer/Importación sin daño).
  const activeProfile: 'RFS 1' | 'RFS 3' = (activeRow?.patio === 'RFS 3' ? 'RFS 3' : 'RFS 1');
  const activeMovement: 'IMPORTACION' | 'EXPORTACION' = (activeRow?.tipoOperacion === 'EXPORTACION' ? 'EXPORTACION' : 'IMPORTACION');
  const activeHasDamage: boolean = activeRow?.tieneDano === true;

  const sections = useMemo(
    () => buildSections(activeProfile, activeMovement, activeHasDamage),
    [activeProfile, activeMovement, activeHasDamage],
  );
  const allFiles = useMemo(
    () => sections.flatMap((s) => s.points).flatMap((p) => p.buckets).flatMap((b) => b.files),
    [sections],
  );
  const totalCount = allFiles.length;

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = (ids: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) ids.forEach((id) => next.add(id));
      else ids.forEach((id) => next.delete(id));
      return next;
    });
  };

  const downloadIds = useMemo(() => {
    return [...selected].filter((id) => {
      if (selKind === 'all') return true;
      const f = allFiles.find((x) => x.id === id);
      if (!f) return false;
      return selKind === 'photo' ? f.kind !== 'video' : f.kind === 'video';
    });
  }, [selected, selKind, allFiles]);

  const allFilteredIds = useMemo(() => {
    return allFiles.filter((f) => {
      if (allKind === 'all') return true;
      return allKind === 'photo' ? f.kind !== 'video' : f.kind === 'video';
    }).map((f) => f.id);
  }, [allKind, allFiles]);

  const filesForIds = useCallback(
    (ids: string[]) => ids.map((id) => allFiles.find((f) => f.id === id)).filter((f): f is FileItem => !!f),
    [allFiles],
  );

  const containerCode = activeRow?.contenedor ?? 'TRHU5475667';

  const runZipDownload = useCallback(
    async (ids: string[], quality: Quality) => {
      const files = filesForIds(ids);
      if (files.length === 0) {
        window.alert('No hay archivos que coincidan con el tipo seleccionado.');
        return;
      }
      setBulkDownloading(true);
      try {
        await downloadFilesAsZip(containerCode, files, quality);
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'No se pudo generar el ZIP.';
        window.alert(msg);
      } finally {
        setBulkDownloading(false);
      }
    },
    [filesForIds, containerCode],
  );

  const openPreview = useCallback(
    async (ids: string[], quality: Quality, kind: BulkMediaKind) => {
      const filtered = filterFilesByKind(filesForIds(ids), kind);
      if (filtered.length === 0) {
        window.alert('No hay archivos que coincidan con el tipo seleccionado.');
        return;
      }
      setPreviewOpen(true);
      setPreviewLoading(true);
      setPreviewStats(null);
      setPreviewError(null);
      try {
        const stats = await computeDownloadPreview(filtered, quality);
        setPreviewStats(stats);
      } catch (e) {
        setPreviewError(e instanceof Error ? e.message : 'No se pudo calcular el resumen.');
      } finally {
        setPreviewLoading(false);
      }
    },
    [filesForIds],
  );

  const onDownloadSelected = () => void runZipDownload(downloadIds, selQuality);
  const onViewSelected = () => void openPreview(downloadIds, selQuality, selKind);
  const onDownloadAll = () => void runZipDownload(allFilteredIds, allQuality);
  const onViewAll = () => void openPreview(allFilteredIds, allQuality, allKind);

  const onOpenFotos = (row: ReportRow) => {
    setActiveRow(row);
    setSelected(new Set());
    setView('fotos');
    setEirOpen(false);
    window.scrollTo({ top: 0 });
  };
  const onOpenEir = (row: ReportRow) => {
    setActiveRow(row);
    setSelected(new Set());
    setView('fotos');
    setEirOpen(true);
    window.scrollTo({ top: 0 });
  };
  const onDownloadEirPdf = (row: ReportRow) => {
    setActiveRow(row);
    setSelected(new Set());
    setView('fotos');
    setEirOpen(true);
    setEirPrintGeneration((g) => g + 1);
    window.scrollTo({ top: 0 });
  };
  const onBackToReport = () => {
    setEirOpen(false);
    setView('report');
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    if (!zoomFile) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoomFile(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomFile]);

  const titleMov = activeRow?.movimiento ?? '1125533';
  const watermarkText = useMemo(
    () => formatDmsMediaWatermark(containerCode, watermarkAt),
    [containerCode, watermarkAt],
  );

  if (view === 'report') {
    return <ReportScreen onOpenFotos={onOpenFotos} onOpenEir={onOpenEir} onDownloadEirPdf={onDownloadEirPdf} />;
  }

  return (
    <MediaWatermarkContext.Provider value={watermarkText}>
      <header className="topbar">
        <button type="button" className="btn-back" onClick={onBackToReport} title="Volver al reporte">← Reporte</button>
        <span className="brand"><span className="flag-dot" /> RFS — DMS Ecuador</span>
        <span className="item">Menú</span>
        <span className="item active">Ambiente: Producción</span>
        <span className="right">
          <button className="btn-link" type="button">Monitor Servicios</button>
          <span className="user-pill">Bienvenido, apptelink</span>
        </span>
      </header>

      <button
        className="eir-fab"
        type="button"
        onClick={() => setEirOpen(true)}
        title="Abrir vista previa del EIR"
      >
        <span className="eir-fab-icon" aria-hidden>
          <img src="/img/rfs-logo.jpg" alt="" />
        </span>
        <span className="eir-fab-text">
          <span className="eir-fab-title">Vista previa EIR</span>
          <span className="eir-fab-sub">#{titleMov}</span>
        </span>
      </button>

      <EirPreview
        open={eirOpen}
        onClose={() => setEirOpen(false)}
        isReefer={activeProfile === 'RFS 1'}
        hasDamage={activeHasDamage}
        isImport={activeMovement === 'IMPORTACION'}
        printGeneration={eirPrintGeneration}
      />

      <main className="page">
        <div className="page-title">
          <span>Fotos Contenedor {containerCode}</span>
          <span className="meta">— Movimiento {titleMov}</span>
          <span className={`page-chip page-chip-mov ${activeMovement === 'IMPORTACION' ? 'imp' : 'exp'}`}>
            {activeMovement === 'IMPORTACION' ? '⤓ Importación' : '⤴ Exportación'}
          </span>
          <span className={`page-chip page-chip-prof ${activeProfile === 'RFS 1' ? 'reefer' : 'dry'}`}>
            {activeProfile === 'RFS 1' ? '❄ RFS 1 · Reefer' : '◰ RFS 3 · Dry'}
          </span>
          {activeHasDamage ? <span className="page-chip page-chip-dmg">⚠ Con Daños</span> : <span className="page-chip page-chip-ok">✓ Sin Daños</span>}
        </div>

        <BulkDownloadTable
          selectedCount={selected.size}
          totalCount={totalCount}
          selectedQuality={selQuality} setSelectedQuality={setSelQuality}
          selectedKind={selKind}       setSelectedKind={setSelKind}
          allQuality={allQuality}      setAllQuality={setAllQuality}
          allKind={allKind}            setAllKind={setAllKind}
          onDownloadSelected={onDownloadSelected}
          onViewSelected={onViewSelected}
          onDownloadAll={onDownloadAll}
          onViewAll={onViewAll}
          busy={bulkDownloading}
        />

        <DownloadPreviewModal
          open={previewOpen}
          loading={previewLoading}
          stats={previewStats}
          error={previewError}
          containerCode={containerCode}
          onClose={() => setPreviewOpen(false)}
        />

        {sections.map((s) => (
          <SectionView
            key={s.id}
            section={s}
            selected={selected}
            toggleSelected={toggleSelected}
            toggleAll={toggleAll}
            onZoom={setZoomFile}
          />
        ))}
      </main>

      {zoomFile ? (
        <div className="dms-lightbox" role="dialog" aria-modal="true" onClick={() => setZoomFile(null)}>
          <figure className="dms-lightbox-fig" onClick={(e) => e.stopPropagation()}>
            <div className="dms-lightbox-media">
              {zoomFile.kind === 'video' ? (
                <video
                  src={zoomFile.src ?? zoomFile.thumb}
                  poster={zoomFile.thumb}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  className="dms-lightbox-video"
                />
              ) : (
                <img src={zoomFile.thumb} alt={zoomFile.name} />
              )}
              <MediaWatermark />
            </div>
            <figcaption>
              {zoomFile.name}
              {zoomFile.kind === 'video' && zoomFile.src ? <span className="muted"> · {zoomFile.src.split('/').pop()}</span> : null}
            </figcaption>
          </figure>
          <button type="button" className="dms-lightbox-close" onClick={() => setZoomFile(null)}>Cerrar ✕ (Esc)</button>
        </div>
      ) : null}
    </MediaWatermarkContext.Provider>
  );
}

/**
 * Fotos reales del contenedor agrupadas por punto de inspección.
 * Sirven tanto para el DMS (miniaturas de cada bucket) como para
 * la sección "Inspección visual del contenedor" del EIR.
 */

export const SAMPLE_PHOTOS = {
  right: [
    '/img/samples/right-1.jpg',
    '/img/samples/right-2.jpg',
    '/img/samples/right-3.jpg',
  ],
  left: [
    '/img/samples/left-1.jpg',
    '/img/samples/left-2.jpg',
    '/img/samples/left-3.jpg',
    '/img/samples/left-4.jpg',
  ],
  front: [
    '/img/samples/front-1.jpg',
  ],
  floor: [
    '/img/samples/floor-1.jpg',
  ],
  door: [
    '/img/samples/door-1.jpg',
    '/img/samples/door-2.jpg',
  ],
  roof: [
    '/img/samples/roof-1.jpg',
    '/img/samples/roof-2.jpg',
    '/img/samples/roof-3.jpg',
    '/img/samples/roof-4.jpg',
  ],
  subfloor: [
    '/img/samples/subfloor-1.jpg',
    '/img/samples/subfloor-2.jpg',
  ],
};

export type PointKey = keyof typeof SAMPLE_PHOTOS;

/**
 * Videos públicos de demostración (Google sample videos bucket).
 * Se usan para probar el reproductor del lightbox.
 */
export const SAMPLE_VIDEOS: string[] = [
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerMeltdowns.mp4',
];

/** Devuelve la URL de un video sample, ciclando por el índice. */
export function pickVideo(idx: number): string {
  return SAMPLE_VIDEOS[((idx % SAMPLE_VIDEOS.length) + SAMPLE_VIDEOS.length) % SAMPLE_VIDEOS.length];
}

/** Devuelve `count` fotos del punto, ciclando si hace falta. */
export function pickPhotos(key: PointKey, count: number): string[] {
  const src = SAMPLE_PHOTOS[key];
  if (count <= 0 || src.length === 0) return [];
  return Array.from({ length: count }, (_, i) => src[i % src.length]);
}

/** Bloques de inspección visual usados en el EIR. */
export type VisualPoint = {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'danger';
  photos: string[];
};

/**
 * Reefer (RFS 1) — 8 puntos de inspección en el anexo (bloque principal del EIR).
 * Los sub-componentes del frontal se publican después, en {@link VISUAL_POINTS_REEFER_FRONT_SUBS}.
 */
export const VISUAL_POINTS_REEFER: VisualPoint[] = [
  { id: 'right',   label: 'Right Panel',           status: 'ok',   photos: SAMPLE_PHOTOS.right },
  { id: 'front',   label: 'Front Panel de Reefer', status: 'ok',   photos: SAMPLE_PHOTOS.front },
  { id: 'left',    label: 'Left Panel',            status: 'ok',   photos: SAMPLE_PHOTOS.left },
  { id: 'tfloor',  label: 'T-Floor',               status: 'ok',   photos: SAMPLE_PHOTOS.floor },
  { id: 'machine', label: 'Machine',               status: 'ok',   photos: SAMPLE_PHOTOS.front.concat(SAMPLE_PHOTOS.right) },
  { id: 'roof',    label: 'Roof Panel',            status: 'warn', photos: SAMPLE_PHOTOS.roof },
  { id: 'sub',     label: 'Subfloor',              status: 'ok',   photos: SAMPLE_PHOTOS.subfloor },
  { id: 'doors',   label: 'Door Panel',            status: 'ok',   photos: SAMPLE_PHOTOS.door },
];

/** Front Panel de Reefer por componente — sección posterior a los 8 puntos en el EIR. */
export const VISUAL_POINTS_REEFER_FRONT_SUBS: VisualPoint[] = [
  {
    id: 'fp-usda',
    label: 'Puerto USDA Cerrado',
    status: 'ok',
    photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[0]].filter(Boolean),
  },
  {
    id: 'fp-cond',
    label: 'Conductos del Espejo',
    status: 'ok',
    photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[1] ?? SAMPLE_PHOTOS.right[0]].filter(Boolean),
  },
  {
    id: 'fp-otras',
    label: 'Otras Fotos',
    status: 'ok',
    photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.left[0]].filter(Boolean),
  },
  {
    id: 'fp-ext',
    label: 'Externo Panel Frontal',
    status: 'ok',
    photos: [SAMPLE_PHOTOS.front[0], SAMPLE_PHOTOS.right[2] ?? SAMPLE_PHOTOS.right[0]].filter(Boolean),
  },
];

/** Dry (RFS 3) — 7 puntos de inspección (sin Undercarriage). */
export const VISUAL_POINTS_DRY: VisualPoint[] = [
  { id: 'right',   label: 'Right Panel', status: 'ok',   photos: SAMPLE_PHOTOS.right },
  { id: 'front',   label: 'Front Panel', status: 'ok',   photos: SAMPLE_PHOTOS.front },
  { id: 'left',    label: 'Left Panel',  status: 'ok',   photos: SAMPLE_PHOTOS.left },
  { id: 'plywood', label: 'Plywood',     status: 'ok',   photos: SAMPLE_PHOTOS.floor },
  { id: 'roof',    label: 'Roof Panel',  status: 'warn', photos: SAMPLE_PHOTOS.roof },
  { id: 'sub',     label: 'Subfloor',    status: 'ok',   photos: SAMPLE_PHOTOS.subfloor },
  { id: 'doors',   label: 'Door Panel',  status: 'ok',   photos: SAMPLE_PHOTOS.door },
];

/** Alias retrocompatible — por defecto mostramos Reefer (8 puntos). */
export const VISUAL_POINTS: VisualPoint[] = VISUAL_POINTS_REEFER;

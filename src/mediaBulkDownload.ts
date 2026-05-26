import JSZip from 'jszip';

export type BulkQuality = 'compressed' | 'original';
export type BulkMediaKind = 'all' | 'photo' | 'video';

export type BulkFile = {
  id: string;
  kind: string;
  name: string;
  thumb: string;
  src?: string;
};

export type DownloadPreviewStats = {
  totalFiles: number;
  photoCount: number;
  videoCount: number;
  otherCount: number;
  totalBytes: number;
  quality: BulkQuality;
};

const COMPRESSED_JPEG_QUALITY = 0.62;
const COMPRESSED_MAX_WIDTH = 1280;
/** Estimación de peso tras comprimir fotos (sin volver a descargar cada blob). */
const COMPRESSED_PHOTO_RATIO = 0.32;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(2)} MB`;
  if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

export function filterFilesByKind(files: BulkFile[], kind: BulkMediaKind): BulkFile[] {
  if (kind === 'all') return files;
  if (kind === 'video') return files.filter((f) => f.kind === 'video');
  return files.filter((f) => f.kind !== 'video');
}

function fileDownloadUrl(file: BulkFile): string {
  return file.kind === 'video' ? file.src ?? file.thumb : file.thumb;
}

function zipEntryName(containerCode: string, file: BulkFile, quality: BulkQuality): string {
  const safeContainer = containerCode.replace(/[^\w-]+/g, '_');
  const base = file.name.replace(/^.*[\\/]/, '');
  if (quality === 'compressed') {
    const stem = base.replace(/\.[^.]+$/, '');
    const ext = file.kind === 'video' ? (base.includes('.') ? base.slice(base.lastIndexOf('.')) : '.mp4') : '.jpg';
    return `${safeContainer}_${stem}${ext}`;
  }
  return `${safeContainer}/${base}`;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`No se pudo cargar: ${url}`));
    img.src = url;
  });
}

async function fetchBlob(url: string): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error al obtener ${url}`);
  return res.blob();
}

async function compressImageBlob(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, COMPRESSED_MAX_WIDTH / img.width);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas no disponible');
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Compresión fallida'))),
        'image/jpeg',
        COMPRESSED_JPEG_QUALITY,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function blobForZip(file: BulkFile, quality: BulkQuality): Promise<Blob> {
  const url = fileDownloadUrl(file);
  const blob = await fetchBlob(url);
  if (quality === 'original' || file.kind === 'video') return blob;
  if (file.kind === 'photo' || file.kind === 'drawing' || file.kind === 'signature') {
    try {
      return await compressImageBlob(blob);
    } catch {
      return blob;
    }
  }
  return blob;
}

export async function fetchBlobSize(url: string): Promise<number> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    const len = res.headers.get('content-length');
    if (len) return Number(len);
  } catch {
    /* fallback */
  }
  const blob = await fetchBlob(url);
  return blob.size;
}

export async function computeDownloadPreview(
  files: BulkFile[],
  quality: BulkQuality,
): Promise<DownloadPreviewStats> {
  let photoCount = 0;
  let videoCount = 0;
  let otherCount = 0;
  let totalBytes = 0;

  for (const file of files) {
    if (file.kind === 'video') videoCount += 1;
    else if (file.kind === 'photo') photoCount += 1;
    else otherCount += 1;

    const url = fileDownloadUrl(file);
    let size = 0;
    try {
      size = await fetchBlobSize(url);
    } catch {
      size = file.kind === 'video' ? 2_500_000 : 400_000;
    }

    if (quality === 'compressed' && file.kind !== 'video') {
      totalBytes += Math.round(size * COMPRESSED_PHOTO_RATIO);
    } else {
      totalBytes += size;
    }
  }

  return {
    totalFiles: files.length,
    photoCount,
    videoCount,
    otherCount,
    totalBytes,
    quality,
  };
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export async function downloadFilesAsZip(
  containerCode: string,
  files: BulkFile[],
  quality: BulkQuality,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  if (files.length === 0) return;

  const zip = new JSZip();
  const safeContainer = containerCode.replace(/[^\w-]+/g, '_') || 'contenedor';
  let done = 0;

  for (const file of files) {
    const blob = await blobForZip(file, quality);
    zip.file(zipEntryName(safeContainer, file, quality), blob);
    done += 1;
    onProgress?.(done, files.length);
  }

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: quality === 'compressed' ? 9 : 6 },
  });

  const suffix = quality === 'compressed' ? '' : '_original';
  triggerBlobDownload(zipBlob, `${safeContainer}${suffix}.zip`);
}

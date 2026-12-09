export interface OptimizedCoverImage {
  dataUrl: string;
  mime: string;
  width: number;
  height: number;
  sizeBytes: number;
  fileName: string;
}

const ACCEPTED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const DEFAULT_MAX_WIDTH = 1280;
const DEFAULT_QUALITY = 0.85;
const MAX_COVER_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024); // 1.5 MB

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const base64 = dataUrl.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadImageElement(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    img.src = objectUrl;
  });
}

/**
 * Redimensiona proporcionalmente una imagen a un máximo de 1280px de ancho
 * y la comprime en WebP (calidad 0.85) usando `<canvas>` antes de enviarla al backend.
 */
export async function optimizeGameCoverImage(
  file: File,
  options?: { maxWidth?: number; quality?: number },
): Promise<OptimizedCoverImage> {
  if (!ACCEPTED_MIME_TYPES.has(file.type)) {
    throw new Error('Formato no soportado. Usa una imagen PNG, JPEG o WebP.');
  }

  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_WIDTH;
  const quality = options?.quality ?? DEFAULT_QUALITY;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadImageElement(objectUrl);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (naturalWidth <= 0 || naturalHeight <= 0) {
      throw new Error('La imagen seleccionada tiene dimensiones inválidas.');
    }

    const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Tu navegador no permite procesar imágenes con Canvas.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    let mime = 'image/webp';

    // Respaldo a JPEG solo si el navegador no soporta codificación WebP en canvas
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      mime = 'image/jpeg';
    }

    const sizeBytes = estimateDataUrlBytes(dataUrl);
    if (sizeBytes <= 0) {
      throw new Error('No se pudo comprimir la imagen seleccionada.');
    }
    if (sizeBytes > MAX_COVER_IMAGE_BYTES) {
      throw new Error(
        'La imagen optimizada supera el límite de 1.5 MB. Intenta con una imagen más ligera.',
      );
    }

    return {
      dataUrl,
      mime,
      width: targetWidth,
      height: targetHeight,
      sizeBytes,
      fileName: file.name,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

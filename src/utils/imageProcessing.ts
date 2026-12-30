export interface ScoredFrame<T = string> {
  id: string;
  data: T;
  sharpness: number;
  timestampMs: number;
}

/**
 * Computes Laplacian variance on a grayscale luminance buffer (values 0..255).
 * Higher variance indicates sharper edges and better focus for OCR/box scanning.
 */
export function computeLaplacianVariance(
  gray: Uint8ClampedArray | number[],
  width: number,
  height: number,
): number {
  if (width < 3 || height < 3 || gray.length < width * height) {
    return 0;
  }

  const count = (width - 2) * (height - 2);
  let sum = 0;
  let sumSq = 0;

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const lap =
        gray[idx - width] +
        gray[idx + width] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      sum += lap;
      sumSq += lap * lap;
    }
  }

  const mean = sum / count;
  const variance = sumSq / count - mean * mean;
  return Math.max(0, Math.round(variance * 100) / 100);
}

/**
 * Selects top-K sharpest frames spread across the recording timeline
 * so Vision LLM sees front, side, and expiry faces of a rotated box.
 */
export function selectTopSharpFrames<T>(
  frames: Array<ScoredFrame<T>>,
  maxCount = 4,
): Array<ScoredFrame<T>> {
  if (frames.length <= maxCount) {
    return [...frames].sort((a, b) => b.sharpness - a.sharpness);
  }

  const bucketSize = Math.ceil(frames.length / maxCount);
  const picked: Array<ScoredFrame<T>> = [];

  for (let i = 0; i < frames.length && picked.length < maxCount; i += bucketSize) {
    const slice = frames.slice(i, i + bucketSize);
    let best = slice[0];
    for (const candidate of slice) {
      if (candidate.sharpness > best.sharpness) {
        best = candidate;
      }
    }
    if (best) picked.push(best);
  }

  return picked.sort((a, b) => b.sharpness - a.sharpness);
}

export function rgbaToGrayscale(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = Math.round(0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]);
  }
  return gray;
}

/**
 * Enhances contrast & legibility of handwritten prescription images using canvas.
 */
export async function enhancePrescriptionImage(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.filter = 'contrast(1.22) saturate(0.9) brightness(1.03)';
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export function measureVideoFrame(
  video: HTMLVideoElement,
  targetWidth = 360,
): { dataUrl: string; sharpness: number } | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const aspect = video.videoHeight / video.videoWidth;
  const w = targetWidth;
  const h = Math.max(3, Math.round(w * aspect));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(video, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const gray = rgbaToGrayscale(imgData.data, w, h);
  const sharpness = computeLaplacianVariance(gray, w, h);

  // Full quality JPEG for Vision upload
  const hiW = Math.min(960, video.videoWidth);
  const hiH = Math.round(hiW * aspect);
  const hiCanvas = document.createElement('canvas');
  hiCanvas.width = hiW;
  hiCanvas.height = hiH;
  const hiCtx = hiCanvas.getContext('2d');
  hiCtx?.drawImage(video, 0, 0, hiW, hiH);

  return {
    dataUrl: hiCanvas.toDataURL('image/jpeg', 0.82),
    sharpness,
  };
}

/**
 * Reads an uploaded image File and downscales/compresses it to a JPEG data URL.
 */
export async function compressImageFile(
  file: File,
  maxDim = 720,
  quality = 0.82,
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

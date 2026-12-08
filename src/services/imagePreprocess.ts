import type { PreprocessOptions } from '../types';

export interface DetectedGrid {
  rowBounds: Array<{ y1: number; y2: number }>;
  colBounds: Array<{ x1: number; x2: number }>;
  xLines: number[];
  yLines: number[];
  tableRect: { x1: number; y1: number; x2: number; y2: number };
}

export interface PreprocessResult {
  canvas: HTMLCanvasElement;
  colorCanvas: HTMLCanvasElement; // cropped + rotated + deskewed original color (for blue-ink handwriting check & cell crops!)
  previewDataUrl: string;
  width: number;
  height: number;
  deskewAngle: number;
  grid: DetectedGrid | null;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Không thể đọc tệp hình ảnh. Vui lòng thử ảnh PNG, JPG hoặc WebP.'));
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh từ thiết bị.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Estimates fine tilt angle (-5..+5 degrees) on a downsampled grayscale image
 * by maximizing horizontal projection variance (peaks on text lines & ruled borders).
 */
function estimateDeskewAngle(srcCanvas: HTMLCanvasElement): number {
  const maxDim = 560;
  const scale = Math.min(1, maxDim / Math.max(srcCanvas.width, srcCanvas.height));
  const sw = Math.max(80, Math.round(srcCanvas.width * scale));
  const sh = Math.max(80, Math.round(srcCanvas.height * scale));

  const small = document.createElement('canvas');
  small.width = sw;
  small.height = sh;
  const sctx = small.getContext('2d', { willReadFrequently: true });
  if (!sctx) return 0;
  sctx.fillStyle = '#ffffff';
  sctx.fillRect(0, 0, sw, sh);
  sctx.drawImage(srcCanvas, 0, 0, sw, sh);

  const imgData = sctx.getImageData(0, 0, sw, sh).data;
  // Collect dark pixel coordinates: MUST step y += 1 (never y += 2!) to avoid 2x even-bin aliasing spike at 0 deg!
  const ptsX: number[] = [];
  const ptsY: number[] = [];
  for (let y = 2; y < sh - 2; y += 1) {
    const rowOff = y * sw * 4;
    for (let x = 2; x < sw - 2; x += 2) {
      const i = rowOff + x * 4;
      const lum = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
      if (lum < 155) {
        ptsX.push(x - sw / 2);
        ptsY.push(y - sh / 2);
      }
    }
  }
  if (ptsX.length < 150) return 0;

  const scoreAngle = (deg: number): number => {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const bins = new Int32Array(sh + 60);
    const offset = Math.floor(bins.length / 2);
    for (let i = 0; i < ptsX.length; i++) {
      const ry = Math.round(ptsX[i] * sinA + ptsY[i] * cosA) + offset;
      if (ry >= 0 && ry < bins.length) bins[ry]++;
    }
    let energy = 0;
    for (let i = 0; i < bins.length; i++) {
      energy += bins[i] * bins[i];
    }
    return energy;
  };

  let bestAngle = 0;
  let bestScore = scoreAngle(0);

  // Coarse search: -5.5..+5.5 step 0.5
  for (let a = -5.5; a <= 5.5; a += 0.5) {
    if (a === 0) continue;
    const s = scoreAngle(a);
    if (s > bestScore * 1.005) {
      bestScore = s;
      bestAngle = a;
    }
  }

  // Fine search around bestAngle: step 0.2
  const center = bestAngle;
  for (let a = center - 0.6; a <= center + 0.6; a += 0.2) {
    const rounded = Math.round(a * 10) / 10;
    const s = scoreAngle(rounded);
    if (s > bestScore) {
      bestScore = s;
      bestAngle = rounded;
    }
  }

  // Only apply if clearly tilted (>= 0.4 deg) and meaningfully beats 0 deg
  const zeroScore = scoreAngle(0);
  if (Math.abs(bestAngle) < 0.4 || bestScore < zeroScore * 1.015) {
    return 0;
  }
  return bestAngle;
}

/**
 * Core CV preprocessing pipeline that works on BOTH uploaded images AND rendered scanned PDF canvases!
 * - Smart portrait-friendly upscaling (caps by WIDTH so tall portrait A4 scans keep crisp 2200px+ width!)
 * - Optional automatic fine deskew (-5..+5 deg)
 * - Red/pink company stamp removal while PRESERVING blue-pen handwriting & black text!
 * - Integral-image adaptive thresholding (handles shadows/uneven lighting)
 * - Intersection-based Ruled Table Grid Finder (ignores decorative logo bars on portrait pages!)
 */
export function preprocessCanvasForOcr(
  inputCanvas: HTMLCanvasElement,
  options: PreprocessOptions
): PreprocessResult {
  const srcW = inputCanvas.width;
  const srcH = inputCanvas.height;

  // 1. Apply normalized crop if present
  const crop = options.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.max(0, Math.round(crop.x * srcW));
  const sy = Math.max(0, Math.round(crop.y * srcH));
  const sw = Math.max(20, Math.min(srcW - sx, Math.round(crop.w * srcW)));
  const sh = Math.max(20, Math.min(srcH - sy, Math.round(crop.h * srcH)));

  // 2. Portrait-friendly upscale!
  // Previously capping Math.max(sw, sh) at 3400 starved tall portrait A4 pages of horizontal width.
  // Now target crisp width up to 2400px (and max height 4600px) so dense 8-col portrait tables stay sharp!
  const desiredWidth = sw < 1400 ? sw * Math.max(2, options.upscale) : sw * options.upscale;
  const maxScaleByWidth = 2500 / Math.max(1, sw);
  const maxScaleByHeight = 4600 / Math.max(1, sh);
  const maxAllowedScale = Math.min(maxScaleByWidth, maxScaleByHeight);
  const scale = Math.max(1, Math.min(desiredWidth / Math.max(1, sw), maxAllowedScale));

  const scaledW = Math.round(sw * scale);
  const scaledH = Math.round(sh * scale);

  // Build intermediate cropped canvas first (also used to estimate deskew angle)
  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = scaledW;
  cropCanvas.height = scaledH;
  const cropCtx = cropCanvas.getContext('2d', { willReadFrequently: true });
  if (!cropCtx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  cropCtx.fillStyle = '#ffffff';
  cropCtx.fillRect(0, 0, scaledW, scaledH);
  cropCtx.imageSmoothingEnabled = true;
  cropCtx.imageSmoothingQuality = 'high';
  cropCtx.drawImage(inputCanvas, sx, sy, sw, sh, 0, 0, scaledW, scaledH);

  // 3. Rotation + Auto-Deskew
  let deskewAngle = 0;
  if (options.autoDeskew && options.rotateDeg % 90 === 0) {
    // Estimate deskew after 90-deg rotation if needed
    if (options.rotateDeg === 0) {
      deskewAngle = estimateDeskewAngle(cropCanvas);
    }
  }
  const totalDeg = options.rotateDeg + deskewAngle;
  const rad = (totalDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const outW = Math.max(1, Math.round(scaledW * absCos + scaledH * absSin));
  const outH = Math.max(1, Math.round(scaledW * absSin + scaledH * absCos));

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = outW;
  colorCanvas.height = outH;
  const colorCtx = colorCanvas.getContext('2d', { willReadFrequently: true });
  if (!colorCtx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  colorCtx.fillStyle = '#ffffff';
  colorCtx.fillRect(0, 0, outW, outH);
  colorCtx.imageSmoothingEnabled = true;
  colorCtx.imageSmoothingQuality = 'high';
  colorCtx.save();
  colorCtx.translate(outW / 2, outH / 2);
  colorCtx.rotate(rad);
  colorCtx.drawImage(cropCanvas, -scaledW / 2, -scaledH / 2, scaledW, scaledH);
  colorCtx.restore();

  // If user rotated 90/180/270 and autoDeskew is enabled, compute deskew now on rotated canvas
  if (options.autoDeskew && options.rotateDeg % 90 === 0 && options.rotateDeg !== 0) {
    const fineDeg = estimateDeskewAngle(colorCanvas);
    if (fineDeg !== 0) {
      deskewAngle = fineDeg;
      const fRad = (fineDeg * Math.PI) / 180;
      const tmp = document.createElement('canvas');
      tmp.width = outW;
      tmp.height = outH;
      const tctx = tmp.getContext('2d');
      if (tctx) {
        tctx.fillStyle = '#ffffff';
        tctx.fillRect(0, 0, outW, outH);
        tctx.translate(outW / 2, outH / 2);
        tctx.rotate(fRad);
        tctx.drawImage(colorCanvas, -outW / 2, -outH / 2);
        colorCtx.clearRect(0, 0, outW, outH);
        colorCtx.drawImage(tmp, 0, 0);
      }
    }
  }

  // Create processed grayscale/thresholded canvas
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

  const imgData = colorCtx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  const pixelCount = outW * outH;
  const gray = new Uint8Array(pixelCount);

  // 4. Red/Magenta stamp removal + BLUE-PEN ENHANCEMENT + grayscale
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    const blueDominance = b - r;
    const redDominance = r - Math.max(g, b);

    if (options.removeRedStamp && redDominance > 26 && r > 100) {
      // Lift pure red/pink stamp ink toward white while keeping black ink underneath dark
      const lifted = Math.min(255, Math.round(r * 1.18 + 26));
      r = lifted;
      g = lifted;
      b = lifted;
    } else if (options.removeRedStamp && redDominance > 14 && r > 155) {
      const lifted = Math.min(255, Math.round((r + 255) / 2));
      r = lifted;
      g = lifted;
      b = lifted;
    } else if (blueDominance > 22 && b > 85) {
      // Preserve & darken blue ballpoint pen handwriting so OCR can see thin pen strokes clearly!
      const darkened = Math.max(0, Math.round(r * 0.55 + g * 0.25));
      gray[p] = darkened;
      continue;
    }

    gray[p] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }

  // 5. Contrast stretching (percentile clip 0.8%..99.2%)
  const hist = new Uint32Array(256);
  for (let p = 0; p < pixelCount; p++) hist[gray[p]]++;
  let lowClip = 0;
  let highClip = 255;
  let acc = 0;
  const lowTarget = Math.floor(pixelCount * 0.008);
  const highTarget = Math.floor(pixelCount * 0.992);
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc <= lowTarget) lowClip = v;
    if (acc <= highTarget) highClip = v;
  }
  const span = Math.max(24, highClip - lowClip);
  const stretched = new Uint8Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const norm = ((gray[p] - lowClip) * 255) / span;
    stretched[p] = norm < 0 ? 0 : norm > 255 ? 255 : Math.round(norm);
  }

  // 6. Optional unsharp mask sharpen
  let working = stretched;
  if (options.sharpen && outW > 3 && outH > 3) {
    const sharp = new Uint8Array(pixelCount);
    sharp.set(stretched);
    for (let y = 1; y < outH - 1; y++) {
      const rowOff = y * outW;
      for (let x = 1; x < outW - 1; x++) {
        const idx = rowOff + x;
        const val =
          stretched[idx] * 5 -
          stretched[idx - 1] -
          stretched[idx + 1] -
          stretched[idx - outW] -
          stretched[idx + outW];
        sharp[idx] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
    working = sharp;
  }

  // 7. Integral-image adaptive local thresholding
  const finalGray = new Uint8Array(pixelCount);
  if (options.adaptiveThreshold) {
    const integral = new Float64Array((outW + 1) * (outH + 1));
    const iw = outW + 1;
    for (let y = 0; y < outH; y++) {
      let rowSum = 0;
      const yOff = y * outW;
      const iyOff = (y + 1) * iw;
      const prevIyOff = y * iw;
      for (let x = 0; x < outW; x++) {
        rowSum += working[yOff + x];
        integral[iyOff + x + 1] = integral[prevIyOff + x + 1] + rowSum;
      }
    }

    const halfWin = Math.max(14, Math.min(34, Math.round(Math.min(outW, outH) / 38)));
    const delta = 12;

    for (let y = 0; y < outH; y++) {
      const y1 = Math.max(0, y - halfWin);
      const y2 = Math.min(outH - 1, y + halfWin);
      const rowOff = y * outW;
      for (let x = 0; x < outW; x++) {
        const x1 = Math.max(0, x - halfWin);
        const x2 = Math.min(outW - 1, x + halfWin);
        const area = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum =
          integral[(y2 + 1) * iw + (x2 + 1)] -
          integral[y1 * iw + (x2 + 1)] -
          integral[(y2 + 1) * iw + x1] +
          integral[y1 * iw + x1];
        const localMean = sum / area;
        const val = working[rowOff + x];
        if (val < localMean - delta) {
          finalGray[rowOff + x] = Math.max(0, Math.round(val * 0.4));
        } else if (val < localMean - delta * 0.45) {
          finalGray[rowOff + x] = Math.min(255, Math.round(val * 0.82 + 18));
        } else {
          finalGray[rowOff + x] = 255;
        }
      }
    }
  } else {
    finalGray.set(working);
  }

  const outImgData = ctx.createImageData(outW, outH);
  const outBuf = outImgData.data;
  for (let i = 0, p = 0; p < pixelCount; i += 4, p++) {
    const v = finalGray[p];
    outBuf[i] = v;
    outBuf[i + 1] = v;
    outBuf[i + 2] = v;
    outBuf[i + 3] = 255;
  }
  ctx.putImageData(outImgData, 0, 0);

  // 8. Intersection-based Ruled Table Grid Detection (robust on portrait A4, short & tall tables!)
  const grid = options.detectTableGrid
    ? detectRuledTableGrid(finalGray, outW, outH)
    : null;

  return {
    canvas,
    colorCanvas,
    previewDataUrl: canvas.toDataURL('image/png'),
    width: outW,
    height: outH,
    deskewAngle,
    grid,
  };
}

export async function preprocessImageForOcr(
  imageDataUrl: string,
  options: PreprocessOptions
): Promise<PreprocessResult> {
  const img = await loadImageElement(imageDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, srcW, srcH);
  ctx.drawImage(img, 0, 0);
  return preprocessCanvasForOcr(srcCanvas, options);
}

interface HSegment {
  y: number;
  x1: number;
  x2: number;
  len: number;
}

/**
 * Intersection-based Ruled Table Grid Finder!
 * Fixes the portrait-document bug where header/logo divider bars broke tableTop/tableHeight:
 * 1. Detects all horizontal line segments (recording exact [x1..x2] span, tolerating 3px scan gaps).
 * 2. Clusters adjacent horizontal lines whose [x1..x2] spans align and are connected by vertical borders!
 * 3. Picks the true dominant table block — works equally well on a 2-row handwritten receipt (10% of A4 height)
 *    AND a 35-row portrait reconciliation table (75% of A4 height), completely ignoring decorative logo bars!
 */
export function detectRuledTableGrid(
  gray: Uint8Array,
  width: number,
  height: number
): DetectedGrid | null {
  const darkThresh = 175;
  const minHLineLen = Math.max(100, Math.round(width * 0.34));

  // Step 1: Extract horizontal line segments with their exact X bounds [x1..x2]
  const rawHSegs: HSegment[] = [];
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let bestLen = 0;
    let bestX1 = 0;
    let bestX2 = 0;

    let runStart = -1;
    let gap = 0;
    let lastDarkX = -1;

    for (let x = 0; x < width; x++) {
      // Check a 3px vertical band (y-1..y+1) so 1px jitter/tilt never breaks a horizontal border!
      const isDark =
        gray[rowOff + x] < darkThresh ||
        (y > 0 && gray[(y - 1) * width + x] < darkThresh) ||
        (y + 1 < height && gray[(y + 1) * width + x] < darkThresh);

      if (isDark) {
        if (runStart === -1) runStart = x;
        lastDarkX = x;
        gap = 0;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 4) {
          const len = lastDarkX - runStart + 1;
          if (len > bestLen) {
            bestLen = len;
            bestX1 = runStart;
            bestX2 = lastDarkX;
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      const len = lastDarkX - runStart + 1;
      if (len > bestLen) {
        bestLen = len;
        bestX1 = runStart;
        bestX2 = lastDarkX;
      }
    }

    if (bestLen >= minHLineLen) {
      rawHSegs.push({ y, x1: bestX1, x2: bestX2, len: bestLen });
    }
  }

  if (rawHSegs.length < 3) return null;

  // Merge vertically adjacent scanlines (within 8px) belonging to the same border stroke
  const mergedH: HSegment[] = [];
  const yMergeTol = Math.max(6, Math.round(height * 0.0045));
  for (const seg of rawHSegs) {
    const last = mergedH[mergedH.length - 1];
    if (last && seg.y - last.y <= yMergeTol) {
      if (seg.len > last.len) {
        last.x1 = seg.x1;
        last.x2 = seg.x2;
        last.len = seg.len;
      }
      last.y = Math.round((last.y + seg.y) / 2);
    } else {
      mergedH.push({ ...seg });
    }
  }

  if (mergedH.length < 3) return null;

  // Step 2: Group horizontal lines into vertical table clusters!
  // A logo divider bar is separated from the real table by empty space WITH NO connecting left/right vertical border!
  const hasVerticalConnector = (hA: HSegment, hB: HSegment): boolean => {
    const yTop = hA.y;
    const yBot = hB.y;
    const dy = yBot - yTop;
    if (dy < 12 || dy > height * 0.42) return false;

    // Check if there are at least 2 vertical line connectors between yTop and yBot inside [minX..maxX]
    const xMin = Math.max(0, Math.min(hA.x1, hB.x1) - 10);
    const xMax = Math.min(width - 1, Math.max(hA.x2, hB.x2) + 10);
    let connectors = 0;
    let lastConnX = -20;

    for (let x = xMin; x <= xMax; x += 2) {
      if (x - lastConnX < 14) continue;
      let darkCount = 0;
      const stepY = dy > 160 ? 2 : 1;
      let samples = 0;
      for (let y = yTop + 3; y <= yBot - 3; y += stepY) {
        samples++;
        const isDark =
          gray[y * width + x] < darkThresh ||
          (x > 0 && gray[y * width + x - 1] < darkThresh) ||
          (x + 1 < width && gray[y * width + x + 1] < darkThresh);
        if (isDark) darkCount++;
      }
      if (samples > 0 && darkCount / samples >= 0.72) {
        connectors++;
        lastConnX = x;
        if (connectors >= 2) return true;
      }
    }
    return false;
  };

  // Build connected clusters of horizontal lines that actually form a table
  const clusters: HSegment[][] = [];
  let current: HSegment[] = [mergedH[0]];
  for (let i = 1; i < mergedH.length; i++) {
    const prev = current[current.length - 1];
    const curr = mergedH[i];
    if (hasVerticalConnector(prev, curr)) {
      current.push(curr);
    } else {
      clusters.push(current);
      current = [curr];
    }
  }
  clusters.push(current);

  // Pick the strongest table cluster (most rows >= 2, largest enclosed area)
  const validClusters = clusters.filter((cl) => cl.length >= 3);
  if (validClusters.length === 0) return null;

  validClusters.sort((a, b) => {
    const scoreA = (a.length - 1) * (a[a.length - 1].y - a[0].y);
    const scoreB = (b.length - 1) * (b[b.length - 1].y - b[0].y);
    return scoreB - scoreA;
  });

  const bestCluster = validClusters[0];
  const yLines = bestCluster.map((h) => h.y);
  const tableTop = yLines[0];
  const tableBottom = yLines[yLines.length - 1];
  const tableHeight = tableBottom - tableTop;
  if (tableHeight < 40) return null;

  const tableLeft = Math.max(0, Math.min(...bestCluster.map((h) => h.x1)) - 12);
  const tableRight = Math.min(width - 1, Math.max(...bestCluster.map((h) => h.x2)) + 12);

  // Step 3: Detect TRUE continuous vertical column borders strictly inside [tableTop..tableBottom]
  // IMPORTANT: Do NOT use raw darkCount% alone — on tall 30+ row portrait tables, vertically aligned digits
  // (like '1,180,000' repeated 31 times) reach >45% total dark pixels even though their longestRun is <25px!
  // Requiring longestRun >= 45% of tableHeight guarantees ONLY genuine vertical table lines are detected.
  const vCandidates: number[] = [];
  for (let x = tableLeft; x <= tableRight; x++) {
    let longestRun = 0;
    let curRun = 0;
    let gap = 0;
    for (let y = tableTop; y <= tableBottom; y++) {
      const isDark =
        gray[y * width + x] < darkThresh ||
        (x > 0 && gray[y * width + x - 1] < darkThresh) ||
        (x + 1 < width && gray[y * width + x + 1] < darkThresh);
      if (isDark) {
        curRun++;
        gap = 0;
        if (curRun > longestRun) longestRun = curRun;
      } else {
        gap++;
        if (gap > 4) {
          curRun = 0;
          gap = 0;
        }
      }
    }
    if (longestRun >= Math.max(32, tableHeight * 0.45)) {
      vCandidates.push(x);
    }
  }

  const xLines = mergeClosePositions(vCandidates, Math.max(8, Math.round(width * 0.007)));
  if (xLines.length < 3) return null;

  // Build row & col bounds (ignore ultra-thin double-line artifacts < 16px)
  const rowBounds: Array<{ y1: number; y2: number }> = [];
  for (let i = 0; i < yLines.length - 1; i++) {
    const h = yLines[i + 1] - yLines[i];
    if (h >= 16) {
      rowBounds.push({ y1: yLines[i], y2: yLines[i + 1] });
    }
  }

  const colBounds: Array<{ x1: number; x2: number }> = [];
  for (let i = 0; i < xLines.length - 1; i++) {
    const w = xLines[i + 1] - xLines[i];
    if (w >= 20) {
      colBounds.push({ x1: xLines[i], x2: xLines[i + 1] });
    }
  }

  if (rowBounds.length < 2 || colBounds.length < 2) return null;
  if (rowBounds.length > 130 || colBounds.length > 26) return null;

  return {
    rowBounds,
    colBounds,
    xLines,
    yLines,
    tableRect: {
      x1: xLines[0],
      y1: yLines[0],
      x2: xLines[xLines.length - 1],
      y2: yLines[yLines.length - 1],
    },
  };
}

function mergeClosePositions(positions: number[], tolerance: number): number[] {
  if (positions.length === 0) return [];
  const groups: number[][] = [[positions[0]]];
  for (let i = 1; i < positions.length; i++) {
    const lastGroup = groups[groups.length - 1];
    if (positions[i] - lastGroup[lastGroup.length - 1] <= tolerance) {
      lastGroup.push(positions[i]);
    } else {
      groups.push([positions[i]]);
    }
  }
  return groups.map((g) => Math.round(g.reduce((a, b) => a + b, 0) / g.length));
}

export interface RowCellSpan {
  startCol: number;
  endCol: number; // inclusive
  x1: number;
  x2: number;
}

/**
 * Inspects internal vertical borders inside a single row [y1..y2] to detect horizontally merged cells
 * (such as "TỔNG CỘNG", "Thuế VAT (10%)", "Cộng tiền hàng có VAT" spanning multiple columns).
 * Prevents slicing merged labels in half during cell-by-cell OCR!
 */
export function getRowColumnSpans(
  canvas: HTMLCanvasElement,
  rowBound: { y1: number; y2: number },
  colBounds: Array<{ x1: number; x2: number }>
): RowCellSpan[] {
  if (colBounds.length <= 1) {
    return colBounds.map((cb, idx) => ({
      startCol: idx,
      endCol: idx,
      x1: cb.x1,
      x2: cb.x2,
    }));
  }

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return colBounds.map((cb, idx) => ({
      startCol: idx,
      endCol: idx,
      x1: cb.x1,
      x2: cb.x2,
    }));
  }

  const yStart = Math.min(canvas.height - 1, rowBound.y1 + 4);
  const yEnd = Math.max(yStart + 1, Math.min(canvas.height - 1, rowBound.y2 - 4));
  const rowH = yEnd - yStart + 1;
  if (rowH < 8) {
    return colBounds.map((cb, idx) => ({
      startCol: idx,
      endCol: idx,
      x1: cb.x1,
      x2: cb.x2,
    }));
  }

  const spans: RowCellSpan[] = [];
  let curStart = 0;

  for (let c = 0; c < colBounds.length - 1; c++) {
    const borderX = Math.round((colBounds[c].x2 + colBounds[c + 1].x1) / 2);
    const sx = Math.max(0, borderX - 3);
    const sw = Math.min(canvas.width - sx, 7);
    const strip = ctx.getImageData(sx, yStart, sw, rowH).data;

    let darkRows = 0;
    for (let ry = 0; ry < rowH; ry++) {
      let rowHasDark = false;
      const base = ry * sw * 4;
      for (let rx = 0; rx < sw; rx++) {
        if (strip[base + rx * 4] < 175) {
          rowHasDark = true;
          break;
        }
      }
      if (rowHasDark) darkRows++;
    }

    const hasBorder = darkRows / rowH >= 0.58;
    if (hasBorder) {
      spans.push({
        startCol: curStart,
        endCol: c,
        x1: colBounds[curStart].x1,
        x2: colBounds[c].x2,
      });
      curStart = c + 1;
    }
  }

  spans.push({
    startCol: curStart,
    endCol: colBounds.length - 1,
    x1: colBounds[curStart].x1,
    x2: colBounds[colBounds.length - 1].x2,
  });

  return spans;
}

export interface CroppedCellInfo {
  canvas: HTMLCanvasElement;
  isBlank: boolean;
  hasBlueInk: boolean; // strong signal of Vietnamese ballpoint pen handwriting!
  colorCropDataUrl?: string;
}

/**
 * Crops an individual cell interior (trimming border strokes) and also inspects the
 * original color canvas to detect blue-pen handwriting and capture a crisp zoom preview crop!
 */
export function cropCellCanvas(
  sourceCanvas: HTMLCanvasElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  extraScale = 1,
  colorCanvas?: HTMLCanvasElement,
  captureColorPreview = false
): CroppedCellInfo {
  const cellW = x2 - x1;
  const cellH = y2 - y1;
  const insetX = Math.min(7, Math.max(3, Math.round(cellW * 0.045)));
  const insetY = Math.min(7, Math.max(3, Math.round(cellH * 0.09)));
  const sx = Math.min(x2 - 1, x1 + insetX);
  const sy = Math.min(y2 - 1, y1 + insetY);
  const sw = Math.max(2, x2 - x1 - insetX * 2);
  const sh = Math.max(2, y2 - y1 - insetY * 2);

  // Blank check on preprocessed canvas
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  let darkPixels = 0;
  if (srcCtx) {
    const sample = srcCtx.getImageData(sx, sy, sw, sh).data;
    for (let i = 0; i < sample.length; i += 4) {
      if (sample[i] < 185) darkPixels++;
    }
  }
  const isBlank = darkPixels < 8;

  // Blue-ink handwriting detection on original color canvas!
  let hasBlueInk = false;
  if (!isBlank && colorCanvas) {
    const cctx = colorCanvas.getContext('2d', { willReadFrequently: true });
    if (cctx) {
      const cdata = cctx.getImageData(sx, sy, sw, sh).data;
      let bluePixels = 0;
      let inkPixels = 0;
      for (let i = 0; i < cdata.length; i += 4) {
        const r = cdata[i];
        const g = cdata[i + 1];
        const b = cdata[i + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum < 205) {
          inkPixels++;
          if (b - r > 28 && b > 85) {
            bluePixels++;
          }
        }
      }
      if (inkPixels > 12 && bluePixels / inkPixels >= 0.22) {
        hasBlueInk = true;
      }
    }
  }

  // Ensure text height is ideal for Tesseract LSTM (~52px for headers/short cells!)
  const autoZoom = sh < 44 ? Math.min(3.0, 56 / Math.max(12, sh)) : 1;
  const zoom = Math.max(extraScale, autoZoom);
  const pad = 20;
  const dw = Math.round(sw * zoom);
  const dh = Math.round(sh * zoom);

  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = dw + pad * 2;
  cellCanvas.height = dh + pad * 2;
  const ctx = cellCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cellCanvas.width, cellCanvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, pad, pad, dw, dh);
  }

  let colorCropDataUrl: string | undefined;
  if ((captureColorPreview || hasBlueInk) && colorCanvas && !isBlank) {
    const pCanvas = document.createElement('canvas');
    const pScale = Math.min(2, 260 / Math.max(sw, 1));
    pCanvas.width = Math.max(40, Math.round(sw * Math.max(1, pScale)));
    pCanvas.height = Math.max(24, Math.round(sh * Math.max(1, pScale)));
    const pctx = pCanvas.getContext('2d');
    if (pctx) {
      pctx.fillStyle = '#ffffff';
      pctx.fillRect(0, 0, pCanvas.width, pCanvas.height);
      pctx.drawImage(colorCanvas, sx, sy, sw, sh, 0, 0, pCanvas.width, pCanvas.height);
      colorCropDataUrl = pCanvas.toDataURL('image/png');
    }
  }

  return { canvas: cellCanvas, isBlank, hasBlueInk, colorCropDataUrl };
}

/**
 * Generates a realistic Vietnamese delivery reconciliation table image (PNG)
 * WITH a simulated translucent red company stamp overlapping the right column!
 */
export function generateSampleTableImageFile(): Promise<File> {
  return new Promise((resolve, reject) => {
    const w = 1360;
    const h = 820;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return reject(new Error('Canvas không khả dụng'));

    ctx.fillStyle = '#fcfcfd';
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#111827';
    ctx.font = 'bold 30px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BẢNG ĐỐI CHIẾU GIAO NHẬN THAN ĐÁ (ẢNH MẪU KIỂM THỬ)', w / 2, 62);

    ctx.font = '18px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('Từ ngày 01/12/2026 đến 03/12/2026  •  Đơn vị mua: Công ty CP Công Nghệ Việt Ân', w / 2, 96);

    const startX = 60;
    const startY = 132;
    const colWidths = [80, 210, 175, 100, 155, 185, 225, 110];
    const headers = ['STT', 'Hàng hóa', 'Ngày', 'ĐVT', 'Số lượng', 'Đơn giá', 'Thành tiền', 'Số xe'];
    const dataRows = [
      ['1', 'Than Indo', '01/12/2026', 'Tấn', '31.68', '1,180,000', '37,382,400', '61E01181'],
      ['2', 'Than Indo', '01/12/2026', 'Tấn', '17.82', '1,180,000', '21,027,600', '50H04341'],
      ['3', 'Than Indo', '01/12/2026', 'Tấn', '32.67', '1,180,000', '38,550,600', '61H12872'],
      ['4', 'Than Indo', '02/12/2026', 'Tấn', '18.81', '1,180,000', '22,195,800', '50H04341'],
      ['5', 'Than Indo', '02/12/2026', 'Tấn', '33.66', '1,180,000', '39,718,800', '61E01181'],
      ['6', 'Than Indo', '03/12/2026', 'Tấn', '32.96', '1,180,000', '38,892,800', '61H12872'],
      ['Tổng', 'Tổng cộng', '', 'Tấn', '167.60', '', '197,768,000', '6 chuyến'],
    ];

    const headerH = 54;
    const rowH = 52;
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const totalH = headerH + dataRows.length * rowH;

    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(startX, startY, totalW, headerH);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(startX, startY + headerH + (dataRows.length - 1) * rowH, totalW, rowH);

    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.strokeRect(startX, startY, totalW, totalH);

    let y = startY + headerH;
    for (let r = 0; r < dataRows.length; r++) {
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(startX + totalW, y);
      ctx.stroke();
      y += rowH;
    }

    let x = startX;
    for (let c = 0; c < colWidths.length - 1; c++) {
      x += colWidths[c];
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.lineTo(x, startY + totalH);
      ctx.stroke();
    }

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    x = startX;
    for (let c = 0; c < headers.length; c++) {
      ctx.textAlign = 'center';
      ctx.fillText(headers[c], x + colWidths[c] / 2, startY + headerH / 2);
      x += colWidths[c];
    }

    for (let r = 0; r < dataRows.length; r++) {
      const isTotal = r === dataRows.length - 1;
      ctx.font = isTotal
        ? 'bold 20px "Be Vietnam Pro", Arial, sans-serif'
        : '20px "Be Vietnam Pro", Arial, sans-serif';
      ctx.fillStyle = '#0f172a';
      const cy = startY + headerH + r * rowH + rowH / 2;
      x = startX;
      for (let c = 0; c < dataRows[r].length; c++) {
        const val = dataRows[r][c];
        if (c === 4 || c === 5 || c === 6) {
          ctx.textAlign = 'right';
          ctx.fillText(val, x + colWidths[c] - 14, cy);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(val, x + colWidths[c] / 2, cy);
        }
        x += colWidths[c];
      }
    }

    // Translucent red company stamp overlapping right column
    ctx.save();
    ctx.translate(1245, 315);
    ctx.rotate(-0.18);
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
    ctx.fillStyle = 'rgba(220, 38, 38, 0.65)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CONG TY CP', 0, -14);
    ctx.fillText('VIET INDO', 0, 8);
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('MST: 0314940036', 0, 28);
    ctx.restore();

    ctx.fillStyle = '#475569';
    ctx.font = 'italic 16px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      'Ghi chú: Ảnh mẫu có dấu đỏ giả lập đè lên cột Số xe để kiểm thử tính năng lọc dấu đỏ & đối soát phép tính.',
      startX,
      startY + totalH + 45
    );

    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Không thể tạo ảnh mẫu.'));
      resolve(new File([blob], 'Mau_Bang_Ke_Co_Dau_Do.png', { type: 'image/png' }));
    }, 'image/png');
  });
}

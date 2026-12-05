import type { PreprocessOptions } from '../types';

export interface DetectedGrid {
  rowBounds: Array<{ y1: number; y2: number }>;
  colBounds: Array<{ x1: number; x2: number }>;
  xLines: number[];
  yLines: number[];
}

export interface PreprocessResult {
  canvas: HTMLCanvasElement;
  previewDataUrl: string;
  width: number;
  height: number;
  grid: DetectedGrid | null;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không thể đọc tệp hình ảnh. Vui lòng thử ảnh PNG, JPG hoặc WebP.'));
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
 * Full client-side CV preprocessing pipeline tailored for Vietnamese invoices,
 * delivery tables, phone photos with shadows, and red company stamps overlapping text.
 */
export async function preprocessImageForOcr(
  imageDataUrl: string,
  options: PreprocessOptions
): Promise<PreprocessResult> {
  const img = await loadImageElement(imageDataUrl);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;

  // 1. Apply normalized crop if present
  const crop = options.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = Math.max(0, Math.round(crop.x * srcW));
  const sy = Math.max(0, Math.round(crop.y * srcH));
  const sw = Math.max(20, Math.min(srcW - sx, Math.round(crop.w * srcW)));
  const sh = Math.max(20, Math.min(srcH - sy, Math.round(crop.h * srcH)));

  // 2. Smart upscale (cap max dimension at 3400px for memory & speed)
  const targetScale = Math.min(options.upscale, 3400 / Math.max(sw, sh));
  const scale = Math.max(1, targetScale);
  const scaledW = Math.round(sw * scale);
  const scaledH = Math.round(sh * scale);

  // 3. Rotation canvas
  const rad = (options.rotateDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const outW = Math.max(1, Math.round(scaledW * absCos + scaledH * absSin));
  const outH = Math.max(1, Math.round(scaledW * absSin + scaledH * absCos));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ Canvas 2D.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate(rad);
  ctx.drawImage(img, sx, sy, sw, sh, -scaledW / 2, -scaledH / 2, scaledW, scaledH);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, outW, outH);
  const data = imgData.data;
  const pixelCount = outW * outH;
  const gray = new Uint8Array(pixelCount);

  // 4. Red/Magenta stamp removal + grayscale conversion
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    if (options.removeRedStamp) {
      // Red/pink company stamps have strong R >> G and R >> B.
      // Black ink beneath translucent red stamp has low R, G, B (dark), whereas pure red stamp has high R!
      const redDominance = r - Math.max(g, b);
      if (redDominance > 28 && r > 105) {
        // Use the red channel (where red ink is bright & black ink stays dark!)
        const lifted = Math.min(255, Math.round(r * 1.15 + 25));
        r = lifted;
        g = lifted;
        b = lifted;
      } else if (redDominance > 15 && r > 150) {
        // Faint red halo
        const lifted = Math.min(255, Math.round((r + 255) / 2));
        r = lifted;
        g = lifted;
        b = lifted;
      }
    }

    // Luminance grayscale
    gray[p] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }

  // 5. Contrast stretching (percentile clip 1%..99% so dark backgrounds / low-contrast scans pop!)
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

  // 6. Optional unsharp mask sharpen (fast 3x3)
  let working = stretched;
  if (options.sharpen && outW > 3 && outH > 3) {
    const sharp = new Uint8Array(pixelCount);
    sharp.set(stretched);
    for (let y = 1; y < outH - 1; y++) {
      const rowOff = y * outW;
      for (let x = 1; x < outW - 1; x++) {
        const idx = rowOff + x;
        const center = stretched[idx] * 5;
        const neighbors =
          stretched[idx - 1] +
          stretched[idx + 1] +
          stretched[idx - outW] +
          stretched[idx + outW];
        const val = center - neighbors;
        sharp[idx] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
    working = sharp;
  }

  // 7. Adaptive local thresholding using integral image (removes shadows/uneven lighting in O(W*H))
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

    const halfWin = Math.max(12, Math.min(32, Math.round(Math.min(outW, outH) / 36)));
    const delta = 12; // sensitivity threshold below local mean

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
        // Soft binarization: preserve anti-aliased stroke edges slightly while making background pure white
        if (val < localMean - delta) {
          finalGray[rowOff + x] = Math.max(0, Math.round(val * 0.45));
        } else if (val < localMean - delta * 0.45) {
          finalGray[rowOff + x] = Math.min(255, Math.round(val * 0.85 + 20));
        } else {
          finalGray[rowOff + x] = 255;
        }
      }
    }
  } else {
    finalGray.set(working);
  }

  // Write processed grayscale back to canvas
  for (let i = 0, p = 0; p < pixelCount; i += 4, p++) {
    const v = finalGray[p];
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  // 8. Optional Table Grid Detection (ruled lines via horizontal/vertical dark-run profiles)
  const grid = options.detectTableGrid
    ? detectRuledTableGrid(finalGray, outW, outH)
    : null;

  return {
    canvas,
    previewDataUrl: canvas.toDataURL('image/png'),
    width: outW,
    height: outH,
    grid,
  };
}

/**
 * Detects horizontal and vertical ruled table borders by finding long continuous dark runs.
 * Returns null if the image does not have a clear ruled grid (e.g. borderless table/receipt).
 */
export function detectRuledTableGrid(
  gray: Uint8Array,
  width: number,
  height: number
): DetectedGrid | null {
  const darkThresh = 165;

  // Find longest continuous dark segment per row (horizontal lines)
  const hCandidates: number[] = [];
  const minHLineLen = Math.max(120, Math.round(width * 0.38));

  for (let y = 0; y < height; y++) {
    let run = 0;
    let maxRun = 0;
    let darkCount = 0;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      if (gray[rowOff + x] < darkThresh) {
        run++;
        darkCount++;
        if (run > maxRun) maxRun = run;
      } else {
        // Tolerate 2px gap in thin scanned lines
        if (x + 1 < width && gray[rowOff + x + 1] < darkThresh) {
          run++;
        } else {
          run = 0;
        }
      }
    }
    if (maxRun >= minHLineLen || darkCount >= width * 0.55) {
      hCandidates.push(y);
    }
  }

  const yLines = mergeClosePositions(hCandidates, Math.max(6, Math.round(height * 0.008)));
  if (yLines.length < 3) return null;

  const tableTop = yLines[0];
  const tableBottom = yLines[yLines.length - 1];
  const tableHeight = tableBottom - tableTop;
  if (tableHeight < 60) return null;

  // Find vertical lines specifically within [tableTop..tableBottom]
  const vCandidates: number[] = [];
  const minVLineLen = Math.max(40, Math.round(tableHeight * 0.45));

  for (let x = 0; x < width; x++) {
    let run = 0;
    let maxRun = 0;
    let darkCount = 0;
    for (let y = tableTop; y <= tableBottom; y++) {
      if (gray[y * width + x] < darkThresh) {
        run++;
        darkCount++;
        if (run > maxRun) maxRun = run;
      } else {
        if (y + 1 <= tableBottom && gray[(y + 1) * width + x] < darkThresh) {
          run++;
        } else {
          run = 0;
        }
      }
    }
    if (maxRun >= minVLineLen || darkCount >= tableHeight * 0.58) {
      vCandidates.push(x);
    }
  }

  const xLines = mergeClosePositions(vCandidates, Math.max(6, Math.round(width * 0.008)));
  if (xLines.length < 3) return null;

  const rowBounds: Array<{ y1: number; y2: number }> = [];
  for (let i = 0; i < yLines.length - 1; i++) {
    const h = yLines[i + 1] - yLines[i];
    if (h >= 14) {
      rowBounds.push({ y1: yLines[i], y2: yLines[i + 1] });
    }
  }

  const colBounds: Array<{ x1: number; x2: number }> = [];
  for (let i = 0; i < xLines.length - 1; i++) {
    const w = xLines[i + 1] - xLines[i];
    if (w >= 18) {
      colBounds.push({ x1: xLines[i], x2: xLines[i + 1] });
    }
  }

  // Require at least 2 rows and 2 columns, and guard against overly dense false noise grids
  if (rowBounds.length < 2 || colBounds.length < 2) return null;
  if (rowBounds.length > 120 || colBounds.length > 25) return null;

  return { rowBounds, colBounds, xLines, yLines };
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

/**
 * Crops an individual cell interior (trimming border strokes) and adds generous white padding
 * so Tesseract reads short numbers and Vietnamese labels with dramatically higher accuracy.
 */
export function cropCellCanvas(
  sourceCanvas: HTMLCanvasElement,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  extraScale = 1
): { canvas: HTMLCanvasElement; isBlank: boolean } {
  const insetX = Math.min(5, Math.max(2, Math.round((x2 - x1) * 0.04)));
  const insetY = Math.min(5, Math.max(2, Math.round((y2 - y1) * 0.08)));
  const sx = Math.min(x2 - 1, x1 + insetX);
  const sy = Math.min(y2 - 1, y1 + insetY);
  const sw = Math.max(2, x2 - x1 - insetX * 2);
  const sh = Math.max(2, y2 - y1 - insetY * 2);

  // Quick blank-cell check on source canvas to skip empty cells instantly!
  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  let darkPixels = 0;
  if (srcCtx) {
    const sample = srcCtx.getImageData(sx, sy, sw, sh).data;
    for (let i = 0; i < sample.length; i += 4) {
      if (sample[i] < 185) darkPixels++;
    }
  }
  const isBlank = darkPixels < 6;

  // Ensure cell text height is large enough for Tesseract LSTM (~40-60px ideal)
  const autoZoom = sh < 38 ? Math.min(2.5, 48 / Math.max(12, sh)) : 1;
  const zoom = Math.max(extraScale, autoZoom);
  const pad = 16;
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

  return { canvas: cellCanvas, isBlank };
}

/**
 * Generates a realistic Vietnamese delivery reconciliation table image (PNG)
 * WITH a simulated translucent red company stamp overlapping the right column!
 * Lets users immediately test red-stamp removal + grid-cell OCR + math verification + Excel export.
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

    // Slight warm paper background
    ctx.fillStyle = '#fcfcfd';
    ctx.fillRect(0, 0, w, h);

    // Document Title
    ctx.fillStyle = '#111827';
    ctx.font = 'bold 30px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BẢNG ĐỐI CHIẾU GIAO NHẬN THAN ĐÁ (ẢNH MẪU KIỂM THỬ)', w / 2, 62);

    ctx.font = '18px "Be Vietnam Pro", Arial, sans-serif';
    ctx.fillStyle = '#334155';
    ctx.fillText('Từ ngày 01/12/2026 đến 03/12/2026  •  Đơn vị mua: Công ty CP Công Nghệ Việt Ân', w / 2, 96);

    // Table geometry
    const startX = 60;
    const startY = 132;
    const colWidths = [80, 210, 175, 100, 155, 185, 225, 110]; // sum = 1240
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

    // Header fill
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(startX, startY, totalW, headerH);

    // Total row fill
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(startX, startY + headerH + (dataRows.length - 1) * rowH, totalW, rowH);

    // Draw crisp grid lines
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

    // Header text
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    x = startX;
    for (let c = 0; c < headers.length; c++) {
      ctx.textAlign = 'center';
      ctx.fillText(headers[c], x + colWidths[c] / 2, startY + headerH / 2);
      x += colWidths[c];
    }

    // Data rows text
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

    // Simulate a translucent RED company stamp overlapping the right column ("Số xe")!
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

    // Footer note
    ctx.fillStyle = '#475569';
    ctx.font = 'italic 16px "Be Vietnam Pro", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Ghi chú: Ảnh mẫu có dấu đỏ giả lập đè lên cột Số xe để kiểm thử tính năng lọc dấu đỏ & đối soát phép tính.', startX, startY + totalH + 45);

    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Không thể tạo ảnh mẫu.'));
      resolve(new File([blob], 'Mau_Bang_Ke_Co_Dau_Do.png', { type: 'image/png' }));
    }, 'image/png');
  });
}

import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export { pdfjsLib };

let cachedFontBytes: Uint8Array | null = null;

/**
 * Load bundled open-source Vietnamese UTF-8 font (Noto Sans Regular TTF)
 * from public/fonts/ so pdf-lib can render full Vietnamese diacritics offline.
 */
export async function loadVietnameseFontBytes(): Promise<Uint8Array | null> {
  if (cachedFontBytes) return cachedFontBytes;
  try {
    const res = await fetch('./fonts/NotoSans-Regular.ttf');
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    cachedFontBytes = new Uint8Array(buf);
    return cachedFontBytes;
  } catch {
    return null;
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

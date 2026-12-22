import {
  canvasBlob,
  ensureCertificateFonts,
  loadImage,
  renderCertificateCanvas,
} from './canvas';
import { nextUniqueFileName, slugifyBatchName, todayStamp } from './format';
import type {
  ExportFormat,
  GeneratedBatch,
  GenerationProgress,
  TemplateAsset,
  TextLayer,
} from './types';

export interface GenerateBatchOptions {
  template: TemplateAsset;
  names: readonly string[];
  layers: readonly TextLayer[];
  format: ExportFormat;
  batchName?: string;
  signal?: AbortSignal;
  onProgress?: (progress: GenerationProgress) => void;
}

const JPEG_QUALITY = 0.94;
const ZIP_COMPRESSION_LEVEL = 4;
const YIELD_INTERVAL = 4;
const DOWNLOAD_REVOKE_DELAY_MS = 1000;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Certificate generation was cancelled.', 'AbortError');
  }
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

function outputFileName(batchName: string | undefined, format: ExportFormat): string {
  const ext = format === 'combined-pdf' ? 'pdf' : 'zip';
  const slug = slugifyBatchName(batchName || 'batch');
  return `aws-sbg-${slug}-certificates-${todayStamp()}.${ext}`;
}

export async function generateBatch({
  template,
  names,
  layers,
  format,
  batchName,
  signal,
  onProgress,
}: GenerateBatchOptions): Promise<GeneratedBatch> {
  throwIfAborted(signal);

  if (names.length === 0) {
    throw new Error('Add at least one attendee name before generating certificates.');
  }

  const needsPdf = format === 'pdf-zip' || format === 'combined-pdf';
  const needsZip = format === 'pdf-zip' || format === 'png-zip';

  const [{ jsPDF: JsPdfCtor }, { default: JSZipCtor }] = await Promise.all([
    needsPdf ? import('jspdf') : Promise.resolve({ jsPDF: null }),
    needsZip ? import('jszip') : Promise.resolve({ default: null }),
  ]);

  throwIfAborted(signal);

  await ensureCertificateFonts(layers);
  const image = await loadImage(template.objectUrl);

  throwIfAborted(signal);

  const width = image.naturalWidth;
  const height = image.naturalHeight;
  const orientation = width >= height ? 'landscape' : 'portrait';
  const seen = new Map<string, number>();

  const zip = JSZipCtor ? new JSZipCtor() : null;
  let combinedPdf: InstanceType<NonNullable<typeof JsPdfCtor>> | null = null;
  const workCanvas = document.createElement('canvas');

  try {
    for (let index = 0; index < names.length; index += 1) {
      throwIfAborted(signal);

      const attendee = names[index];
      const canvas = renderCertificateCanvas(image, attendee, layers, workCanvas);

      if (format === 'pdf-zip' && JsPdfCtor && zip) {
        const safeName = nextUniqueFileName(attendee, seen);
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const pdf = new JsPdfCtor({
          orientation,
          unit: 'px',
          format: [width, height],
          compress: true,
          hotfixes: ['px_scaling'],
        });
        pdf.addImage(dataUrl, 'JPEG', 0, 0, width, height, undefined, 'FAST');
        zip.file(`${safeName}.pdf`, pdf.output('arraybuffer'));
      } else if (format === 'png-zip' && zip) {
        const safeName = nextUniqueFileName(attendee, seen);
        const pngBlob = await canvasBlob(canvas, 'image/png');
        throwIfAborted(signal);
        zip.file(`${safeName}.png`, pngBlob);
      } else if (format === 'combined-pdf' && JsPdfCtor) {
        const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        if (!combinedPdf) {
          combinedPdf = new JsPdfCtor({
            orientation,
            unit: 'px',
            format: [width, height],
            compress: true,
            hotfixes: ['px_scaling'],
          });
        } else {
          combinedPdf.addPage([width, height], orientation);
        }
        combinedPdf.addImage(dataUrl, 'JPEG', 0, 0, width, height, undefined, 'FAST');
      }

      onProgress?.({
        completed: index + 1,
        total: names.length,
        attendee,
      });

      if ((index + 1) % YIELD_INTERVAL === 0 && index + 1 < names.length) {
        await yieldToBrowser();
      }
    }
  } finally {
    workCanvas.width = 0;
    workCanvas.height = 0;
  }

  throwIfAborted(signal);

  let blob: Blob;
  if (format === 'combined-pdf') {
    if (!combinedPdf) {
      throw new Error('No pages were generated for the combined PDF.');
    }
    blob = combinedPdf.output('blob');
  } else {
    if (!zip) {
      throw new Error('ZIP packager could not be initialized.');
    }
    blob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: ZIP_COMPRESSION_LEVEL },
    });
    throwIfAborted(signal);
  }

  return {
    blob,
    fileName: outputFileName(batchName, format),
    format,
    count: names.length,
  };
}

export function estimatedBatchSize(
  templateBytes: number,
  count: number,
  format: ExportFormat,
): number {
  if (
    !Number.isFinite(templateBytes) ||
    !Number.isFinite(count) ||
    templateBytes <= 0 ||
    count <= 0
  ) {
    return 0;
  }

  let ratio: number;
  switch (format) {
    case 'combined-pdf':
      ratio = 0.38;
      break;
    case 'pdf-zip':
      ratio = 0.45;
      break;
    case 'png-zip':
      ratio = 0.95;
      break;
  }

  return Math.round(templateBytes * ratio * count);
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, DOWNLOAD_REVOKE_DELAY_MS);
}

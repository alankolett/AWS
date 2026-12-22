import { clamp } from './format';
import type { CertificateFont, NameStyle, TextLayer } from './types';

export interface FontOption {
  value: CertificateFont;
  label: string;
  character: string;
  availableWeights: readonly (400 | 600 | 700)[];
}

export const FONT_OPTIONS: readonly FontOption[] = [
  {
    value: 'Cinzel',
    label: 'Cinzel',
    character: 'Classical engraved capitals',
    availableWeights: [400, 600, 700],
  },
  {
    value: 'Libre Baskerville',
    label: 'Libre Baskerville',
    character: 'Formal editorial serif',
    availableWeights: [400, 700],
  },
  {
    value: 'Great Vibes',
    label: 'Great Vibes',
    character: 'Flowing calligraphic script',
    availableWeights: [400],
  },
  {
    value: 'Montserrat Variable',
    label: 'Montserrat',
    character: 'Clean geometric sans',
    availableWeights: [400, 600, 700],
  },
  {
    value: 'Alex Brush',
    label: 'Alex Brush',
    character: 'Refined brush script',
    availableWeights: [400],
  },
  {
    value: 'Bebas Neue',
    label: 'Bebas Neue',
    character: 'Tall condensed display',
    availableWeights: [400],
  },
  {
    value: 'Marcellus',
    label: 'Marcellus',
    character: 'Sculpted Roman serif',
    availableWeights: [400],
  },
  {
    value: 'Sacramento',
    label: 'Sacramento',
    character: 'Delicate monoline signature',
    availableWeights: [400],
  },
  {
    value: 'Caveat Variable',
    label: 'Caveat',
    character: 'Expressive handwritten ink',
    availableWeights: [400, 600, 700],
  },
  {
    value: 'Unbounded Variable',
    label: 'Unbounded',
    character: 'Wide modern geometric',
    availableWeights: [400, 600, 700],
  },
] as const;

const FONT_OPTION_MAP = new Map<CertificateFont, FontOption>(
  FONT_OPTIONS.map((option) => [option.value, option]),
);

const FONT_PRELOAD_SAMPLE = 'Certificate José Renée Łukasz';

const FONT_FALLBACKS: Record<CertificateFont, string> = {
  Cinzel: 'serif',
  'Libre Baskerville': 'serif',
  'Great Vibes': 'cursive',
  'Montserrat Variable': 'sans-serif',
  'Alex Brush': 'cursive',
  'Bebas Neue': 'sans-serif',
  Marcellus: 'serif',
  Sacramento: 'cursive',
  'Caveat Variable': 'cursive',
  'Unbounded Variable': 'sans-serif',
};

const NAME_TOKEN = '{{name}}';
const LINE_HEIGHT_RATIO = 1.18;
const MIN_FONT_FLOOR_PX = 12;
const MIN_FONT_RATIO = 0.48;
const FIT_STEP_PX = 2;

let measurementCanvas: HTMLCanvasElement | null = null;

function getMeasurementContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') {
    return null;
  }

  if (!measurementCanvas) {
    measurementCanvas = document.createElement('canvas');
  }

  return measurementCanvas.getContext('2d');
}

export function availableWeightsForFont(
  font: CertificateFont,
): readonly (400 | 600 | 700)[] {
  return FONT_OPTION_MAP.get(font)?.availableWeights ?? [400];
}

export function fontUsesSingleWeight(font: CertificateFont): boolean {
  return availableWeightsForFont(font).length <= 1;
}

export function normalizeFontWeight(
  font: CertificateFont,
  weight: 400 | 600 | 700,
): 400 | 600 | 700 {
  const weights = availableWeightsForFont(font);
  if (weights.includes(weight)) {
    return weight;
  }
  if (weight >= 600 && weights.includes(700)) {
    return 700;
  }
  return weights[0] ?? 400;
}

function effectiveWeight(style: NameStyle): 400 | 600 | 700 {
  return normalizeFontWeight(style.fontFamily, style.fontWeight);
}

function formatCanvasFont(style: NameStyle, fontSize: number): string {
  const fallback = FONT_FALLBACKS[style.fontFamily] ?? 'sans-serif';
  return `${effectiveWeight(style)} ${fontSize}px "${style.fontFamily}", ${fallback}`;
}

export function resolveLayerText(layer: TextLayer, participantName: string): string {
  return layer.content.replaceAll(NAME_TOKEN, participantName);
}

export function fittedFontSize(
  text: string,
  style: NameStyle,
  canvasWidth: number,
): number {
  const ctx = getMeasurementContext();
  if (!ctx || canvasWidth <= 0 || text.length === 0) {
    return style.fontSize;
  }

  const lines = text.split(/\r?\n/);
  const maxWidth = Math.max(1, canvasWidth * style.maxWidth);
  const floor = Math.max(MIN_FONT_FLOOR_PX, style.fontSize * MIN_FONT_RATIO);

  let size = style.fontSize;

  const widestLineAt = (candidateSize: number): number => {
    ctx.font = formatCanvasFont(style, candidateSize);
    let widest = 0;
    for (const line of lines) {
      const measured = ctx.measureText(line).width;
      if (measured > widest) {
        widest = measured;
      }
    }
    return widest;
  };

  while (size > floor && widestLineAt(size) > maxWidth) {
    size = Math.max(floor, size - FIT_STEP_PX);
  }

  return size;
}

export async function ensureCertificateFont(style: NameStyle): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) {
    return;
  }

  await document.fonts.load(formatCanvasFont(style, style.fontSize), FONT_PRELOAD_SAMPLE);
}

export async function ensureCertificateFonts(
  layers: readonly TextLayer[],
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document) || !document.fonts) {
    return;
  }

  const uniqueSpecs = new Map<string, string>();

  for (const layer of layers) {
    if (!layer.visible) {
      continue;
    }

    const weight = effectiveWeight(layer);
    const key = `${layer.fontFamily}::${weight}`;
    if (!uniqueSpecs.has(key)) {
      uniqueSpecs.set(key, formatCanvasFont(layer, layer.fontSize));
    }
  }

  if (uniqueSpecs.size === 0) {
    return;
  }

  await Promise.all(
    Array.from(uniqueSpecs.values(), (spec) =>
      document.fonts.load(spec, FONT_PRELOAD_SAMPLE),
    ),
  );
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    const cleanup = () => {
      img.onload = null;
      img.onerror = null;
    };

    img.onload = () => {
      cleanup();
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        reject(new Error('Certificate template image could not be decoded.'));
        return;
      }
      resolve(img);
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('Failed to load the certificate template image.'));
    };

    img.src = url;
  });
}

export function drawTextLayer(
  context: CanvasRenderingContext2D,
  text: string,
  style: NameStyle,
  width: number,
  height: number,
): void {
  const fontSize = fittedFontSize(text, style, width);
  const lines = text.split(/\r?\n/);
  const lineHeight = fontSize * LINE_HEIGHT_RATIO;
  const boxWidth = width * style.maxWidth;
  const centerX = style.x * width;

  let anchorX = centerX;
  if (style.alignment === 'left') {
    anchorX = centerX - boxWidth / 2;
  } else if (style.alignment === 'right') {
    anchorX = centerX + boxWidth / 2;
  }

  const totalHeight = lines.length * lineHeight;
  const firstLineY = style.y * height - totalHeight / 2 + lineHeight / 2;

  context.save();
  context.font = formatCanvasFont(style, fontSize);
  context.fillStyle = style.color;
  context.textAlign = style.alignment;
  context.textBaseline = 'middle';

  for (let index = 0; index < lines.length; index += 1) {
    context.fillText(lines[index], anchorX, firstLineY + index * lineHeight);
  }

  context.restore();
}

export function renderCertificateCanvas(
  image: HTMLImageElement,
  participantName: string,
  layers: readonly TextLayer[],
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const canvas = targetCanvas ?? document.createElement('canvas');
  if (canvas.width !== image.naturalWidth) {
    canvas.width = image.naturalWidth;
  }
  if (canvas.height !== image.naturalHeight) {
    canvas.height = image.naturalHeight;
  }

  const context = canvas.getContext('2d', { alpha: false });
  if (!context) {
    throw new Error('Could not initialize the 2D canvas renderer.');
  }

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  for (const layer of layers) {
    if (!layer.visible) {
      continue;
    }

    const resolved = resolveLayerText(layer, participantName);
    if (resolved.trim().length === 0) {
      continue;
    }

    drawTextLayer(context, resolved, layer, canvas.width, canvas.height);
  }

  return canvas;
}

export function canvasBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Failed to encode certificate canvas as ${type}.`));
          return;
        }
        resolve(blob);
      },
      type,
      quality,
    );
  });
}

export function defaultNameStyle(templateWidth: number): NameStyle {
  return {
    x: 0.5,
    y: 0.55,
    fontFamily: 'Cinzel',
    fontSize: Math.round(clamp(templateWidth * 0.045, 28, 240)),
    color: '#080b10',
    fontWeight: 600,
    maxWidth: 0.72,
    alignment: 'center',
  };
}

export function defaultTextLayers(templateWidth: number): TextLayer[] {
  return [
    {
      ...defaultNameStyle(templateWidth),
      id: 'participant-name',
      label: 'Participant name',
      content: NAME_TOKEN,
      kind: 'participant',
      visible: true,
    },
  ];
}

export function createStaticTextLayer(
  templateWidth: number,
  index: number,
): TextLayer {
  return {
    id: crypto.randomUUID(),
    label: `Text layer ${index + 1}`,
    content: 'Event detail',
    kind: 'static',
    visible: true,
    x: 0.5,
    y: clamp(0.24 + index * 0.08, 0.12, 0.84),
    fontFamily: 'Montserrat Variable',
    fontSize: Math.round(clamp(templateWidth * 0.024, 16, 120)),
    color: '#080b10',
    fontWeight: 600,
    maxWidth: 0.65,
    alignment: 'center',
  };
}

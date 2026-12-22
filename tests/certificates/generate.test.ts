import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CertificateFont,
  NameStyle,
  TemplateAsset,
  TextLayer,
} from '@/lib/certificates/types';
import {
  FONT_OPTIONS,
  availableWeightsForFont,
  createStaticTextLayer,
  defaultNameStyle,
  defaultTextLayers,
  ensureCertificateFonts,
  fittedFontSize,
  fontUsesSingleWeight,
  normalizeFontWeight,
  resolveLayerText,
} from '@/lib/certificates/canvas';
import {
  downloadBlob,
  estimatedBatchSize,
  generateBatch,
} from '@/lib/certificates/generate';
import { todayStamp } from '@/lib/certificates/format';

const mockAddImage = vi.fn();
const mockAddPage = vi.fn();
const mockOutput = vi.fn<(type: string) => ArrayBuffer | Blob>((type) => {
  if (type === 'blob') {
    return new Blob(['%PDF-combined'], { type: 'application/pdf' });
  }
  return new TextEncoder().encode('%PDF-1.4 mock').buffer;
});

vi.mock('jspdf', () => {
  class MockJsPDF {
    constructor(public readonly options: Record<string, unknown>) {}
    addImage = mockAddImage;
    addPage = mockAddPage;
    output = mockOutput;
  }

  return { jsPDF: MockJsPDF };
});

function createMockTemplate(): TemplateAsset {
  return {
    file: new File(['img'], 'template.png', { type: 'image/png' }),
    objectUrl: 'blob:http://localhost/template-1',
    fileName: 'template.png',
    mimeType: 'image/png',
    width: 1600,
    height: 1131,
    size: 250_000,
  };
}

function createMock2DContext(measureWidth?: (text: string, font: string) => number) {
  const ctx = {
    font: '',
    fillStyle: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: vi.fn(),
    restore: vi.fn(),
    clearRect: vi.fn(),
    drawImage: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text: string) => ({
      width: measureWidth ? measureWidth(text, ctx.font) : text.length * 10,
    })),
  };
  return ctx;
}

class MockImage {
  naturalWidth = 1600;
  naturalHeight = 1131;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  set src(_value: string) {
    queueMicrotask(() => {
      this.onload?.();
    });
  }
}

describe('certificate canvas helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes metadata for all 10 installed fonts with accurate single-weight flags', () => {
    expect(FONT_OPTIONS).toHaveLength(10);

    const singleWeightFonts: CertificateFont[] = [
      'Great Vibes',
      'Alex Brush',
      'Bebas Neue',
      'Marcellus',
      'Sacramento',
    ];
    const multiWeightFonts: CertificateFont[] = [
      'Cinzel',
      'Libre Baskerville',
      'Montserrat Variable',
      'Caveat Variable',
      'Unbounded Variable',
    ];

    for (const font of singleWeightFonts) {
      expect(fontUsesSingleWeight(font)).toBe(true);
    }
    for (const font of multiWeightFonts) {
      expect(fontUsesSingleWeight(font)).toBe(false);
    }
    for (const option of FONT_OPTIONS) {
      expect(option.label.length).toBeGreaterThan(0);
      expect(option.character.length).toBeGreaterThan(0);
    }
  });

  it('replaces all {{name}} tokens in resolveLayerText', () => {
    const baseStyle = defaultNameStyle(1600);
    const participantLayer: TextLayer = {
      ...baseStyle,
      id: 'participant-name',
      label: 'Participant name',
      content: '{{name}} — awarded to {{name}}',
      kind: 'participant',
      visible: true,
    };
    const staticWithToken: TextLayer = {
      ...participantLayer,
      id: 'static-token',
      kind: 'static',
      content: 'Certificate for {{name}}',
    };
    const plainStatic: TextLayer = {
      ...participantLayer,
      id: 'plain-static',
      kind: 'static',
      content: 'AWS Cloud Day 2026',
    };

    expect(resolveLayerText(participantLayer, 'Aarav Mehta')).toBe(
      'Aarav Mehta — awarded to Aarav Mehta',
    );
    expect(resolveLayerText(staticWithToken, 'Isha Reddy')).toBe(
      'Certificate for Isha Reddy',
    );
    expect(resolveLayerText(plainStatic, 'Isha Reddy')).toBe('AWS Cloud Day 2026');
  });

  it('builds defaultTextLayers with clamped font size and dark ink defaults', () => {
    const layers = defaultTextLayers(1600);
    expect(layers).toHaveLength(1);
    const layer = layers[0];
    expect(layer.id).toBe('participant-name');
    expect(layer.kind).toBe('participant');
    expect(layer.content).toBe('{{name}}');
    expect(layer.visible).toBe(true);
    expect(layer.x).toBe(0.5);
    expect(layer.y).toBe(0.55);
    expect(layer.fontFamily).toBe('Cinzel');
    expect(layer.fontWeight).toBe(600);
    expect(layer.color).toBe('#080b10');
    expect(layer.maxWidth).toBe(0.72);
    expect(layer.fontSize).toBe(72);

    expect(defaultTextLayers(200)[0].fontSize).toBe(28);
    expect(defaultTextLayers(10000)[0].fontSize).toBe(240);
  });

  it('creates staggered static text layers clamped within [0.12, 0.84]', () => {
    const first = createStaticTextLayer(1600, 0);
    const second = createStaticTextLayer(1600, 1);
    const far = createStaticTextLayer(1600, 99);
    const negative = createStaticTextLayer(1600, -10);

    expect(first.id).not.toBe(second.id);
    expect(first.kind).toBe('static');
    expect(first.fontFamily).toBe('Montserrat Variable');
    expect(first.color).toBe('#080b10');
    expect(second.y).toBeGreaterThan(first.y);
    expect(far.y).toBe(0.84);
    expect(negative.y).toBe(0.12);
  });

  it('shrinks fittedFontSize for wide text and respects the minimum floor', () => {
    const style: NameStyle = {
      ...defaultNameStyle(1000),
      fontSize: 100,
      maxWidth: 0.5, // maxAllowed = 500px
    };

    const mockCtx = createMock2DContext((text, font) => {
      const match = /(\d+(?:\.\d+)?)px/.exec(font);
      const px = match ? Number(match[1]) : 100;
      return text.length * px * 0.5;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D,
    );

    // Short text fits at full size
    expect(fittedFontSize('Ada', style, 1000)).toBe(100);

    // Multi-line text where second line is 12 chars: 12 * 82 * 0.5 = 492 <= 500
    const shrunk = fittedFontSize('Hi\nTwelveChars!', style, 1000);
    expect(shrunk).toBeLessThan(100);
    expect(shrunk).toBeGreaterThan(48);

    // Very long text hits the floor: max(12, 100 * 0.48) = 48
    const floored = fittedFontSize('X'.repeat(200), style, 1000);
    expect(floored).toBe(48);

    // Small base font size respects absolute floor of 12
    const tinyStyle: NameStyle = { ...style, fontSize: 18 };
    expect(fittedFontSize('X'.repeat(200), tinyStyle, 1000)).toBe(12);
  });

  it('returns style.fontSize when canvas 2D context is unavailable', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const style = defaultNameStyle(1600);
    expect(fittedFontSize('A Very Long Participant Name Indeed', style, 1600)).toBe(
      style.fontSize,
    );
  });

  it('normalizes unsupported font weights to valid imported weights', () => {
    expect(availableWeightsForFont('Libre Baskerville')).toEqual([400, 700]);
    expect(normalizeFontWeight('Libre Baskerville', 600)).toBe(700);
    expect(normalizeFontWeight('Libre Baskerville', 400)).toBe(400);
    expect(normalizeFontWeight('Libre Baskerville', 700)).toBe(700);
    expect(normalizeFontWeight('Great Vibes', 600)).toBe(400);
    expect(normalizeFontWeight('Cinzel', 600)).toBe(600);
  });

  it('passes extended Latin sample text and normalized weights to document.fonts.load', async () => {
    const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    const loadMock = vi.fn().mockResolvedValue([]);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: loadMock },
    });

    try {
      const base = defaultTextLayers(1600)[0];
      await ensureCertificateFonts([
        { ...base, id: 'l1', fontFamily: 'Libre Baskerville', fontWeight: 600, visible: true },
        { ...base, id: 'l2', fontFamily: 'Libre Baskerville', fontWeight: 700, visible: true },
        { ...base, id: 'l3', fontFamily: 'Cinzel', fontWeight: 600, visible: false },
      ]);

      expect(loadMock).toHaveBeenCalledTimes(1);
      expect(loadMock).toHaveBeenCalledWith(
        expect.stringContaining('700'),
        'Certificate José Renée Łukasz',
      );
      expect(loadMock.mock.calls[0]?.[0]).toContain('"Libre Baskerville"');
    } finally {
      if (originalFonts) {
        Object.defineProperty(document, 'fonts', originalFonts);
      } else {
        delete (document as { fonts?: unknown }).fonts;
      }
    }
  });
});

describe('generateBatch', () => {
  const originalImage = globalThis.Image;

  beforeEach(() => {
    mockAddImage.mockClear();
    mockAddPage.mockClear();
    mockOutput.mockClear();
    globalThis.Image = MockImage as unknown as typeof Image;

    const mockCtx = createMock2DContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      mockCtx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/jpeg;base64,/9j/mock',
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob(['png-bytes'], { type: 'image/png' }));
    });
  });

  afterEach(() => {
    globalThis.Image = originalImage;
    vi.restoreAllMocks();
  });

  it('creates a valid PDF ZIP with duplicate-safe filenames, progress events, and dated name', async () => {
    const progress: Array<{ completed: number; total: number; attendee: string }> = [];
    const batch = await generateBatch({
      template: createMockTemplate(),
      names: ['Aarav Mehta', 'Aarav Mehta', 'Isha / Reddy'],
      layers: defaultTextLayers(1600),
      format: 'pdf-zip',
      batchName: 'Cloud Day',
      onProgress: (event) => progress.push(event),
    });

    expect(batch.format).toBe('pdf-zip');
    expect(batch.count).toBe(3);
    expect(batch.fileName).toBe(`aws-sbg-cloud-day-certificates-${todayStamp()}.zip`);
    expect(progress).toEqual([
      { completed: 1, total: 3, attendee: 'Aarav Mehta' },
      { completed: 2, total: 3, attendee: 'Aarav Mehta' },
      { completed: 3, total: 3, attendee: 'Isha / Reddy' },
    ]);

    const archive = await JSZip.loadAsync(await batch.blob.arrayBuffer());
    const entries = Object.keys(archive.files).sort();
    expect(entries).toEqual([
      'Aarav Mehta-2.pdf',
      'Aarav Mehta.pdf',
      'Isha Reddy.pdf',
    ]);
    expect(mockAddImage).toHaveBeenCalledTimes(3);
    expect(mockOutput).toHaveBeenCalledWith('arraybuffer');
  });

  it('creates a valid PNG ZIP with duplicate-safe filenames', async () => {
    const batch = await generateBatch({
      template: createMockTemplate(),
      names: ['Dev Patel', 'Dev Patel'],
      layers: defaultTextLayers(1600),
      format: 'png-zip',
    });

    expect(batch.fileName).toBe(`aws-sbg-batch-certificates-${todayStamp()}.zip`);
    const archive = await JSZip.loadAsync(await batch.blob.arrayBuffer());
    expect(Object.keys(archive.files).sort()).toEqual([
      'Dev Patel-2.png',
      'Dev Patel.png',
    ]);
  });

  it('creates a combined multi-page PDF', async () => {
    const batch = await generateBatch({
      template: createMockTemplate(),
      names: ['One', 'Two', 'Three'],
      layers: defaultTextLayers(1600),
      format: 'combined-pdf',
      batchName: 'Workshop 2026',
    });

    expect(batch.format).toBe('combined-pdf');
    expect(batch.count).toBe(3);
    expect(batch.fileName).toBe(`aws-sbg-workshop-2026-certificates-${todayStamp()}.pdf`);
    expect(mockAddPage).toHaveBeenCalledTimes(2);
    expect(mockAddImage).toHaveBeenCalledTimes(3);
    expect(mockOutput).toHaveBeenCalledWith('blob');
  });

  it('rejects empty names with a clear error', async () => {
    await expect(
      generateBatch({
        template: createMockTemplate(),
        names: [],
        layers: defaultTextLayers(1600),
        format: 'pdf-zip',
      }),
    ).rejects.toThrow(/at least one/i);
  });

  it('throws AbortError immediately when AbortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    let caught: unknown;
    try {
      await generateBatch({
        template: createMockTemplate(),
        names: ['Aarav Mehta'],
        layers: defaultTextLayers(1600),
        format: 'pdf-zip',
        signal: controller.signal,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe('AbortError');
  });

  it('rejects with AbortError when cancelled during zip.generateAsync', async () => {
    const controller = new AbortController();
    const generateSpy = vi
      .spyOn(JSZip.prototype, 'generateAsync')
      .mockImplementation(async () => {
        controller.abort();
        return new Blob(['zip'], { type: 'application/zip' });
      });

    let caught: unknown;
    try {
      await generateBatch({
        template: createMockTemplate(),
        names: ['Aarav Mehta'],
        layers: defaultTextLayers(1600),
        format: 'pdf-zip',
        signal: controller.signal,
      });
    } catch (error) {
      caught = error;
    }

    expect(generateSpy).toHaveBeenCalledTimes(1);
    expect(caught).toBeInstanceOf(DOMException);
    expect((caught as DOMException).name).toBe('AbortError');
  });

  it('reuses a single offscreen canvas across the batch and zeroes its backing store on completion and error', async () => {
    const renderedCanvases: HTMLCanvasElement[] = [];
    const originalCreateElement = document.createElement.bind(document);
    // Warm measurementCanvas before spying so createElement('canvas') counts only batch workCanvas.
    fittedFontSize('Warm', defaultNameStyle(1600), 1600);

    const createElementSpy = vi
      .spyOn(document, 'createElement')
      .mockImplementation((tagName: string, options?: ElementCreationOptions) =>
        originalCreateElement(tagName, options),
      );

    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      renderedCanvases.push(this);
      return 'data:image/jpeg;base64,/9j/mock';
    });

    await generateBatch({
      template: createMockTemplate(),
      names: ['One', 'Two', 'Three', 'Four'],
      layers: defaultTextLayers(1600),
      format: 'pdf-zip',
    });

    const createdCanvasCalls = createElementSpy.mock.calls.filter(
      (args) => args[0].toLowerCase() === 'canvas',
    );
    expect(createdCanvasCalls).toHaveLength(1);
    expect(renderedCanvases).toHaveLength(4);
    expect(new Set(renderedCanvases).size).toBe(1);
    expect(renderedCanvases[0].width).toBe(0);
    expect(renderedCanvases[0].height).toBe(0);

    // Also verify zeroing when an error occurs mid-loop
    const errorCanvases: HTMLCanvasElement[] = [];
    let callCount = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
      this: HTMLCanvasElement,
    ) {
      errorCanvases.push(this);
      callCount += 1;
      if (callCount === 2) {
        throw new Error('encode boom');
      }
      return 'data:image/jpeg;base64,/9j/mock';
    });

    await expect(
      generateBatch({
        template: createMockTemplate(),
        names: ['One', 'Two', 'Three'],
        layers: defaultTextLayers(1600),
        format: 'pdf-zip',
      }),
    ).rejects.toThrow('encode boom');

    expect(errorCanvases).toHaveLength(2);
    expect(errorCanvases[0]).toBe(errorCanvases[1]);
    expect(errorCanvases[0].width).toBe(0);
    expect(errorCanvases[0].height).toBe(0);
  });
});

describe('estimatedBatchSize and downloadBlob', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('estimates positive batch sizes per format and returns 0 for empty input', () => {
    expect(estimatedBatchSize(0, 10, 'pdf-zip')).toBe(0);
    expect(estimatedBatchSize(200_000, 0, 'pdf-zip')).toBe(0);
    const pdfZip = estimatedBatchSize(200_000, 10, 'pdf-zip');
    const combined = estimatedBatchSize(200_000, 10, 'combined-pdf');
    const pngZip = estimatedBatchSize(200_000, 10, 'png-zip');
    expect(combined).toBeGreaterThan(0);
    expect(pdfZip).toBeGreaterThanOrEqual(combined);
    expect(pngZip).toBeGreaterThan(pdfZip);
  });

  it('creates an anchor, clicks it, removes it, and revokes the object URL after 1s', () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => 'blob:mock-download');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const blob = new Blob(['test'], { type: 'application/zip' });

    downloadBlob(blob, 'certs.zip');

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download="certs.zip"]')).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-download');
  });
});

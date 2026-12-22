'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { Move } from 'lucide-react';
import {
  ensureCertificateFonts,
  fittedFontSize,
  normalizeFontWeight,
  resolveLayerText,
} from '@/lib/certificates/canvas';
import { clamp } from '@/lib/certificates/format';
import type { CertificateFont, TemplateAsset, TextLayer } from '@/lib/certificates/types';

export interface CertificateCanvasProps {
  template: TemplateAsset;
  name: string;
  layers: readonly TextLayer[];
  selectedLayerId?: string;
  editable?: boolean;
  onSelectLayer?: (id: string) => void;
  onPositionChange?: (id: string, position: Pick<TextLayer, 'x' | 'y'>) => void;
}

interface StageSize {
  width: number;
  height: number;
}

interface DragState {
  pointerId: number;
  layerId: string;
  offsetX: number;
  offsetY: number;
}

const STAGE_PADDING_PX = 20;
const SAFE_MARGIN = 0.04;
const CENTER_SNAP_THRESHOLD = 0.014;
const LINE_HEIGHT_RATIO = 1.18;

const PREVIEW_FONT_FALLBACKS: Record<CertificateFont, string> = {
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

function fontStack(fontFamily: CertificateFont): string {
  const fallback = PREVIEW_FONT_FALLBACKS[fontFamily] ?? 'sans-serif';
  return `"${fontFamily}", ${fallback}`;
}

export function CertificateCanvas({
  template,
  name,
  layers,
  selectedLayerId,
  editable = false,
  onSelectLayer,
  onPositionChange,
}: CertificateCanvasProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const artworkRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);

  const [stageSize, setStageSize] = useState<StageSize>({ width: 0, height: 0 });
  const [fontRevision, setFontRevision] = useState(0);
  const [draggingLayerId, setDraggingLayerId] = useState<string | null>(null);
  const [snappedCenterX, setSnappedCenterX] = useState(false);
  const [activeGuideY, setActiveGuideY] = useState<number | null>(null);

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;

    const updateSize = () => {
      setStageSize({
        width: element.clientWidth,
        height: element.clientHeight,
      });
    };

    updateSize();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateSize);
      return () => window.removeEventListener('resize', updateSize);
    }

    const observer = new ResizeObserver(() => {
      updateSize();
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fontKey = useMemo(
    () =>
      layers
        .filter((layer) => layer.visible)
        .map(
          (layer) =>
            `${layer.fontFamily}:${normalizeFontWeight(layer.fontFamily, layer.fontWeight)}`,
        )
        .join('|'),
    [layers],
  );

  useEffect(() => {
    let cancelled = false;

    void ensureCertificateFonts(layers)
      .then(() => {
        if (!cancelled) {
          setFontRevision((value) => value + 1);
        }
      })
      .catch(() => {
        // Keep rendering with fallback metrics if a font fails to load.
      });

    return () => {
      cancelled = true;
    };
    // fontKey captures visible font family/normalized weight pairs without refetching on drag moves or size changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey]);

  const { scale, displayWidth, displayHeight } = useMemo(() => {
    const availableWidth = Math.max(1, stageSize.width - STAGE_PADDING_PX * 2);
    const availableHeight = Math.max(1, stageSize.height - STAGE_PADDING_PX * 2);

    if (stageSize.width <= 0 || stageSize.height <= 0 || template.width <= 0 || template.height <= 0) {
      return { scale: 0, displayWidth: 0, displayHeight: 0 };
    }

    const nextScale = Math.min(
      availableWidth / template.width,
      availableHeight / template.height,
      1,
    );

    return {
      scale: nextScale,
      displayWidth: Math.max(1, Math.round(template.width * nextScale)),
      displayHeight: Math.max(1, Math.round(template.height * nextScale)),
    };
  }, [stageSize.height, stageSize.width, template.height, template.width]);

  const visibleLayers = useMemo(
    () =>
      layers
        .filter((layer) => layer.visible)
        .map((layer) => {
          const resolved = resolveLayerText(layer, name);
          const fitted = fittedFontSize(resolved, layer, template.width);
          return {
            layer,
            resolved,
            fitted,
          };
        }),
    // fontRevision forces recomputation once webfonts finish loading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [layers, name, template.width, fontRevision],
  );

  const beginDrag = (event: PointerEvent<HTMLButtonElement>, layer: TextLayer) => {
    if (!editable) return;
    event.stopPropagation();

    onSelectLayer?.(layer.id);

    const artwork = artworkRef.current;
    if (!artwork || !onPositionChange) return;

    const rect = artwork.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pointerX = (event.clientX - rect.left) / rect.width;
    const pointerY = (event.clientY - rect.top) / rect.height;

    dragRef.current = {
      pointerId: event.pointerId,
      layerId: layer.id,
      offsetX: pointerX - layer.x,
      offsetY: pointerY - layer.y,
    };

    event.currentTarget.setPointerCapture(event.pointerId);
    setDraggingLayerId(layer.id);
    setSnappedCenterX(Math.abs(layer.x - 0.5) < CENTER_SNAP_THRESHOLD);
    setActiveGuideY(layer.y);
  };

  const handleDragMove = (event: PointerEvent<HTMLButtonElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId) return;

    const artwork = artworkRef.current;
    if (!artwork || !onPositionChange) return;

    const rect = artwork.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = (event.clientX - rect.left) / rect.width - active.offsetX;
    const rawY = (event.clientY - rect.top) / rect.height - active.offsetY;

    const clampedX = clamp(rawX, SAFE_MARGIN, 1 - SAFE_MARGIN);
    const clampedY = clamp(rawY, SAFE_MARGIN, 1 - SAFE_MARGIN);

    const shouldSnapX = Math.abs(clampedX - 0.5) < CENTER_SNAP_THRESHOLD;
    const nextX = shouldSnapX ? 0.5 : clampedX;

    setSnappedCenterX(shouldSnapX);
    setActiveGuideY(clampedY);
    onPositionChange(active.layerId, { x: nextX, y: clampedY });
  };

  const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    dragRef.current = null;
    setDraggingLayerId(null);
    setSnappedCenterX(false);
    setActiveGuideY(null);
  };

  const handleLayerKeyDown = (event: KeyboardEvent<HTMLButtonElement>, layer: TextLayer) => {
    if (!editable || !onPositionChange) return;

    const stepPx = event.shiftKey ? 10 : 1;
    const stepX = template.width > 0 ? stepPx / template.width : 0;
    const stepY = template.height > 0 ? stepPx / template.height : 0;

    let nextX = layer.x;
    let nextY = layer.y;

    switch (event.key) {
      case 'ArrowLeft':
        nextX = clamp(layer.x - stepX, SAFE_MARGIN, 1 - SAFE_MARGIN);
        break;
      case 'ArrowRight':
        nextX = clamp(layer.x + stepX, SAFE_MARGIN, 1 - SAFE_MARGIN);
        break;
      case 'ArrowUp':
        nextY = clamp(layer.y - stepY, SAFE_MARGIN, 1 - SAFE_MARGIN);
        break;
      case 'ArrowDown':
        nextY = clamp(layer.y + stepY, SAFE_MARGIN, 1 - SAFE_MARGIN);
        break;
      default:
        return;
    }

    event.preventDefault();
    onSelectLayer?.(layer.id);
    onPositionChange(layer.id, { x: nextX, y: nextY });
  };

  return (
    <div
      ref={stageRef}
      className="relative flex h-[340px] w-full items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#080b10] bg-blueprint-grid p-5 sm:h-[440px] lg:h-[520px]"
    >
      {displayWidth > 0 && displayHeight > 0 && (
        <div
          ref={artworkRef}
          className="relative shrink-0 overflow-hidden rounded-md border border-white/[0.12] bg-[#0f141c] shadow-2xl shadow-black/60"
          style={{ width: displayWidth, height: displayHeight }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={template.objectUrl}
            alt={`Certificate preview for ${name || 'attendee'}`}
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {editable && draggingLayerId && snappedCenterX && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px -translate-x-1/2 bg-[#ff9900] shadow-[0_0_8px_rgba(255,153,0,0.75)]"
            />
          )}

          {editable && draggingLayerId && activeGuideY !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 z-20 h-px -translate-y-1/2 bg-[#ff9900]/45"
              style={{ top: `${activeGuideY * 100}%` }}
            />
          )}

          {visibleLayers.map(({ layer, resolved, fitted }) => {
            const isSelected = editable && layer.id === selectedLayerId;
            const isDragging = draggingLayerId === layer.id;
            const hasText = resolved.trim().length > 0;
            const effectiveWeight = normalizeFontWeight(
              layer.fontFamily,
              layer.fontWeight,
            );

            if (!hasText && !editable) {
              return null;
            }

            const typographyStyle = {
              left: `${layer.x * 100}%`,
              top: `${layer.y * 100}%`,
              width: `${layer.maxWidth * 100}%`,
              transform: 'translate(-50%, -50%)',
              fontFamily: fontStack(layer.fontFamily),
              fontSize: `${Math.max(1, fitted * scale)}px`,
              fontWeight: effectiveWeight,
              lineHeight: LINE_HEIGHT_RATIO,
              color: hasText ? layer.color : '#94a3b8',
              textAlign: layer.alignment,
            } as const;

            if (!editable) {
              return (
                <div
                  key={layer.id}
                  style={typographyStyle}
                  className="pointer-events-none absolute whitespace-pre select-none"
                >
                  {resolved}
                </div>
              );
            }

            return (
              <button
                key={layer.id}
                type="button"
                aria-label={`${layer.label} layer. Drag or use arrow keys to reposition.`}
                aria-pressed={isSelected}
                onPointerDown={(event) => beginDrag(event, layer)}
                onPointerMove={handleDragMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onFocus={() => onSelectLayer?.(layer.id)}
                onKeyDown={(event) => handleLayerKeyDown(event, layer)}
                style={typographyStyle}
                className={[
                  'absolute touch-none whitespace-pre bg-transparent p-0 transition-shadow focus-visible:outline-none',
                  isDragging
                    ? 'z-30 cursor-grabbing'
                    : isSelected
                      ? 'z-20 cursor-grab'
                      : 'z-10 cursor-pointer hover:outline hover:outline-1 hover:outline-dashed hover:outline-[#ff9900]/55',
                  isSelected
                    ? 'outline outline-1 outline-dashed outline-[#ff9900] outline-offset-4'
                    : '',
                  !hasText ? 'italic opacity-70' : '',
                ].join(' ')}
              >
                {hasText ? resolved : `[${layer.label}]`}

                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-6 right-0 inline-flex items-center gap-1 rounded bg-[#ff9900] px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-[#080b10] shadow-md whitespace-nowrap"
                  >
                    <Move className="h-2.5 w-2.5" />
                    <span>{isDragging ? 'Moving' : 'Drag'}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

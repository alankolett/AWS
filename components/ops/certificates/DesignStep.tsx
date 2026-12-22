'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileImage,
  Move,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import {
  FONT_OPTIONS,
  availableWeightsForFont,
  createStaticTextLayer,
  defaultTextLayers,
  fontUsesSingleWeight,
  normalizeFontWeight,
} from '@/lib/certificates/canvas';
import { clamp } from '@/lib/certificates/format';
import type {
  CertificateFont,
  RosterData,
  RosterSource,
  TemplateAsset,
  TextAlignment,
  TextLayer,
} from '@/lib/certificates/types';
import { CertificateCanvas } from './CertificateCanvas';

export interface DesignStepProps {
  template: TemplateAsset;
  roster: RosterData;
  layers: TextLayer[];
  sampleIndex: number;
  onLayersChange: (layers: TextLayer[]) => void;
  onSampleChange: (index: number) => void;
  onBack: () => void;
  onContinue: () => void;
}

const MAX_LAYERS = 12;
const MAX_VISIBLE_SAMPLES = 80;
const MIN_FONT_SIZE = 12;
const MAX_FONT_SIZE = 280;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const QUICK_SWATCHES = ['#080b10', '#1e293b', '#ffffff', '#ff9900'] as const;

const SOURCE_BADGES: Record<RosterSource, string> = {
  postgres: 'Postgres',
  xlsx: 'XLSX',
  csv: 'CSV',
};

const WEIGHT_OPTIONS: ReadonlyArray<{ value: 400 | 600 | 700; label: string }> = [
  { value: 400, label: 'Regular (400)' },
  { value: 600, label: 'SemiBold (600)' },
  { value: 700, label: 'Bold (700)' },
];

const ALIGNMENT_OPTIONS: ReadonlyArray<{
  value: TextAlignment;
  label: string;
  icon: typeof AlignLeft;
}> = [
  { value: 'left', label: 'Left', icon: AlignLeft },
  { value: 'center', label: 'Center', icon: AlignCenter },
  { value: 'right', label: 'Right', icon: AlignRight },
];

export function DesignStep({
  template,
  roster,
  layers,
  sampleIndex,
  onLayersChange,
  onSampleChange,
  onBack,
  onContinue,
}: DesignStepProps) {
  const [selectedLayerId, setSelectedLayerId] = useState<string>(
    () => layers[0]?.id ?? '',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [hexDraft, setHexDraft] = useState(
    () => layers[0]?.color ?? '#080b10',
  );

  const selectedLayer = useMemo(
    () => layers.find((layer) => layer.id === selectedLayerId) ?? layers[0] ?? null,
    [layers, selectedLayerId],
  );

  useEffect(() => {
    if (selectedLayer && selectedLayer.id !== selectedLayerId) {
      setSelectedLayerId(selectedLayer.id);
    }
  }, [selectedLayer, selectedLayerId]);

  const selectedLayerIdValue = selectedLayer?.id;
  const selectedLayerColor = selectedLayer?.color;

  useEffect(() => {
    if (selectedLayerColor !== undefined) {
      setHexDraft(selectedLayerColor);
    }
  }, [selectedLayerIdValue, selectedLayerColor]);

  const totalNames = roster.names.length;
  const safeSampleIndex = totalNames > 0 ? clamp(sampleIndex, 0, totalNames - 1) : 0;
  const activeName = roster.names[safeSampleIndex] ?? '';

  const filteredSamples = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const entries = roster.names.map((name, index) => ({ name, index }));
    if (!query) return entries;
    return entries.filter((entry) => entry.name.toLowerCase().includes(query));
  }, [roster.names, searchQuery]);

  const visibleSamples = useMemo(
    () => filteredSamples.slice(0, MAX_VISIBLE_SAMPLES),
    [filteredSamples],
  );

  const longestNameIndex = useMemo(() => {
    if (roster.names.length === 0) return 0;
    let bestIndex = 0;
    let bestLength = roster.names[0].length;
    for (let index = 1; index < roster.names.length; index += 1) {
      if (roster.names[index].length > bestLength) {
        bestLength = roster.names[index].length;
        bestIndex = index;
      }
    }
    return bestIndex;
  }, [roster.names]);

  const updateLayer = (id: string, patch: Partial<TextLayer>) => {
    onLayersChange(
      layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    );
  };

  const handlePositionChange = (id: string, position: Pick<TextLayer, 'x' | 'y'>) => {
    updateLayer(id, position);
  };

  const handleAddStaticLayer = () => {
    if (layers.length >= MAX_LAYERS) return;
    const nextLayer = createStaticTextLayer(template.width, layers.length);
    onLayersChange([...layers, nextLayer]);
    setSelectedLayerId(nextLayer.id);
  };

  const handleDuplicateLayer = () => {
    if (!selectedLayer || layers.length >= MAX_LAYERS) return;
    const copy: TextLayer = {
      ...selectedLayer,
      id: crypto.randomUUID(),
      label: `${selectedLayer.label} copy`,
      kind: 'static',
      content:
        selectedLayer.kind === 'participant'
          ? 'Event detail'
          : selectedLayer.content,
      y: clamp(selectedLayer.y + 0.06, 0.08, 0.92),
    };
    onLayersChange([...layers, copy]);
    setSelectedLayerId(copy.id);
  };

  const handleResetLayer = () => {
    if (!selectedLayer) return;
    if (selectedLayer.kind === 'participant') {
      const defaults = defaultTextLayers(template.width)[0];
      updateLayer(selectedLayer.id, {
        ...defaults,
        id: selectedLayer.id,
        label: selectedLayer.label,
      });
      return;
    }

    const base = createStaticTextLayer(template.width, 0);
    updateLayer(selectedLayer.id, {
      x: base.x,
      y: base.y,
      fontFamily: base.fontFamily,
      fontSize: base.fontSize,
      color: base.color,
      fontWeight: base.fontWeight,
      maxWidth: base.maxWidth,
      alignment: base.alignment,
      visible: true,
    });
  };

  const handleDeleteLayer = () => {
    if (!selectedLayer || selectedLayer.kind === 'participant') return;
    const remaining = layers.filter((layer) => layer.id !== selectedLayer.id);
    onLayersChange(remaining);
    setSelectedLayerId(remaining[0]?.id ?? '');
  };

  const handleHexInputChange = (value: string) => {
    const normalized = value.startsWith('#') ? value : `#${value}`;
    setHexDraft(normalized);
    if (selectedLayer && HEX_COLOR_PATTERN.test(normalized)) {
      updateLayer(selectedLayer.id, { color: normalized.toLowerCase() });
    }
  };

  const handleHexBlur = () => {
    if (!selectedLayer) return;
    if (!HEX_COLOR_PATTERN.test(hexDraft)) {
      setHexDraft(selectedLayer.color);
    }
  };

  const selectedFontMeta = selectedLayer
    ? FONT_OPTIONS.find((option) => option.value === selectedLayer.fontFamily)
    : undefined;
  const availableWeights = selectedLayer
    ? availableWeightsForFont(selectedLayer.fontFamily)
    : ([400] as const);
  const singleWeightLocked = selectedLayer
    ? fontUsesSingleWeight(selectedLayer.fontFamily)
    : false;
  const effectiveSelectedWeight = selectedLayer
    ? normalizeFontWeight(selectedLayer.fontFamily, selectedLayer.fontWeight)
    : 400;
  const hasRestrictedWeights =
    !singleWeightLocked && availableWeights.length < WEIGHT_OPTIONS.length;
  const isHexValid = HEX_COLOR_PATTERN.test(hexDraft);

  return (
    <section aria-labelledby="design-step-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="design-step-heading"
            className="font-sans text-xl font-bold tracking-tight text-white"
          >
            Design Certificate
          </h2>
          <p className="mt-1 font-sans text-sm text-slate-400">
            Position and style attendee names and optional event details directly on the artwork.
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0f141c] px-3.5 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Attendees</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[260px_minmax(0,1fr)_320px] xl:items-start">
        {/* Left panel: Batch Proof */}
        <aside className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-4 space-y-4">
          <div className="space-y-3 border-b border-white/[0.08] pb-4">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#ff9900]">
              Batch Proof
            </h3>

            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#080b10] text-slate-300">
                <FileImage className="h-3.5 w-3.5 text-[#ff9900]" />
              </span>
              <div className="min-w-0">
                <p
                  className="truncate font-sans text-xs font-semibold text-white"
                  title={template.fileName}
                >
                  {template.fileName}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  {template.width} × {template.height} px
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#080b10] px-2.5 py-2">
              <span className="inline-flex items-center rounded border border-[#ff9900]/30 bg-[#ff9900]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ff9900]">
                {SOURCE_BADGES[roster.source]}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-200">
                <Users className="h-3.5 w-3.5 text-slate-400" />
                {totalNames} {totalNames === 1 ? 'attendee' : 'attendees'}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={totalNames === 0}
            onClick={() => onSampleChange(longestNameIndex)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#ff9900]/35 bg-[#ff9900]/10 px-3 py-2 font-mono text-xs font-semibold text-[#ff9900] transition-colors hover:border-[#ff9900]/60 hover:bg-[#ff9900]/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Ruler className="h-3.5 w-3.5" />
            <span>Check Longest Name</span>
          </button>

          <div className="space-y-2">
            <label htmlFor="attendee-search" className="sr-only">
              Search attendees
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                id="attendee-search"
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search attendees..."
                className="w-full rounded-lg border border-white/[0.1] bg-[#080b10] py-1.5 pl-8 pr-8 font-sans text-xs text-white placeholder:text-slate-500 focus:border-[#ff9900]/70 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear attendee search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="max-h-[300px] overflow-y-auto rounded-lg border border-white/[0.08] bg-[#080b10] p-1">
              {visibleSamples.length === 0 ? (
                <p className="px-3 py-6 text-center font-sans text-xs text-slate-500">
                  No matching attendees
                </p>
              ) : (
                <ul className="space-y-0.5">
                  {visibleSamples.map((entry) => {
                    const isActive = entry.index === safeSampleIndex;
                    return (
                      <li key={`${entry.index}-${entry.name}`}>
                        <button
                          type="button"
                          onClick={() => onSampleChange(entry.index)}
                          className={[
                            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                            isActive
                              ? 'bg-[#ff9900]/15 text-[#ff9900]'
                              : 'text-slate-300 hover:bg-[#151c27] hover:text-white',
                          ].join(' ')}
                        >
                          <span className="w-7 shrink-0 font-mono text-[10px] text-slate-500">
                            {entry.index + 1}
                          </span>
                          <span className="truncate font-sans text-xs font-medium">
                            {entry.name}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {filteredSamples.length > MAX_VISIBLE_SAMPLES && (
              <p className="font-mono text-[10px] text-slate-500">
                Showing first {MAX_VISIBLE_SAMPLES} of {filteredSamples.length} matches
              </p>
            )}
          </div>
        </aside>

        {/* Center panel: Canvas */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0f141c] px-3.5 py-2.5">
            <p className="inline-flex items-center gap-2 font-sans text-xs text-slate-400">
              <Move className="h-3.5 w-3.5 text-[#ff9900]" />
              <span>Drag selected layer or use arrow keys</span>
            </p>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous attendee sample"
                disabled={totalNames <= 1 || safeSampleIndex <= 0}
                onClick={() => onSampleChange(Math.max(0, safeSampleIndex - 1))}
                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#080b10] text-slate-300 transition-colors hover:border-[#ff9900]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[68px] text-center font-mono text-xs text-slate-200">
                {totalNames > 0 ? `${safeSampleIndex + 1} / ${totalNames}` : '0 / 0'}
              </span>
              <button
                type="button"
                aria-label="Next attendee sample"
                disabled={totalNames <= 1 || safeSampleIndex >= totalNames - 1}
                onClick={() =>
                  onSampleChange(Math.min(totalNames - 1, safeSampleIndex + 1))
                }
                className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#080b10] text-slate-300 transition-colors hover:border-[#ff9900]/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <CertificateCanvas
            template={template}
            name={activeName}
            layers={layers}
            selectedLayerId={selectedLayer?.id}
            editable
            onSelectLayer={setSelectedLayerId}
            onPositionChange={handlePositionChange}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0f141c] px-4 py-2.5 font-mono text-[11px] text-slate-400">
            <span className="text-slate-200">
              {selectedLayer
                ? `X ${(selectedLayer.x * 100).toFixed(1)}% · Y ${(selectedLayer.y * 100).toFixed(1)}%`
                : 'No layer selected'}
            </span>
            <span>
              Exact export size: {template.width} × {template.height} px
            </span>
          </div>
        </div>

        {/* Right panel: Text Layers & Style */}
        <aside className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-4 space-y-5">
          {/* Layer list */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#ff9900]">
                  Text Layers
                </h3>
                <span className="font-mono text-[10px] text-slate-500">
                  {layers.length}/{MAX_LAYERS}
                </span>
              </div>

              <button
                type="button"
                aria-label="Add static text layer"
                title={
                  layers.length >= MAX_LAYERS
                    ? `Maximum ${MAX_LAYERS} layers reached`
                    : 'Add static text layer'
                }
                disabled={layers.length >= MAX_LAYERS}
                onClick={handleAddStaticLayer}
                className="inline-flex items-center gap-1 rounded-md border border-[#ff9900]/40 bg-[#ff9900]/10 px-2 py-1 font-mono text-[11px] font-semibold text-[#ff9900] transition-colors hover:bg-[#ff9900]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>

            <ul className="space-y-1">
              {layers.map((layer) => {
                const isSelected = selectedLayer?.id === layer.id;
                return (
                  <li
                    key={layer.id}
                    className={[
                      'flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-colors',
                      isSelected
                        ? 'border-[#ff9900]/60 bg-[#ff9900]/10'
                        : 'border-white/[0.06] bg-[#080b10] hover:border-white/[0.14]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedLayerId(layer.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={[
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded border text-[10px]',
                          isSelected
                            ? 'border-[#ff9900]/40 bg-[#ff9900]/15 text-[#ff9900]'
                            : 'border-white/[0.08] bg-[#0f141c] text-slate-400',
                        ].join(' ')}
                      >
                        <Type className="h-3 w-3" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className={[
                            'truncate font-sans text-xs font-medium',
                            isSelected ? 'text-white' : 'text-slate-300',
                            !layer.visible ? 'opacity-50' : '',
                          ].join(' ')}
                        >
                          {layer.label}
                        </p>
                        {layer.kind === 'participant' && (
                          <p className="font-mono text-[10px] text-[#ff9900]/90">
                            {'{{name}}'}
                          </p>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-label={
                        layer.visible
                          ? `Hide ${layer.label}`
                          : `Show ${layer.label}`
                      }
                      onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-[#151c27] hover:text-white"
                    >
                      {layer.visible ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 text-slate-600" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>

            {selectedLayer && (
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  disabled={layers.length >= MAX_LAYERS}
                  onClick={handleDuplicateLayer}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-white/[0.1] bg-[#080b10] px-2 py-1.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetLayer}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-white/[0.1] bg-[#080b10] px-2 py-1.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  disabled={selectedLayer.kind === 'participant'}
                  title={
                    selectedLayer.kind === 'participant'
                      ? 'The participant name layer cannot be deleted'
                      : 'Delete selected layer'
                  }
                  onClick={handleDeleteLayer}
                  className="inline-flex items-center justify-center gap-1 rounded-md border border-white/[0.1] bg-[#080b10] px-2 py-1.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-red-500/45 hover:bg-red-500/10 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>

          {selectedLayer && (
            <div className="space-y-4 border-t border-white/[0.08] pt-4">
              {/* Layer label */}
              <div className="space-y-1.5">
                <label
                  htmlFor="layer-label-input"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  Layer Label
                </label>
                <input
                  id="layer-label-input"
                  type="text"
                  value={selectedLayer.label}
                  onChange={(event) =>
                    updateLayer(selectedLayer.id, { label: event.target.value })
                  }
                  className="w-full rounded-lg border border-white/[0.1] bg-[#080b10] px-2.5 py-1.5 font-sans text-xs text-white focus:border-[#ff9900]/70 focus:outline-none"
                />
              </div>

              {/* Layer content */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Content
                </span>
                {selectedLayer.kind === 'participant' ? (
                  <div className="rounded-lg border border-[#ff9900]/25 bg-[#ff9900]/[0.07] px-3 py-2">
                    <span className="inline-flex items-center rounded bg-[#ff9900]/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#ff9900]">
                      {'{{name}}'}
                    </span>
                    <p className="mt-1 font-sans text-[11px] leading-relaxed text-slate-400">
                      Automatically replaced with each attendee name from your roster.
                    </p>
                  </div>
                ) : (
                  <textarea
                    rows={2}
                    aria-label="Static text content"
                    value={selectedLayer.content}
                    onChange={(event) =>
                      updateLayer(selectedLayer.id, { content: event.target.value })
                    }
                    placeholder="Enter text shown on every certificate"
                    className="w-full resize-y rounded-lg border border-white/[0.1] bg-[#080b10] px-2.5 py-1.5 font-sans text-xs text-white placeholder:text-slate-500 focus:border-[#ff9900]/70 focus:outline-none"
                  />
                )}
              </div>

              {/* Font family */}
              <div className="space-y-1.5">
                <label
                  htmlFor="layer-font-select"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  Font Family
                </label>
                <select
                  id="layer-font-select"
                  value={selectedLayer.fontFamily}
                  onChange={(event) => {
                    const nextFont = event.target.value as CertificateFont;
                    updateLayer(selectedLayer.id, {
                      fontFamily: nextFont,
                      fontWeight: normalizeFontWeight(nextFont, selectedLayer.fontWeight),
                    });
                  }}
                  className="w-full rounded-lg border border-white/[0.1] bg-[#080b10] px-2.5 py-1.5 font-sans text-xs text-white focus:border-[#ff9900]/70 focus:outline-none"
                >
                  {FONT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {selectedFontMeta && (
                  <p className="font-sans text-[11px] text-slate-500">
                    {selectedFontMeta.character}
                  </p>
                )}
              </div>

              {/* Font size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="layer-size-range"
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Font Size
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      aria-label="Font size in pixels"
                      type="number"
                      min={MIN_FONT_SIZE}
                      max={MAX_FONT_SIZE}
                      value={selectedLayer.fontSize}
                      onChange={(event) => {
                        const parsed = Number(event.target.value);
                        if (!Number.isFinite(parsed)) return;
                        updateLayer(selectedLayer.id, {
                          fontSize: clamp(Math.round(parsed), MIN_FONT_SIZE, MAX_FONT_SIZE),
                        });
                      }}
                      className="w-16 rounded-md border border-white/[0.1] bg-[#080b10] px-2 py-0.5 text-right font-mono text-xs text-white focus:border-[#ff9900]/70 focus:outline-none"
                    />
                    <span className="font-mono text-[10px] text-slate-500">px</span>
                  </div>
                </div>
                <input
                  id="layer-size-range"
                  type="range"
                  min={MIN_FONT_SIZE}
                  max={MAX_FONT_SIZE}
                  value={selectedLayer.fontSize}
                  onChange={(event) =>
                    updateLayer(selectedLayer.id, {
                      fontSize: Number(event.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#151c27] accent-[#ff9900]"
                />
              </div>

              {/* Font weight */}
              <div className="space-y-1.5">
                <label
                  htmlFor="layer-weight-select"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  Font Weight
                </label>
                <select
                  id="layer-weight-select"
                  disabled={singleWeightLocked}
                  value={effectiveSelectedWeight}
                  onChange={(event) =>
                    updateLayer(selectedLayer.id, {
                      fontWeight: normalizeFontWeight(
                        selectedLayer.fontFamily,
                        Number(event.target.value) as 400 | 600 | 700,
                      ),
                    })
                  }
                  className="w-full rounded-lg border border-white/[0.1] bg-[#080b10] px-2.5 py-1.5 font-sans text-xs text-white focus:border-[#ff9900]/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {WEIGHT_OPTIONS.map((option) => {
                    const supported = availableWeights.includes(option.value);
                    return (
                      <option key={option.value} value={option.value} disabled={!supported}>
                        {supported ? option.label : `${option.label} (unavailable)`}
                      </option>
                    );
                  })}
                </select>
                {singleWeightLocked && (
                  <p className="font-sans text-[11px] text-slate-500">
                    This typeface only ships in a single weight.
                  </p>
                )}
                {hasRestrictedWeights && (
                  <p className="font-sans text-[11px] text-slate-500">
                    Unavailable weights are disabled for this typeface.
                  </p>
                )}
              </div>

              {/* Color */}
              <div className="space-y-2">
                <label
                  htmlFor="layer-color-hex"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                >
                  Text Color
                </label>
                <div className="flex items-center gap-2">
                  <input
                    aria-label="Pick text color"
                    type="color"
                    value={
                      HEX_COLOR_PATTERN.test(selectedLayer.color)
                        ? selectedLayer.color
                        : '#080b10'
                    }
                    onChange={(event) => {
                      const next = event.target.value.toLowerCase();
                      setHexDraft(next);
                      updateLayer(selectedLayer.id, { color: next });
                    }}
                    className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-white/[0.12] bg-[#080b10] p-0.5"
                  />
                  <input
                    id="layer-color-hex"
                    type="text"
                    value={hexDraft}
                    onChange={(event) => handleHexInputChange(event.target.value)}
                    onBlur={handleHexBlur}
                    maxLength={7}
                    spellCheck={false}
                    className={[
                      'w-full rounded-lg border bg-[#080b10] px-2.5 py-1.5 font-mono text-xs text-white focus:outline-none',
                      isHexValid
                        ? 'border-white/[0.1] focus:border-[#ff9900]/70'
                        : 'border-red-500/60 focus:border-red-500',
                    ].join(' ')}
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {QUICK_SWATCHES.map((swatch) => {
                    const active = selectedLayer.color.toLowerCase() === swatch;
                    return (
                      <button
                        key={swatch}
                        type="button"
                        aria-label={`Set color ${swatch}`}
                        onClick={() => {
                          setHexDraft(swatch);
                          updateLayer(selectedLayer.id, { color: swatch });
                        }}
                        className={[
                          'h-6 w-6 rounded-md border transition-transform hover:scale-105',
                          active
                            ? 'border-[#ff9900] ring-1 ring-[#ff9900]/60'
                            : 'border-white/[0.2]',
                        ].join(' ')}
                        style={{ backgroundColor: swatch }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Alignment */}
              <div className="space-y-1.5">
                <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Alignment
                </span>
                <div
                  role="group"
                  aria-label="Text alignment"
                  className="grid grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-[#080b10] p-1"
                >
                  {ALIGNMENT_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const active = selectedLayer.alignment === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-pressed={active}
                        aria-label={`Align ${option.label}`}
                        onClick={() =>
                          updateLayer(selectedLayer.id, { alignment: option.value })
                        }
                        className={[
                          'inline-flex items-center justify-center gap-1 rounded-md py-1.5 font-mono text-[11px] transition-colors',
                          active
                            ? 'bg-[#ff9900] font-semibold text-[#080b10]'
                            : 'text-slate-400 hover:bg-[#151c27] hover:text-white',
                        ].join(' ')}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Max width */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="layer-width-range"
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Max Width
                  </label>
                  <span className="font-mono text-xs text-slate-200">
                    {Math.round(selectedLayer.maxWidth * 100)}%
                  </span>
                </div>
                <input
                  id="layer-width-range"
                  type="range"
                  min={20}
                  max={95}
                  value={Math.round(selectedLayer.maxWidth * 100)}
                  onChange={(event) =>
                    updateLayer(selectedLayer.id, {
                      maxWidth: clamp(Number(event.target.value) / 100, 0.2, 0.95),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-[#151c27] accent-[#ff9900]"
                />
              </div>
            </div>
          )}

          <div className="border-t border-white/[0.08] pt-4">
            <button
              type="button"
              onClick={onContinue}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2.5 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33]"
            >
              <span>Review &amp; Export</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </aside>
      </div>
    </section>
  );
}

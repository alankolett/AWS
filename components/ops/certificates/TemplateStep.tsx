'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  FileImage,
  Layers,
  Loader2,
  Lock,
  Maximize2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { formatBytes } from '@/lib/certificates/format';
import type { TemplateAsset } from '@/lib/certificates/types';

export interface TemplateStepProps {
  template: TemplateAsset | null;
  loading: boolean;
  error: string;
  onFile: (file: File) => void;
  onContinue: () => void;
}

const REQUIREMENTS = [
  {
    icon: Maximize2,
    title: 'Exact dimensions',
    description:
      'Preserves your PNG or JPG canvas at native pixel resolution without cropping or re-compression.',
  },
  {
    icon: Layers,
    title: 'Clear text areas',
    description:
      'Leave open space on the artwork where attendee names and optional event details will sit.',
  },
  {
    icon: Lock,
    title: 'Local browser rendering',
    description:
      'Your template stays inside this browser session. No artwork is uploaded to external servers.',
  },
] as const;

export function TemplateStep({
  template,
  loading,
  error,
  onFile,
  onContinue,
}: TemplateStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const openPicker = () => {
    if (loading) return;
    inputRef.current?.click();
  };

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  };

  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    if (!loading) setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!loading && !isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (loading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  };

  const handleDropzoneKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  };

  const orientation =
    template && template.width >= template.height ? 'Landscape' : 'Portrait';
  const fileTypeLabel =
    template?.mimeType === 'image/png' ? 'PNG' : 'JPG';

  return (
    <section aria-labelledby="template-step-heading" className="space-y-5">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        onChange={handleInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-label="Upload certificate template image"
      />

      <div>
        <h2
          id="template-step-heading"
          className="font-sans text-xl font-bold tracking-tight text-white"
        >
          Certificate Template
        </h2>
        <p className="mt-1 font-sans text-sm text-slate-400">
          Load the base PNG or JPG artwork that every attendee certificate will be rendered onto.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
          <p className="font-sans leading-relaxed">{error}</p>
        </div>
      )}

      {!template ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div
            role="button"
            tabIndex={loading ? -1 : 0}
            aria-disabled={loading}
            aria-label="Drop a PNG or JPG certificate template, or press Enter to browse"
            onClick={openPicker}
            onKeyDown={handleDropzoneKeyDown}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={[
              'group relative flex min-h-[300px] sm:min-h-[340px] flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition-all',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff9900]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080b10]',
              loading
                ? 'cursor-wait border-[#ff9900]/40 bg-[#0f141c]'
                : isDragging
                  ? 'cursor-copy border-[#ff9900] bg-[#ff9900]/[0.08]'
                  : 'cursor-pointer border-white/[0.16] bg-[#0f141c] hover:border-[#ff9900]/70 hover:bg-[#151c27]',
            ].join(' ')}
          >
            <div
              className={[
                'mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border transition-colors',
                isDragging || loading
                  ? 'border-[#ff9900]/50 bg-[#ff9900]/15 text-[#ff9900]'
                  : 'border-white/[0.1] bg-[#080b10] text-slate-300 group-hover:border-[#ff9900]/40 group-hover:text-[#ff9900]',
              ].join(' ')}
            >
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <Upload className="h-6 w-6" />
              )}
            </div>

            <p className="font-sans text-base font-semibold text-white">
              {loading
                ? 'Inspecting template image...'
                : isDragging
                  ? 'Release to load certificate template'
                  : 'Drop your certificate template here'}
            </p>
            <p className="mt-1.5 max-w-sm font-sans text-sm text-slate-400">
              {loading
                ? 'Reading dimensions and preparing local preview.'
                : 'Drag and drop a high-resolution PNG or JPG image, or click to select from your device.'}
            </p>

            {!loading && (
              <div className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2 font-sans text-sm font-semibold text-[#080b10] transition-colors group-hover:bg-[#ffad33]">
                <FileImage className="h-4 w-4" />
                <span>Choose Image</span>
              </div>
            )}

            <p className="mt-4 font-mono text-[11px] uppercase tracking-wider text-slate-500">
              Accepted formats: PNG · JPG
            </p>
          </div>

          <aside className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[#ff9900]">
              Template Requirements
            </h3>
            <ul className="mt-4 space-y-4">
              {REQUIREMENTS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#080b10] text-slate-300">
                      <Icon className="h-4 w-4 text-[#ff9900]" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-sans text-sm font-semibold text-white">
                        {item.title}
                      </p>
                      <p className="mt-0.5 font-sans text-xs leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={[
              'relative flex min-h-[280px] sm:min-h-[380px] items-center justify-center rounded-xl border bg-[#080b10] bg-blueprint-grid p-4 sm:p-6 transition-colors',
              isDragging
                ? 'border-[#ff9900] bg-[#ff9900]/[0.04]'
                : 'border-white/[0.08]',
            ].join(' ')}
          >
            <div
              className="relative w-full max-w-[780px] overflow-hidden rounded-lg border border-white/[0.12] bg-[#0f141c] shadow-2xl"
              style={{ aspectRatio: `${template.width} / ${template.height}` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={template.objectUrl}
                alt={`Certificate template preview: ${template.fileName}`}
                className="h-full w-full object-contain"
              />
            </div>

            {isDragging && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-[#080b10]/80 backdrop-blur-[2px]">
                <span className="rounded-lg border border-[#ff9900]/60 bg-[#ff9900]/15 px-4 py-2 font-mono text-xs font-semibold text-[#ff9900]">
                  Drop to replace template
                </span>
              </div>
            )}
          </div>

          <aside className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="inline-flex items-center rounded border border-[#ff9900]/30 bg-[#ff9900]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ff9900]">
                  {fileTypeLabel}
                </span>
                <p
                  className="mt-2 truncate font-sans text-sm font-semibold text-white"
                  title={template.fileName}
                >
                  {template.fileName}
                </p>
              </div>
              <FileImage className="h-5 w-5 shrink-0 text-slate-400" />
            </div>

            <dl className="grid grid-cols-2 gap-3 border-y border-white/[0.08] py-4">
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Dimensions
                </dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-100">
                  {template.width} × {template.height} px
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Orientation
                </dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-100">
                  {orientation}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  File size
                </dt>
                <dd className="mt-1 font-mono text-xs font-medium text-slate-100">
                  {formatBytes(template.size)}
                </dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Storage
                </dt>
                <dd className="mt-1 font-mono text-xs font-medium text-emerald-400">
                  Local only
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onContinue}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2.5 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>Continue to Attendees</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={openPicker}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-transparent px-4 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff9900]" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>Replace template</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}

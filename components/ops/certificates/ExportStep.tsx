'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileArchive,
  FileImage,
  FileText,
  Loader2,
  Lock,
  RefreshCw,
  Square,
} from 'lucide-react';
import { clamp, formatBytes } from '@/lib/certificates/format';
import {
  downloadBlob,
  estimatedBatchSize,
  generateBatch,
} from '@/lib/certificates/generate';
import type {
  ExportFormat,
  GeneratedBatch,
  GenerationProgress,
  RosterData,
  TemplateAsset,
  TextLayer,
} from '@/lib/certificates/types';
import { CertificateCanvas } from './CertificateCanvas';

export interface ExportStepProps {
  template: TemplateAsset;
  roster: RosterData;
  layers: TextLayer[];
  sampleIndex: number;
  onBack: () => void;
  onReset: () => void;
}

type ExportStatus = 'idle' | 'running' | 'complete' | 'error';

interface FormatOption {
  value: ExportFormat;
  title: string;
  description: string;
  icon: typeof FileArchive;
  recommended?: true;
}

const FORMAT_OPTIONS: readonly FormatOption[] = [
  {
    value: 'pdf-zip',
    title: 'Individual PDFs (ZIP)',
    description: 'One print-ready PDF per attendee, named automatically inside a single ZIP archive.',
    icon: FileArchive,
    recommended: true,
  },
  {
    value: 'png-zip',
    title: 'PNG Images (ZIP)',
    description: 'Lossless PNG exports bundled in a ZIP — ideal for social sharing or digital badges.',
    icon: FileImage,
  },
  {
    value: 'combined-pdf',
    title: 'Combined PDF',
    description: 'A single multi-page PDF document with one page per attendee for quick printing.',
    icon: FileText,
  },
] as const;

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === 'AbortError') ||
    (typeof err === 'object' &&
      err !== null &&
      'name' in err &&
      err.name === 'AbortError')
  );
}

export function ExportStep({
  template,
  roster,
  layers,
  sampleIndex,
  onBack,
  onReset,
}: ExportStepProps) {
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const [format, setFormat] = useState<ExportFormat>('pdf-zip');
  const [status, setStatus] = useState<ExportStatus>('idle');
  const [progress, setProgress] = useState<GenerationProgress>({
    completed: 0,
    total: roster.names.length,
    attendee: '',
  });
  const [result, setResult] = useState<GeneratedBatch | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const totalCount = roster.names.length;
  const safeSampleIndex = totalCount > 0 ? clamp(sampleIndex, 0, totalCount - 1) : 0;
  const sampleName = roster.names[safeSampleIndex] ?? '';

  const estimateBytes = useMemo(
    () => estimatedBatchSize(template.size, totalCount, format),
    [format, template.size, totalCount],
  );

  const percent =
    progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  const handleGenerate = async () => {
    if (status === 'running' || totalCount === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;

    setStatus('running');
    setError('');
    setResult(null);
    setProgress({
      completed: 0,
      total: totalCount,
      attendee: roster.names[0] ?? '',
    });

    try {
      const batch = await generateBatch({
        template,
        names: roster.names,
        layers,
        format,
        batchName: roster.eventTitle || roster.sourceLabel,
        signal: controller.signal,
        onProgress: (nextProgress) => {
          if (controller.signal.aborted || !mountedRef.current) return;
          setProgress(nextProgress);
        },
      });

      if (abortRef.current === controller) {
        abortRef.current = null;
      }

      if (controller.signal.aborted || !mountedRef.current) {
        return;
      }

      setResult(batch);
      setStatus('complete');
    } catch (err) {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }

      if (controller.signal.aborted || isAbortError(err)) {
        if (mountedRef.current) {
          setStatus('idle');
        }
        return;
      }

      if (!mountedRef.current) {
        return;
      }

      const message =
        err instanceof Error
          ? err.message
          : 'Failed to generate certificate batch. Please try again.';
      setError(message);
      setStatus('error');
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleDownload = () => {
    if (!result) return;
    downloadBlob(result.blob, result.fileName);
  };

  const handleGenerateAnother = () => {
    setResult(null);
    setError('');
    setStatus('idle');
  };

  return (
    <section aria-labelledby="export-step-heading" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="export-step-heading"
            className="font-sans text-xl font-bold tracking-tight text-white"
          >
            Review &amp; Export
          </h2>
          <p className="mt-1 font-sans text-sm text-slate-400">
            Verify the final sample preview and package all {totalCount}{' '}
            {totalCount === 1 ? 'certificate' : 'certificates'} locally in your browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          disabled={status === 'running'}
          className="inline-flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0f141c] px-3.5 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Design</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
        {/* Left: Read-only proof preview */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0f141c] px-4 py-2.5">
            <div className="min-w-0">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Sample Proof
              </span>
              <p className="truncate font-sans text-sm font-semibold text-white">
                {sampleName || 'No sample selected'}
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {totalCount > 0 ? `${safeSampleIndex + 1} / ${totalCount}` : '0 / 0'}
            </span>
          </div>

          <CertificateCanvas
            template={template}
            name={sampleName}
            layers={layers}
            editable={false}
          />

          <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#0f141c] px-4 py-2.5 text-slate-400">
            <Lock className="h-4 w-4 shrink-0 text-emerald-400" />
            <p className="font-sans text-xs">
              Generated locally in your browser — templates never leave your device.
            </p>
          </div>
        </div>

        {/* Right: Export controls */}
        <aside className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5">
          {(status === 'idle' || status === 'error') && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#ff9900]">
                  Output Format
                </h3>

                <div role="radiogroup" aria-label="Export format" className="space-y-2.5">
                  {FORMAT_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const checked = format === option.value;
                    return (
                      <label
                        key={option.value}
                        className={[
                          'relative flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors',
                          checked
                            ? 'border-[#ff9900] bg-[#ff9900]/[0.08]'
                            : 'border-white/[0.08] bg-[#080b10] hover:border-white/[0.18] hover:bg-[#151c27]',
                        ].join(' ')}
                      >
                        <input
                          type="radio"
                          name="export-format"
                          value={option.value}
                          checked={checked}
                          onChange={() => setFormat(option.value)}
                          className="sr-only"
                        />
                        <span
                          className={[
                            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                            checked
                              ? 'border-[#ff9900]/50 bg-[#ff9900]/15 text-[#ff9900]'
                              : 'border-white/[0.08] bg-[#0f141c] text-slate-400',
                          ].join(' ')}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-sans text-sm font-semibold text-white">
                              {option.title}
                            </span>
                            {option.recommended && (
                              <span className="inline-flex items-center rounded border border-[#ff9900]/40 bg-[#ff9900]/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-[#ff9900]">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-sans text-xs leading-relaxed text-slate-400">
                            {option.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <dl className="space-y-2.5 border-y border-white/[0.08] py-4">
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                    Template resolution
                  </dt>
                  <dd className="font-mono text-xs font-medium text-slate-100">
                    {template.width} × {template.height} px
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                    Total certificates
                  </dt>
                  <dd className="font-mono text-xs font-medium text-slate-100">
                    {totalCount}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                    Estimated package size
                  </dt>
                  <dd className="font-mono text-xs font-medium text-slate-100">
                    ~{formatBytes(estimateBytes)}
                  </dd>
                </div>
              </dl>

              {status === 'error' && error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-3 text-xs text-red-200"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <p className="font-sans leading-relaxed">{error}</p>
                </div>
              )}

              <button
                type="button"
                disabled={totalCount === 0}
                onClick={handleGenerate}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2.5 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileArchive className="h-4 w-4" />
                <span>Generate &amp; Package Batch</span>
              </button>
            </div>
          )}

          {status === 'running' && (
            <div className="space-y-5">
              <div>
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#ff9900]">
                  Generating Batch
                </h3>
                <p className="mt-1 font-sans text-xs text-slate-400">
                  Keep this tab open while certificates are rendered and packaged.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#080b10] p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-2 font-mono">
                  <span className="text-lg font-bold text-white">
                    {progress.completed} / {progress.total}
                  </span>
                  <span className="text-sm font-semibold text-[#ff9900]">
                    {percent}%
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Certificate generation progress"
                  className="h-2 w-full overflow-hidden rounded-full bg-[#151c27]"
                >
                  <div
                    className="h-full rounded-full bg-[#ff9900] transition-all duration-150 ease-out"
                    style={{ width: `${percent}%` }}
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#ff9900]" />
                  <p className="truncate font-sans text-xs text-slate-300">
                    {progress.attendee || 'Preparing canvas renderer...'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleStop}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 font-mono text-xs font-semibold text-red-200 transition-colors hover:border-red-500/60 hover:bg-red-500/20"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop Generation</span>
              </button>
            </div>
          )}

          {status === 'complete' && result && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
                <div className="min-w-0">
                  <h3 className="font-sans text-sm font-semibold text-white">
                    Batch Ready to Download
                  </h3>
                  <p className="mt-0.5 font-sans text-xs text-emerald-200/80">
                    Rendered {result.count}{' '}
                    {result.count === 1 ? 'certificate' : 'certificates'} at full resolution.
                  </p>
                </div>
              </div>

              <dl className="space-y-3 rounded-xl border border-white/[0.08] bg-[#080b10] p-4">
                <div>
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Archive Name
                  </dt>
                  <dd className="mt-1 break-all font-mono text-xs font-medium text-white">
                    {result.fileName}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3">
                  <dt className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Package Size
                  </dt>
                  <dd className="font-mono text-xs font-semibold text-emerald-400">
                    {formatBytes(result.blob.size)}
                  </dd>
                </div>
              </dl>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2.5 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Package</span>
                </button>

                <button
                  type="button"
                  onClick={handleGenerateAnother}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-transparent px-4 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Generate another format</span>
                </button>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={onReset}
                    className="font-mono text-xs text-slate-400 underline underline-offset-4 transition-colors hover:text-[#ff9900]"
                  >
                    Start a new batch
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

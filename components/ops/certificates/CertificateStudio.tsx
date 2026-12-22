'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Info,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  fetchEventAttendanceRosterAction,
  getCertificateEventsAction,
} from '@/app/actions/certificates';
import { defaultTextLayers } from '@/lib/certificates/canvas';
import {
  buildPostgresRoster,
  parseRosterFile,
  selectNameColumn,
  selectWorkbookSheet,
} from '@/lib/certificates/roster';
import { loadTemplate, releaseTemplate } from '@/lib/certificates/template';
import type {
  EventOption,
  RosterData,
  TemplateAsset,
  TextLayer,
  WorkflowStep,
} from '@/lib/certificates/types';
import { DesignStep } from './DesignStep';
import { ExportStep } from './ExportStep';
import { RosterStep } from './RosterStep';
import { StepRail } from './StepRail';
import { TemplateStep } from './TemplateStep';

type NoticeTone = 'success' | 'info' | 'warning' | 'error';

interface StudioNotice {
  id: number;
  tone: NoticeTone;
  message: string;
}

const DEFAULT_CANVAS_WIDTH = 1920;
const NOTICE_TIMEOUT_MS = 5000;

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

const NOTICE_STYLES: Record<NoticeTone, string> = {
  success: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
  info: 'border-[#00f0ff]/30 bg-[#00f0ff]/10 text-cyan-100',
  warning: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
  error: 'border-red-500/35 bg-red-500/10 text-red-200',
};

function NoticeIcon({ tone }: { tone: NoticeTone }) {
  if (tone === 'success') {
    return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />;
  }
  if (tone === 'warning') {
    return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />;
  }
  if (tone === 'error') {
    return <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />;
  }
  return <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#00f0ff]" />;
}

export function CertificateStudio() {
  const searchParams = useSearchParams();
  const preselectedEventId = searchParams.get('eventId')?.trim() ?? '';

  const [step, setStep] = useState<WorkflowStep>('template');
  const [template, setTemplate] = useState<TemplateAsset | null>(null);
  const [roster, setRoster] = useState<RosterData | null>(null);
  const [layers, setLayers] = useState<TextLayer[]>(() =>
    defaultTextLayers(DEFAULT_CANVAS_WIDTH),
  );
  const [sampleIndex, setSampleIndex] = useState(0);

  const [events, setEvents] = useState<EventOption[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsLoadError, setEventsLoadError] = useState('');
  const [fetchingAttendance, setFetchingAttendance] = useState(false);

  const [templateLoading, setTemplateLoading] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [rosterError, setRosterError] = useState('');

  const [notice, setNotice] = useState<StudioNotice | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const mountedRef = useRef(true);
  const templateRef = useRef<TemplateAsset | null>(null);
  const autoFetchedEventRef = useRef(false);
  const attendanceRequestSeqRef = useRef(0);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeCounterRef = useRef(0);

  useEffect(() => {
    templateRef.current = template;
  }, [template]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (noticeTimerRef.current) {
        clearTimeout(noticeTimerRef.current);
      }
      releaseTemplate(templateRef.current);
      templateRef.current = null;
    };
  }, []);

  const pushNotice = useCallback((tone: NoticeTone, message: string) => {
    if (!mountedRef.current) return;
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    noticeCounterRef.current += 1;
    setNotice({ id: noticeCounterRef.current, tone, message });
    noticeTimerRef.current = setTimeout(() => {
      if (mountedRef.current) {
        setNotice(null);
      }
      noticeTimerRef.current = null;
    }, NOTICE_TIMEOUT_MS);
  }, []);

  const dismissNotice = useCallback(() => {
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setNotice(null);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadEvents() {
      setEventsLoading(true);
      setEventsLoadError('');

      try {
        const result = await getCertificateEventsAction();
        if (cancelled) return;

        if (result.error) {
          setEvents([]);
          setEventsLoadError(result.error);
          setRosterError(result.error);
          return;
        }

        setEvents(result.events);
        const matchedEvent = preselectedEventId
          ? result.events.find((ev) => ev.id === preselectedEventId)
          : undefined;

        if (matchedEvent) {
          setSelectedEventId(matchedEvent.id);
        } else if (result.events.length > 0) {
          setSelectedEventId(result.events[0].id);
        } else {
          setSelectedEventId('');
        }
      } catch (error: unknown) {
        if (cancelled) return;
        const message = extractErrorMessage(error, 'Failed to load events.');
        setEvents([]);
        setEventsLoadError(message);
        setRosterError(message);
      } finally {
        if (!cancelled) {
          setEventsLoading(false);
        }
      }
    }

    void loadEvents();

    return () => {
      cancelled = true;
    };
  }, [preselectedEventId]);

  const fetchAttendanceForEvent = useCallback(
    async (eventId: string) => {
      const targetId = eventId.trim();
      if (!targetId) return;

      const requestSeq = attendanceRequestSeqRef.current + 1;
      attendanceRequestSeqRef.current = requestSeq;

      setFetchingAttendance(true);
      setRosterError('');

      try {
        const result = await fetchEventAttendanceRosterAction(targetId);
        if (!mountedRef.current || requestSeq !== attendanceRequestSeqRef.current) return;

        if (result.error || !result.event) {
          const message =
            result.error ?? 'Failed to fetch event attendance from Postgres.';
          setRosterError(message);
          pushNotice('error', message);
          return;
        }

        const nextRoster = buildPostgresRoster(result.event, result.rows);
        setRoster(nextRoster);
        setSampleIndex(0);

        const count = nextRoster.names.length;
        if (count === 0) {
          pushNotice(
            'warning',
            `No checked-in attendees found for ${result.event.title}.`,
          );
        } else {
          pushNotice(
            'success',
            `Loaded ${count} attendee${count === 1 ? '' : 's'} from ${result.event.title}.`,
          );
        }
      } catch (error: unknown) {
        if (!mountedRef.current || requestSeq !== attendanceRequestSeqRef.current) return;
        const message = extractErrorMessage(
          error,
          'Could not process event attendance rows.',
        );
        setRosterError(message);
        pushNotice('error', message);
      } finally {
        if (mountedRef.current && requestSeq === attendanceRequestSeqRef.current) {
          setFetchingAttendance(false);
        }
      }
    },
    [pushNotice],
  );

  useEffect(() => {
    if (eventsLoading || autoFetchedEventRef.current || !preselectedEventId) {
      return;
    }

    autoFetchedEventRef.current = true;
    if (eventsLoadError) {
      return;
    }

    const exists = events.some((ev) => ev.id === preselectedEventId);
    if (!exists) {
      pushNotice(
        'warning',
        'Requested event was not found. Please select an event manually.',
      );
      return;
    }

    setSelectedEventId(preselectedEventId);
    void fetchAttendanceForEvent(preselectedEventId);
  }, [
    events,
    eventsLoadError,
    eventsLoading,
    fetchAttendanceForEvent,
    preselectedEventId,
    pushNotice,
  ]);

  useEffect(() => {
    if (!resetOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setResetOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [resetOpen]);

  const handleTemplateFile = useCallback(
    async (file: File) => {
      setTemplateLoading(true);
      setTemplateError('');

      try {
        const nextTemplate = await loadTemplate(file);
        if (!mountedRef.current) {
          releaseTemplate(nextTemplate);
          return;
        }

        const previous = templateRef.current;
        templateRef.current = nextTemplate;
        setTemplate(nextTemplate);
        setLayers(defaultTextLayers(nextTemplate.width));
        releaseTemplate(previous);

        pushNotice(
          'success',
          `Template loaded: ${nextTemplate.fileName} (${nextTemplate.width} × ${nextTemplate.height} px).`,
        );
      } catch (error: unknown) {
        if (!mountedRef.current) return;
        const message = extractErrorMessage(
          error,
          'Could not load the selected certificate template.',
        );
        setTemplateError(message);
        pushNotice('error', message);
      } finally {
        if (mountedRef.current) {
          setTemplateLoading(false);
        }
      }
    },
    [pushNotice],
  );

  const handleFetchAttendance = useCallback(() => {
    void fetchAttendanceForEvent(selectedEventId);
  }, [fetchAttendanceForEvent, selectedEventId]);

  const handleRosterFile = useCallback(
    async (file: File) => {
      setFileLoading(true);
      setRosterError('');

      try {
        const nextRoster = await parseRosterFile(file);
        if (!mountedRef.current) return;

        setRoster(nextRoster);
        setSampleIndex(0);

        const count = nextRoster.names.length;
        if (count === 0) {
          pushNotice(
            'warning',
            `Loaded ${nextRoster.fileName ?? file.name}, but no names were found in the selected column.`,
          );
        } else {
          pushNotice(
            'success',
            `Loaded ${count} attendee${count === 1 ? '' : 's'} from ${nextRoster.fileName ?? file.name}.`,
          );
        }
      } catch (error: unknown) {
        if (!mountedRef.current) return;
        const message = extractErrorMessage(
          error,
          'Could not parse the uploaded roster file.',
        );
        setRosterError(message);
        pushNotice('error', message);
      } finally {
        if (mountedRef.current) {
          setFileLoading(false);
        }
      }
    },
    [pushNotice],
  );

  const handleSheetChange = useCallback(
    (sheetIndex: number) => {
      if (!roster) return;
      setRosterError('');
      try {
        const updated = selectWorkbookSheet(roster, sheetIndex);
        setRoster(updated);
        setSampleIndex(0);
      } catch (error: unknown) {
        setRosterError(
          extractErrorMessage(error, 'Failed to switch workbook sheet.'),
        );
      }
    },
    [roster],
  );

  const handleColumnChange = useCallback(
    (columnIndex: number) => {
      if (!roster) return;
      setRosterError('');
      try {
        const updated = selectNameColumn(roster, columnIndex);
        setRoster(updated);
        setSampleIndex(0);
      } catch (error: unknown) {
        setRosterError(
          extractErrorMessage(error, 'Failed to switch name column.'),
        );
      }
    },
    [roster],
  );

  const handleClearRoster = useCallback(() => {
    attendanceRequestSeqRef.current += 1;
    setFetchingAttendance(false);
    setRoster(null);
    setRosterError('');
    setSampleIndex(0);
    setStep((current) =>
      current === 'design' || current === 'export'
        ? templateRef.current
          ? 'roster'
          : 'template'
        : current,
    );
  }, []);

  const templateReady = template !== null;
  const rosterReady = Boolean(roster && roster.names.length > 0);
  const canReset = Boolean(template || roster || step !== 'template');

  const selectStep = useCallback(
    (next: WorkflowStep) => {
      if (next === 'template') {
        setStep('template');
        return;
      }
      if (next === 'roster') {
        if (templateReady) setStep('roster');
        return;
      }
      if (templateReady && rosterReady) {
        setStep(next);
      }
    },
    [rosterReady, templateReady],
  );

  const handleConfirmReset = useCallback(() => {
    attendanceRequestSeqRef.current += 1;
    setFetchingAttendance(false);
    releaseTemplate(templateRef.current);
    templateRef.current = null;
    setTemplate(null);
    setRoster(null);
    setLayers(defaultTextLayers(DEFAULT_CANVAS_WIDTH));
    setSampleIndex(0);
    setTemplateError('');
    setRosterError('');
    setStep('template');
    setResetOpen(false);
    pushNotice('info', 'Batch reset. Ready for a new certificate run.');
  }, [pushNotice]);

  return (
    <div className="space-y-6">
      {/* Studio Header Strip */}
      <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-[#ff9900]">
            <BadgeCheck className="h-4 w-4" />
            <span>OPS CERTIFICATE ENGINE</span>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Certificate Studio
          </h1>
          <p className="mt-1 font-mono text-xs text-slate-400 sm:text-sm">
            Pull verified Postgres attendance or upload CSV/XLSX rosters, style text layers, and export print-ready PDF ZIPs locally in your browser.
          </p>
        </div>

        <button
          type="button"
          disabled={!canReset}
          onClick={() => setResetOpen(true)}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-white/[0.04] px-4 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Batch</span>
        </button>
      </header>

      {/* Auto-dismissing Notice Banner */}
      {notice && (
        <div
          key={notice.id}
          role="status"
          aria-live="polite"
          className={[
            'flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-mono transition-all',
            NOTICE_STYLES[notice.tone],
          ].join(' ')}
        >
          <div className="flex items-start gap-2.5">
            <NoticeIcon tone={notice.tone} />
            <p className="leading-relaxed">{notice.message}</p>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={dismissNotice}
            className="shrink-0 rounded p-0.5 text-slate-400 transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 4-Step Workflow Rail */}
      <StepRail
        current={step}
        templateReady={templateReady}
        rosterReady={rosterReady}
        onSelect={selectStep}
      />

      {/* Active Workflow Panel */}
      <div className="pt-1">
        {step === 'template' && (
          <TemplateStep
            template={template}
            loading={templateLoading}
            error={templateError}
            onFile={(file) => {
              void handleTemplateFile(file);
            }}
            onContinue={() => selectStep('roster')}
          />
        )}

        {step === 'roster' && template && (
          <RosterStep
            roster={roster}
            events={events}
            selectedEventId={selectedEventId}
            eventsLoading={eventsLoading}
            fetchingAttendance={fetchingAttendance}
            fileLoading={fileLoading}
            error={rosterError}
            onSelectEvent={setSelectedEventId}
            onFetchAttendance={handleFetchAttendance}
            onFile={(file) => {
              void handleRosterFile(file);
            }}
            onSheetChange={handleSheetChange}
            onColumnChange={handleColumnChange}
            onClearRoster={handleClearRoster}
            onBack={() => selectStep('template')}
            onContinue={() => selectStep('design')}
          />
        )}

        {step === 'design' && template && roster && roster.names.length > 0 && (
          <DesignStep
            template={template}
            roster={roster}
            layers={layers}
            sampleIndex={sampleIndex}
            onLayersChange={setLayers}
            onSampleChange={setSampleIndex}
            onBack={() => selectStep('roster')}
            onContinue={() => selectStep('export')}
          />
        )}

        {step === 'export' && template && roster && roster.names.length > 0 && (
          <ExportStep
            template={template}
            roster={roster}
            layers={layers}
            sampleIndex={sampleIndex}
            onBack={() => selectStep('design')}
            onReset={() => setResetOpen(true)}
          />
        )}
      </div>

      {/* In-Page Reset Confirmation Modal */}
      {resetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-batch-title"
          aria-describedby="reset-batch-description"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setResetOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-5 rounded-2xl border border-white/[0.12] bg-[#0f141c] p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-500/35 bg-red-500/10 text-red-400">
                  <RotateCcw className="h-4 w-4" />
                </span>
                <h2
                  id="reset-batch-title"
                  className="font-sans text-lg font-bold text-white"
                >
                  Reset Certificate Batch?
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close reset dialog"
                onClick={() => setResetOpen(false)}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p
              id="reset-batch-description"
              className="font-sans text-sm leading-relaxed text-slate-300"
            >
              This clears the loaded template image, attendee roster, and any custom text layer positioning from this browser session. Event attendance records in Postgres are not affected.
            </p>

            <div className="flex items-center justify-end gap-2.5 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="rounded-lg border border-white/[0.12] bg-transparent px-4 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:bg-white/[0.06] hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="rounded-lg border border-red-500/45 bg-red-500/20 px-4 py-2 font-mono text-xs font-semibold text-red-200 transition-colors hover:bg-red-500/30 hover:text-white"
              >
                Reset Batch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

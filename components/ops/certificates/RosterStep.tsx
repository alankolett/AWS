'use client';

import { useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Database,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatBytes } from '@/lib/certificates/format';
import type { EventOption, RosterData } from '@/lib/certificates/types';

export interface RosterStepProps {
  roster: RosterData | null;
  events: EventOption[];
  selectedEventId: string;
  eventsLoading: boolean;
  fetchingAttendance: boolean;
  fileLoading: boolean;
  error: string;
  onSelectEvent: (eventId: string) => void;
  onFetchAttendance: () => void;
  onFile: (file: File) => void;
  onSheetChange: (sheetIndex: number) => void;
  onColumnChange: (columnIndex: number) => void;
  onClearRoster: () => void;
  onBack: () => void;
  onContinue: () => void;
}

type InputMode = 'postgres' | 'file';

const PREVIEW_ROW_LIMIT = 50;

export function RosterStep({
  roster,
  events,
  selectedEventId,
  eventsLoading,
  fetchingAttendance,
  fileLoading,
  error,
  onSelectEvent,
  onFetchAttendance,
  onFile,
  onSheetChange,
  onColumnChange,
  onClearRoster,
  onBack,
  onContinue,
}: RosterStepProps) {
  const [mode, setMode] = useState<InputMode>('postgres');
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canContinue = Boolean(roster && roster.names.length > 0);
  const isFileRoster = Boolean(roster && roster.source !== 'postgres');
  const activeSheet =
    roster?.sheets && roster.sheets.length > 0
      ? roster.sheets[roster.activeSheetIndex] ?? roster.sheets[0]
      : null;

  const openFilePicker = () => {
    if (fileLoading) return;
    fileInputRef.current?.click();
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  };

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    if (!fileLoading) setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!fileLoading && !isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (fileLoading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  };

  const handleDropzoneKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openFilePicker();
    }
  };

  const previewCount = roster ? Math.min(roster.names.length, PREVIEW_ROW_LIMIT) : 0;
  const remainingRows = roster ? Math.max(0, roster.names.length - PREVIEW_ROW_LIMIT) : 0;

  return (
    <section aria-labelledby="roster-step-heading" className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        onChange={handleFileInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-label="Upload CSV or XLSX attendee roster"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="roster-step-heading"
            className="font-sans text-xl font-bold tracking-tight text-white"
          >
            Attendee Roster
          </h2>
          <p className="mt-1 font-sans text-sm text-slate-400">
            Pull verified check-ins from Postgres event attendance or upload a CSV / XLSX sheet.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#0f141c] px-3.5 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-white/[0.2] hover:bg-[#151c27] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={onContinue}
            disabled={!canContinue}
            className="inline-flex items-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>Design Certificates</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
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

      {!roster ? (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Attendee data source"
            className="inline-flex flex-wrap rounded-xl border border-white/[0.08] bg-[#0f141c] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'postgres'}
              onClick={() => setMode('postgres')}
              className={[
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs font-semibold transition-all',
                mode === 'postgres'
                  ? 'border border-[#00f0ff]/30 bg-[#00f0ff]/10 text-[#00f0ff]'
                  : 'border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
              ].join(' ')}
            >
              <Database className="h-3.5 w-3.5" />
              <span>Event Attendance (Postgres)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'file'}
              onClick={() => setMode('file')}
              className={[
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 font-mono text-xs font-semibold transition-all',
                mode === 'file'
                  ? 'border border-[#ff9900]/30 bg-[#ff9900]/10 text-[#ff9900]'
                  : 'border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-200',
              ].join(' ')}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Upload CSV / XLSX</span>
            </button>
          </div>

          {mode === 'postgres' ? (
            <div
              role="tabpanel"
              aria-label="Event Attendance from Postgres"
              className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start gap-3 rounded-lg border border-[#00f0ff]/25 bg-[#00f0ff]/[0.06] px-4 py-3">
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#00f0ff]" />
                <p className="font-sans text-xs leading-relaxed text-slate-200">
                  Fetches verified checked-in attendees directly from{' '}
                  <code className="rounded bg-[#080b10] px-1.5 py-0.5 font-mono text-[11px] text-[#00f0ff]">
                    event_attendance
                  </code>{' '}
                  in Postgres, including PRN, Builder ID, and branch/year metadata when available.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
                <div className="space-y-2">
                  <label
                    htmlFor="certificate-event-select"
                    className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    <span>Select Event</span>
                    {eventsLoading && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00f0ff]" />
                    )}
                  </label>
                  <select
                    id="certificate-event-select"
                    value={selectedEventId}
                    disabled={eventsLoading || events.length === 0 || fetchingAttendance}
                    onChange={(event) => onSelectEvent(event.target.value)}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#080b10] px-3.5 py-2.5 font-sans text-sm text-white transition-colors focus:border-[#ff9900]/70 focus:outline-none focus:ring-2 focus:ring-[#ff9900]/25 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {eventsLoading ? (
                      <option value="">Loading events from Postgres...</option>
                    ) : events.length === 0 ? (
                      <option value="">No events available</option>
                    ) : (
                      <>
                        <option value="">Choose an event...</option>
                        {events.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {`${ev.title} — ${ev.event_date} (${ev.attendanceCount} scanned)`}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={onFetchAttendance}
                  disabled={!selectedEventId || eventsLoading || fetchingAttendance}
                  className="inline-flex h-[42px] items-center justify-center gap-2 rounded-lg bg-[#ff9900] px-5 font-sans text-sm font-semibold text-[#080b10] transition-colors hover:bg-[#ffad33] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {fetchingAttendance ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Database className="h-4 w-4" />
                  )}
                  <span>Fetch Attendance</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              role="tabpanel"
              aria-label="Upload CSV or XLSX roster"
              className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5 sm:p-6"
            >
              <div
                role="button"
                tabIndex={fileLoading ? -1 : 0}
                aria-disabled={fileLoading}
                aria-label="Drop a CSV or XLSX roster file, or press Enter to browse"
                onClick={openFilePicker}
                onKeyDown={handleDropzoneKeyDown}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={[
                  'group flex min-h-[240px] flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-all',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff9900]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0f141c]',
                  fileLoading
                    ? 'cursor-wait border-[#ff9900]/40 bg-[#080b10]'
                    : isDragging
                      ? 'cursor-copy border-[#ff9900] bg-[#ff9900]/[0.08]'
                      : 'cursor-pointer border-white/[0.16] bg-[#080b10] hover:border-[#ff9900]/70 hover:bg-[#151c27]',
                ].join(' ')}
              >
                <div
                  className={[
                    'mb-4 flex h-12 w-12 items-center justify-center rounded-xl border transition-colors',
                    isDragging || fileLoading
                      ? 'border-[#ff9900]/50 bg-[#ff9900]/15 text-[#ff9900]'
                      : 'border-white/[0.1] bg-[#0f141c] text-slate-300 group-hover:border-[#ff9900]/40 group-hover:text-[#ff9900]',
                  ].join(' ')}
                >
                  {fileLoading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Upload className="h-5 w-5" />
                  )}
                </div>

                <p className="font-sans text-base font-semibold text-white">
                  {fileLoading
                    ? 'Parsing spreadsheet roster...'
                    : isDragging
                      ? 'Release to load roster file'
                      : 'Drop a CSV or XLSX roster here'}
                </p>
                <p className="mt-1.5 max-w-md font-sans text-xs leading-relaxed text-slate-400">
                  Supports multi-sheet <span className="font-mono text-slate-200">.xlsx</span> workbooks and{' '}
                  <span className="font-mono text-slate-200">.csv</span> rosters (including attendance CSV exports) up to{' '}
                  <span className="font-mono text-slate-200">15 MB</span> /{' '}
                  <span className="font-mono text-slate-200">1,000 attendees</span>.
                </p>

                {!fileLoading && (
                  <span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#ff9900] px-4 py-2 font-sans text-sm font-semibold text-[#080b10] transition-colors group-hover:bg-[#ffad33]">
                    <FileSpreadsheet className="h-4 w-4" />
                    <span>Browse File</span>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#0f141c] p-5 space-y-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {roster.source === 'postgres' ? (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#00f0ff]/30 bg-[#00f0ff]/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#00f0ff]">
                      <Database className="h-3 w-3" />
                      <span>POSTGRES · EVENT ATTENDANCE</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded border border-[#ff9900]/30 bg-[#ff9900]/10 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ff9900]">
                      <FileSpreadsheet className="h-3 w-3" />
                      <span>{roster.source === 'xlsx' ? 'XLSX' : 'CSV'}</span>
                    </span>
                  )}

                  <span className="font-mono text-xs text-slate-300">
                    {roster.names.length} attendee{roster.names.length === 1 ? '' : 's'}
                  </span>

                  {typeof roster.fileSize === 'number' && (
                    <span className="font-mono text-xs text-slate-500">
                      · {formatBytes(roster.fileSize)}
                    </span>
                  )}
                </div>

                <h3 className="truncate font-sans text-base font-semibold text-white">
                  {roster.eventTitle ?? roster.fileName ?? roster.sourceLabel}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {isFileRoster && (
                  <button
                    type="button"
                    onClick={openFilePicker}
                    disabled={fileLoading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#080b10] px-3 py-2 font-mono text-xs font-medium text-slate-200 transition-colors hover:border-white/[0.22] hover:bg-[#151c27] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {fileLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff9900]" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>Replace file</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClearRoster}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-transparent px-3 py-2 font-mono text-xs font-medium text-slate-300 transition-colors hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear / Change source</span>
                </button>
              </div>
            </div>

            {roster.sheets && roster.sheets.length > 0 && activeSheet && (
              <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-2">
                {roster.sheets.length > 1 && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="roster-sheet-select"
                      className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Workbook sheet
                    </label>
                    <select
                      id="roster-sheet-select"
                      value={roster.activeSheetIndex}
                      onChange={(event) => onSheetChange(Number(event.target.value))}
                      className="w-full rounded-lg border border-white/[0.12] bg-[#080b10] px-3 py-2 font-sans text-sm text-white focus:border-[#ff9900]/70 focus:outline-none focus:ring-2 focus:ring-[#ff9900]/25"
                    >
                      {roster.sheets.map((sheet, index) => (
                        <option key={`${sheet.name}-${index}`} value={index}>
                          {sheet.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="roster-column-select"
                    className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    Name column
                  </label>
                  <select
                    id="roster-column-select"
                    value={roster.activeColumnIndex ?? ''}
                    onChange={(event) => {
                      const raw = event.target.value;
                      if (raw !== '') onColumnChange(Number(raw));
                    }}
                    className="w-full rounded-lg border border-white/[0.12] bg-[#080b10] px-3 py-2 font-sans text-sm text-white focus:border-[#ff9900]/70 focus:outline-none focus:ring-2 focus:ring-[#ff9900]/25"
                  >
                    <option value="">Choose name column...</option>
                    {activeSheet.headers.map((header) => (
                      <option key={header.index} value={header.index}>
                        {`${header.label} (${header.populatedRows} filled)`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {roster.names.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-amber-500/25 bg-[#0f141c] px-6 py-12 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
                <AlertCircle className="h-5 w-5" />
              </div>
              <p className="font-sans text-base font-semibold text-white">
                No attendees found in this source
              </p>
              <p className="mt-1.5 max-w-md font-sans text-sm text-slate-400">
                {roster.source === 'postgres'
                  ? 'This event has zero recorded check-ins in event_attendance. Pick another event or upload a CSV / XLSX file to continue.'
                  : 'The selected column contains no attendee names. Choose a different sheet or name column, or replace the file.'}
              </p>
              <p className="mt-3 font-mono text-[11px] text-amber-300/90">
                Design Certificates is disabled until at least 1 attendee is loaded.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0f141c]">
              <div className="max-h-[420px] overflow-auto bg-[#080b10]">
                <table className="w-full border-collapse text-left">
                  <thead className="sticky top-0 z-10 border-b border-white/[0.08] bg-[#0f141c]">
                    <tr className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      <th scope="col" className="w-16 px-4 py-3 font-semibold">
                        #
                      </th>
                      <th scope="col" className="px-4 py-3 font-semibold">
                        Certificate Name
                      </th>
                      {roster.source === 'postgres' && (
                        <>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            PRN
                          </th>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            Builder ID
                          </th>
                          <th scope="col" className="px-4 py-3 font-semibold">
                            Branch / Year
                          </th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {Array.from({ length: previewCount }, (_, index) => {
                      const participant = roster.participants[index];
                      const displayName = participant?.name ?? roster.names[index] ?? '';
                      const rowNumber = participant?.rowNumber ?? index + 1;
                      const branchYear =
                        [participant?.branch, participant?.year]
                          .filter(Boolean)
                          .join(' / ') || '—';

                      return (
                        <tr
                          key={`${rowNumber}-${displayName}-${index}`}
                          className="transition-colors hover:bg-[#151c27]"
                        >
                          <td className="px-4 py-2.5 font-mono text-xs text-slate-500">
                            {rowNumber}
                          </td>
                          <td className="px-4 py-2.5 font-sans text-sm font-medium text-slate-100">
                            {displayName}
                          </td>
                          {roster.source === 'postgres' && (
                            <>
                              <td className="px-4 py-2.5 font-mono text-xs text-slate-300">
                                {participant?.prn || '—'}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-xs text-[#00f0ff]/90">
                                {participant?.builderId || '—'}
                              </td>
                              <td className="px-4 py-2.5 font-mono text-xs text-slate-400">
                                {branchYear}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0f141c] px-4 py-2.5 font-mono text-[11px] text-slate-400">
                <span>
                  {remainingRows > 0
                    ? `Showing first ${PREVIEW_ROW_LIMIT} of ${roster.names.length} attendees (${remainingRows} more row${remainingRows === 1 ? '' : 's'} not shown)`
                    : `Showing all ${roster.names.length} attendee${roster.names.length === 1 ? '' : 's'}`}
                </span>

                {roster.skippedRows > 0 && (
                  <span className="rounded border border-white/[0.08] bg-[#080b10] px-2 py-0.5 text-slate-300">
                    {roster.skippedRows} blank row{roster.skippedRows === 1 ? '' : 's'} skipped
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

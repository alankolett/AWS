# Ops Console Certificate Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Integrate the certificate generation engine from `AWS_temp/CertificateGenerator` into `/ops/console/certificates` for both `admin` and `member` roles, restyled in the dark AWS SBG Ops Console theme, with email/SES stripped out, `.xlsx` + `.csv` upload preserved, Postgres event attendance fetching added, and browser-side PDF ZIP export.

**Architecture:** Port the pure client-side certificate engine (HTML5 Canvas text layering, `@fontsource` typography, `read-excel-file` `.xlsx` parsing, `jsPDF` + `JSZip` batch packaging) into modular Next.js libraries under `lib/certificates/` and React 18 components under `components/ops/certificates/`. Extend the roster ingestion stage with a Server Action (`app/actions/certificates.ts`) that verifies `admin` or `member` privileges and pulls checked-in attendees for any selected event from Postgres (`event_attendance` enriched with `attendee_users`), normalizing Postgres, `.csv`, and `.xlsx` inputs into a single roster contract before design proofing and client-side PDF ZIP generation.

**Tech Stack:** Next.js 14.2 (App Router, Server Actions), React 18.3, TypeScript 5.7, Tailwind CSS 3.4 (AWS SBG dark theme), Supabase Postgres (`@supabase/ssr`, `@supabase/supabase-js`), `jspdf`, `jszip`, `read-excel-file`, `@fontsource/*` (10 certificate typefaces), `lucide-react`, `vitest` (for unit verification).

**Reference Source:** `AWS_temp/CertificateGenerator/` (client engine only; `server/index.ts`, SES, and admin email UI are explicitly excluded).

---

## Global Constraints

- **Role Access:** Accessible to both `admin` and `member` roles in `app/ops/console/layout.tsx` (protected by `lib/infrastructure/supabase/middleware.ts` and `OpsConsoleLayout` auth check). Never expose `/ops/console/certificates` to unauthenticated users or `student` accounts.
- **No Email / SES Code:** Strip all Hono server code, `@aws-sdk/client-sesv2`, `EmailDeliveryPanel`, `AdminDialog`, `AdminLogin`, `useAdminSession`, email column requirement, and third-party footer/branding (`eCertify`, `Technical Monish`).
- **Dual Roster Input:** Support **both** (1) selecting a Postgres event and clicking **Fetch Attendance** to load `event_attendance` names, and (2) uploading `.xlsx` (multi-sheet + column mapping) or `.csv` files.
- **AWS Theme Fidelity:** Match `app/ops/console/layout.tsx` & `tailwind.config.ts` tokens (`#080b10` canvas, `#0f141c` cards, `#151c27` hover, `rgba(255,255,255,0.08)` borders, `#ff9900` AWS Smile primary accent, `#00f0ff` / `#a855f7` secondary accents, `Inter` + `JetBrains Mono`). Do not import `AWS_temp/CertificateGenerator/src/styles.css`.
- **Batch & Asset Limits:** PNG/JPG templates up to 20 MB, 25 megapixels, minimum `640 × 400 px`; up to 1,000 participants and up to 12 text layers per batch; `.xlsx` / `.csv` files up to 15 MB.
- **React 18 Compatibility:** Target app uses `react@^18.3.1` (not React 19 from `CertificateGenerator`). Keep `AWS_temp` excluded from `tsconfig.json` so `tsc --noEmit` and `next build` stay clean.

## Review Focus

1. **Selected event with 0 attendance rows:** Clicking **Fetch Attendance** on an upcoming or empty event must return an empty list cleanly with a clear inline message and keep **Place the names** disabled rather than throwing or locking the UI.
2. **Duplicate or special-character participant names:** Two attendees named `"Aarav Mehta"` or a name containing `/ \ : * ? " < > |` must produce distinct, valid ZIP entries (`Aarav Mehta.pdf`, `Aarav Mehta-2.pdf`) without overwriting or corrupting the archive.
3. **CSV quoting & UTF-8 BOM from `exportEventAttendanceCsvAction`:** A CSV exported by `app/actions/attendance.ts` (which quotes values like `"Symbiosis Skills, Pune"` and uses `FULL_NAME`) or Excel UTF-8 CSV with `\uFEFF` BOM must parse cleanly and auto-select the name column.
4. **Webfont readiness before Canvas/PDF export:** If a user picks a script/serif font (e.g., `Great Vibes`, `Cinzel`) and clicks **Generate certificates** immediately without editing, `ensureCertificateFonts` must finish loading the active `@fontsource` faces before drawing to `<canvas>` so PDFs never fall back to system `serif`.
5. **Cancellation & memory cleanup during large batches:** Clicking **Stop generation** mid-batch (or navigating away) must abort via `AbortController`, avoid emitting a partial ZIP, and revoke temporary `URL.createObjectURL` template URLs on unmount/reset.

---

## How Downloadable PDF ZIP Generation Works

Generating 100–1,000 print-quality PDFs on a Next.js server risks serverless timeouts and memory exhaustion. Instead, generation runs **100% client-side in the browser** with live per-certificate progress:

1. **Font Preload:** `ensureCertificateFonts(layers)` awaits `document.fonts.load(...)` for every visible layer's `@fontsource` typeface + weight.
2. **Template Decode:** `loadImage(template.url)` decodes the uploaded PNG/JPG once at its exact `naturalWidth × naturalHeight`.
3. **Per-Participant Canvas Composition:** For each attendee in the normalized roster:
   - Create an offscreen `<canvas>` sized to `image.naturalWidth × image.naturalHeight` (`alpha: false`).
   - Draw the template image at `(0, 0)`.
   - Iterate visible `TextLayer`s in order, replacing `{{name}}` with the attendee's name, auto-shrinking font size via `fittedFontSize()` if a long name exceeds `layer.maxWidth * width`, and calling `ctx.fillText(...)`.
4. **Single-Page PDF Encoding (`jsPDF`):**
   - Instantiate `new jsPDF({ orientation, unit: 'px', format: [canvas.width, canvas.height], compress: true, hotfixes: ['px_scaling'] })`.
   - Embed the composited canvas via `pdf.addImage(canvas.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, canvas.width, canvas.height, undefined, 'FAST')`.
   - Extract `pdf.output('arraybuffer')` and append to `JSZip` as `${safeFileName}.pdf` (disambiguating duplicates with `-2`, `-3`, etc.).
5. **UI Responsiveness & Cancellation:** Check `AbortSignal` before every certificate and yield to the main thread (`setTimeout(resolve, 0)`) every 4 certificates so the progress bar and **Stop** button stay responsive.
6. **ZIP Compression & Download:** Call `zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 4 } })`, build a `Blob` object URL, and trigger `<a download="<batch-slug>-certificates-YYYY-MM-DD.zip">` followed by `URL.revokeObjectURL` cleanup.
7. **Optional Formats Preserved:** Keep `png-zip` (full-resolution PNGs inside a ZIP) and `combined-pdf` (single multi-page PDF) from `CertificateGenerator` as selectable radio cards, with `pdf-zip` set as the default recommended option.

---

## File Structure

| File | Action | Responsibility |
| --- | --- | --- |
| `package.json` | Modify | Add `jspdf`, `jszip`, `read-excel-file`, 10 `@fontsource/*` packages, and `vitest` + `jsdom` devDependencies |
| `tsconfig.json` | Modify | Exclude `AWS_temp` so React 19 / Vite reference files do not break `tsc --noEmit` |
| `vitest.config.ts` | Create | Configure Vitest (`jsdom` environment, `@/` path alias) for unit tests |
| `lib/certificates/types.ts` | Create | Clean domain types (`WorkflowStep`, `TemplateAsset`, `RosterData`, `CertificateParticipant`, `TextLayer`, `ExportFormat`, `GeneratedBatch`, `EventRosterSummary`) without email/SES types |
| `lib/certificates/format.ts` | Create | `formatBytes`, `clamp`, `fileSafeName`, `todayStamp`, `nextUniqueFileName` |
| `lib/certificates/template.ts` | Create | `loadTemplate`, `releaseTemplate` (PNG/JPG validation, dimension & megapixel limits) |
| `lib/certificates/roster.ts` | Create | `parseCsvRoster` (RFC-4180 CSV parser), `parseWorkbook` (`.xlsx` via `read-excel-file/browser`), `selectWorkbookSheet`, `selectNameColumn`, `buildPostgresRoster`, `MAX_ATTENDEES` |
| `lib/certificates/canvas.ts` | Create | `FONT_OPTIONS`, `resolveLayerText`, `fittedFontSize`, `ensureCertificateFonts`, `drawTextLayer`, `renderCertificateCanvas`, `canvasBlob`, `defaultTextLayers`, `createStaticTextLayer` |
| `lib/certificates/generate.ts` | Create | `generateBatch` (`pdf-zip`, `png-zip`, `combined-pdf`), `estimatedBatchSize`, `downloadBlob` |
| `app/actions/certificates.ts` | Create | Server Actions (`getCertificateEventsAction`, `fetchEventAttendanceRosterAction`) gated by `admin`/`member` role check, reading `events`, `event_attendance`, `attendee_users`, and `profiles` |
| `components/ops/certificates/StepRail.tsx` | Create | AWS-themed 4-step progress rail (`Template` → `Attendees` → `Design` → `Export`) |
| `components/ops/certificates/TemplateStep.tsx` | Create | AWS-themed PNG/JPG dropzone, dimensions/orientation card, replace template button |
| `components/ops/certificates/RosterStep.tsx` | Create | Dual-source roster step: Postgres Event Selector + **Fetch Attendance** button, plus `.xlsx` / `.csv` drag-and-drop with sheet/column selectors and attendee preview table |
| `components/ops/certificates/CertificateCanvas.tsx` | Create | Responsive scaled preview stage with pointer drag, center snap guides, and arrow-key layer nudging |
| `components/ops/certificates/DesignStep.tsx` | Create | 3-column AWS studio workbench: sample attendee search & longest-name proof, live canvas, 12-layer typography & color controls |
| `components/ops/certificates/ExportStep.tsx` | Create | Format selector (`pdf-zip` default, `png-zip`, `combined-pdf`), preflight check, live progress bar with abort, and ZIP download card |
| `components/ops/certificates/CertificateStudio.tsx` | Create | Top-level client workflow coordinator, toast notices, reset confirmation modal, `?eventId=` deep-link support |
| `app/ops/console/certificates/page.tsx` | Create | Ops Console page importing local `@fontsource/*` stylesheets and rendering `CertificateStudio` |
| `app/ops/console/layout.tsx` | Modify | Add `Certificates` link (`/ops/console/certificates`) to both `admin` and `member` `navItems` |
| `app/ops/console/users/page.tsx` | Modify | Optional quick-link button `"Generate Certificates"` in the Attendance tab passing `?eventId=<selectedEventId>` |
| `tests/certificates/*.test.ts` | Create | Vitest unit tests covering `format`, `roster` (CSV + XLSX + Postgres), `canvas`, and `generate` (PDF ZIP output) |

---

## Tasks

### Task 1: Dependencies, TypeScript Exclusion, and Test Harness

**Files:**
- Modify: `package.json`
- Modify: `tsconfig.json`
- Create: `vitest.config.ts`

**Interfaces:**
- Produces: Installed `jspdf`, `jszip`, `read-excel-file`, 10 `@fontsource/*` packages, `vitest` test runner (`npm test`), and clean `tsconfig.json`.

- [ ] **Step 1: Install runtime and font dependencies**

Run in `/home/lakshm/code/AWS`:
```bash
npm install jspdf jszip read-excel-file @fontsource/cinzel @fontsource/libre-baskerville @fontsource/great-vibes @fontsource/alex-brush @fontsource/bebas-neue @fontsource/marcellus @fontsource/sacramento @fontsource-variable/montserrat @fontsource-variable/caveat @fontsource-variable/unbounded
```
Expected: `package.json` and `package-lock.json` updated cleanly with zero peer dependency conflicts on `react@18.3.1`.

- [ ] **Step 2: Install Vitest dev dependencies and add `"test"` script**

Run:
```bash
npm install -D vitest jsdom
```
Add `"test": "vitest run"` to `scripts` in `package.json`.

- [ ] **Step 3: Exclude `AWS_temp` in `tsconfig.json`**

Edit `tsconfig.json`:
```json
"exclude": ["node_modules", "AWS_temp"]
```
Run: `npx tsc --noEmit`
Expected: Exits 0 without scanning `AWS_temp/CertificateGenerator`.

- [ ] **Step 4: Create `vitest.config.ts`**

Create `vitest.config.ts` with `environment: 'jsdom'` and `resolve.alias: { '@': path.resolve(__dirname, '.') }`.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts
git commit -m "chore: install certificate studio dependencies and vitest"
```

---

### Task 2: Domain Types, Formatting Utilities, and Template Loader

**Files:**
- Create: `lib/certificates/types.ts`
- Create: `lib/certificates/format.ts`
- Create: `lib/certificates/template.ts`
- Test: `tests/certificates/format.test.ts`

**Interfaces:**
- Produces:
  - `WorkflowStep = 'template' | 'roster' | 'design' | 'export'`
  - `TemplateAsset`, `RosterSource = 'postgres' | 'xlsx' | 'csv'`, `CertificateParticipant`, `RosterData`, `EventOption`, `TextLayer`, `CertificateFont`, `ExportFormat`, `GeneratedBatch`, `GenerationProgress`
  - `formatBytes(bytes: number): string`
  - `clamp(value: number, min: number, max: number): number`
  - `fileSafeName(value: string): string`
  - `nextUniqueFileName(name: string, seen: Map<string, number>): string`
  - `todayStamp(date?: Date): string`
  - `loadTemplate(file: File): Promise<TemplateAsset>`
  - `releaseTemplate(template: TemplateAsset | null): void`

- [ ] **Step 1: Write the failing test in `tests/certificates/format.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { fileSafeName, formatBytes, nextUniqueFileName, todayStamp } from '@/lib/certificates/format';

describe('certificate format helpers', () => {
  it('sanitizes invalid filename characters and falls back cleanly', () => {
    expect(fileSafeName('Aarav / Mehta: *?')).toBe('Aarav Mehta');
    expect(fileSafeName('   ...  ')).toBe('certificate');
  });

  it('disambiguates duplicate participant filenames case-insensitively', () => {
    const seen = new Map<string, number>();
    expect(nextUniqueFileName('Aarav Mehta', seen)).toBe('Aarav Mehta');
    expect(nextUniqueFileName('aarav mehta', seen)).toBe('aarav mehta-2');
    expect(nextUniqueFileName('Aarav Mehta', seen)).toBe('Aarav Mehta-3');
  });

  it('formats bytes and date stamps', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(todayStamp(new Date('2026-12-22T10:00:00Z'))).toMatch(/^2026-12-2[12]$/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/certificates/format.test.ts`
Expected: FAIL (`Cannot find module '@/lib/certificates/format'`).

- [ ] **Step 3: Implement `lib/certificates/types.ts`, `lib/certificates/format.ts`, and `lib/certificates/template.ts`**

- In `lib/certificates/types.ts`, define all certificate studio types without email/SES fields (`EmailDelivery`, `EmailTemplate`, `EmailServiceConfig` omitted; `RosterData` unifies `source: 'postgres' | 'xlsx' | 'csv'`, `sourceLabel`, `eventId?`, `eventTitle?`, `fileName?`, `fileSize?`, `sheets?`, `activeSheetIndex`, `activeColumnIndex`, `names`, `participants`, `skippedRows`).
- In `lib/certificates/format.ts`, implement `formatBytes`, `clamp`, `fileSafeName`, `nextUniqueFileName`, and `todayStamp`.
- In `lib/certificates/template.ts`, port `loadTemplate` and `releaseTemplate` with exact limits (`20 MB`, `25_000_000` pixels, `640 × 400` min, `image/png` or `image/jpeg`).

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/certificates/format.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/certificates/types.ts lib/certificates/format.ts lib/certificates/template.ts tests/certificates/format.test.ts
git commit -m "feat(certificates): add types, formatting helpers, and template loader"
```

---

### Task 3: Unified Roster Engine (`.csv`, `.xlsx`, and Postgres Event Normalization)

**Files:**
- Create: `lib/certificates/roster.ts`
- Test: `tests/certificates/roster.test.ts`

**Interfaces:**
- Consumes: `RosterData`, `CertificateParticipant`, `ColumnOption`, `RosterSheet` from `lib/certificates/types.ts`
- Produces:
  - `MAX_ATTENDEES = 1000`
  - `parseCsvText(text: string): string[][]`
  - `parseCsvRoster(file: File): Promise<RosterData>`
  - `parseWorkbook(file: File): Promise<RosterData>`
  - `parseRosterFile(file: File): Promise<RosterData>` (dispatches `.csv` vs `.xlsx`)
  - `selectWorkbookSheet(roster: RosterData, sheetIndex: number): RosterData`
  - `selectNameColumn(roster: RosterData, columnIndex: number): RosterData`
  - `buildPostgresRoster(event: { id: string; title: string; event_date: string }, rows: PostgresAttendeeRow[]): RosterData`

- [ ] **Step 1: Write the failing test in `tests/certificates/roster.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import { buildPostgresRoster, parseCsvRoster, parseCsvText, selectNameColumn } from '@/lib/certificates/roster';

describe('unified roster parser', () => {
  it('parses RFC-4180 CSV with BOM, quoted commas, and escaped quotes', () => {
    const csv = '\uFEFFSR_NO,FULL_NAME,COLLEGE\r\n1,"Mehta, Aarav","SSPU ""Main"" Campus"\r\n2,Isha Reddy,SSPU\r\n3,,SSPU\r\n';
    const rows = parseCsvText(csv);
    expect(rows).toHaveLength(4);
    expect(rows[1]).toEqual(['1', 'Mehta, Aarav', 'SSPU "Main" Campus']);
  });

  it('auto-detects FULL_NAME column in CSV and allows column switching', async () => {
    const csv = 'PRN,FULL_NAME,BRANCH\n2024001,Aarav Mehta,CS\n2024002,Isha Reddy,IT\n';
    const file = new File([csv], 'attendance.csv', { type: 'text/csv' });
    const roster = await parseCsvRoster(file);
    expect(roster.source).toBe('csv');
    expect(roster.names).toEqual(['Aarav Mehta', 'Isha Reddy']);
    const switched = selectNameColumn(roster, 0);
    expect(switched.names).toEqual(['2024001', '2024002']);
  });

  it('normalizes Postgres attendance rows into RosterData', () => {
    const roster = buildPostgresRoster(
      { id: 'evt-1', title: 'AWS Cloud Day', event_date: '2026-10-18' },
      [
        { id: '1', student_name: 'Aarav Mehta', prn: '1234567890', builder_id: 'aarav', branch: 'CS', year: '2nd Year', college: 'SSPU' },
        { id: '2', student_name: '  ', prn: '0000000000', builder_id: 'empty', branch: 'CS', year: '1st Year', college: 'SSPU' },
      ]
    );
    expect(roster.source).toBe('postgres');
    expect(roster.names).toEqual(['Aarav Mehta']);
    expect(roster.skippedRows).toBe(1);
    expect(roster.participants[0]?.prn).toBe('1234567890');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/certificates/roster.test.ts`
Expected: FAIL (`Cannot find module '@/lib/certificates/roster'`).

- [ ] **Step 3: Implement `lib/certificates/roster.ts`**

- Port `prepareSheet`, `suggestedNameColumn` (matching `/(^|\s)(full[\s_]*)?name(s)?($|\s)|student_name|attendee|participant/i` so `FULL_NAME` from `exportEventAttendanceCsvAction` matches automatically), and `parseWorkbook` from `AWS_temp/CertificateGenerator/src/lib/excel.ts` without email column extraction.
- Implement `parseCsvText` (state-machine RFC-4180 parser handling `\uFEFF`, `,`, `"`, `""`, `\r\n` / `\n`) and `parseCsvRoster(file)` feeding the single sheet into `prepareSheet`.
- Implement `parseRosterFile(file)` routing `.csv` to `parseCsvRoster` and `.xlsx` to `parseWorkbook`, rejecting unsupported extensions.
- Implement `buildPostgresRoster(event, rows)` trimming names, skipping blanks, enforcing `MAX_ATTENDEES = 1000`, and preserving PRN, Builder ID, branch, year, and college metadata for display in the table.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/certificates/roster.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/certificates/roster.ts tests/certificates/roster.test.ts
git commit -m "feat(certificates): add CSV, XLSX, and Postgres roster normalization"
```

---

### Task 4: Server Actions for Postgres Events & Attendance Fetching

**Files:**
- Create: `app/actions/certificates.ts`
- Test: `tests/certificates/actions.test.ts`

**Interfaces:**
- Consumes: Supabase SSR + Service Role pattern from `app/actions/attendance.ts`, `EventOption` & `PostgresAttendeeRow` from `lib/certificates/types.ts`
- Produces:
  - `getCertificateEventsAction(): Promise<{ events: EventOption[]; error?: string }>`
  - `fetchEventAttendanceRosterAction(eventId: string): Promise<{ event?: EventOption; rows: PostgresAttendeeRow[]; error?: string }>`

- [ ] **Step 1: Write the failing test in `tests/certificates/actions.test.ts`**

Mock `@/lib/infrastructure/supabase/server` / `next/headers` / `@supabase/supabase-js` and assert:
1. Unauthenticated caller receives `{ error: 'Unauthorized: Please log in.', rows: [] }`.
2. `student` role receives `{ error: 'Forbidden: Only chapter team members and administrators can access certificates.', rows: [] }`.
3. `member` or `admin` role receives enriched `rows` merging `event_attendance` with `attendee_users` (`full_name` fallback to `student_name`) and accurate counts per event.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/certificates/actions.test.ts`
Expected: FAIL (`Cannot find module '@/app/actions/certificates'`).

- [ ] **Step 3: Implement `app/actions/certificates.ts`**

- Reuse the exact `verifyScannerPrivilege` logic from `app/actions/attendance.ts` (allow `profiles.role === 'admin' || profiles.role === 'member'`).
- `getCertificateEventsAction`: Query `events` (`id, title, event_date, type, is_past`, ordered by `event_date` desc) and `event_attendance` (`event_id`) via service-role client, aggregating attendance counts per `event_id`.
- `fetchEventAttendanceRosterAction(eventId)`: Validate `eventId`, fetch event details from `events`, fetch `event_attendance` for `event_id` ordered by `scanned_at` ascending, enrich `student_name`, `college`, `branch`, `year`, `prn`, `builder_id` from `attendee_users` and `profiles` fallback (matching `exportEventAttendanceCsvAction` in `app/actions/attendance.ts`), and return `{ event, rows }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/certificates/actions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/actions/certificates.ts tests/certificates/actions.test.ts
git commit -m "feat(certificates): add Postgres event and attendance fetch actions"
```

---

### Task 5: Canvas Renderer & Downloadable PDF ZIP Batch Engine

**Files:**
- Create: `lib/certificates/canvas.ts`
- Create: `lib/certificates/generate.ts`
- Test: `tests/certificates/generate.test.ts`

**Interfaces:**
- Consumes: `TextLayer`, `NameStyle`, `CertificateFont`, `TemplateAsset`, `ExportFormat`, `GeneratedBatch`, `GenerationProgress` from `lib/certificates/types.ts`; `clamp`, `nextUniqueFileName`, `todayStamp` from `lib/certificates/format.ts`
- Produces:
  - `FONT_OPTIONS`, `resolveLayerText`, `fittedFontSize`, `ensureCertificateFonts`, `ensureCertificateFont`, `loadImage`, `drawTextLayer`, `renderCertificateCanvas`, `canvasBlob`, `defaultTextLayers`, `createStaticTextLayer`, `fontUsesSingleWeight`
  - `generateBatch(options): Promise<GeneratedBatch>`
  - `estimatedBatchSize(templateBytes: number, count: number, format: ExportFormat): number`
  - `downloadBlob(blob: Blob, fileName: string): void`

- [ ] **Step 1: Write the failing test in `tests/certificates/generate.test.ts`**

Test `resolveLayerText`, `fittedFontSize`, and `generateBatch`:
- Stub `HTMLCanvasElement.prototype.getContext` / `toDataURL` / `Image` decode and `jsPDF` (or run `generateBatch` with `format: 'pdf-zip'` on 2 names including a duplicate `["Aarav Mehta", "Aarav Mehta"]`), then inspect the returned `GeneratedBatch.blob` with `JSZip.loadAsync(await batch.blob.arrayBuffer())` to verify it contains `Aarav Mehta.pdf` and `Aarav Mehta-2.pdf` and calls `onProgress` twice.
- Also assert `AbortSignal` pre-aborted throws `AbortError`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/certificates/generate.test.ts`
Expected: FAIL (`Cannot find module '@/lib/certificates/generate'`).

- [ ] **Step 3: Implement `lib/certificates/canvas.ts` and `lib/certificates/generate.ts`**

- Port `AWS_temp/CertificateGenerator/src/lib/certificate.ts` into `lib/certificates/canvas.ts`, updating default text color from `#182a24` to `#080b10` (clean dark ink for light templates; users can change it per layer).
- Port `AWS_temp/CertificateGenerator/src/lib/generate.ts` + `download.ts` into `lib/certificates/generate.ts`, accepting an optional `batchName?: string` (e.g., event slug) so downloaded archives are named `aws-sbg-<event-slug>-certificates-YYYY-MM-DD.zip` instead of `ecertify-certificates-...`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/certificates/generate.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/certificates/canvas.ts lib/certificates/generate.ts tests/certificates/generate.test.ts
git commit -m "feat(certificates): implement canvas renderer and PDF ZIP batch generator"
```

---

### Task 6: AWS-Themed Step Rail, Template Step, and Dual-Source Roster Step

**Files:**
- Create: `components/ops/certificates/StepRail.tsx`
- Create: `components/ops/certificates/TemplateStep.tsx`
- Create: `components/ops/certificates/RosterStep.tsx`

**Interfaces:**
- Consumes: `WorkflowStep`, `TemplateAsset`, `RosterData`, `EventOption` from `lib/certificates/types.ts`; `formatBytes` from `lib/certificates/format.ts`
- Produces:
  - `StepRail({ current, templateReady, rosterReady, onSelect })`
  - `TemplateStep({ template, loading, error, onFile, onContinue })`
  - `RosterStep({ roster, events, selectedEventId, eventsLoading, fetchingAttendance, fileLoading, error, onSelectEvent, onFetchAttendance, onFile, onSheetChange, onColumnChange, onClearRoster, onBack, onContinue })`

- [ ] **Step 1: Build `StepRail.tsx` in AWS Ops Console theme**

- 4 horizontal cards/pills (`1. Template`, `2. Attendees`, `3. Design`, `4. Export ZIP`) inside `#0f141c` surface with `border-white/[0.08]`, active step highlighted with `border-[#ff9900]/60 bg-[#ff9900]/10 text-[#ff9900]`, completed steps showing a green/emerald check badge (`text-emerald-400`), disabled future steps until prerequisites are met.

- [ ] **Step 2: Build `TemplateStep.tsx` in AWS Ops Console theme**

- Empty state: Drag-and-drop PNG/JPG zone (`border-dashed border-white/[0.15] hover:border-[#ff9900]/60 bg-[#0f141c]`) + AWS guidance card (`Exact pixel dimensions`, `Local browser rendering`, `PNG or JPG up to 20 MB`).
- Loaded state: Dark `.bg-blueprint-grid` preview stage + metadata panel (`Dimensions`, `Orientation`, `File size`, `Replace template` button, primary `#ff9900` `Continue to Attendees →` button).

- [ ] **Step 3: Build `RosterStep.tsx` with Postgres Event Attendance + CSV/XLSX Upload**

- Source Mode Tabs:
  1. **Event Attendance (Postgres)** *(default tab)*:
     - Event `<select>` dropdown populated from `events` (`title · event_date · N scanned`), styled with `#080b10` background and `#ff9900` focus ring.
     - Primary `#ff9900` **"Fetch Attendance"** button (`Loader2` spinner while querying `fetchEventAttendanceRosterAction`).
     - Helpful empty-state message if the selected event has 0 attendance scans, nudging the operator to switch events or upload a CSV/XLSX.
  2. **Upload CSV / XLSX**:
     - Dropzone accepting `.xlsx,.csv` (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv`) preserving full multi-sheet `.xlsx` support (`Workbook sheet` selector + `Name column` selector) alongside `.csv` column selection.
- Shared Roster Preview Panel (shown once `roster` is loaded from either Postgres or file):
  - Header badge showing source (`POSTGRES · EVENT ATTENDANCE` in `#00f0ff` or `XLSX` / `CSV` in `#ff9900`), participant count, skipped blank rows, and `"Switch source / Clear"` button.
  - Scrollable preview table showing first 50 rows (`#`, `Certificate Name`, `PRN / Builder ID` when from Postgres, `Branch / Year`) + summary count if > 50 rows.
  - Primary `#ff9900` **"Design Certificates →"** CTA enabled when `roster.names.length > 0`.

- [ ] **Step 4: Typecheck components**

Run: `npx tsc --noEmit`
Expected: Exits 0.

- [ ] **Step 5: Commit**

```bash
git add components/ops/certificates/StepRail.tsx components/ops/certificates/TemplateStep.tsx components/ops/certificates/RosterStep.tsx
git commit -m "feat(certificates): add AWS-themed StepRail, TemplateStep, and dual-source RosterStep"
```

---

### Task 7: Interactive Certificate Canvas, Design Workbench, and PDF ZIP Export UI

**Files:**
- Create: `components/ops/certificates/CertificateCanvas.tsx`
- Create: `components/ops/certificates/DesignStep.tsx`
- Create: `components/ops/certificates/ExportStep.tsx`

**Interfaces:**
- Consumes: `lib/certificates/canvas.ts`, `lib/certificates/generate.ts`, `lib/certificates/types.ts`, `lib/certificates/format.ts`
- Produces:
  - `CertificateCanvas({ template, name, layers, selectedLayerId, editable, onSelectLayer, onPositionChange })`
  - `DesignStep({ template, roster, layers, sampleIndex, onLayersChange, onSampleChange, onBack, onContinue })`
  - `ExportStep({ template, roster, layers, sampleIndex, onBack, onReset })`

- [ ] **Step 1: Build `CertificateCanvas.tsx`**

- Port `AWS_temp/CertificateGenerator/src/components/CertificateCanvas.tsx` using Tailwind + inline positioning styles:
  - Dark `#080b10` stage with `.bg-blueprint-grid`, `ResizeObserver` aspect-preserving scale, pointer drag with `setPointerCapture`, `0.014` horizontal center-snap guide (`bg-[#ff9900]`), horizontal alignment guide, arrow-key nudging (`1px`, or `10px` with `Shift`), and selected layer bounding box (`ring-2 ring-[#ff9900]`).

- [ ] **Step 2: Build `DesignStep.tsx` in AWS Ops Console theme**

- 3-column responsive workbench (`xl:grid-cols-[260px_minmax(0,1fr)_320px]`):
  - **Left column (Batch Proof):** Template & Roster summary badge (`Postgres` / `XLSX` / `CSV`), name search box, scrollable attendee proof list, and **"Check Longest Name"** quick-jump button.
  - **Center column (Live Canvas):** Drag/arrow-key hint bar, `<Prev / Next>` sample switcher (`1 / N`), `CertificateCanvas`, and live `X% · Y%` coordinate footer.
  - **Right column (Text Layers & Style):** Layer list (up to 12 layers, show/hide eye toggle, duplicate/reset/delete with `participant` layer protected from deletion), layer name, `{{name}}` token notice or static textarea, 10 `@fontsource` typefaces dropdown, font size number + slider, weight selector (disabled for single-weight script/display fonts), color picker + hex input + quick AWS/print swatches (`#080b10`, `#1e293b`, `#ffffff`, `#ff9900`), text alignment segmented buttons, and max-width slider.

- [ ] **Step 3: Build `ExportStep.tsx` (Download-only, PDF ZIP default)**

- Strip all email/SES tabs and admin-login panels from `AWS_temp/CertificateGenerator/src/components/ExportStep.tsx`.
- Left: Live `CertificateCanvas` sample preview.
- Right panel (`#0f141c` card):
  - Format radio cards: **Individual PDFs (ZIP)** (default, `#ff9900` `Recommended` badge), **PNG Images (ZIP)**, **Combined PDF**.
  - Preflight summary (`Template px`, `Certificates count`, `Estimated ZIP size`).
  - **Generate & Package Batch** (`#ff9900` primary CTA).
  - Running state: `font-mono` live progress (`completed / total`), animated `#ff9900` progress bar, current attendee name, and **Stop Generation** (`AbortController`).
  - Complete state: Ready badge, archive filename + actual byte size, primary **Download ZIP** button (`downloadBlob`), **Generate another format**, and **Start new batch**.

- [ ] **Step 4: Typecheck components**

Run: `npx tsc --noEmit`
Expected: Exits 0.

- [ ] **Step 5: Commit**

```bash
git add components/ops/certificates/CertificateCanvas.tsx components/ops/certificates/DesignStep.tsx components/ops/certificates/ExportStep.tsx
git commit -m "feat(certificates): add CertificateCanvas, DesignStep, and PDF ZIP ExportStep"
```

---

### Task 8: Studio Orchestrator, `/ops/console/certificates` Route, Fonts, and Navigation

**Files:**
- Create: `components/ops/certificates/CertificateStudio.tsx`
- Create: `app/ops/console/certificates/page.tsx`
- Modify: `app/ops/console/layout.tsx:125-142`
- Modify: `app/ops/console/users/page.tsx` (optional shortcut button in Attendance tab)

**Interfaces:**
- Consumes: `getCertificateEventsAction`, `fetchEventAttendanceRosterAction` from `app/actions/certificates.ts`; all components from `components/ops/certificates/*`; `parseRosterFile`, `selectWorkbookSheet`, `selectNameColumn`, `buildPostgresRoster` from `lib/certificates/roster.ts`
- Produces: Complete `/ops/console/certificates` page accessible to `admin` and `member` roles.

- [ ] **Step 1: Build `CertificateStudio.tsx`**

- Manage workflow state (`step`, `template`, `roster`, `layers`, `sampleIndex`, loading/error states, reset confirmation modal, top-right AWS toast notice).
- Load `events` once on mount via `getCertificateEventsAction()`.
- Support optional `?eventId=<id>` URL search param (via `useSearchParams()` wrapped in `<Suspense>`) so jumping from the Attendance tab pre-selects that event and auto-triggers `fetchEventAttendanceRosterAction(eventId)` once ready.
- Revoke `template.url` on replace, reset, and unmount via `releaseTemplate`.

- [ ] **Step 2: Create `app/ops/console/certificates/page.tsx`**

- Import the 10 `@fontsource/*` CSS files locally in this route only (so public landing pages do not download certificate fonts unnecessarily):
  - `@fontsource-variable/montserrat`, `@fontsource-variable/caveat`, `@fontsource-variable/unbounded`
  - `@fontsource/cinzel/400.css`, `@fontsource/cinzel/600.css`, `@fontsource/cinzel/700.css`
  - `@fontsource/libre-baskerville/400.css`, `@fontsource/libre-baskerville/700.css`
  - `@fontsource/great-vibes/400.css`, `@fontsource/alex-brush/400.css`, `@fontsource/bebas-neue/400.css`, `@fontsource/marcellus/400.css`, `@fontsource/sacramento/400.css`
- Wrap `<CertificateStudio />` in `<Suspense>` with an AWS-themed loading fallback.

- [ ] **Step 3: Add `Certificates` nav item in `app/ops/console/layout.tsx`**

- Import `BadgeCheck` (or `FileBadge2`) from `lucide-react`.
- Add `{ label: 'Certificates', href: '/ops/console/certificates', icon: BadgeCheck }` to **both** the `isAdmin` array (after `User Directory`) and the `member` array (after `Events (View)`).

- [ ] **Step 4: Add a `"Generate Certificates"` shortcut in `app/ops/console/users/page.tsx` Attendance tab**

- Next to the existing `"Export Attendance CSV"` button, add a `<Link href={`/ops/console/certificates?eventId=${selectedEventId}`}>` styled in `#ff9900` outline so admins can jump straight from an event's attendance sheet into certificate generation.

- [ ] **Step 5: Verify full typecheck, lint, tests, and production build**

Run:
```bash
npm test && npx tsc --noEmit && npm run lint && npm run build
```
Expected: All Vitest tests pass, zero TypeScript errors, zero ESLint errors, and `next build` completes cleanly.

- [ ] **Step 6: Commit**

```bash
git add components/ops/certificates/CertificateStudio.tsx app/ops/console/certificates/page.tsx app/ops/console/layout.tsx app/ops/console/users/page.tsx
git commit -m "feat(ops): integrate AWS-themed Certificate Studio for admin and team members"
```

---

## Manual End-to-End Verification Checklist

1. **Role Gating:**
   - Sign in as an `admin` at `/ops/auth` → verify `Certificates` appears in the top nav and `/ops/console/certificates` loads.
   - Sign in as a `member` → verify `Certificates` appears in the top nav and `/ops/console/certificates` loads.
   - Visit `/ops/console/certificates` logged out → verify middleware redirects to `/ops/auth`.
2. **Postgres Attendance Flow:**
   - Upload a PNG/JPG certificate template → verify dimensions and preview render.
   - In Step 2 (`Event Attendance (Postgres)`), pick an event with recorded scans and click **Fetch Attendance** → verify attendee names, PRNs, and Builder IDs populate from `event_attendance` + `attendee_users`.
   - Select an event with 0 scans → verify clear empty-state warning and disabled proceed button.
3. **CSV / XLSX Flow:**
   - Switch to `Upload CSV / XLSX` tab → upload an `.xlsx` workbook with multiple sheets and verify sheet + column selection; upload a `.csv` exported from `User Directory -> Attendance` and verify `FULL_NAME` auto-maps.
4. **Canvas Composition & PDF ZIP Download:**
   - Drag the `{{name}}` layer, nudge with arrow keys, add a static date/event layer, switch fonts (e.g., `Cinzel`, `Great Vibes`), test **Check Longest Name**.
   - Proceed to Step 4, keep **Individual PDFs (ZIP)** selected, click **Generate & Package Batch**, verify progress bar advances, download the `.zip`, extract it locally, and confirm each `<Attendee Name>.pdf` opens at full template resolution with crisp typography.

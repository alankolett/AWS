import type {
  CertificateParticipant,
  ColumnOption,
  PostgresAttendeeRow,
  RosterData,
  RosterSheet,
  RosterSource,
} from './types';

export const MAX_ATTENDEES = 1000;
export const MAX_ROSTER_BYTES = 15 * 1024 * 1024;

const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/g;
const NAME_HEADER_PRIORITIES = [
  'full name',
  'student name',
  'attendee name',
  'participant name',
  'name',
  'attendee',
  'participant',
] as const;

export function parseCsvText(text: string): string[][] {
  const input = text.startsWith('\uFEFF') ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];

    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && input[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (row.length > 0 || field.length > 0) {
    row.push(field);
    rows.push(row);
  }

  while (rows.length > 0 && rows[rows.length - 1].every((cell) => cell.trim().length === 0)) {
    rows.pop();
  }

  return rows;
}

function cleanText(value: string): string {
  return value.replace(CONTROL_CHARS_PATTERN, ' ').replace(/\s+/g, ' ').trim();
}

function cellToText(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (value instanceof Date) {
    return cleanText(value.toLocaleDateString());
  }

  return cleanText(String(value));
}

function optionalField(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  const cleaned = cleanText(value);
  return cleaned.length > 0 ? cleaned : undefined;
}

function columnLetter(index: number): string {
  let current = index + 1;
  let result = '';

  while (current > 0) {
    const remainder = (current - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    current = Math.floor((current - 1) / 26);
  }

  return result;
}

function buildRosterSheet(
  name: string,
  rawRows: ReadonlyArray<ReadonlyArray<unknown>>,
): RosterSheet {
  const headerRowIndex = rawRows.findIndex((row) =>
    row.some((cell) => cellToText(cell).length > 0),
  );

  if (headerRowIndex === -1) {
    return {
      name,
      headers: [],
      rows: [],
      headerRowIndex: -1,
    };
  }

  const headerRow = rawRows[headerRowIndex];
  const dataRows = rawRows.slice(headerRowIndex + 1);
  let columnCount = headerRow.length;
  for (const row of dataRows) {
    if (row.length > columnCount) {
      columnCount = row.length;
    }
  }

  const seenLabels = new Map<string, number>();
  const headers: ColumnOption[] = [];

  for (let col = 0; col < columnCount; col += 1) {
    const rawLabel = cellToText(headerRow[col]);
    const baseLabel = rawLabel.length > 0 ? rawLabel : `Column ${columnLetter(col)}`;
    const dedupeKey = baseLabel.toLowerCase();
    const occurrence = (seenLabels.get(dedupeKey) ?? 0) + 1;
    seenLabels.set(dedupeKey, occurrence);

    const label = occurrence === 1 ? baseLabel : `${baseLabel} (${occurrence})`;
    let populatedRows = 0;

    for (const row of dataRows) {
      if (cellToText(row[col]).length > 0) {
        populatedRows += 1;
      }
    }

    headers.push({
      index: col,
      label,
      populatedRows,
    });
  }

  return {
    name,
    headers,
    rows: dataRows,
    headerRowIndex,
  };
}

function normalizeHeader(label: string): string {
  return cleanText(label.replace(/[_-]+/g, ' ')).toLowerCase();
}

function suggestNameColumn(headers: ReadonlyArray<ColumnOption>): number | null {
  if (headers.length === 0) {
    return null;
  }

  for (const candidate of NAME_HEADER_PRIORITIES) {
    const exact = headers.find(
      (header) => header.populatedRows > 0 && normalizeHeader(header.label) === candidate,
    );
    if (exact) {
      return exact.index;
    }
  }

  for (const candidate of NAME_HEADER_PRIORITIES) {
    const partial = headers.find(
      (header) => header.populatedRows > 0 && normalizeHeader(header.label).includes(candidate),
    );
    if (partial) {
      return partial.index;
    }
  }

  const firstPopulated = headers.find((header) => header.populatedRows > 0);
  return firstPopulated ? firstPopulated.index : headers[0].index;
}

function assertAttendeeLimit(count: number): void {
  if (count > MAX_ATTENDEES) {
    throw new Error(
      `Roster exceeds the maximum of ${MAX_ATTENDEES.toLocaleString('en-US')} attendees (found ${count.toLocaleString('en-US')}).`,
    );
  }
}

function extractSheetParticipants(
  sheet: RosterSheet,
  columnIndex: number | null,
  source: RosterSource,
): { names: string[]; participants: CertificateParticipant[]; skippedRows: number } {
  if (columnIndex === null || sheet.headerRowIndex === -1) {
    return { names: [], participants: [], skippedRows: 0 };
  }

  const names: string[] = [];
  const participants: CertificateParticipant[] = [];
  let skippedRows = 0;

  for (let i = 0; i < sheet.rows.length; i += 1) {
    const name = cellToText(sheet.rows[i][columnIndex]);
    if (name.length === 0) {
      skippedRows += 1;
      continue;
    }

    names.push(name);
    participants.push({
      rowNumber: sheet.headerRowIndex + i + 2,
      name,
      source,
    });
  }

  assertAttendeeLimit(participants.length);

  return { names, participants, skippedRows };
}

function validateRosterFile(file: File, expectedExtension: '.csv' | '.xlsx'): void {
  if (!file.name.toLowerCase().endsWith(expectedExtension)) {
    throw new Error(`Expected a ${expectedExtension} file (got "${file.name}").`);
  }

  if (file.size > MAX_ROSTER_BYTES) {
    throw new Error('Roster file exceeds the 15 MB limit.');
  }
}

function hasPopulatedData(sheet: RosterSheet): boolean {
  return sheet.headerRowIndex !== -1 && sheet.headers.some((header) => header.populatedRows > 0);
}

export async function parseCsvRoster(file: File): Promise<RosterData> {
  validateRosterFile(file, '.csv');

  const text = await file.text();
  const rawRows = parseCsvText(text);
  const sheetName = file.name.replace(/\.csv$/i, '') || 'Roster';
  const sheet = buildRosterSheet(sheetName, rawRows);

  if (!hasPopulatedData(sheet)) {
    throw new Error('The CSV file does not contain any non-empty attendee rows.');
  }

  const activeColumnIndex = suggestNameColumn(sheet.headers);
  const { names, participants, skippedRows } = extractSheetParticipants(
    sheet,
    activeColumnIndex,
    'csv',
  );

  return {
    source: 'csv',
    sourceLabel: file.name,
    fileName: file.name,
    fileSize: file.size,
    sheets: [sheet],
    activeSheetIndex: 0,
    activeColumnIndex,
    names,
    participants,
    skippedRows,
  };
}

export async function parseWorkbook(file: File): Promise<RosterData> {
  validateRosterFile(file, '.xlsx');

  const { default: readXlsxFile } = await import('read-excel-file/browser');
  const workbookSheets = await readXlsxFile(file);
  const sheets = workbookSheets.map((entry) => buildRosterSheet(entry.sheet, entry.data));
  const activeSheetIndex = sheets.findIndex(hasPopulatedData);

  if (activeSheetIndex === -1) {
    throw new Error('The workbook does not contain any non-empty attendee rows.');
  }

  const activeSheet = sheets[activeSheetIndex];
  const activeColumnIndex = suggestNameColumn(activeSheet.headers);
  const { names, participants, skippedRows } = extractSheetParticipants(
    activeSheet,
    activeColumnIndex,
    'xlsx',
  );

  return {
    source: 'xlsx',
    sourceLabel: file.name,
    fileName: file.name,
    fileSize: file.size,
    sheets,
    activeSheetIndex,
    activeColumnIndex,
    names,
    participants,
    skippedRows,
  };
}

export async function parseRosterFile(file: File): Promise<RosterData> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.csv')) {
    return parseCsvRoster(file);
  }

  if (lowerName.endsWith('.xlsx')) {
    return parseWorkbook(file);
  }

  throw new Error('Unsupported roster format. Please upload a .csv or .xlsx file.');
}

export function selectWorkbookSheet(roster: RosterData, sheetIndex: number): RosterData {
  if (!roster.sheets || sheetIndex < 0 || sheetIndex >= roster.sheets.length) {
    throw new Error(`Invalid sheet index: ${sheetIndex}.`);
  }

  const sheet = roster.sheets[sheetIndex];
  const activeColumnIndex = suggestNameColumn(sheet.headers);
  const { names, participants, skippedRows } = extractSheetParticipants(
    sheet,
    activeColumnIndex,
    roster.source,
  );

  return {
    ...roster,
    activeSheetIndex: sheetIndex,
    activeColumnIndex,
    names,
    participants,
    skippedRows,
  };
}

export function selectNameColumn(roster: RosterData, columnIndex: number): RosterData {
  const sheet = roster.sheets?.[roster.activeSheetIndex];
  if (!sheet) {
    throw new Error('No active sheet is available for column selection.');
  }

  const hasColumn = sheet.headers.some((header) => header.index === columnIndex);
  if (!hasColumn) {
    throw new Error(`Invalid column index: ${columnIndex}.`);
  }

  const { names, participants, skippedRows } = extractSheetParticipants(
    sheet,
    columnIndex,
    roster.source,
  );

  return {
    ...roster,
    activeColumnIndex: columnIndex,
    names,
    participants,
    skippedRows,
  };
}

export function buildPostgresRoster(
  event: { id: string; title: string; event_date: string },
  rows: PostgresAttendeeRow[],
): RosterData {
  const names: string[] = [];
  const participants: CertificateParticipant[] = [];
  let skippedRows = 0;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const name = cleanText(row.student_name ?? '');

    if (name.length === 0) {
      skippedRows += 1;
      continue;
    }

    const participant: CertificateParticipant = {
      rowNumber: i + 1,
      name,
      source: 'postgres',
    };

    const prn = optionalField(row.prn);
    const builderId = optionalField(row.builder_id);
    const branch = optionalField(row.branch);
    const year = optionalField(row.year);
    const college = optionalField(row.college);

    if (prn !== undefined) participant.prn = prn;
    if (builderId !== undefined) participant.builderId = builderId;
    if (branch !== undefined) participant.branch = branch;
    if (year !== undefined) participant.year = year;
    if (college !== undefined) participant.college = college;

    names.push(name);
    participants.push(participant);
  }

  assertAttendeeLimit(participants.length);

  return {
    source: 'postgres',
    sourceLabel: event.title,
    eventId: event.id,
    eventTitle: event.title,
    activeSheetIndex: 0,
    activeColumnIndex: null,
    names,
    participants,
    skippedRows,
  };
}

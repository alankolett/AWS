import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostgresAttendeeRow, RosterData } from '@/lib/certificates/types';
import {
  MAX_ATTENDEES,
  MAX_ROSTER_BYTES,
  buildPostgresRoster,
  parseCsvRoster,
  parseCsvText,
  parseRosterFile,
  parseWorkbook,
  selectNameColumn,
  selectWorkbookSheet,
} from '@/lib/certificates/roster';

const { mockReadXlsxFile } = vi.hoisted(() => ({
  mockReadXlsxFile: vi.fn(),
}));

vi.mock('read-excel-file/browser', () => ({
  default: mockReadXlsxFile,
}));

function makeFile(content: string, name: string, type = 'text/csv'): File {
  return new File([content], name, { type });
}

function makeOversizedFile(name: string, type: string): File {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: MAX_ROSTER_BYTES + 1 });
  return file;
}

describe('parseCsvText', () => {
  it('strips a leading UTF-8 BOM', () => {
    const rows = parseCsvText('\uFEFFFULL_NAME,PRN\nAda Lovelace,101');
    expect(rows).toEqual([
      ['FULL_NAME', 'PRN'],
      ['Ada Lovelace', '101'],
    ]);
  });

  it('parses quoted commas and escaped double quotes', () => {
    const csv = 'NAME,NOTE\n"Lovelace, Ada","Called ""Enchantress"" of Numbers"';
    expect(parseCsvText(csv)).toEqual([
      ['NAME', 'NOTE'],
      ['Lovelace, Ada', 'Called "Enchantress" of Numbers'],
    ]);
  });

  it('handles CRLF, LF, and CR line endings', () => {
    expect(parseCsvText('A,B\r\n1,2\n3,4\r5,6')).toEqual([
      ['A', 'B'],
      ['1', '2'],
      ['3', '4'],
      ['5', '6'],
    ]);
  });

  it('preserves embedded newlines inside quoted fields', () => {
    const csv = 'NAME,ADDRESS\r\n"Grace Hopper","Line 1\r\nLine 2"\r\n"Alan Turing","Bletchley"';
    expect(parseCsvText(csv)).toEqual([
      ['NAME', 'ADDRESS'],
      ['Grace Hopper', 'Line 1\r\nLine 2'],
      ['Alan Turing', 'Bletchley'],
    ]);
  });

  it('drops trailing empty lines', () => {
    expect(parseCsvText('NAME\r\nAda\r\n\r\n   \r\n')).toEqual([
      ['NAME'],
      ['Ada'],
    ]);
    expect(parseCsvText('NAME,PRN\nAda,1\n,\n')).toEqual([
      ['NAME', 'PRN'],
      ['Ada', '1'],
    ]);
  });

  it('returns an empty array for blank input', () => {
    expect(parseCsvText('')).toEqual([]);
    expect(parseCsvText('\uFEFF\r\n')).toEqual([]);
  });
});

describe('parseCsvRoster', () => {
  it('auto-detects FULL_NAME from exportEventAttendanceCsvAction format and omits email', async () => {
    const csv = [
      'SR_NO,PRN,FULL_NAME,EMAIL,AWS_BUILDER_ID,COLLEGE,BRANCH,ACADEMIC_YEAR,ATTENDANCE_STATUS,CHECK_IN_TIMESTAMP,VERIFICATION_STATUS',
      '1,"240101","Ada Lovelace","ada@example.com","ada-builder","SSPU","CS","2nd Year","PRESENT","22 Dec 2026","CRYPTOGRAPHICALLY_VERIFIED"',
      '2,"240102","Grace\u0007  Hopper","grace@example.com","grace-builder","SSPU","IT","3rd Year","PRESENT","22 Dec 2026","CRYPTOGRAPHICALLY_VERIFIED"',
    ].join('\r\n');

    const roster = await parseCsvRoster(makeFile(csv, 'Attendance_Cloud_Day.csv'));

    expect(roster.source).toBe('csv');
    expect(roster.sourceLabel).toBe('Attendance_Cloud_Day.csv');
    expect(roster.fileName).toBe('Attendance_Cloud_Day.csv');
    expect(roster.activeSheetIndex).toBe(0);
    expect(roster.activeColumnIndex).toBe(2);
    expect(roster.names).toEqual(['Ada Lovelace', 'Grace Hopper']);
    expect(roster.skippedRows).toBe(0);
    expect(roster.participants).toEqual([
      { rowNumber: 2, name: 'Ada Lovelace', source: 'csv' },
      { rowNumber: 3, name: 'Grace Hopper', source: 'csv' },
    ]);
    expect('email' in roster.participants[0]).toBe(false);
  });

  it('labels duplicate headers uniquely and assigns fallback labels to blank headers', async () => {
    const csv = 'Name,,Name,Name\nAda,x,Ada Alt,Third\nGrace,y,Grace Alt,Fourth';
    const roster = await parseCsvRoster(makeFile(csv, 'dupes.csv'));
    const headers = roster.sheets?.[0]?.headers ?? [];

    expect(headers.map((h) => h.label)).toEqual([
      'Name',
      'Column B',
      'Name (2)',
      'Name (3)',
    ]);
    expect(headers.map((h) => h.populatedRows)).toEqual([2, 2, 2, 2]);
  });

  it('skips blank name rows, increments skippedRows, and keeps 1-based rowNumber', async () => {
    const csv = 'ID,Student_Name\n1,Ada Lovelace\n2,   \n3,\n4,Alan Turing';
    const roster = await parseCsvRoster(makeFile(csv, 'blanks.csv'));

    expect(roster.activeColumnIndex).toBe(1);
    expect(roster.names).toEqual(['Ada Lovelace', 'Alan Turing']);
    expect(roster.skippedRows).toBe(2);
    expect(roster.participants).toEqual([
      { rowNumber: 2, name: 'Ada Lovelace', source: 'csv' },
      { rowNumber: 5, name: 'Alan Turing', source: 'csv' },
    ]);
  });

  it('rejects non-csv extension', async () => {
    await expect(parseCsvRoster(makeFile('NAME\nAda', 'roster.txt', 'text/plain'))).rejects.toThrow(
      /\.csv/i,
    );
  });

  it('rejects files larger than 15 MB', async () => {
    await expect(parseCsvRoster(makeOversizedFile('huge.csv', 'text/csv'))).rejects.toThrow(
      /15 MB/i,
    );
  });

  it('rejects CSV files with more than 1,000 attendees', async () => {
    const lines = ['FULL_NAME'];
    for (let i = 1; i <= MAX_ATTENDEES + 1; i += 1) {
      lines.push(`Attendee ${i}`);
    }

    await expect(parseCsvRoster(makeFile(lines.join('\n'), 'too-many.csv'))).rejects.toThrow(
      /1,?000/,
    );
  });

  it('rejects empty or header-only CSV files', async () => {
    await expect(parseCsvRoster(makeFile('', 'empty.csv'))).rejects.toThrow();
    await expect(parseCsvRoster(makeFile('FULL_NAME,PRN\n', 'header-only.csv'))).rejects.toThrow();
  });
});

describe('parseWorkbook', () => {
  beforeEach(() => {
    mockReadXlsxFile.mockReset();
  });

  it('selects the first sheet with populated data and extracts xlsx participants', async () => {
    const d = new Date(2026, 11, 22);
    mockReadXlsxFile.mockResolvedValue([
      { sheet: 'Cover', data: [[null, null]] },
      {
        sheet: 'Attendees',
        data: [
          ['PRN', 'Attendee', 'Joined'],
          ['101', 'Priya Sharma', d],
          ['102', 'Rohan Verma', d],
        ],
      },
    ]);

    const file = new File(['xlsx-bytes'], 'event.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const roster = await parseWorkbook(file);

    expect(mockReadXlsxFile).toHaveBeenCalledWith(file);
    expect(roster.source).toBe('xlsx');
    expect(roster.activeSheetIndex).toBe(1);
    expect(roster.activeColumnIndex).toBe(1);
    expect(roster.names).toEqual(['Priya Sharma', 'Rohan Verma']);
    expect(roster.participants).toEqual([
      { rowNumber: 2, name: 'Priya Sharma', source: 'xlsx' },
      { rowNumber: 3, name: 'Rohan Verma', source: 'xlsx' },
    ]);
  });

  it('rejects wrong extension and oversized files without calling parser', async () => {
    await expect(parseWorkbook(makeFile('a,b', 'wrong.csv'))).rejects.toThrow(/\.xlsx/i);
    await expect(
      parseWorkbook(
        makeOversizedFile(
          'huge.xlsx',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ),
      ),
    ).rejects.toThrow(/15 MB/i);
    expect(mockReadXlsxFile).not.toHaveBeenCalled();
  });

  it('rejects workbooks exceeding MAX_ATTENDEES', async () => {
    const data: string[][] = [['Name']];
    for (let i = 1; i <= MAX_ATTENDEES + 1; i += 1) {
      data.push([`Student ${i}`]);
    }
    mockReadXlsxFile.mockResolvedValue([{ sheet: 'Sheet1', data }]);

    const file = new File(['xlsx-bytes'], 'big.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    await expect(parseWorkbook(file)).rejects.toThrow(/1,?000/);
  });
});

describe('parseRosterFile', () => {
  it('routes .csv files to CSV parsing', async () => {
    const roster = await parseRosterFile(makeFile('Name\nAda Lovelace', 'list.CSV'));
    expect(roster.source).toBe('csv');
    expect(roster.names).toEqual(['Ada Lovelace']);
  });

  it('rejects .txt and .pdf files with a helpful error', async () => {
    await expect(parseRosterFile(makeFile('hello', 'notes.txt', 'text/plain'))).rejects.toThrow(
      /\.csv.*\.xlsx|\.xlsx.*\.csv/i,
    );
    await expect(parseRosterFile(makeFile('%PDF', 'roster.pdf', 'application/pdf'))).rejects.toThrow(
      /\.csv.*\.xlsx|\.xlsx.*\.csv/i,
    );
  });
});

describe('selectNameColumn', () => {
  it('re-extracts names and skippedRows when switching columns', async () => {
    const csv = 'Full Name,Nickname\nAda Lovelace,Lady Ada\nGrace Hopper,\nAlan Turing,Prof';
    const roster = await parseCsvRoster(makeFile(csv, 'names.csv'));

    expect(roster.names).toEqual(['Ada Lovelace', 'Grace Hopper', 'Alan Turing']);

    const updated = selectNameColumn(roster, 1);

    expect(updated.activeColumnIndex).toBe(1);
    expect(updated.names).toEqual(['Lady Ada', 'Prof']);
    expect(updated.skippedRows).toBe(1);
    expect(updated.participants).toEqual([
      { rowNumber: 2, name: 'Lady Ada', source: 'csv' },
      { rowNumber: 4, name: 'Prof', source: 'csv' },
    ]);
    // Original roster remains immutable
    expect(roster.activeColumnIndex).toBe(0);
  });
});

describe('selectWorkbookSheet', () => {
  it('switches between sheets, re-detects the name column, and re-extracts participants', () => {
    const roster: RosterData = {
      source: 'xlsx',
      sourceLabel: 'event.xlsx',
      fileName: 'event.xlsx',
      fileSize: 1024,
      sheets: [
        {
          name: 'Day 1',
          headerRowIndex: 0,
          headers: [
            { index: 0, label: 'ID', populatedRows: 2 },
            { index: 1, label: 'Full Name', populatedRows: 2 },
          ],
          rows: [
            ['1', 'Ada Lovelace'],
            ['2', 'Grace Hopper'],
          ],
        },
        {
          name: 'Day 2',
          headerRowIndex: 1,
          headers: [
            { index: 0, label: 'Participant', populatedRows: 2 },
            { index: 1, label: 'Branch', populatedRows: 2 },
          ],
          rows: [
            ['Katherine Johnson', 'CS'],
            ['   ', 'IT'],
            ['Alan Turing', 'AI'],
          ],
        },
      ],
      activeSheetIndex: 0,
      activeColumnIndex: 1,
      names: ['Ada Lovelace', 'Grace Hopper'],
      participants: [
        { rowNumber: 2, name: 'Ada Lovelace', source: 'xlsx' },
        { rowNumber: 3, name: 'Grace Hopper', source: 'xlsx' },
      ],
      skippedRows: 0,
    };

    const switched = selectWorkbookSheet(roster, 1);

    expect(switched.activeSheetIndex).toBe(1);
    expect(switched.activeColumnIndex).toBe(0);
    expect(switched.names).toEqual(['Katherine Johnson', 'Alan Turing']);
    expect(switched.skippedRows).toBe(1);
    expect(switched.participants).toEqual([
      { rowNumber: 3, name: 'Katherine Johnson', source: 'xlsx' },
      { rowNumber: 5, name: 'Alan Turing', source: 'xlsx' },
    ]);
  });

  it('throws on an invalid sheet index', () => {
    const roster = buildPostgresRoster(
      { id: 'ev-1', title: 'Empty', event_date: '2026-12-22' },
      [],
    );
    expect(() => selectWorkbookSheet(roster, 0)).toThrow();
  });
});

describe('buildPostgresRoster', () => {
  const event = { id: 'evt-42', title: 'AWS Cloud Day', event_date: '2026-12-22' };

  it('preserves metadata, keeps duplicate full names, trims control chars, and counts skippedRows', () => {
    const rows: PostgresAttendeeRow[] = [
      {
        id: '1',
        student_name: '  Aarav\u0000 Patel  ',
        prn: 'PRN001',
        builder_id: 'aarav-1',
        branch: 'CSE',
        year: '2nd Year',
        college: 'SSPU',
      },
      {
        id: '2',
        student_name: '   ',
        prn: 'PRN002',
        builder_id: null,
        branch: null,
        year: null,
        college: null,
      },
      {
        id: '3',
        student_name: 'Aarav Patel',
        prn: 'PRN003',
        builder_id: 'aarav-2',
        branch: 'IT',
        year: '3rd Year',
        college: 'SSPU',
      },
    ];

    const roster = buildPostgresRoster(event, rows);

    expect(roster.source).toBe('postgres');
    expect(roster.sourceLabel).toBe('AWS Cloud Day');
    expect(roster.eventId).toBe('evt-42');
    expect(roster.eventTitle).toBe('AWS Cloud Day');
    expect(roster.activeSheetIndex).toBe(0);
    expect(roster.activeColumnIndex).toBeNull();
    expect(roster.names).toEqual(['Aarav Patel', 'Aarav Patel']);
    expect(roster.skippedRows).toBe(1);
    expect(roster.participants).toEqual([
      {
        rowNumber: 1,
        name: 'Aarav Patel',
        prn: 'PRN001',
        builderId: 'aarav-1',
        branch: 'CSE',
        year: '2nd Year',
        college: 'SSPU',
        source: 'postgres',
      },
      {
        rowNumber: 3,
        name: 'Aarav Patel',
        prn: 'PRN003',
        builderId: 'aarav-2',
        branch: 'IT',
        year: '3rd Year',
        college: 'SSPU',
        source: 'postgres',
      },
    ]);
  });

  it('handles 0 rows cleanly without throwing', () => {
    const roster = buildPostgresRoster(event, []);

    expect(roster).toEqual({
      source: 'postgres',
      sourceLabel: 'AWS Cloud Day',
      eventId: 'evt-42',
      eventTitle: 'AWS Cloud Day',
      activeSheetIndex: 0,
      activeColumnIndex: null,
      names: [],
      participants: [],
      skippedRows: 0,
    });
  });

  it('enforces MAX_ATTENDEES limit', () => {
    const rows: PostgresAttendeeRow[] = Array.from({ length: MAX_ATTENDEES + 1 }, (_, i) => ({
      id: String(i),
      student_name: `Student ${i + 1}`,
      prn: null,
      builder_id: null,
      branch: null,
      year: null,
      college: null,
    }));

    expect(() => buildPostgresRoster(event, rows)).toThrow(/1,?000/);
  });
});

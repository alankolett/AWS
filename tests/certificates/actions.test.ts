import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCookies = vi.hoisted(() => vi.fn());
const mockCreateServerClient = vi.hoisted(() => vi.fn());
const mockCreateClient = vi.hoisted(() => vi.fn());

vi.mock('next/headers', () => ({
  cookies: mockCookies,
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: mockCreateServerClient,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

import {
  fetchEventAttendanceRosterAction,
  getCertificateEventsAction,
} from '@/app/actions/certificates';

interface QueryResult<T = unknown> {
  data: T;
  error: { message: string } | null;
}

interface MockTableConfig {
  selectResult?: QueryResult;
  resolveSelect?: (record: RecordedCall) => QueryResult;
  singleResult?: QueryResult;
  maybeSingleResult?: QueryResult;
}

interface RecordedCall {
  table: string;
  selectCols?: string;
  eqCalls: Array<[string, unknown]>;
  inCalls: Array<[string, unknown[]]>;
  rangeCalls: Array<[number, number]>;
  orderCalls: Array<[string, { ascending?: boolean } | undefined]>;
}

function createMockSupabaseClient(options: {
  user?: { id: string } | null;
  authError?: { message: string } | null;
  tables?: Record<string, MockTableConfig>;
}) {
  const calls: RecordedCall[] = [];
  const tables = options.tables ?? {};

  const client = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: options.user ?? null },
        error: options.authError ?? null,
      }),
    },
    from: vi.fn((table: string) => {
      const record: RecordedCall = {
        table,
        eqCalls: [],
        inCalls: [],
        rangeCalls: [],
        orderCalls: [],
      };
      calls.push(record);
      const config = tables[table] ?? {};
      const getResult = (): QueryResult =>
        config.resolveSelect
          ? config.resolveSelect(record)
          : (config.selectResult ?? { data: [], error: null });

      const builder = {
        select: vi.fn((cols: string) => {
          record.selectCols = cols;
          return builder;
        }),
        eq: vi.fn((col: string, val: unknown) => {
          record.eqCalls.push([col, val]);
          return builder;
        }),
        in: vi.fn((col: string, vals: unknown[]) => {
          record.inCalls.push([col, vals]);
          return builder;
        }),
        range: vi.fn((from: number, to: number) => {
          record.rangeCalls.push([from, to]);
          return builder;
        }),
        order: vi.fn((col: string, opts?: { ascending?: boolean }) => {
          record.orderCalls.push([col, opts]);
          return builder;
        }),
        single: vi.fn().mockImplementation(() => Promise.resolve(config.singleResult ?? getResult())),
        maybeSingle: vi
          .fn()
          .mockImplementation(() => Promise.resolve(config.maybeSingleResult ?? getResult())),
        then: (
          onfulfilled?: (value: QueryResult) => unknown,
          onrejected?: (reason: unknown) => unknown
        ) => Promise.resolve(getResult()).then(onfulfilled, onrejected),
      };

      return builder;
    }),
  };

  return { client, calls };
}

function setupSession(role: 'admin' | 'member' | 'student' | null, authenticated = true) {
  const session = createMockSupabaseClient({
    user: authenticated ? { id: 'user-1' } : null,
    authError: authenticated ? null : { message: 'Not authenticated' },
    tables: {
      profiles: {
        singleResult: {
          data: role ? { id: 'user-1', role } : null,
          error: role ? null : { message: 'Not found' },
        },
      },
    },
  });
  mockCreateServerClient.mockReturnValue(session.client);
  return session;
}

describe('certificate server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    mockCookies.mockReturnValue({
      getAll: vi.fn().mockReturnValue([]),
      set: vi.fn(),
    });
  });

  describe('authorization', () => {
    it('blocks unauthenticated callers on both actions without querying admin client', async () => {
      setupSession(null, false);
      const admin = createMockSupabaseClient({});
      mockCreateClient.mockReturnValue(admin.client);

      const eventsRes = await getCertificateEventsAction();
      expect(eventsRes.events).toEqual([]);
      expect(eventsRes.error).toMatch(/unauthorized/i);

      const rosterRes = await fetchEventAttendanceRosterAction('evt-1');
      expect(rosterRes.rows).toEqual([]);
      expect(rosterRes.error).toMatch(/unauthorized/i);

      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('blocks student role on both actions without querying admin client', async () => {
      setupSession('student');
      const admin = createMockSupabaseClient({});
      mockCreateClient.mockReturnValue(admin.client);

      const eventsRes = await getCertificateEventsAction();
      expect(eventsRes.events).toEqual([]);
      expect(eventsRes.error).toMatch(/forbidden/i);

      const rosterRes = await fetchEventAttendanceRosterAction('evt-1');
      expect(rosterRes.rows).toEqual([]);
      expect(rosterRes.error).toMatch(/forbidden/i);

      expect(mockCreateClient).not.toHaveBeenCalled();
    });
  });

  describe('getCertificateEventsAction', () => {
    it('allows member role and returns events with accurate scan counts including 0', async () => {
      setupSession('member');
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            selectResult: {
              data: [
                {
                  id: 'evt-new',
                  title: 'AWS Cloud Day',
                  event_date: '2026-11-10',
                  type: 'workshop',
                  is_past: false,
                },
                {
                  id: 'evt-empty',
                  title: 'Serverless Jam',
                  event_date: '2026-10-01',
                  type: 'meetup',
                  is_past: true,
                },
              ],
              error: null,
            },
          },
          event_attendance: {
            selectResult: {
              data: [{ event_id: 'evt-new' }, { event_id: 'evt-new' }, { event_id: 'evt-other' }],
              error: null,
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await getCertificateEventsAction();

      expect(result.error).toBeUndefined();
      expect(result.events).toEqual([
        {
          id: 'evt-new',
          title: 'AWS Cloud Day',
          event_date: '2026-11-10',
          type: 'workshop',
          is_past: false,
          attendanceCount: 2,
        },
        {
          id: 'evt-empty',
          title: 'Serverless Jam',
          event_date: '2026-10-01',
          type: 'meetup',
          is_past: true,
          attendanceCount: 0,
        },
      ]);

      const eventsCall = admin.calls.find((c) => c.table === 'events');
      expect(eventsCall?.selectCols).toBe('id, title, event_date, type, is_past');
      expect(eventsCall?.orderCalls).toEqual([['event_date', { ascending: false }]]);

      const attendanceCall = admin.calls.find((c) => c.table === 'event_attendance');
      expect(attendanceCall?.selectCols).toBe('event_id');
    });

    it('returns DB error cleanly when events query fails', async () => {
      setupSession('admin');
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            selectResult: {
              data: null,
              error: { message: 'events query failed' },
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await getCertificateEventsAction();
      expect(result).toEqual({ events: [], error: 'events query failed' });
    });

    it('returns DB error cleanly when event_attendance count query fails', async () => {
      setupSession('admin');
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            selectResult: {
              data: [
                {
                  id: 'evt-1',
                  title: 'Test Event',
                  event_date: '2026-11-10',
                  type: 'workshop',
                  is_past: false,
                },
              ],
              error: null,
            },
          },
          event_attendance: {
            selectResult: {
              data: null,
              error: { message: 'attendance query failed' },
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await getCertificateEventsAction();
      expect(result).toEqual({ events: [], error: 'attendance query failed' });
    });

    it('paginates event_attendance in 1,000-row chunks so counts never truncate', async () => {
      setupSession('admin');
      const allRows = [
        ...Array.from({ length: 1000 }, () => ({ event_id: 'evt-big' })),
        ...Array.from({ length: 250 }, () => ({ event_id: 'evt-big' })),
        ...Array.from({ length: 5 }, () => ({ event_id: 'evt-small' })),
      ];
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            selectResult: {
              data: [
                {
                  id: 'evt-big',
                  title: 'Summit',
                  event_date: '2026-12-01',
                  type: 'workshop',
                  is_past: false,
                },
                {
                  id: 'evt-small',
                  title: 'Meetup',
                  event_date: '2026-11-01',
                  type: 'meetup',
                  is_past: true,
                },
              ],
              error: null,
            },
          },
          event_attendance: {
            resolveSelect: (record) => {
              const [from, to] = record.rangeCalls[0] ?? [0, 999];
              return { data: allRows.slice(from, to + 1), error: null };
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await getCertificateEventsAction();
      expect(result.error).toBeUndefined();
      expect(result.events).toEqual([
        expect.objectContaining({ id: 'evt-big', attendanceCount: 1250 }),
        expect.objectContaining({ id: 'evt-small', attendanceCount: 5 }),
      ]);

      const attendanceCalls = admin.calls.filter((c) => c.table === 'event_attendance');
      expect(attendanceCalls.map((c) => c.rangeCalls[0])).toEqual([
        [0, 999],
        [1000, 1999],
      ]);
    });
  });

  describe('fetchEventAttendanceRosterAction', () => {
    it('rejects non-string eventId without throwing or querying the database', async () => {
      setupSession('admin');
      const admin = createMockSupabaseClient({});
      mockCreateClient.mockReturnValue(admin.client);

      const nullRes = await fetchEventAttendanceRosterAction(null as unknown as string);
      expect(nullRes.rows).toEqual([]);
      expect(nullRes.error).toMatch(/event/i);

      const numRes = await fetchEventAttendanceRosterAction(123 as unknown as string);
      expect(numRes.rows).toEqual([]);
      expect(numRes.error).toMatch(/event/i);

      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('rejects blank eventId without querying the database', async () => {
      setupSession('admin');
      const admin = createMockSupabaseClient({});
      mockCreateClient.mockReturnValue(admin.client);

      const emptyRes = await fetchEventAttendanceRosterAction('');
      expect(emptyRes.rows).toEqual([]);
      expect(emptyRes.error).toMatch(/event/i);

      const whitespaceRes = await fetchEventAttendanceRosterAction('   ');
      expect(whitespaceRes.rows).toEqual([]);
      expect(whitespaceRes.error).toMatch(/event/i);

      expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it('returns a clear error when event does not exist', async () => {
      setupSession('admin');
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: { data: null, error: null },
            maybeSingleResult: { data: null, error: null },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction('missing-event');
      expect(result.event).toBeUndefined();
      expect(result.rows).toEqual([]);
      expect(result.error).toMatch(/not found/i);
    });

    it('returns empty rows with attendanceCount 0 and no error when event has no scans', async () => {
      setupSession('member');
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: {
              data: {
                id: 'evt-empty',
                title: 'Quiet Meetup',
                event_date: '2026-11-01',
                type: 'meetup',
                is_past: true,
              },
              error: null,
            },
            maybeSingleResult: {
              data: {
                id: 'evt-empty',
                title: 'Quiet Meetup',
                event_date: '2026-11-01',
                type: 'meetup',
                is_past: true,
              },
              error: null,
            },
          },
          event_attendance: {
            selectResult: { data: [], error: null },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction('evt-empty');
      expect(result.error).toBeUndefined();
      expect(result.rows).toEqual([]);
      expect(result.event).toEqual({
        id: 'evt-empty',
        title: 'Quiet Meetup',
        event_date: '2026-11-01',
        type: 'meetup',
        is_past: true,
        attendanceCount: 0,
      });
    });

    it('enriches rows from attendee_users with profiles fallback and excludes emails/passwords', async () => {
      setupSession('admin');
      const eventRecord = {
        id: 'evt-1',
        title: 'GenAI Bootcamp',
        event_date: '2026-12-01',
        type: 'workshop',
        is_past: false,
      };
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: { data: eventRecord, error: null },
            maybeSingleResult: { data: eventRecord, error: null },
          },
          event_attendance: {
            selectResult: {
              data: [
                {
                  id: 'att-1',
                  user_id: 'u-1',
                  prn: 'PRN001',
                  builder_id: 'BLD-1',
                  student_name: 'Stale Name',
                  college: 'Old College',
                  branch: 'Old Branch',
                  year: '1st Year',
                  scanned_at: '2026-12-01T09:00:00Z',
                  email: 'leak@example.com',
                  password: 'secret',
                },
                {
                  id: 'att-2',
                  user_id: 'u-missing',
                  prn: 'N/A',
                  builder_id: '  BLD-2  ',
                  student_name: 'Scan Fallback Name',
                  college: 'Scan College',
                  branch: 'Scan Branch',
                  year: '2nd Year',
                  scanned_at: '2026-12-01T09:05:00Z',
                },
                {
                  id: 'att-3',
                  user_id: 'u-prof',
                  prn: 'PRN003',
                  builder_id: 'BLD-3',
                  student_name: 'Old Member Name',
                  college: null,
                  branch: null,
                  year: null,
                  scanned_at: '2026-12-01T09:10:00Z',
                },
              ],
              error: null,
            },
          },
          attendee_users: {
            selectResult: {
              data: [
                {
                  id: 'u-1',
                  full_name: 'Ada Lovelace',
                  college: 'SSPU',
                  prn: 'PRN001',
                  branch: 'CS & IT',
                  year: '3rd Year',
                  builder_id: 'bld-1',
                  email: 'ada@example.com',
                },
                {
                  id: 'u-2',
                  full_name: '   ',
                  college: 'SSPU Pune',
                  prn: 'N/A',
                  branch: 'AI & ML',
                  year: '4th Year',
                  builder_id: 'bld-2',
                },
              ],
              error: null,
            },
          },
          profiles: {
            selectResult: {
              data: [
                {
                  id: 'u-prof',
                  full_name: 'Grace Hopper',
                  college: 'Symbiosis Skills University',
                  prn: 'PRN003',
                  branch: 'Computer Science',
                  year: '4th Year',
                  builder_id: 'bld-3',
                  email: 'grace@example.com',
                },
              ],
              error: null,
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction(' evt-1 ');

      expect(result.error).toBeUndefined();
      expect(result.event).toEqual({
        ...eventRecord,
        attendanceCount: 3,
      });
      expect(result.rows).toEqual([
        {
          id: 'att-1',
          student_name: 'Ada Lovelace',
          prn: 'PRN001',
          builder_id: 'bld-1',
          branch: 'CS & IT',
          year: '3rd Year',
          college: 'SSPU',
          scanned_at: '2026-12-01T09:00:00Z',
        },
        {
          id: 'att-2',
          student_name: 'Scan Fallback Name',
          prn: 'N/A',
          builder_id: 'bld-2',
          branch: 'AI & ML',
          year: '4th Year',
          college: 'SSPU Pune',
          scanned_at: '2026-12-01T09:05:00Z',
        },
        {
          id: 'att-3',
          student_name: 'Grace Hopper',
          prn: 'PRN003',
          builder_id: 'bld-3',
          branch: 'Computer Science',
          year: '4th Year',
          college: 'Symbiosis Skills University',
          scanned_at: '2026-12-01T09:10:00Z',
        },
      ]);

      for (const row of result.rows) {
        expect('email' in row).toBe(false);
        expect('password' in row).toBe(false);
      }

      const attendanceCall = admin.calls.find((c) => c.table === 'event_attendance');
      expect(attendanceCall?.eqCalls).toEqual([['event_id', 'evt-1']]);
      expect(attendanceCall?.orderCalls).toEqual([['scanned_at', { ascending: true }]]);
      expect(attendanceCall?.rangeCalls).toEqual([[0, 1000]]);

      const attendeeCalls = admin.calls.filter((c) => c.table === 'attendee_users');
      expect(attendeeCalls.some((c) => c.inCalls.length > 0)).toBe(true);
      const prnInCall = attendeeCalls.find((c) => c.inCalls[0]?.[0] === 'prn');
      expect(prnInCall?.inCalls[0]?.[1]).toEqual(
        expect.arrayContaining(['PRN001', 'prn001', 'PRN003', 'prn003']),
      );
      const builderInCall = attendeeCalls.find((c) => c.inCalls[0]?.[0] === 'builder_id');
      expect(builderInCall?.inCalls[0]?.[1]).toEqual(
        expect.arrayContaining(['bld-1', 'BLD-1', 'bld-2', 'BLD-2', 'bld-3', 'BLD-3']),
      );
    });

    it('rejects events with more than 1,000 attendance records', async () => {
      setupSession('admin');
      const eventRecord = {
        id: 'evt-huge',
        title: 'Mega Conf',
        event_date: '2026-12-01',
        type: 'conference',
        is_past: false,
      };
      const rows1001 = Array.from({ length: 1001 }, (_, i) => ({
        id: `att-${i}`,
        user_id: `u-${i}`,
        prn: null,
        builder_id: null,
        student_name: `Attendee ${i}`,
        college: null,
        branch: null,
        year: null,
        scanned_at: '2026-12-01T09:00:00Z',
      }));
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: { data: eventRecord, error: null },
            maybeSingleResult: { data: eventRecord, error: null },
          },
          event_attendance: {
            selectResult: { data: rows1001, error: null },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction('evt-huge');
      expect(result.rows).toEqual([]);
      expect(result.error).toBe(
        'This event has more than 1,000 attendance records; batching above 1,000 is not supported yet.'
      );
      expect(admin.calls.find((c) => c.table === 'event_attendance')?.rangeCalls).toEqual([
        [0, 1000],
      ]);
      expect(admin.calls.some((c) => c.table === 'attendee_users')).toBe(false);
    });

    it('surfaces enrichment query errors instead of silently falling back', async () => {
      setupSession('admin');
      const eventRecord = {
        id: 'evt-err',
        title: 'Err Workshop',
        event_date: '2026-12-01',
        type: 'workshop',
        is_past: false,
      };
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: { data: eventRecord, error: null },
            maybeSingleResult: { data: eventRecord, error: null },
          },
          event_attendance: {
            selectResult: {
              data: [
                {
                  id: 'att-1',
                  user_id: 'u-1',
                  prn: null,
                  builder_id: null,
                  student_name: 'Stale Name',
                  college: null,
                  branch: null,
                  year: null,
                  scanned_at: '2026-12-01T09:00:00Z',
                },
              ],
              error: null,
            },
          },
          attendee_users: {
            selectResult: { data: null, error: { message: 'attendee_users unavailable' } },
          },
          profiles: {
            selectResult: { data: [], error: null },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction('evt-err');
      expect(result).toEqual({ rows: [], error: 'attendee_users unavailable' });
    });

    it('prevents namespace collisions and prefers exact user_id in profiles over weaker attendee_users builder_id match', async () => {
      setupSession('admin');
      const eventRecord = {
        id: 'evt-prec',
        title: 'Precedence Test',
        event_date: '2026-12-01',
        type: 'workshop',
        is_past: false,
      };
      const admin = createMockSupabaseClient({
        tables: {
          events: {
            singleResult: { data: eventRecord, error: null },
            maybeSingleResult: { data: eventRecord, error: null },
          },
          event_attendance: {
            selectResult: {
              data: [
                {
                  id: 'att-collision',
                  user_id: 'u-unknown',
                  prn: '  abc123  ',
                  builder_id: null,
                  student_name: 'Fallback Student',
                  college: null,
                  branch: null,
                  year: null,
                  scanned_at: '2026-12-01T09:00:00Z',
                },
                {
                  id: 'att-strength',
                  user_id: 'u-profile-exact',
                  prn: 'N/A',
                  builder_id: 'SHARED-BLD',
                  student_name: 'Scan Name',
                  college: null,
                  branch: null,
                  year: null,
                  scanned_at: '2026-12-01T09:05:00Z',
                },
              ],
              error: null,
            },
          },
          attendee_users: {
            selectResult: {
              data: [
                {
                  id: 'u-wrong-builder',
                  full_name: 'Wrong Builder Collision',
                  college: 'Wrong College',
                  prn: 'DIFFERENT',
                  branch: 'Other',
                  year: '1st Year',
                  builder_id: 'abc123',
                },
                {
                  id: 'u-right-prn',
                  full_name: 'Right PRN Student',
                  college: 'SSPU',
                  prn: 'ABC123',
                  branch: 'CS',
                  year: '2nd Year',
                  builder_id: 'bld-right',
                },
                {
                  id: 'u-weak-attendee',
                  full_name: 'Weak Builder Match',
                  college: 'Other College',
                  prn: 'n/a ',
                  branch: 'ECE',
                  year: '1st Year',
                  builder_id: 'shared-bld',
                },
              ],
              error: null,
            },
          },
          profiles: {
            selectResult: {
              data: [
                {
                  id: 'u-profile-exact',
                  full_name: 'Exact Profile Member',
                  college: 'SSPU',
                  prn: 'PROF001',
                  branch: 'CS & IT',
                  year: '4th Year',
                  builder_id: 'prof-bld',
                },
              ],
              error: null,
            },
          },
        },
      });
      mockCreateClient.mockReturnValue(admin.client);

      const result = await fetchEventAttendanceRosterAction('evt-prec');
      expect(result.error).toBeUndefined();
      expect(result.rows).toEqual([
        expect.objectContaining({
          id: 'att-collision',
          student_name: 'Right PRN Student',
          prn: 'ABC123',
          builder_id: 'bld-right',
        }),
        expect.objectContaining({
          id: 'att-strength',
          student_name: 'Exact Profile Member',
          prn: 'PROF001',
          builder_id: 'prof-bld',
        }),
      ]);
    });
  });
});

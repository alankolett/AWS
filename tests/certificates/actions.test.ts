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
  singleResult?: QueryResult;
  maybeSingleResult?: QueryResult;
}

interface RecordedCall {
  table: string;
  selectCols?: string;
  eqCalls: Array<[string, unknown]>;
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
        orderCalls: [],
      };
      calls.push(record);
      const config = tables[table] ?? {};
      const defaultResult: QueryResult = config.selectResult ?? { data: [], error: null };

      const builder = {
        select: vi.fn((cols: string) => {
          record.selectCols = cols;
          return builder;
        }),
        eq: vi.fn((col: string, val: unknown) => {
          record.eqCalls.push([col, val]);
          return builder;
        }),
        order: vi.fn((col: string, opts?: { ascending?: boolean }) => {
          record.orderCalls.push([col, opts]);
          return builder;
        }),
        single: vi.fn().mockResolvedValue(config.singleResult ?? defaultResult),
        maybeSingle: vi.fn().mockResolvedValue(config.maybeSingleResult ?? defaultResult),
        then: (
          onfulfilled?: (value: QueryResult) => unknown,
          onrejected?: (reason: unknown) => unknown
        ) => Promise.resolve(defaultResult).then(onfulfilled, onrejected),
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
  });

  describe('fetchEventAttendanceRosterAction', () => {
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
          builder_id: 'BLD-1',
          branch: 'CS & IT',
          year: '3rd Year',
          college: 'SSPU',
          scanned_at: '2026-12-01T09:00:00Z',
        },
        {
          id: 'att-2',
          student_name: 'Scan Fallback Name',
          prn: 'N/A',
          builder_id: '  BLD-2  ',
          branch: 'AI & ML',
          year: '4th Year',
          college: 'SSPU Pune',
          scanned_at: '2026-12-01T09:05:00Z',
        },
        {
          id: 'att-3',
          student_name: 'Grace Hopper',
          prn: 'PRN003',
          builder_id: 'BLD-3',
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
    });
  });
});

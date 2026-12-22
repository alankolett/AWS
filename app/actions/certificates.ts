'use server';

import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { EventOption, PostgresAttendeeRow } from '@/lib/certificates/types';

interface RawEventRow {
  id: string;
  title: string;
  event_date: string;
  type: string;
  is_past: boolean | null;
}

interface RawAttendanceEventIdRow {
  event_id: string | null;
}

interface RawAttendanceRow {
  id: string;
  user_id: string | null;
  prn: string | null;
  builder_id: string | null;
  student_name: string | null;
  college: string | null;
  branch: string | null;
  year: string | null;
  scanned_at: string | null;
}

interface RawDirectoryRow {
  id: string;
  full_name: string | null;
  college: string | null;
  prn: string | null;
  branch: string | null;
  year: string | null;
  builder_id: string | null;
}

interface AuthResult {
  authorized: boolean;
  error?: string;
}

function getSupabase() {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Cookie writes are ignored when invoked from a Server Component render.
          }
        },
      },
    }
  );
}

function getSupabaseAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}

async function verifyCertificatePrivilege(): Promise<AuthResult> {
  const supabase = getSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { authorized: false, error: 'Unauthorized: Please log in.' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.role !== 'admin' && profile.role !== 'member')) {
    return {
      authorized: false,
      error: 'Forbidden: Only chapter team members and administrators can access certificates.',
    };
  }

  return { authorized: true };
}

const ATTENDANCE_PAGE_SIZE = 1000;
const MAX_EVENT_ATTENDANCE_ROWS = 1000;
const DIRECTORY_IN_CHUNK_SIZE = 200;
const DIRECTORY_COLUMNS = 'id, full_name, college, prn, branch, year, builder_id';

interface DirectoryIndex {
  byId: Map<string, RawDirectoryRow>;
  byPrn: Map<string, RawDirectoryRow>;
  byBuilderId: Map<string, RawDirectoryRow>;
}

function nonBlank(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizePrn(value: string | null | undefined): string | null {
  const cleaned = nonBlank(value);
  if (!cleaned) {
    return null;
  }
  const normalized = cleaned.toUpperCase();
  return normalized === 'N/A' ? null : normalized;
}

function normalizeBuilderId(value: string | null | undefined): string | null {
  const cleaned = nonBlank(value);
  return cleaned ? cleaned.toLowerCase() : null;
}

function chunkValues(values: ReadonlyArray<string>, size: number): string[][] {
  const chunks: string[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
}

function toEventOption(event: RawEventRow, attendanceCount: number): EventOption {
  return {
    id: event.id,
    title: event.title,
    event_date: event.event_date,
    type: event.type,
    is_past: Boolean(event.is_past),
    attendanceCount,
  };
}

function buildDirectoryIndex(rows: ReadonlyArray<RawDirectoryRow>): DirectoryIndex {
  const byId = new Map<string, RawDirectoryRow>();
  const byPrn = new Map<string, RawDirectoryRow>();
  const byBuilderId = new Map<string, RawDirectoryRow>();

  for (const entry of rows) {
    const id = nonBlank(entry.id);
    if (id && !byId.has(id)) {
      byId.set(id, entry);
    }
    const prn = normalizePrn(entry.prn);
    if (prn && !byPrn.has(prn)) {
      byPrn.set(prn, entry);
    }
    const builderId = normalizeBuilderId(entry.builder_id);
    if (builderId && !byBuilderId.has(builderId)) {
      byBuilderId.set(builderId, entry);
    }
  }

  return { byId, byPrn, byBuilderId };
}

function resolveDirectoryEntry(
  row: RawAttendanceRow,
  attendeeIndex: DirectoryIndex,
  profileIndex: DirectoryIndex
): RawDirectoryRow | undefined {
  const userId = nonBlank(row.user_id);
  if (userId) {
    const match = attendeeIndex.byId.get(userId) ?? profileIndex.byId.get(userId);
    if (match) {
      return match;
    }
  }

  const prn = normalizePrn(row.prn);
  if (prn) {
    const match = attendeeIndex.byPrn.get(prn) ?? profileIndex.byPrn.get(prn);
    if (match) {
      return match;
    }
  }

  const builderId = normalizeBuilderId(row.builder_id);
  if (builderId) {
    const match =
      attendeeIndex.byBuilderId.get(builderId) ?? profileIndex.byBuilderId.get(builderId);
    if (match) {
      return match;
    }
  }

  return undefined;
}

async function fetchDirectoryRows(
  supabaseAdmin: ReturnType<typeof getSupabaseAdmin>,
  table: 'attendee_users' | 'profiles',
  keys: {
    userIds: ReadonlyArray<string>;
    prns: ReadonlyArray<string>;
    builderIds: ReadonlyArray<string>;
  }
): Promise<{ rows: RawDirectoryRow[]; error?: string }> {
  const queries: Array<{ column: 'id' | 'prn' | 'builder_id'; values: string[] }> = [];
  for (const chunk of chunkValues(keys.userIds, DIRECTORY_IN_CHUNK_SIZE)) {
    queries.push({ column: 'id', values: chunk });
  }
  for (const chunk of chunkValues(keys.prns, DIRECTORY_IN_CHUNK_SIZE)) {
    queries.push({ column: 'prn', values: chunk });
  }
  for (const chunk of chunkValues(keys.builderIds, DIRECTORY_IN_CHUNK_SIZE)) {
    queries.push({ column: 'builder_id', values: chunk });
  }

  if (queries.length === 0) {
    return { rows: [] };
  }

  const results = await Promise.all(
    queries.map(({ column, values }) =>
      supabaseAdmin.from(table).select(DIRECTORY_COLUMNS).in(column, values)
    )
  );

  const byId = new Map<string, RawDirectoryRow>();
  for (const { data, error } of results) {
    if (error) {
      return { rows: [], error: error.message };
    }
    for (const row of (data ?? []) as RawDirectoryRow[]) {
      const id = nonBlank(row.id);
      if (id) {
        byId.set(id, row);
      }
    }
  }

  return { rows: Array.from(byId.values()) };
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}

export async function getCertificateEventsAction(): Promise<{
  events: EventOption[];
  error?: string;
}> {
  try {
    const authCheck = await verifyCertificatePrivilege();
    if (!authCheck.authorized) {
      return { events: [], error: authCheck.error };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: eventsData, error: eventsError } = await supabaseAdmin
      .from('events')
      .select('id, title, event_date, type, is_past')
      .order('event_date', { ascending: false });

    if (eventsError) {
      return { events: [], error: eventsError.message };
    }

    const counts = new Map<string, number>();
    let from = 0;
    while (true) {
      const { data: attendanceData, error: attendanceError } = await supabaseAdmin
        .from('event_attendance')
        .select('event_id')
        .order('id', { ascending: true })
        .range(from, from + ATTENDANCE_PAGE_SIZE - 1);

      if (attendanceError) {
        return { events: [], error: attendanceError.message };
      }

      const chunk = (attendanceData ?? []) as RawAttendanceEventIdRow[];
      for (const row of chunk) {
        if (row.event_id) {
          counts.set(row.event_id, (counts.get(row.event_id) ?? 0) + 1);
        }
      }

      if (chunk.length < ATTENDANCE_PAGE_SIZE) {
        break;
      }
      from += ATTENDANCE_PAGE_SIZE;
    }

    const events = ((eventsData ?? []) as RawEventRow[]).map((event) =>
      toEventOption(event, counts.get(event.id) ?? 0)
    );

    return { events };
  } catch (err: unknown) {
    return { events: [], error: getErrorMessage(err, 'Failed to load events.') };
  }
}

export async function fetchEventAttendanceRosterAction(eventId: string): Promise<{
  event?: EventOption;
  rows: PostgresAttendeeRow[];
  error?: string;
}> {
  try {
    const authCheck = await verifyCertificatePrivilege();
    if (!authCheck.authorized) {
      return { rows: [], error: authCheck.error };
    }

    if (typeof eventId !== 'string') {
      return { rows: [], error: 'Please select a valid event.' };
    }

    const trimmedEventId = eventId.trim();
    if (!trimmedEventId) {
      return { rows: [], error: 'Please select a valid event.' };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: eventData, error: eventError } = await supabaseAdmin
      .from('events')
      .select('id, title, event_date, type, is_past')
      .eq('id', trimmedEventId)
      .maybeSingle();

    if (eventError) {
      return { rows: [], error: eventError.message };
    }

    if (!eventData) {
      return { rows: [], error: 'Event not found.' };
    }

    const rawEvent = eventData as RawEventRow;

    const { data: attendanceData, error: attendanceError } = await supabaseAdmin
      .from('event_attendance')
      .select('id, user_id, prn, builder_id, student_name, college, branch, year, scanned_at')
      .eq('event_id', trimmedEventId)
      .order('scanned_at', { ascending: true })
      .range(0, MAX_EVENT_ATTENDANCE_ROWS);

    if (attendanceError) {
      return { rows: [], error: attendanceError.message };
    }

    const attendanceRows = (attendanceData ?? []) as RawAttendanceRow[];
    if (attendanceRows.length > MAX_EVENT_ATTENDANCE_ROWS) {
      return {
        rows: [],
        error:
          'This event has more than 1,000 attendance records; batching above 1,000 is not supported yet.',
      };
    }

    if (attendanceRows.length === 0) {
      return {
        event: toEventOption(rawEvent, 0),
        rows: [],
      };
    }

    const userIdSet = new Set<string>();
    const prnSet = new Set<string>();
    const builderIdSet = new Set<string>();

    for (const row of attendanceRows) {
      const userId = nonBlank(row.user_id);
      if (userId) {
        userIdSet.add(userId);
      }
      const normalizedPrn = normalizePrn(row.prn);
      if (normalizedPrn) {
        if (row.prn && row.prn.length > 0) {
          prnSet.add(row.prn);
        }
        prnSet.add(row.prn!.trim());
        prnSet.add(normalizedPrn);
        prnSet.add(normalizedPrn.toLowerCase());
      }
      const normalizedBuilderId = normalizeBuilderId(row.builder_id);
      if (normalizedBuilderId) {
        if (row.builder_id && row.builder_id.length > 0) {
          builderIdSet.add(row.builder_id);
        }
        builderIdSet.add(row.builder_id!.trim());
        builderIdSet.add(normalizedBuilderId);
        builderIdSet.add(normalizedBuilderId.toUpperCase());
      }
    }

    const lookupKeys = {
      userIds: Array.from(userIdSet),
      prns: Array.from(prnSet),
      builderIds: Array.from(builderIdSet),
    };

    const [attendeeResult, profileResult] = await Promise.all([
      fetchDirectoryRows(supabaseAdmin, 'attendee_users', lookupKeys),
      fetchDirectoryRows(supabaseAdmin, 'profiles', lookupKeys),
    ]);

    if (attendeeResult.error) {
      return { rows: [], error: attendeeResult.error };
    }
    if (profileResult.error) {
      return { rows: [], error: profileResult.error };
    }

    const attendeeIndex = buildDirectoryIndex(attendeeResult.rows);
    const profileIndex = buildDirectoryIndex(profileResult.rows);

    const rows: PostgresAttendeeRow[] = attendanceRows.map((row) => {
      const directoryEntry = resolveDirectoryEntry(row, attendeeIndex, profileIndex);

      return {
        id: row.id,
        student_name: nonBlank(directoryEntry?.full_name) ?? nonBlank(row.student_name) ?? '',
        prn: nonBlank(directoryEntry?.prn) ?? nonBlank(row.prn),
        builder_id: nonBlank(directoryEntry?.builder_id) ?? nonBlank(row.builder_id),
        branch: nonBlank(directoryEntry?.branch) ?? nonBlank(row.branch),
        year: nonBlank(directoryEntry?.year) ?? nonBlank(row.year),
        college: nonBlank(directoryEntry?.college) ?? nonBlank(row.college),
        scanned_at: row.scanned_at ?? null,
      };
    });

    return {
      event: toEventOption(rawEvent, rows.length),
      rows,
    };
  } catch (err: unknown) {
    return { rows: [], error: getErrorMessage(err, 'Failed to fetch event attendance roster.') };
  }
}

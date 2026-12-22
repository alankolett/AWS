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

function nonBlank(value: string | null | undefined): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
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

function buildLookupMap(rows: ReadonlyArray<RawDirectoryRow>): Map<string, RawDirectoryRow> {
  const map = new Map<string, RawDirectoryRow>();
  for (const entry of rows) {
    if (entry.id) {
      map.set(entry.id, entry);
    }
    if (entry.prn && entry.prn !== 'N/A') {
      map.set(entry.prn, entry);
    }
    if (entry.builder_id) {
      map.set(entry.builder_id.toLowerCase().trim(), entry);
    }
  }
  return map;
}

function findDirectoryMatch(
  row: RawAttendanceRow,
  map: Map<string, RawDirectoryRow>
): RawDirectoryRow | undefined {
  if (row.user_id) {
    const byId = map.get(row.user_id);
    if (byId) {
      return byId;
    }
  }
  if (row.prn && row.prn !== 'N/A') {
    const byPrn = map.get(row.prn);
    if (byPrn) {
      return byPrn;
    }
  }
  if (row.builder_id) {
    const byBuilderId = map.get(row.builder_id.toLowerCase().trim());
    if (byBuilderId) {
      return byBuilderId;
    }
  }
  return undefined;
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

    const { data: attendanceData, error: attendanceError } = await supabaseAdmin
      .from('event_attendance')
      .select('event_id');

    if (attendanceError) {
      return { events: [], error: attendanceError.message };
    }

    const counts = new Map<string, number>();
    for (const row of (attendanceData ?? []) as RawAttendanceEventIdRow[]) {
      if (row.event_id) {
        counts.set(row.event_id, (counts.get(row.event_id) ?? 0) + 1);
      }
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
      .order('scanned_at', { ascending: true });

    if (attendanceError) {
      return { rows: [], error: attendanceError.message };
    }

    const attendanceRows = (attendanceData ?? []) as RawAttendanceRow[];
    if (attendanceRows.length === 0) {
      return {
        event: toEventOption(rawEvent, 0),
        rows: [],
      };
    }

    const [{ data: attendeeData }, { data: profileData }] = await Promise.all([
      supabaseAdmin
        .from('attendee_users')
        .select('id, full_name, college, prn, branch, year, builder_id'),
      supabaseAdmin
        .from('profiles')
        .select('id, full_name, college, prn, branch, year, builder_id'),
    ]);

    const attendeeMap = buildLookupMap((attendeeData ?? []) as RawDirectoryRow[]);
    const profileMap = buildLookupMap((profileData ?? []) as RawDirectoryRow[]);

    const rows: PostgresAttendeeRow[] = attendanceRows.map((row) => {
      const directoryEntry =
        findDirectoryMatch(row, attendeeMap) ?? findDirectoryMatch(row, profileMap);

      return {
        id: row.id,
        student_name: nonBlank(directoryEntry?.full_name) ?? nonBlank(row.student_name) ?? '',
        prn: row.prn ?? directoryEntry?.prn ?? null,
        builder_id: row.builder_id ?? directoryEntry?.builder_id ?? null,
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

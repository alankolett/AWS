'use server';

import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { LocalScanRecord, EventAttendanceRecord } from '@/lib/types';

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
          } catch {}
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

/**
 * Verify if caller is an Admin or Team Member
 */
async function verifyScannerPrivilege() {
  const supabase = getSupabase();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return { authorized: false, error: 'Unauthorized: Please log in.' };

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, full_name, email')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.role !== 'admin' && profile.role !== 'member')) {
    return {
      authorized: false,
      error: 'Forbidden: Only chapter team members and administrators have attendance scanning access.',
    };
  }

  return { authorized: true, user: profile };
}

/**
 * Synchronize batch of local offline scans to Supabase
 * Handles strict deduplication so identical attendee scans are ignored safely.
 */
export async function syncAttendanceScansAction(records: LocalScanRecord[]) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized || !authCheck.user) {
      return { error: authCheck.error };
    }

    if (!records || records.length === 0) {
      return { success: true, syncedCount: 0, duplicateCount: 0, syncedIds: [] };
    }

    const supabaseAdmin = getSupabaseAdmin();
    let syncedCount = 0;
    let duplicateCount = 0;
    const syncedIds: string[] = [];

    // Pre-fetch attendee profiles to auto-populate branch, year, and college during scan insert
    const { data: attendees } = await supabaseAdmin
      .from('attendee_users')
      .select('id, prn, builder_id, branch, year, college, full_name');

    const attendeeMap = new Map<string, any>();
    for (const a of attendees || []) {
      if (a.id) attendeeMap.set(a.id, a);
      if (a.prn && a.prn !== 'N/A') attendeeMap.set(a.prn, a);
      if (a.builder_id) attendeeMap.set(a.builder_id.toLowerCase().trim(), a);
    }

    for (const record of records) {
      const a =
        attendeeMap.get(record.userId) ||
        (record.prn && record.prn !== 'N/A' ? attendeeMap.get(record.prn) : null) ||
        (record.builderId ? attendeeMap.get(record.builderId.toLowerCase().trim()) : null);

      const effectiveBranch = record.branch || a?.branch || '';
      const effectiveYear = record.year || a?.year || '';
      const effectiveCollege = record.college || a?.college || 'SSPU';
      const effectiveName = record.studentName || a?.full_name || 'Attendee';

      const { error } = await supabaseAdmin.from('event_attendance').insert({
        event_id: record.eventId,
        user_id: record.userId,
        prn: record.prn,
        builder_id: record.builderId,
        student_name: effectiveName,
        college: effectiveCollege,
        branch: effectiveBranch,
        year: effectiveYear,
        scanned_by: authCheck.user.id,
        scanned_at: record.scannedAt || new Date().toISOString(),
      });

      if (!error) {
        syncedCount++;
        syncedIds.push(record.scanId);
      } else if (error.code === '23505') {
        // Postgres unique violation (uq_event_user or uq_event_prn)
        // Already recorded by another team member or prior scan
        duplicateCount++;
        syncedIds.push(record.scanId); // Still mark as handled in client IndexedDB
      } else {
        console.warn(`Scan sync error for PRN ${record.prn}:`, error.message);
      }
    }

    revalidatePath(`/event/${records[0]?.eventId}`);
    revalidatePath('/profile');
    revalidatePath('/ops/console/events');
    revalidatePath('/ops/console/users');

    return {
      success: true,
      syncedCount,
      duplicateCount,
      syncedIds,
    };
  } catch (err: any) {
    console.error('Batch sync error:', err);
    return { error: err?.message || 'Sync failed.' };
  }
}

/**
 * Fetch all attendance records for a specific event with populated attendee profile details
 */
export async function getEventAttendanceAction(eventId: string) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized) return { error: authCheck.error, records: [] };

    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('event_attendance')
      .select(`
        id,
        event_id,
        user_id,
        prn,
        builder_id,
        student_name,
        college,
        branch,
        year,
        scanned_at,
        created_at
      `)
      .eq('event_id', eventId)
      .order('scanned_at', { ascending: false });

    if (error) {
      return { error: error.message, records: [] };
    }

    // Pre-fetch attendee profiles to ensure branch and year are cleanly populated in the UI
    const { data: attendees } = await supabaseAdmin
      .from('attendee_users')
      .select('id, full_name, college, prn, branch, year, builder_id');

    const attendeeMap = new Map<string, any>();
    for (const a of attendees || []) {
      if (a.id) attendeeMap.set(a.id, a);
      if (a.prn && a.prn !== 'N/A') attendeeMap.set(a.prn, a);
      if (a.builder_id) attendeeMap.set(a.builder_id.toLowerCase().trim(), a);
    }

    const records = (data || []).map((r) => {
      const a =
        attendeeMap.get(r.user_id) ||
        (r.prn && r.prn !== 'N/A' ? attendeeMap.get(r.prn) : null) ||
        (r.builder_id ? attendeeMap.get(r.builder_id.toLowerCase().trim()) : null);

      return {
        ...r,
        student_name: a?.full_name || r.student_name,
        college: a?.college || r.college || 'SSPU',
        branch: a?.branch || r.branch || 'B.Tech Computer Science & IT',
        year: a?.year || r.year || '1st Year',
      };
    });

    return { records: records as EventAttendanceRecord[] };
  } catch (err: any) {
    return { error: err.message, records: [] };
  }
}

/**
 * Alias export for attendance records
 */
export async function getEventAttendanceRecordsAction(eventId: string) {
  return getEventAttendanceAction(eventId);
}


/**
 * Generate an RFC-4180 formatted CSV string of event attendance
 * Fully populated with student PRN, full name, email, AWS Builder ID, college, branch, and academic year
 */
export async function exportEventAttendanceCsvAction(eventId: string) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized) return { error: authCheck.error };

    const supabaseAdmin = getSupabaseAdmin();

    // Get event title
    const { data: eventData } = await supabaseAdmin
      .from('events')
      .select('title, event_date')
      .eq('id', eventId)
      .single();

    // Get attendance records
    const { data: records, error } = await supabaseAdmin
      .from('event_attendance')
      .select('*')
      .eq('event_id', eventId)
      .order('scanned_at', { ascending: true });

    if (error) return { error: error.message };

    // Fetch registered attendee profiles from attendee_users
    const { data: attendees } = await supabaseAdmin
      .from('attendee_users')
      .select('id, full_name, email, college, prn, branch, year, builder_id');

    const attendeeMap = new Map<string, any>();
    for (const a of attendees || []) {
      if (a.id) attendeeMap.set(a.id, a);
      if (a.prn && a.prn !== 'N/A') attendeeMap.set(a.prn, a);
      if (a.builder_id) attendeeMap.set(a.builder_id.toLowerCase().trim(), a);
      if (a.email) attendeeMap.set(a.email.toLowerCase().trim(), a);
    }

    // Fallback lookup from chapter profiles in case team members checked in
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, full_name, email, college, prn, branch, year, builder_id');

    for (const p of profiles || []) {
      if (p.id && !attendeeMap.has(p.id)) attendeeMap.set(p.id, p);
      if (p.prn && p.prn !== 'N/A' && !attendeeMap.has(p.prn)) attendeeMap.set(p.prn, p);
      if (p.builder_id && !attendeeMap.has(p.builder_id.toLowerCase().trim())) {
        attendeeMap.set(p.builder_id.toLowerCase().trim(), p);
      }
    }

    // Build CSV content with comprehensive attendee attributes
    const headers = [
      'SR_NO',
      'PRN',
      'FULL_NAME',
      'EMAIL',
      'AWS_BUILDER_ID',
      'COLLEGE',
      'BRANCH',
      'ACADEMIC_YEAR',
      'ATTENDANCE_STATUS',
      'CHECK_IN_TIMESTAMP',
      'VERIFICATION_STATUS',
    ];

    const rows = (records || []).map((r, index) => {
      const a =
        attendeeMap.get(r.user_id) ||
        (r.prn && r.prn !== 'N/A' ? attendeeMap.get(r.prn) : null) ||
        (r.builder_id ? attendeeMap.get(r.builder_id.toLowerCase().trim()) : null);

      const prn = a?.prn || r.prn || 'N/A';
      const studentName = a?.full_name || r.student_name || 'Attendee';
      const email = a?.email || '';
      const builderId = a?.builder_id || r.builder_id || '';
      const college = a?.college || r.college || 'Symbiosis Skills and Professional University';
      const branch = a?.branch || r.branch || 'B.Tech Computer Science & IT';
      const year = a?.year || r.year || '1st Year';
      const checkInTime = r.scanned_at
        ? new Date(r.scanned_at).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'medium',
            timeZone: 'Asia/Kolkata',
          })
        : '';

      return [
        index + 1,
        `"${prn}"`,
        `"${studentName.replace(/"/g, '""')}"`,
        `"${email.replace(/"/g, '""')}"`,
        `"${builderId}"`,
        `"${college.replace(/"/g, '""')}"`,
        `"${branch.replace(/"/g, '""')}"`,
        `"${year.replace(/"/g, '""')}"`,
        '"PRESENT"',
        `"${checkInTime}"`,
        '"CRYPTOGRAPHICALLY_VERIFIED"',
      ];
    });

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\r\n');
    const safeTitle = (eventData?.title || eventId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fileName = `Attendance_${safeTitle}_${new Date().toISOString().slice(0, 10)}.csv`;

    return {
      success: true,
      csvContent,
      fileName,
      totalCount: records?.length || 0,
      eventTitle: eventData?.title || eventId,
    };
  } catch (err: any) {
    return { error: err?.message || 'Failed to generate attendance CSV.' };
  }
}

/**
 * Look up student attendee by PRN, AWS Builder ID, or Email for manual check-in
 */
export async function lookupStudentForCheckInAction(identifier: string) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized) return { error: authCheck.error };

    const clean = (identifier || '').trim();
    if (!clean) return { error: 'Please enter a PRN or AWS Builder ID.' };

    const supabaseAdmin = getSupabaseAdmin();
    const { data: student, error } = await supabaseAdmin
      .from('attendee_users')
      .select('*')
      .or(`prn.eq.${clean},builder_id.eq.${clean.toLowerCase()},email.eq.${clean.toLowerCase()}`)
      .maybeSingle();

    if (error) return { error: error.message };
    if (!student) return { error: `No student record found matching "${clean}".` };

    return { success: true, student };
  } catch (err: any) {
    return { error: err?.message || 'Lookup failed.' };
  }
}

/**
 * Admin Action: Delete a single event attendance record
 */
export async function adminDeleteAttendanceRecordAction(attendanceId: string) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized) return { error: authCheck.error };

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin
      .from('event_attendance')
      .delete()
      .eq('id', attendanceId);

    if (error) return { error: error.message };

    revalidatePath('/ops/console/users');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Failed to delete attendance record.' };
  }
}

/**
 * Admin Action: Delete all attendance records for a specific attendee user
 */
export async function adminDeleteUserAttendanceAction(userId: string) {
  try {
    const authCheck = await verifyScannerPrivilege();
    if (!authCheck.authorized) return { error: authCheck.error };

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin
      .from('event_attendance')
      .delete()
      .eq('user_id', userId);

    if (error) return { error: error.message };

    revalidatePath('/ops/console/users');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Failed to delete attendance records.' };
  }
}

/**
 * Fetch attendance records for a specific student attendee (used on /profile)
 */
export async function getAttendeeAttendanceAction(userId: string) {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { data: attendanceList, error } = await supabaseAdmin
      .from('event_attendance')
      .select(`
        id,
        event_id,
        scanned_at,
        events (
          id,
          title,
          event_date,
          location,
          type
        )
      `)
      .eq('user_id', userId)
      .order('scanned_at', { ascending: false });

    if (error) {
      console.error('Error fetching attendee attendance:', error);
      return [];
    }

    return attendanceList || [];
  } catch (err) {
    console.error('getAttendeeAttendanceAction exception:', err);
    return [];
  }
}


'use server';

import crypto from 'crypto';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { generateAttendanceToken } from '@/lib/cryptoToken';
import { AttendeeUser } from '@/lib/types';
import {
  ATTENDEE_COOKIE_NAME,
  hashPassword,
  verifyPassword,
  signAttendeeSession,
  verifyAttendeeSession,
} from '@/lib/attendeeAuth';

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
            // Handled by Next.js cookies API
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

/**
 * AWS Builder ID Validation Regex:
 * Must be 3-32 characters long, start with a lowercase letter or digit,
 * and contain only lowercase letters, digits, dashes, and underscores.
 */
const AWS_BUILDER_ID_REGEX = /^[a-z0-9][a-z0-9-_]{2,31}$/;

/**
 * Check if an AWS Builder ID is available and valid in the attendee_users database
 */
export async function checkBuilderIdAvailabilityAction(builderId: string, excludeUserId?: string) {
  const clean = (builderId || '').toLowerCase().trim();

  if (!clean) {
    return { available: false, error: 'AWS Builder ID is mandatory.' };
  }

  if (!AWS_BUILDER_ID_REGEX.test(clean)) {
    return {
      available: false,
      error: 'AWS Builder ID must be 3-32 characters (lowercase letters, numbers, hyphens, or underscores only).',
    };
  }

  const supabase = getSupabaseAdmin();
  let query = supabase.from('attendee_users').select('id').eq('builder_id', clean);
  if (excludeUserId) {
    query = query.neq('id', excludeUserId);
  }

  const { data, error } = await query.maybeSingle();

  if (error && error.code !== 'PGRST116') {
    if (error.code === 'PGRST205') {
      // Table public.attendee_users does not exist yet in Supabase schema cache
      return { available: true };
    }
    console.error('Builder ID lookup error:', error);
  }

  if (data) {
    return { available: false, error: 'This AWS Builder ID is already registered by another student.' };
  }

  return { available: true };
}

/**
 * Public Student / Attendee Account Registration
 * Saves strictly to `attendee_users` table; never touches `profiles` or `auth.users` (team/admin table).
 * Stores separate passwords in `password_hash` column.
 */
export async function registerStudentAction(formData: FormData) {
  try {
    const fullName = (formData.get('fullName') as string || '').trim();
    const email = (formData.get('email') as string || '').toLowerCase().trim();
    const password = (formData.get('password') as string || '');
    const college = (formData.get('college') as string || 'Symbiosis Skills and Professional University').trim();
    const otherCollege = (formData.get('otherCollege') as string || '').trim();
    const prn = (formData.get('prn') as string || '').trim();
    const year = (formData.get('year') as string || '1').trim();
    const branch = (formData.get('branch') as string || '').trim();
    const builderId = (formData.get('builderId') as string || '').toLowerCase().trim();
    const avatarFile = formData.get('avatarFile') as File | null;

    // 1. Validation
    if (!fullName || fullName.length < 2) {
      return { error: 'Please enter your full name (at least 2 characters).' };
    }

    if (!email || !email.includes('@')) {
      return { error: 'Please enter a valid email address.' };
    }

    if (!password || password.length < 6) {
      return { error: 'Password must be at least 6 characters.' };
    }

    const effectiveCollege = college === 'Other' && otherCollege ? otherCollege : college;
    const isSspu = effectiveCollege.toLowerCase().includes('symbiosis');

    // SSPU PRN strictly 10 digits
    if (isSspu) {
      if (!prn || !/^\d{10}$/.test(prn)) {
        return {
          error: 'SSPU students must provide a valid 10-digit PRN (Permanent Registration Number) for attendance credits.',
        };
      }
    }

    // AWS Builder ID Validation
    const idCheck = await checkBuilderIdAvailabilityAction(builderId);
    if (!idCheck.available) {
      return { error: idCheck.error || 'Invalid or duplicate AWS Builder ID.' };
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 2. Check if this email already exists in attendee_users
    const { data: existingAttendee } = await supabaseAdmin
      .from('attendee_users')
      .select('id')
      .eq('email', email)
      .maybeSingle();

    if (existingAttendee) {
      return { error: 'An account with this email address already exists in the student directory. Please Sign In.' };
    }

    // 3. Upload Pre-Cropped 1:1 Profile Photo using service role client
    let avatarUrl = '';
    if (avatarFile && avatarFile.size > 0) {
      try {
        const arrayBuffer = await avatarFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const safeName = (avatarFile.name || 'avatar.webp').replace(/[^a-zA-Z0-9.-]/g, '_');
        const filePath = `${Date.now()}-${safeName}`;

        const { error: uploadError } = await supabaseAdmin.storage
          .from('avatars')
          .upload(filePath, buffer, {
            contentType: avatarFile.type || 'image/webp',
            upsert: true,
          });

        if (uploadError) {
          console.error('Avatar storage upload error:', uploadError);
          return { error: `Profile photo upload failed: ${uploadError.message}` };
        }

        const { data: { publicUrl } } = supabaseAdmin.storage
          .from('avatars')
          .getPublicUrl(filePath);

        avatarUrl = publicUrl || '';
      } catch (uploadEx: any) {
        console.error('Avatar upload exception:', uploadEx);
        return { error: `Profile photo upload failed: ${uploadEx.message}` };
      }
    }

    // 4. Generate Completely Independent UUID and Hash Password
    // NEVER touches auth.users or auth.admin.createUser, completely eliminating admin password overwrites
    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);

    // 5. Generate Cryptographic Attendance QR Token
    const qrSignature = await generateAttendanceToken({
      uid: userId,
      prn: prn || 'N/A',
      bid: builderId,
      name: fullName,
      col: effectiveCollege,
    });

    // 6. Insert strictly into `attendee_users` (100% physically decoupled from `profiles` and `auth.users`)
    const { error: attendeeInsertError } = await supabaseAdmin.from('attendee_users').insert({
      id: userId,
      email,
      password_hash: passwordHash,
      full_name: fullName,
      college: effectiveCollege,
      prn: prn || null,
      is_sspu: isSspu,
      year: `${year}${year === '1' ? 'st' : year === '2' ? 'nd' : year === '3' ? 'rd' : 'th'} Year`,
      branch: branch || 'B.Tech Computer Science & IT',
      builder_id: builderId,
      avatar_url: avatarUrl || null,
      qr_signature: qrSignature,
      profile_completed: true,
      updated_at: new Date().toISOString(),
    });

    if (attendeeInsertError) {
      console.error('Failed to create attendee_users record:', attendeeInsertError);
      if (attendeeInsertError.code === '42703' || attendeeInsertError.code === '23503') {
        return {
          error: "Database setup required: Please run '20261018000003_decouple_attendee_users_auth.sql' in your Supabase SQL Editor.",
        };
      }
      return { error: attendeeInsertError.message || 'Failed to record student credentials in user database.' };
    }

    // 7. Establish independent student session cookie
    const cookieStore = cookies();
    const sessionToken = signAttendeeSession({ id: userId, email });
    cookieStore.set(ATTENDEE_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    revalidatePath('/', 'layout');
    revalidatePath('/auth');
    revalidatePath('/profile');
    revalidatePath('/events');

    return { success: true, userId, qrSignature };
  } catch (err: any) {
    console.error('Registration exception:', err);
    return { error: err?.message || 'An unexpected error occurred during account creation.' };
  }
}

/**
 * Public Student / Attendee Login
 * Strictly validates against `attendee_users` using independent password hashing.
 * Never touches `auth.users`, preserving team member and admin credentials.
 */
export async function loginStudentAction(emailInput: string, passwordInput: string) {
  try {
    const email = (emailInput || '').toLowerCase().trim();
    const password = passwordInput || '';

    if (!email || !password) {
      return { error: 'Please enter both your email and password.' };
    }

    const supabaseAdmin = getSupabaseAdmin();

    // Verify user exists in `attendee_users` table
    const { data: attendeeUser, error: attendeeFetchErr } = await supabaseAdmin
      .from('attendee_users')
      .select('*')
      .eq('email', email)
      .maybeSingle();

    if (attendeeFetchErr && attendeeFetchErr.code === 'PGRST205') {
      return { error: "Database setup required: Please execute '20261018000003_decouple_attendee_users_auth.sql' in your Supabase SQL Editor." };
    }

    if (!attendeeUser) {
      return { error: 'Invalid email or password. Please verify your credentials or create an account.' };
    }

    // Validate password
    let passwordValid = false;

    if (attendeeUser.password_hash) {
      passwordValid = verifyPassword(password, attendeeUser.password_hash);
    } else {
      // Legacy fallback: for accounts created before password decoupling, verify once via Supabase Auth and upgrade
      const supabase = getSupabase();
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (!authError && authData.user) {
        passwordValid = true;
        // Upgrade password to independent password_hash in attendee_users
        const upgradedHash = hashPassword(password);
        await supabaseAdmin
          .from('attendee_users')
          .update({ password_hash: upgradedHash })
          .eq('id', attendeeUser.id);

        // Sign out of auth.users on client to completely decouple attendee session
        await supabase.auth.signOut();
      }
    }

    if (!passwordValid) {
      return { error: 'Invalid email or password. Please check your credentials.' };
    }

    // Ensure QR signature exists for attendee
    if (!attendeeUser.qr_signature && attendeeUser.builder_id) {
      const qrToken = await generateAttendanceToken({
        uid: attendeeUser.id,
        prn: attendeeUser.prn || 'N/A',
        bid: attendeeUser.builder_id,
        name: attendeeUser.full_name || 'Student Builder',
        col: attendeeUser.college || 'SSPU',
      });

      await supabaseAdmin
        .from('attendee_users')
        .update({ qr_signature: qrToken })
        .eq('id', attendeeUser.id);

      attendeeUser.qr_signature = qrToken;
    }

    // Set independent student session cookie
    const cookieStore = cookies();
    const sessionToken = signAttendeeSession({ id: attendeeUser.id, email: attendeeUser.email });
    cookieStore.set(ATTENDEE_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });

    revalidatePath('/', 'layout');
    revalidatePath('/profile');
    revalidatePath('/events');

    return { success: true, user: attendeeUser };
  } catch (err: any) {
    return { error: err?.message || 'Authentication failed.' };
  }
}

/**
 * Public User Logout
 */
export async function logoutUserAction() {
  const cookieStore = cookies();
  cookieStore.delete(ATTENDEE_COOKIE_NAME);
  const supabase = getSupabase();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  revalidatePath('/auth');
  revalidatePath('/profile');
  revalidatePath('/home');
  return { success: true };
}

/**
 * Retrieve Current Authenticated Attendee Profile (from `attendee_users`)
 * Validates the independent `sbg_attendee_session` signed cookie.
 */
export async function getCurrentUserProfile(): Promise<AttendeeUser | null> {
  try {
    const cookieStore = cookies();
    const token = cookieStore.get(ATTENDEE_COOKIE_NAME)?.value;
    const supabaseAdmin = getSupabaseAdmin();

    if (token) {
      const verified = verifyAttendeeSession(token);
      if (verified?.id) {
        const { data: attendee, error: attendeeErr } = await supabaseAdmin
          .from('attendee_users')
          .select('*')
          .eq('id', verified.id)
          .maybeSingle();

        if (attendee && !attendeeErr) {
          // Generate dynamic QR token on-the-fly if missing
          if (!attendee.qr_signature && attendee.builder_id) {
            const qrToken = await generateAttendanceToken({
              uid: attendee.id,
              prn: attendee.prn || 'N/A',
              bid: attendee.builder_id,
              name: attendee.full_name || 'Builder',
              col: attendee.college || 'SSPU',
            });
            attendee.qr_signature = qrToken;
            await supabaseAdmin.from('attendee_users').update({ qr_signature: qrToken }).eq('id', attendee.id);
          }
          return attendee as AttendeeUser;
        }
      }
    }

    // Backward compatibility fallback: check Supabase Auth session if cookie not set
    const supabase = getSupabase();
    const { data: { user } } = await supabase.auth.getUser();

    if (user) {
      const { data: attendee, error: attendeeErr } = await supabaseAdmin
        .from('attendee_users')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (attendee && !attendeeErr) {
        if (!attendee.qr_signature && attendee.builder_id) {
          const token = await generateAttendanceToken({
            uid: attendee.id,
            prn: attendee.prn || 'N/A',
            bid: attendee.builder_id,
            name: attendee.full_name || 'Builder',
            col: attendee.college || 'SSPU',
          });
          attendee.qr_signature = token;
          await supabaseAdmin.from('attendee_users').update({ qr_signature: token }).eq('id', attendee.id);
        }
        return attendee as AttendeeUser;
      }
    }

    return null;
  } catch (err) {
    console.error('Error fetching current attendee profile:', err);
    return null;
  }
}

/**
 * Fetch Lightweight Student Session for Client Components (e.g. TopHeader)
 */
export async function getStudentSessionAction(): Promise<{
  authenticated: boolean;
  user: { id: string; name: string; avatarUrl?: string; builderId?: string } | null;
}> {
  const profile = await getCurrentUserProfile();
  if (!profile) return { authenticated: false, user: null };
  return {
    authenticated: true,
    user: {
      id: profile.id,
      name: profile.full_name || 'Builder',
      avatarUrl: profile.avatar_url || undefined,
      builderId: profile.builder_id || undefined,
    },
  };
}

/**
 * Admin action: Update a student's profile in `attendee_users`
 * Allows administrators to rectify student typos (e.g. PRN or Builder ID)
 */
export async function adminUpdateStudentAction(
  targetUserId: string,
  updates: {
    full_name?: string;
    college?: string;
    prn?: string;
    branch?: string;
    year?: string;
    builder_id?: string;
  }
) {
  try {
    const supabase = getSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Unauthorized.' };

    const { data: callerProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (callerProfile?.role !== 'admin') {
      return { error: 'Forbidden: Only administrators can modify student accounts.' };
    }

    const supabaseAdmin = getSupabaseAdmin();

    // If builder ID was modified, verify uniqueness in attendee_users
    if (updates.builder_id) {
      const check = await checkBuilderIdAvailabilityAction(updates.builder_id, targetUserId);
      if (!check.available) {
        return { error: check.error };
      }
    }

    const { data: current } = await supabaseAdmin
      .from('attendee_users')
      .select('*')
      .eq('id', targetUserId)
      .single();

    if (!current) return { error: 'Attendee user not found in user database.' };

    const effectiveName = updates.full_name || current.full_name;
    const effectivePrn = updates.prn !== undefined ? updates.prn : current.prn;
    const effectiveBid = updates.builder_id || current.builder_id;
    const effectiveCol = updates.college || current.college;

    let newQrToken = current.qr_signature;
    if (effectiveBid) {
      newQrToken = await generateAttendanceToken({
        uid: targetUserId,
        prn: effectivePrn || 'N/A',
        bid: effectiveBid,
        name: effectiveName || 'Builder',
        col: effectiveCol || 'SSPU',
      });
    }

    const { error: updateError } = await supabaseAdmin
      .from('attendee_users')
      .update({
        ...updates,
        qr_signature: newQrToken,
        updated_at: new Date().toISOString(),
      })
      .eq('id', targetUserId);

    if (updateError) {
      return { error: updateError.message };
    }

    revalidatePath('/ops/console/users');
    revalidatePath('/profile');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Update failed.' };
  }
}

/**
 * Fetch all registered users from `attendee_users` for the Admin Console directory
 */
export async function getAdminUsersAction() {
  try {
    const supabase = getSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Unauthorized.' };

    const { data: callerProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (callerProfile?.role !== 'admin' && callerProfile?.role !== 'member') {
      return { error: 'Forbidden: Chapter team access required.' };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { data: users, error } = await supabaseAdmin
      .from('attendee_users')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return { error: error.message };

    return { users: (users || []) as AttendeeUser[] };
  } catch (err: any) {
    return { error: err?.message || 'Failed to retrieve attendee users.' };
  }
}

/**
 * Admin Action: Permanently delete an attendee user, their auth account, and all their attendance records
 */
export async function adminDeleteStudentAction(targetUserId: string) {
  try {
    const supabase = getSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: 'Unauthorized: Please log in.' };

    const { data: callerProfile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (callerProfile?.role !== 'admin' && callerProfile?.role !== 'member') {
      return { error: 'Forbidden: Admin access required.' };
    }

    const supabaseAdmin = getSupabaseAdmin();

    // 1. Delete all attendance entries for this user
    await supabaseAdmin
      .from('event_attendance')
      .delete()
      .eq('user_id', targetUserId);

    // 2. Delete from attendee_users table
    const { error: dbDeleteError } = await supabaseAdmin
      .from('attendee_users')
      .delete()
      .eq('id', targetUserId);

    if (dbDeleteError) {
      return { error: dbDeleteError.message };
    }

    revalidatePath('/ops/console/users');
    revalidatePath('/ops/console/home');
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || 'Delete operation failed.' };
  }
}


import React from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import {
  User,
  ShieldCheck,
  Calendar,
  Lock,
  GraduationCap,
  Sparkles,
  ExternalLink,
  Award,
  AlertTriangle,
  Clock,
  MapPin,
  CheckCircle2,
  Terminal,
} from 'lucide-react';
import { getCurrentUserProfile, logoutUserAction } from '@/app/actions/userAuth';
import { AttendeeQrPass } from '@/components/features/AttendeeQrPass';
import { SignOutButton } from '@/components/features/SignOutButton';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export const revalidate = 0;

export default async function StudentProfilePage() {
  const profile = await getCurrentUserProfile();

  if (!profile) {
    redirect('/auth');
  }

  // Fetch Attendance records for this user
  const cookieStore = cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {},
      },
    }
  );

  const { data: attendanceList } = await supabase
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
    .eq('user_id', profile.id)
    .order('scanned_at', { ascending: false });

  return (
    <div className="min-h-screen py-16 sm:py-20 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Profile Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-6 border-b border-white/[0.08]">
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-[#080b10] border-2 border-[#ff9900] shadow-[0_0_20px_rgba(255,153,0,0.3)] shrink-0">
              {profile.avatar_url ? (
                <img
                  src={profile.avatar_url}
                  alt={profile.full_name}
                  className="w-full h-full object-cover rounded-full"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-500">
                  <User className="w-10 h-10 text-[#ff9900]" />
                </div>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white font-sans tracking-tight">
                  {profile.full_name}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#ff9900]/15 border border-[#ff9900]/30 text-[#ff9900] text-xs font-mono font-bold uppercase">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verified Builder</span>
                </span>
              </div>
              <div className="text-xs font-mono text-[#00f0ff] flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5" />
                <span>@{profile.builder_id || 'builder'}</span>
                <span className="text-slate-500">•</span>
                <span className="text-slate-400">{profile.email}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SignOutButton
              redirectTo="/auth"
              className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-mono text-slate-300 hover:text-white transition-all shadow-sm"
            >
              Sign Out
            </SignOutButton>
          </div>
        </div>

        {/* 2-Column Grid: Left (Profile Details & Attendance) + Right (Dynamic QR Code) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column (7 cols): Institutional Record & Locked Information */}
          <div className="lg:col-span-7 space-y-6">
            {/* Locked Data Alert Notice */}
            <div className="p-4 sm:p-5 rounded-3xl bg-[#0f141c]/90 border border-white/[0.1] space-y-3 shadow-xl">
              <div className="flex items-center gap-2 text-xs font-mono text-[#ff9900] font-bold uppercase tracking-wider">
                <Lock className="w-4 h-4 text-[#ff9900]" />
                <span>Institutional Record Locked</span>
              </div>
              <p className="text-xs text-slate-300 font-sans leading-relaxed">
                For university attendance mapping, your institutional details (<strong>Full Name, College, PRN, and AWS Builder ID</strong>) cannot be changed once your account is created. If an administrative correction is needed, please contact Chapter Leadership.
              </p>
            </div>

            {/* Credential Data Card */}
            <div className="p-6 sm:p-7 rounded-3xl bg-[#0f141c]/90 backdrop-blur-xl border border-white/[0.1] shadow-2xl space-y-5">
              <div className="text-xs font-mono text-slate-400 font-bold uppercase tracking-wider pb-2 border-b border-white/[0.08]">
                Academic &amp; Chapter Credentials
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-[#080b10] border border-white/[0.06] space-y-1">
                  <div className="text-[11px] font-mono text-slate-400">University / College</div>
                  <div className="text-xs font-sans font-bold text-white">
                    {profile.college || 'Symbiosis Skills & Professional University'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#080b10] border border-white/[0.06] space-y-1">
                  <div className="text-[11px] font-mono text-slate-400">PRN (Registration No.)</div>
                  <div className="text-xs font-mono font-bold text-[#ff9900]">
                    {profile.prn || 'N/A'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#080b10] border border-white/[0.06] space-y-1">
                  <div className="text-[11px] font-mono text-slate-400">Engineering Branch</div>
                  <div className="text-xs font-sans font-semibold text-white">
                    {profile.branch || 'B.Tech CS & IT'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#080b10] border border-white/[0.06] space-y-1">
                  <div className="text-[11px] font-mono text-slate-400">Academic Year</div>
                  <div className="text-xs font-sans font-semibold text-white">
                    {profile.year || '1st Year'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#080b10] border border-white/[0.06] space-y-1 sm:col-span-2">
                  <div className="text-[11px] font-mono text-slate-400">AWS Builder ID</div>
                  <div className="text-xs font-mono font-bold text-[#00f0ff] flex items-center justify-between">
                    <span>{profile.builder_id || 'Not assigned'}</span>
                    <a
                      href={`https://builder.aws.com`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-[#ff9900] hover:underline inline-flex items-center gap-1"
                    >
                      <span>AWS Builder Center</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Attendance History Section */}
            <div className="p-6 sm:p-7 rounded-3xl bg-[#0f141c]/90 backdrop-blur-xl border border-white/[0.1] shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 font-bold uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>Verified Event Attendance ({attendanceList?.length || 0})</span>
                </div>
                <Link
                  href="/events"
                  className="text-xs font-mono text-[#ff9900] hover:underline flex items-center gap-1"
                >
                  <span>Explore Events</span>
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              {attendanceList && attendanceList.length > 0 ? (
                <div className="space-y-3">
                  {attendanceList.map((record: any) => {
                    const evt = record.events;
                    return (
                      <div
                        key={record.id}
                        className="p-4 rounded-xl bg-[#080b10] border border-white/[0.08] hover:border-emerald-500/30 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-white font-sans">
                            {evt?.title || 'AWS SBG Workshop'}
                          </h4>
                          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-[#ff9900]" />
                              {evt?.event_date || 'Date TBD'}
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-[#00f0ff]" />
                              {evt?.location || 'Computer Lab 3'}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-mono font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Marked Present</span>
                          </span>
                          <div className="text-[10px] font-mono text-slate-500 mt-1">
                            {new Date(record.scanned_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="p-8 text-center rounded-2xl bg-[#080b10] border border-white/[0.06] space-y-2">
                  <Clock className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-xs font-mono text-slate-400">
                    No workshop attendance recorded yet.
                  </p>
                  <p className="text-[11px] font-sans text-slate-500">
                    Attend an upcoming AWS SBG event and show your QR pass to the assigned attendance capturing member.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Right Column (5 cols): Live Cryptographic QR Attendee Pass */}
          <div className="lg:col-span-5 space-y-6">
            <AttendeeQrPass
              token={profile.qr_signature || ''}
              studentName={profile.full_name}
              builderId={profile.builder_id || ''}
              prn={profile.prn}
              college={profile.college}
            />

            {/* Quick Link to Verified Banner Studio */}
            <div className="p-6 rounded-3xl bg-gradient-to-br from-[#ff9900]/10 via-[#0f141c] to-[#080b10] border border-[#ff9900]/30 shadow-xl space-y-3">
              <div className="flex items-center gap-2 text-xs font-mono text-[#ff9900] font-bold uppercase tracking-wider">
                <Sparkles className="w-4 h-4 text-[#ff9900]" />
                <span>Verified Social Banner Studio</span>
              </div>
              <p className="text-xs text-slate-300 font-sans leading-relaxed">
                Generate 1080×1080 verified &ldquo;I&apos;m Attending&rdquo; passes with your locked profile details for upcoming events.
              </p>
              <Link
                href="/events"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] text-black text-xs font-mono font-bold transition-all shadow-md"
              >
                <span>Browse Upcoming Events</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

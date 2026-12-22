'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Users,
  Search,
  Edit2,
  CheckCircle2,
  AlertTriangle,
  Download,
  ShieldCheck,
  Calendar,
  RefreshCw,
  X,
  Loader2,
  GraduationCap,
  Building,
  UserCheck,
  QrCode,
  Trash2,
  BadgeCheck,
} from 'lucide-react';
import { AttendeeUser, EventSession, EventAttendanceRecord } from '@/lib/types';
import {
  getAdminUsersAction,
  adminUpdateStudentAction,
  adminDeleteStudentAction,
} from '@/app/actions/userAuth';
import {
  exportEventAttendanceCsvAction,
  getEventAttendanceAction,
  adminDeleteAttendanceRecordAction,
} from '@/app/actions/attendance';
import { createClient } from '@/lib/infrastructure/supabase/client';

export default function OpsUsersManagementPage() {
  const [users, setUsers] = useState<AttendeeUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [collegeFilter, setCollegeFilter] = useState<'all' | 'sspu' | 'other'>('all');
  const [activeTab, setActiveTab] = useState<'directory' | 'attendance'>('directory');

  // Attendance Tab State
  const [events, setEvents] = useState<EventSession[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [attendanceRecords, setAttendanceRecords] = useState<EventAttendanceRecord[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Edit User Modal State
  const [editingUser, setEditingUser] = useState<AttendeeUser | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    college: '',
    isSspu: true,
    prn: '',
    branch: '',
    year: '1',
    builderId: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editFeedback, setEditFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Delete Action States
  const [userToDelete, setUserToDelete] = useState<AttendeeUser | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [attendanceToDelete, setAttendanceToDelete] = useState<EventAttendanceRecord | null>(null);
  const [isDeletingAttendance, setIsDeletingAttendance] = useState(false);
  const [globalNotice, setGlobalNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const supabase = createClient();

  // Load Users from dedicated attendee_users table
  const loadData = async () => {
    setLoading(true);
    setError('');

    const res = await getAdminUsersAction();
    if (res.error) {
      setError(res.error);
    } else if (res.users) {
      setUsers(res.users);
    }

    // Fetch active/past events for attendance dropdown
    const { data: dbEvents } = await supabase
      .from('events')
      .select('id, title, event_date')
      .order('event_date', { ascending: false });

    if (dbEvents && dbEvents.length > 0) {
      setEvents(dbEvents as any);
      if (!selectedEventId) {
        setSelectedEventId(dbEvents[0].id);
      }
    }

    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  // Fetch Attendance records when event changes
  useEffect(() => {
    if (activeTab === 'attendance' && selectedEventId) {
      fetchEventAttendance(selectedEventId);
    }
  }, [activeTab, selectedEventId]);

  const fetchEventAttendance = async (eventId: string) => {
    setLoadingAttendance(true);
    const res = await getEventAttendanceAction(eventId);
    if (res.records) {
      setAttendanceRecords(res.records);
    }
    setLoadingAttendance(false);
  };

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        (u.full_name && u.full_name.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.prn && u.prn.toLowerCase().includes(q)) ||
        (u.builder_id && u.builder_id.toLowerCase().includes(q));

      const isSspu = u.is_sspu || (u.college && u.college.toLowerCase().includes('symbiosis'));
      const matchCollege =
        collegeFilter === 'all' ||
        (collegeFilter === 'sspu' && isSspu) ||
        (collegeFilter === 'other' && !isSspu);

      return matchQuery && matchCollege;
    });
  }, [users, searchQuery, collegeFilter]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = users.length;
    const sspuCount = users.filter((u) => u.is_sspu || (u.college && u.college.toLowerCase().includes('symbiosis'))).length;
    const otherCount = total - sspuCount;
    const passCount = users.filter((u) => !!u.qr_signature).length;
    return { total, sspuCount, otherCount, passCount };
  }, [users]);

  // Open Edit Modal
  const openEditModal = (user: AttendeeUser) => {
    const isSspu = user.is_sspu !== false && (!user.college || user.college.toLowerCase().includes('symbiosis'));
    setEditingUser(user);
    setEditForm({
      fullName: user.full_name || '',
      college: user.college || 'Symbiosis Skills and Professional University',
      isSspu,
      prn: user.prn || '',
      branch: user.branch || '',
      year: user.year ? user.year.replace(/\D/g, '') || '1' : '1',
      builderId: user.builder_id || '',
    });
    setEditFeedback(null);
  };

  // Save User Edit
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    setSavingEdit(true);
    setEditFeedback(null);

    // Validate PRN if SSPU
    if (editForm.isSspu) {
      const cleanPrn = editForm.prn.trim();
      if (!/^\d{10}$/.test(cleanPrn)) {
        setEditFeedback({
          type: 'error',
          message: 'SSPU PRN must be strictly 10 numeric digits for proper university attendance validation.',
        });
        setSavingEdit(false);
        return;
      }
    }

    // Call server action to update attendee_users table
    const res = await adminUpdateStudentAction(editingUser.id, {
      full_name: editForm.fullName.trim(),
      college: editForm.isSspu ? 'Symbiosis Skills and Professional University' : editForm.college.trim(),
      prn: editForm.prn.trim(),
      branch: editForm.branch.trim(),
      year: `${editForm.year}${editForm.year === '1' ? 'st' : editForm.year === '2' ? 'nd' : editForm.year === '3' ? 'rd' : 'th'} Year`,
      builder_id: editForm.builderId.toLowerCase().trim(),
    });

    if (res.error) {
      setEditFeedback({ type: 'error', message: res.error });
    } else {
      setEditFeedback({ type: 'success', message: 'Student credentials and cryptographic token successfully updated!' });
      // Update local state
      setUsers((prev) =>
        prev.map((u) =>
          u.id === editingUser.id
            ? {
                ...u,
                full_name: editForm.fullName.trim(),
                college: editForm.isSspu ? 'Symbiosis Skills and Professional University' : editForm.college.trim(),
                is_sspu: editForm.isSspu,
                prn: editForm.prn.trim(),
                branch: editForm.branch.trim(),
                year: `${editForm.year}${editForm.year === '1' ? 'st' : editForm.year === '2' ? 'nd' : editForm.year === '3' ? 'rd' : 'th'} Year`,
                builder_id: editForm.builderId.toLowerCase().trim(),
              }
            : u
        )
      );
      setTimeout(() => {
        setEditingUser(null);
      }, 1200);
    }

    setSavingEdit(false);
  };

  // Download Attendance CSV
  const handleDownloadCsv = async () => {
    if (!selectedEventId) return;
    setExportingCsv(true);

    const res = await exportEventAttendanceCsvAction(selectedEventId);
    if (res.error) {
      alert(`Export Failed: ${res.error}`);
    } else if (res.csvContent && res.fileName) {
      const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', res.fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }

    setExportingCsv(false);
  };

  // Handle Confirm User Deletion (Cascades to attendee_users, event_attendance, and auth)
  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    setGlobalNotice(null);

    const res = await adminDeleteStudentAction(userToDelete.id);
    if (res.error) {
      setGlobalNotice({ type: 'error', message: res.error });
    } else {
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      setAttendanceRecords((prev) => prev.filter((r) => r.user_id !== userToDelete.id));
      setGlobalNotice({
        type: 'success',
        message: `Attendee "${userToDelete.full_name}" and all their event attendance records were permanently deleted.`,
      });
      if (editingUser?.id === userToDelete.id) {
        setEditingUser(null);
      }
      setUserToDelete(null);
    }
    setIsDeletingUser(false);
  };

  // Handle Confirm Single Attendance Entry Deletion
  const handleConfirmDeleteAttendance = async () => {
    if (!attendanceToDelete) return;
    setIsDeletingAttendance(true);
    setGlobalNotice(null);

    const res = await adminDeleteAttendanceRecordAction(attendanceToDelete.id);
    if (res.error) {
      setGlobalNotice({ type: 'error', message: res.error });
    } else {
      setAttendanceRecords((prev) => prev.filter((r) => r.id !== attendanceToDelete.id));
      setGlobalNotice({
        type: 'success',
        message: `Attendance check-in record for "${attendanceToDelete.student_name}" was successfully removed.`,
      });
      setAttendanceToDelete(null);
    }
    setIsDeletingAttendance(false);
  };

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-[#ff9900] uppercase font-bold tracking-wider mb-1">
            <Users className="w-4 h-4" />
            <span>ATTENDEE DATABASE & CREDENTIAL MANAGEMENT</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white font-sans">
            Registered Builders & Attendance Records
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm font-mono mt-1">
            Inspect verified event attendee accounts from the dedicated users database, rectify student PRNs & Builder IDs, and export attendance.
          </p>
        </div>

        <button
          onClick={loadData}
          disabled={loading}
          className="h-10 px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/[0.1] text-xs font-mono flex items-center gap-2 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {/* Action Status Notice */}
      {globalNotice && (
        <div
          className={`p-4 rounded-xl text-xs font-mono flex items-center justify-between gap-3 ${
            globalNotice.type === 'success'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
              : 'bg-red-500/10 border border-red-500/30 text-red-400'
          }`}
        >
          <div className="flex items-center gap-2">
            {globalNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{globalNotice.message}</span>
          </div>
          <button
            onClick={() => setGlobalNotice(null)}
            className="text-slate-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#0f141c] border border-white/[0.08] flex flex-col justify-between">
          <span className="text-xs font-mono text-slate-400">Total Registered</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-white">{metrics.total}</span>
            <span className="text-[10px] font-mono text-slate-500">Attendees</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0f141c] border border-[#ff9900]/30 flex flex-col justify-between">
          <span className="text-xs font-mono text-[#ff9900] flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" />
            <span>SSPU Students</span>
          </span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-white">{metrics.sspuCount}</span>
            <span className="text-[10px] font-mono text-emerald-400 font-bold">10-Digit PRN</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0f141c] border border-white/[0.08] flex flex-col justify-between">
          <span className="text-xs font-mono text-slate-400 flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5" />
            <span>Other Universities</span>
          </span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-white">{metrics.otherCount}</span>
            <span className="text-[10px] font-mono text-slate-500">Guests</span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0f141c] border border-[#a855f7]/30 flex flex-col justify-between">
          <span className="text-xs font-mono text-[#a855f7] flex items-center gap-1.5">
            <QrCode className="w-3.5 h-3.5" />
            <span>Digital Passes</span>
          </span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold font-mono text-white">{metrics.passCount}</span>
            <span className="text-[10px] font-mono text-purple-400 font-bold">Active Tokens</span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-white/[0.08] pb-1">
        <button
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 ${
            activeTab === 'directory'
              ? 'bg-[#ff9900]/15 text-[#ff9900] border border-[#ff9900]/30 shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Attendee Users ({filteredUsers.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-4 py-2 rounded-lg text-xs font-mono font-bold transition-all flex items-center gap-2 ${
            activeTab === 'attendance'
              ? 'bg-[#00f0ff]/15 text-[#00f0ff] border border-[#00f0ff]/30 shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <UserCheck className="w-3.5 h-3.5" />
          <span>Event Attendance Logs</span>
        </button>
      </div>

      {/* TAB 1: User Directory */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Name, PRN, AWS Builder ID, or Email..."
                className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#0f141c] border border-white/[0.1] text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#ff9900] transition-colors"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={collegeFilter}
                onChange={(e) => setCollegeFilter(e.target.value as any)}
                className="h-10 px-3 rounded-xl bg-[#0f141c] border border-white/[0.1] text-xs font-mono text-slate-300 focus:outline-none focus:border-[#ff9900]"
              >
                <option value="all">All Colleges</option>
                <option value="sspu">SSPU Only</option>
                <option value="other">Other Colleges</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          <div className="rounded-2xl bg-[#0f141c] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.02] text-slate-400">
                    <th className="py-3.5 px-4 font-semibold">Attendee Builder</th>
                    <th className="py-3.5 px-4 font-semibold">SSPU PRN</th>
                    <th className="py-3.5 px-4 font-semibold">College</th>
                    <th className="py-3.5 px-4 font-semibold">Branch & Year</th>
                    <th className="py-3.5 px-4 font-semibold">AWS Builder ID</th>
                    <th className="py-3.5 px-4 font-semibold">Pass Status</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#ff9900] mb-2" />
                        <span>Loading attendee database...</span>
                      </td>
                    </tr>
                  ) : filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-500">
                        No registered attendee builders match the active search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => {
                      const isSspu = user.is_sspu || (user.college && user.college.toLowerCase().includes('symbiosis'));
                      return (
                        <tr key={user.id} className="hover:bg-white/[0.02] transition-colors">
                          {/* Name + Avatar */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              {user.avatar_url ? (
                                <img
                                  src={user.avatar_url}
                                  alt={user.full_name}
                                  className="w-9 h-9 rounded-full object-cover border border-white/[0.15] shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-white/[0.05] border border-white/[0.1] flex items-center justify-center font-bold text-slate-300 shrink-0">
                                  {user.full_name ? user.full_name.charAt(0).toUpperCase() : 'U'}
                                </div>
                              )}
                              <div className="flex flex-col">
                                <span className="font-bold text-white text-xs">{user.full_name || 'Anonymous'}</span>
                                <span className="text-[10px] text-slate-400">{user.email}</span>
                              </div>
                            </div>
                          </td>

                          {/* PRN */}
                          <td className="py-3 px-4">
                            {user.prn ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-white font-medium">{user.prn}</span>
                                {isSspu && (
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                                    SSPU
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-600">None</span>
                            )}
                          </td>

                          {/* College */}
                          <td className="py-3 px-4">
                            <span className="text-slate-300 max-w-[180px] truncate block" title={user.college || 'SSPU'}>
                              {isSspu ? 'SSPU' : (user.college || 'Other')}
                            </span>
                          </td>

                          {/* Branch & Year */}
                          <td className="py-3 px-4">
                            <div className="flex flex-col">
                              <span className="text-slate-300 truncate max-w-[160px]">{user.branch || 'General'}</span>
                              <span className="text-[10px] text-slate-500">
                                {user.year || '1st Year'}
                              </span>
                            </div>
                          </td>

                          {/* AWS Builder ID */}
                          <td className="py-3 px-4">
                            {user.builder_id ? (
                              <span className="px-2 py-0.5 rounded bg-[#ff9900]/10 border border-[#ff9900]/25 text-[#ff9900] text-[11px] font-mono">
                                @{user.builder_id}
                              </span>
                            ) : (
                              <span className="text-slate-600">Unlinked</span>
                            )}
                          </td>

                          {/* Pass Status */}
                          <td className="py-3 px-4">
                            {user.qr_signature ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase">
                                <ShieldCheck className="w-3 h-3" />
                                <span>Verified Pass</span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">Pending</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                onClick={() => openEditModal(user)}
                                className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/[0.1] text-[11px] font-mono flex items-center gap-1.5 transition-colors"
                                title="Rectify Attendee Credentials"
                              >
                                <Edit2 className="w-3 h-3 text-[#ff9900]" />
                                <span>Rectify</span>
                              </button>
                              <button
                                onClick={() => setUserToDelete(user)}
                                className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 border border-red-500/25 text-[11px] font-mono flex items-center transition-colors"
                                title="Delete Attendee & All Attendance Records"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Attendance Logs */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          {/* Event Picker & CSV Export Bar */}
          <div className="p-4 rounded-xl bg-[#0f141c] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1">
              <Calendar className="w-5 h-5 text-[#ff9900] shrink-0" />
              <div className="flex-1 max-w-md">
                <label className="block text-[10px] font-mono text-slate-400 uppercase mb-1">
                  Select Event Session
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.eventDate || 'Upcoming'})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {selectedEventId && (
                <Link
                  href={`/ops/console/certificates?eventId=${encodeURIComponent(selectedEventId)}`}
                  className="h-10 px-4 rounded-xl bg-[#080b10] border border-[#ff9900]/40 text-[#ff9900] hover:border-[#ff9900] hover:bg-[#ff9900]/10 font-bold text-xs font-mono inline-flex items-center justify-center gap-2 transition-all"
                >
                  <BadgeCheck className="w-4 h-4" />
                  <span>Generate Certificates</span>
                </Link>
              )}

              <button
                onClick={handleDownloadCsv}
                disabled={exportingCsv || attendanceRecords.length === 0}
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-[#ff9900] to-[#ffaa00] text-[#080b10] font-bold text-xs font-mono flex items-center justify-center gap-2 transition-all hover:shadow-[0_0_15px_rgba(255,153,0,0.3)] disabled:opacity-40"
              >
                {exportingCsv ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Export Verified CSV ({attendanceRecords.length})</span>
              </button>
            </div>
          </div>

          {/* Attendance Records Table */}
          <div className="rounded-2xl bg-[#0f141c] border border-white/[0.08] overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-white/[0.02] text-slate-400">
                    <th className="py-3.5 px-4 font-semibold">#</th>
                    <th className="py-3.5 px-4 font-semibold">Student Name</th>
                    <th className="py-3.5 px-4 font-semibold">PRN</th>
                    <th className="py-3.5 px-4 font-semibold">AWS Builder ID</th>
                    <th className="py-3.5 px-4 font-semibold">College & Branch</th>
                    <th className="py-3.5 px-4 font-semibold">Verified Check-In</th>
                    <th className="py-3.5 px-4 font-semibold">Status</th>
                    <th className="py-3.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {loadingAttendance ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#00f0ff] mb-2" />
                        <span>Fetching event check-ins...</span>
                      </td>
                    </tr>
                  ) : attendanceRecords.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-500">
                        No attendees have been scanned for this event yet.
                      </td>
                    </tr>
                  ) : (
                    attendanceRecords.map((record, index) => (
                      <tr key={record.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3 px-4 text-slate-500 font-mono">{index + 1}</td>
                        <td className="py-3 px-4 font-bold text-white">{record.student_name}</td>
                        <td className="py-3 px-4">
                          <span className="font-mono text-emerald-400">{record.prn}</span>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded bg-[#ff9900]/10 border border-[#ff9900]/25 text-[#ff9900] text-[11px]">
                            @{record.builder_id}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-300">
                          {record.branch ? `${record.branch} · ` : ''}{record.college || 'SSPU'}
                        </td>
                        <td className="py-3 px-4 text-slate-400 text-[11px]">
                          {new Date(record.scanned_at).toLocaleString('en-IN', {
                            dateStyle: 'short',
                            timeStyle: 'medium',
                          })}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Present</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => setAttendanceToDelete(record)}
                            className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 border border-red-500/25 text-[11px] font-mono inline-flex items-center gap-1 transition-colors"
                            title="Delete Attendance Entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EDIT USER CREDENTIALS MODAL */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#0f141c] border border-white/[0.12] shadow-2xl p-6 space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 text-white font-sans font-bold text-lg">
                <Edit2 className="w-5 h-5 text-[#ff9900]" />
                <span>Rectify Attendee Credentials</span>
              </div>
              <button
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg hover:bg-white/[0.05] text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs font-mono text-slate-400">
              Amend locked student attendee records (Name, SSPU PRN, Builder ID) in the dedicated attendee user database if typos occurred during registration. Saving automatically regenerates their cryptographic QR pass.
            </p>

            {editFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-mono flex items-center gap-2 ${
                  editFeedback.type === 'success'
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                    : 'bg-red-500/10 border border-red-500/30 text-red-400'
                }`}
              >
                {editFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{editFeedback.message}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Full Name */}
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editForm.fullName}
                  onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                />
              </div>

              {/* College Selector */}
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  College / University
                </label>
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => setEditForm({ ...editForm, isSspu: true, college: 'Symbiosis Skills and Professional University' })}
                    className={`h-9 px-3 rounded-lg text-xs font-mono border transition-all ${
                      editForm.isSspu
                        ? 'bg-[#ff9900]/20 border-[#ff9900] text-[#ff9900] font-bold'
                        : 'bg-[#080b10] border-white/[0.1] text-slate-400'
                    }`}
                  >
                    SSPU Campus
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditForm({ ...editForm, isSspu: false, college: '' })}
                    className={`h-9 px-3 rounded-lg text-xs font-mono border transition-all ${
                      !editForm.isSspu
                        ? 'bg-[#ff9900]/20 border-[#ff9900] text-[#ff9900] font-bold'
                        : 'bg-[#080b10] border-white/[0.1] text-slate-400'
                    }`}
                  >
                    Other University
                  </button>
                </div>
                {!editForm.isSspu && (
                  <input
                    type="text"
                    required
                    value={editForm.college}
                    onChange={(e) => setEditForm({ ...editForm, college: e.target.value })}
                    placeholder="Enter College Name"
                    className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                  />
                )}
              </div>

              {/* PRN */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-mono text-slate-300">
                    {editForm.isSspu ? 'SSPU PRN (10 Digits)' : 'Registration / Roll Number'}
                  </label>
                  {editForm.isSspu && (
                    <span className="text-[10px] font-mono text-amber-400">Strictly 10 Digits</span>
                  )}
                </div>
                <input
                  type="text"
                  required={editForm.isSspu}
                  maxLength={editForm.isSspu ? 10 : 30}
                  value={editForm.prn}
                  onChange={(e) => setEditForm({ ...editForm, prn: e.target.value })}
                  placeholder={editForm.isSspu ? 'e.g. 2301010101' : 'Optional roll number'}
                  className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                />
              </div>

              {/* AWS Builder ID */}
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1">
                  AWS Builder ID
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-mono">@</span>
                  <input
                    type="text"
                    required
                    value={editForm.builderId}
                    onChange={(e) => setEditForm({ ...editForm, builderId: e.target.value.toLowerCase().trim() })}
                    className="w-full h-10 pl-7 pr-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                  />
                </div>
              </div>

              {/* Branch & Year */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    Academic Year
                  </label>
                  <select
                    value={editForm.year}
                    onChange={(e) => setEditForm({ ...editForm, year: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                  >
                    <option value="1">1st Year</option>
                    <option value="2">2nd Year</option>
                    <option value="3">3rd Year</option>
                    <option value="4">4th Year</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono text-slate-300 mb-1">
                    Branch
                  </label>
                  <input
                    type="text"
                    value={editForm.branch}
                    onChange={(e) => setEditForm({ ...editForm, branch: e.target.value })}
                    placeholder="B.Tech Computer Science"
                    className="w-full h-10 px-3 rounded-lg bg-[#080b10] border border-white/[0.1] text-xs font-mono text-white focus:outline-none focus:border-[#ff9900]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    setUserToDelete(editingUser);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/25 text-xs font-mono flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete User</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-4 py-2 rounded-lg text-xs font-mono text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-[#ff9900] to-[#ffaa00] text-[#080b10] font-bold text-xs font-mono flex items-center gap-2 hover:shadow-[0_0_15px_rgba(255,153,0,0.3)] disabled:opacity-50"
                  >
                    {savingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>Save Corrections</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM PERMANENT USER DELETION MODAL */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0f141c] border-2 border-red-500/40 shadow-2xl p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-red-400 font-mono font-bold text-sm uppercase tracking-wider">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
              <span>Confirm Permanent User Deletion</span>
            </div>

            <div className="space-y-3 text-xs text-slate-300 font-sans leading-relaxed">
              <p>
                Are you sure you want to permanently delete attendee <strong className="text-white">{userToDelete.full_name}</strong> (<span className="text-[#ff9900] font-mono">{userToDelete.email}</span>)?
              </p>
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 text-[11px] font-mono space-y-1">
                <div>• PRN: {userToDelete.prn || 'None'}</div>
                <div>• Builder ID: @{userToDelete.builder_id || 'unlinked'}</div>
                <div>• College: {userToDelete.college || 'SSPU'}</div>
                <div className="pt-1 text-white font-semibold">• All event attendance check-in entries will also be permanently deleted.</div>
              </div>
              <p className="text-slate-400 text-[11px]">
                This action is non-reversible. It permanently deletes their account from both the attendee directory and authentication service.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={isDeletingUser}
                className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-mono font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-red-500/25 disabled:opacity-50"
              >
                {isDeletingUser ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>Permanently Delete User</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM ATTENDANCE ENTRY DELETION MODAL */}
      {attendanceToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0f141c] border-2 border-red-500/40 shadow-2xl p-6 space-y-5">
            <div className="flex items-center gap-2.5 text-red-400 font-mono font-bold text-sm uppercase tracking-wider">
              <Trash2 className="w-5 h-5 text-red-400 shrink-0" />
              <span>Remove Attendance Check-In</span>
            </div>

            <div className="space-y-3 text-xs text-slate-300 font-sans leading-relaxed">
              <p>
                Are you sure you want to delete the verified attendance entry for <strong className="text-white">{attendanceToDelete.student_name}</strong>?
              </p>
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.08] text-slate-300 text-[11px] font-mono space-y-1">
                <div>• PRN: <span className="text-emerald-400">{attendanceToDelete.prn || 'N/A'}</span></div>
                <div>• Builder ID: <span className="text-[#ff9900]">@{attendanceToDelete.builder_id || 'unlinked'}</span></div>
                <div>• Checked In: {new Date(attendanceToDelete.scanned_at).toLocaleString('en-IN')}</div>
              </div>
              <p className="text-slate-400 text-[11px]">
                This will unmark their attendance for this session. The user's account and profile remain intact.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAttendanceToDelete(null)}
                disabled={isDeletingAttendance}
                className="px-4 py-2 rounded-xl text-xs font-mono text-slate-400 hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAttendance}
                disabled={isDeletingAttendance}
                className="px-5 py-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white font-mono font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-red-500/25 disabled:opacity-50"
              >
                {isDeletingAttendance ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>Remove Attendance</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

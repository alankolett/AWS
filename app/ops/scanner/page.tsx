'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Download,
  Wifi,
  WifiOff,
  ShieldCheck,
  Calendar,
  User,
  Trash2,
  ArrowRight,
  Loader2,
  Maximize2,
  Sparkles,
  Info,
  Square,
  Search,
  Upload,
} from 'lucide-react';
import { AwsLogo } from '@/components/common/AwsLogo';
import { verifyAttendanceToken } from '@/lib/cryptoToken';
import { LocalScanRecord, EventSession } from '@/lib/types';
import {
  saveLocalScanRecord,
  getLocalScans,
  checkCrossEventRecords,
  clearLocalScans,
  markScansAsSynced,
} from '@/lib/indexedDbAttendance';
import {
  syncAttendanceScansAction,
  exportEventAttendanceCsvAction,
  lookupStudentForCheckInAction,
} from '@/app/actions/attendance';
import { createClient } from '@/lib/infrastructure/supabase/client';

export default function PwaAttendanceScannerPage() {
  const [events, setEvents] = useState<EventSession[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [loadingEvents, setLoadingEvents] = useState(true);

  // Scanner state
  const [scanning, setScanning] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [scannerMode, setScannerMode] = useState<'native' | 'html5'>('html5');
  const [cameraError, setCameraError] = useState('');
  const [lastScannedStudent, setLastScannedStudent] = useState<LocalScanRecord | null>(null);
  const [scanFeedback, setScanFeedback] = useState<{ type: 'success' | 'duplicate' | 'error'; message: string } | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [manualLoading, setManualLoading] = useState(false);
  const isScanProcessingRef = useRef(false);

  // Offline / Online state
  const [isOnline, setIsOnline] = useState(true);
  const [localScans, setLocalScans] = useState<LocalScanRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');

  // Cross-Event Safety Modal State
  const [crossEventPrompt, setCrossEventPrompt] = useState<{
    open: boolean;
    otherEventIds: string[];
    totalCount: number;
    unsyncedCount: number;
    targetEventId: string;
  }>({
    open: false,
    otherEventIds: [],
    totalCount: 0,
    unsyncedCount: 0,
    targetEventId: '',
  });

  // Camera & HTML5 QR Scanner ref
  const scannerInstanceRef = useRef<any>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const router = useRouter();
  const [authChecking, setAuthChecking] = useState(true);

  // 0. Verify Chapter Team Authentication & Role; redirect to /ops/auth if not signed in
  useEffect(() => {
    async function verifyAuth() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();

        let currentUser = user;
        if (!currentUser) {
          // If offline, check if session exists in client cache
          const { data: { session } } = await supabase.auth.getSession();
          currentUser = session?.user || null;
        }

        if (!currentUser) {
          router.replace('/ops/auth');
          return;
        }

        // Verify role when online; when offline, rely on authenticated local session
        if (typeof navigator !== 'undefined' && navigator.onLine) {
          const { data: profile, error: profileErr } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', currentUser.id)
            .in('role', ['admin', 'member'])
            .maybeSingle();

          if (!profile && !profileErr) {
            await supabase.auth.signOut();
            router.replace('/ops/auth');
            return;
          }
        }
      } catch (err) {
        console.warn('Scanner auth check notice:', err);
      } finally {
        setAuthChecking(false);
      }
    }

    verifyAuth();
  }, [router]);

  // 1. Monitor Online/Offline connectivity & register Service Worker
  useEffect(() => {
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Register PWA service worker with immediate update check
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.update();
        })
        .catch((err) => {
          console.warn('PWA service worker registration notice:', err);
        });

      // Clear legacy cache keys if present
      if (typeof caches !== 'undefined') {
        caches.keys().then((keys) => {
          keys.forEach((key) => {
            if (key.startsWith('aws-sbg-scanner-') && key !== 'aws-sbg-scanner-v5') {
              caches.delete(key);
            }
          });
        });
      }
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 2. Fetch Active Events
  useEffect(() => {
    async function fetchEvents() {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('events')
          .select('id, title, event_date, location, type')
          .order('event_date', { ascending: false });

        if (data && data.length > 0) {
          const mapped = data.map((e: any) => ({
            id: e.id,
            title: e.title,
            eventDate: e.event_date,
            location: e.location,
            type: e.type,
            time: '',
            speakerName: '',
            speakerRole: '',
            tags: [],
            description: '',
          }));
          setEvents(mapped);
          setSelectedEventId(mapped[0].id);
        }
      } catch (err) {
        console.warn('Events fetch notice:', err);
      } finally {
        setLoadingEvents(false);
      }
    }
    fetchEvents();
  }, []);

  // 3. Load local scans & perform Cross-Event Safety Check
  const loadLocalScansForEvent = async (eventId: string) => {
    if (!eventId) return;
    const scans = await getLocalScans(eventId);
    setLocalScans(scans);

    // Check if IndexedDB has scans for other events
    const crossCheck = await checkCrossEventRecords(eventId);
    if (crossCheck.hasOtherEvents) {
      setCrossEventPrompt({
        open: true,
        otherEventIds: crossCheck.otherEventIds,
        totalCount: crossCheck.totalOtherRecords,
        unsyncedCount: crossCheck.unsyncedOtherRecords,
        targetEventId: eventId,
      });
    }
  };

  useEffect(() => {
    if (selectedEventId) {
      loadLocalScansForEvent(selectedEventId);
    }
  }, [selectedEventId]);

  // Handle Event Switching with Safety Confirmation
  const handleSelectEvent = async (newEventId: string) => {
    const crossCheck = await checkCrossEventRecords(newEventId);
    if (crossCheck.hasOtherEvents) {
      setCrossEventPrompt({
        open: true,
        otherEventIds: crossCheck.otherEventIds,
        totalCount: crossCheck.totalOtherRecords,
        unsyncedCount: crossCheck.unsyncedOtherRecords,
        targetEventId: newEventId,
      });
    } else {
      setSelectedEventId(newEventId);
    }
  };

  // Haptic feedback and synthesizer audio chime on successful scan
  const playAudioChime = (success: boolean) => {
    try {
      if ('vibrate' in navigator) {
        navigator.vibrate(success ? [100, 50, 100] : [250]);
      }
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (success) {
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      } else {
        osc.frequency.setValueAtTime(220, audioCtx.currentTime); // Low A3
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      }
    } catch {}
  };

  // Process raw decoded QR string
  // Process raw decoded QR string
  const handleDecodedQrString = async (rawString: string) => {
    if (!rawString) return;

    if (!selectedEventId) {
      playAudioChime(false);
      setScanFeedback({
        type: 'error',
        message: 'Please select an event before scanning attendee passes.',
      });
      return;
    }

    // Verify asymmetric cryptographic token offline (supports signed tokens, JSON, and backwards-compatible passes)
    const verification = await verifyAttendanceToken(rawString);

    if (!verification.valid || !verification.payload) {
      playAudioChime(false);
      setScanFeedback({
        type: 'error',
        message: verification.error || 'Invalid or counterfeit QR pass.',
      });
      return;
    }

    const payload = verification.payload;

    let studentName = payload.name;
    let studentPrn = payload.prn;
    let studentBid = payload.bid;
    let studentCol = payload.col;
    let studentId = payload.uid;

    let studentBranch = '';
    let studentYear = '';

    // If scanned a direct PRN or identifier, look up real student records from DB
    if (payload.sig === 'prn-direct' || payload.sig === 'param-direct' || payload.name.startsWith('Attendee')) {
      try {
        const lookup = await lookupStudentForCheckInAction(payload.prn !== 'N/A' ? payload.prn : payload.bid);
        if (lookup.student) {
          studentName = lookup.student.full_name;
          studentPrn = lookup.student.prn || studentPrn;
          studentBid = lookup.student.builder_id || studentBid;
          studentCol = lookup.student.college || studentCol;
          studentBranch = lookup.student.branch || '';
          studentYear = lookup.student.year || '';
          studentId = lookup.student.id;
        }
      } catch (err) {
        console.warn('Student lookup notice:', err);
      }
    }

    // Check if already scanned locally
    const existingScans = await getLocalScans(selectedEventId);
    const alreadyScanned = existingScans.some(
      (s) => (s.userId && s.userId === studentId) ||
             (s.prn && s.prn !== 'N/A' && s.prn === studentPrn) ||
             (s.builderId && s.builderId === studentBid)
    );

    if (alreadyScanned) {
      playAudioChime(false);
      setScanFeedback({
        type: 'duplicate',
        message: `Already Recorded: ${studentName} (PRN: ${studentPrn}) has already checked in!`,
      });
      return;
    }

    // Save locally in IndexedDB
    const newRecord: LocalScanRecord = {
      scanId: crypto.randomUUID ? crypto.randomUUID() : `scan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      eventId: selectedEventId,
      userId: studentId,
      prn: studentPrn,
      builderId: studentBid,
      studentName: studentName,
      college: studentCol,
      branch: studentBranch,
      year: studentYear,
      scannedAt: new Date().toISOString(),
      scannedBy: 'Team Member',
      synced: false,
    };

    await saveLocalScanRecord(newRecord);
    playAudioChime(true);

    setLastScannedStudent(newRecord);
    setScanFeedback({
      type: 'success',
      message: `Verified & Checked In: ${studentName} (PRN: ${studentPrn})`,
    });

    const updated = await getLocalScans(selectedEventId);
    setLocalScans(updated);
  };

  // Robust HTML5 QR Scanner Provider
  const loadHtml5Qrcode = () => {
    return new Promise<any>((resolve, reject) => {
      if ((window as any).Html5Qrcode) {
        return resolve((window as any).Html5Qrcode);
      }
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
      script.onload = () => resolve((window as any).Html5Qrcode);
      script.onerror = () => reject(new Error('Failed to load html5-qrcode library'));
      document.body.appendChild(script);
    });
  };

  const startCameraScanner = async (facing: 'environment' | 'user' = cameraFacing) => {
    setCameraError('');
    setScanning(true);

    try {
      const Html5Qrcode = await loadHtml5Qrcode();

      // Clean up previous instance if any
      if (scannerInstanceRef.current) {
        try {
          await scannerInstanceRef.current.stop();
          scannerInstanceRef.current.clear();
        } catch {}
      }

      // Restrict formats to QR_CODE only (0) to eliminate latency and false positives
      const qrScanner = new Html5Qrcode('qr-reader-viewport', {
        formatsToSupport: [0],
        verbose: false,
      });
      scannerInstanceRef.current = qrScanner;

      const scanConfig = {
        fps: 15,
        qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
          const minDim = Math.min(viewfinderWidth, viewfinderHeight);
          const boxSize = Math.max(200, Math.floor(minDim * 0.75));
          return { width: boxSize, height: boxSize };
        },
        experimentalFeatures: {
          // Use universal ZXing JS engine to guarantee cross-device compatibility and prevent native BarcodeDetector silent fails
          useBarCodeDetectorIfSupported: false,
        },
      };

      const onScanSuccess = async (decodedText: string) => {
        if (isScanProcessingRef.current) return;
        isScanProcessingRef.current = true;
        await handleDecodedQrString(decodedText);
        setTimeout(() => {
          isScanProcessingRef.current = false;
        }, 1500); // 1.5s throttle between scans
      };

      try {
        // Try requested camera facing mode (e.g. back camera on phones)
        await qrScanner.start(
          { facingMode: facing },
          scanConfig,
          onScanSuccess,
          () => {} // Frame without QR (ignore)
        );
      } catch (cameraErr) {
        // Fallback for laptops / desktop webcams that don't have an 'environment' camera
        console.warn('Environment camera unavailable, falling back to front/user camera:', cameraErr);
        await qrScanner.start(
          { facingMode: 'user' },
          scanConfig,
          onScanSuccess,
          () => {}
        );
        setCameraFacing('user');
      }
    } catch (err: any) {
      console.error('Camera initialization error:', err);
      setCameraError(err?.message || 'Unable to access device camera. Please check camera permissions in your browser.');
      setScanning(false);
    }
  };

  const stopCameraScanner = async () => {
    if (scannerInstanceRef.current) {
      try {
        await scannerInstanceRef.current.stop();
        scannerInstanceRef.current.clear();
      } catch {}
      scannerInstanceRef.current = null;
    }
    setScanning(false);
  };

  const toggleCameraFacing = async () => {
    const nextFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    if (scanning) {
      await stopCameraScanner();
      await startCameraScanner(nextFacing);
    }
  };

  // Scan QR from Photo / Screenshot Fallback
  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!selectedEventId) {
      setScanFeedback({
        type: 'error',
        message: 'Please select an event before scanning attendee passes.',
      });
      return;
    }

    try {
      const Html5Qrcode = await loadHtml5Qrcode();
      const qrScanner = new Html5Qrcode('qr-reader-viewport', { formatsToSupport: [0], verbose: false });
      const decodedText = await qrScanner.scanFile(file, false);
      await handleDecodedQrString(decodedText);
    } catch (err: any) {
      playAudioChime(false);
      setScanFeedback({
        type: 'error',
        message: 'Could not detect a QR code in the selected image. Please try another image or use camera / manual PRN.',
      });
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  // Manual PRN / Builder ID Check-in Handler
  const handleManualCheckIn = async () => {
    if (!manualInput.trim()) return;

    if (!selectedEventId) {
      setScanFeedback({
        type: 'error',
        message: 'Please select an event before recording attendance.',
      });
      return;
    }

    setManualLoading(true);
    try {
      const res = await lookupStudentForCheckInAction(manualInput.trim());

      if (res.error || !res.student) {
        playAudioChime(false);
        setScanFeedback({
          type: 'error',
          message: res.error || 'Student not found in database.',
        });
        return;
      }

      const student = res.student;

      // Check for local duplicate
      const existingScans = await getLocalScans(selectedEventId);
      const alreadyScanned = existingScans.some(
        (s) => s.userId === student.id || (s.prn && student.prn && s.prn === student.prn) || s.builderId === student.builder_id
      );

      if (alreadyScanned) {
        playAudioChime(false);
        setScanFeedback({
          type: 'duplicate',
          message: `Already Recorded: ${student.full_name} (PRN: ${student.prn || 'N/A'}) has already checked in!`,
        });
        return;
      }

      const newRecord: LocalScanRecord = {
        scanId: crypto.randomUUID ? crypto.randomUUID() : `manual_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        eventId: selectedEventId,
        userId: student.id,
        prn: student.prn || 'N/A',
        builderId: student.builder_id || 'manual',
        studentName: student.full_name,
        college: student.college || 'SSPU',
        branch: student.branch || '',
        year: student.year || '',
        scannedAt: new Date().toISOString(),
        scannedBy: 'Manual Check-in',
        synced: false,
      };

      await saveLocalScanRecord(newRecord);
      playAudioChime(true);

      setLastScannedStudent(newRecord);
      setScanFeedback({
        type: 'success',
        message: `Manually Checked In: ${student.full_name} (PRN: ${student.prn || 'N/A'})`,
      });

      const updated = await getLocalScans(selectedEventId);
      setLocalScans(updated);
      setManualInput('');
    } catch (err: any) {
      setScanFeedback({
        type: 'error',
        message: err?.message || 'Manual check-in failed.',
      });
    } finally {
      setManualLoading(false);
    }
  };

  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, []);

  // Manual Cloud Sync
  const handleSyncToCloud = async () => {
    const pending = localScans.filter((s) => !s.synced);
    if (pending.length === 0) {
      setSyncMessage('All local scans are already synchronized to the cloud.');
      setTimeout(() => setSyncMessage(''), 4000);
      return;
    }

    setSyncing(true);
    setSyncMessage('');

    const res = await syncAttendanceScansAction(pending);
    setSyncing(false);

    if (res.error) {
      setSyncMessage(`Sync failed: ${res.error}`);
    } else {
      await markScansAsSynced(res.syncedIds || []);
      const updated = await getLocalScans(selectedEventId);
      setLocalScans(updated);

      setSyncMessage(
        `Successfully synced ${res.syncedCount} scans! (${res.duplicateCount || 0} duplicate scans safely ignored).`
      );
      setTimeout(() => setSyncMessage(''), 6000);
    }
  };

  // CSV Export Download
  const handleExportCsv = async () => {
    if (!selectedEventId) return;
    const res = await exportEventAttendanceCsvAction(selectedEventId);

    if (res.error || !res.csvContent) {
      alert(`Export failed: ${res.error || 'No records'}`);
      return;
    }

    const blob = new Blob([res.csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.fileName || `Attendance_${selectedEventId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingScansCount = localScans.filter((s) => !s.synced).length;
  const currentEvent = events.find((e) => e.id === selectedEventId);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#080b10] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#ff9900]" />
          <p className="text-xs font-mono text-slate-400">Verifying Chapter Credentials...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-10 px-4 sm:px-6 lg:px-8 bg-[#080b10] text-white">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Top Navbar Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="h-9 px-2.5 rounded-lg bg-[#0f141c] border border-white/[0.12] flex items-center justify-center">
              <AwsLogo className="w-7 h-auto" variant="dual" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold text-white font-sans">
                  Offline Attendance PWA Scanner
                </h1>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[10px] font-mono font-bold">
                  v1.2 HYBRID
                </span>
              </div>
              <p className="text-xs font-mono text-slate-400">
                AWS Student Builder Group @ SSPU · ap-south-1
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Online / Offline status badge */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border ${
                isOnline
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  <span>ONLINE READY</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>OFFLINE MODE (IndexedDB Active)</span>
                </>
              )}
            </div>

            <Link
              href="/ops/console/events"
              className="px-3 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-300 transition-colors"
            >
              Exit to Console
            </Link>
          </div>
        </div>

        {/* Event Selection & Live Status Banner */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#0f141c]/90 border border-white/[0.1] shadow-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 flex-1">
              <label className="block text-xs font-mono text-slate-400 font-semibold uppercase tracking-wider">
                Select Active Chapter Workshop / Event
              </label>
              {loadingEvents ? (
                <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#ff9900]" />
                  <span>Loading Events...</span>
                </div>
              ) : (
                <select
                  value={selectedEventId}
                  onChange={(e) => handleSelectEvent(e.target.value)}
                  className="w-full sm:max-w-md px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.15] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                >
                  {events.map((evt) => (
                    <option key={evt.id} value={evt.id}>
                      {evt.title} ({evt.eventDate})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Sync Button */}
              <button
                type="button"
                onClick={handleSyncToCloud}
                disabled={syncing || pendingScansCount === 0 || !isOnline}
                className="px-4 py-2.5 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] disabled:bg-white/[0.06] disabled:text-slate-500 text-black font-mono font-bold text-xs transition-all shadow-md flex items-center gap-2"
                title="Sync local offline scans to cloud"
              >
                {syncing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>Sync to Cloud ({pendingScansCount} Pending)</span>
              </button>

              {/* Export CSV Button */}
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!selectedEventId}
                className="px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-mono text-slate-200 transition-all flex items-center gap-2"
                title="Download Attendance CSV Sheet"
              >
                <Download className="w-4 h-4 text-[#00f0ff]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {syncMessage && (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20 text-xs font-mono text-blue-300">
              {syncMessage}
            </div>
          )}
        </div>

        {/* Viewfinder Camera Box */}
        <div className="p-6 rounded-3xl bg-[#0f141c]/90 border border-white/[0.1] shadow-2xl space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 text-xs font-mono text-[#00f0ff] font-bold uppercase tracking-wider">
              <Camera className="w-4 h-4 text-[#00f0ff]" />
              <span>Camera Optical Viewfinder</span>
            </div>
            <div className="text-xs font-mono text-slate-400">
              Local Records: <span className="text-[#ff9900] font-bold">{localScans.length}</span>
            </div>
          </div>

          {cameraError && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono flex items-start gap-2.5">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* Scanner Viewport */}
          <div className="relative w-full max-w-md mx-auto aspect-square rounded-2xl overflow-hidden bg-[#080b10] border-2 border-white/[0.15] shadow-2xl">
            {/* The scanner viewport container is ALWAYS in the DOM so Html5Qrcode can attach immediately */}
            <div
              id="qr-reader-viewport"
              className={`absolute inset-0 w-full h-full overflow-hidden rounded-2xl ${
                scanning ? 'block' : 'hidden'
              }`}
            />

            {/* Cyberpunk Optical Target Overlay */}
            {scanning && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center z-10">
                <div className="w-64 h-64 border-2 border-[#ff9900]/80 rounded-2xl relative shadow-[0_0_20px_rgba(255,153,0,0.3)] animate-pulse">
                  <span className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-[#00f0ff]" />
                  <span className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-[#00f0ff]" />
                  <span className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-[#00f0ff]" />
                  <span className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-[#00f0ff]" />
                </div>
              </div>
            )}

            {!scanning && (
              <div className="w-full h-full flex items-center justify-center p-8 text-center space-y-4">
                <div>
                  <Camera className="w-12 h-12 text-slate-600 mx-auto mb-3" />
                  <div className="space-y-1">
                    <h3 className="text-sm font-bold text-white font-sans">
                      Camera Scanner Offline
                    </h3>
                    <p className="text-xs text-slate-400 font-sans max-w-xs">
                      Tap &ldquo;Start Camera Scanner&rdquo; to begin scanning attendee QR codes.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <style jsx global>{`
            #qr-reader-viewport {
              width: 100% !important;
              height: 100% !important;
              position: relative !important;
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              overflow: hidden !important;
              border: none !important;
              background-color: #080b10 !important;
              border-radius: 1rem !important;
            }
            #qr-reader-viewport__scan_region {
              width: 100% !important;
              height: 100% !important;
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              overflow: hidden !important;
              margin: 0 !important;
              padding: 0 !important;
            }
            #qr-reader-viewport video {
              max-width: 100% !important;
              max-height: 100% !important;
              width: 100% !important;
              height: auto !important;
              object-fit: contain !important;
              border-radius: 0.75rem !important;
              margin: auto !important;
            }
            #qr-shaded-region,
            #qr-reader-viewport__dashboard,
            #qr-reader-viewport__dashboard_section,
            #qr-reader-viewport__header_message {
              display: none !important;
            }
          `}</style>

          {/* Scanner Start/Stop & Flip & Photo Upload Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!scanning ? (
              <>
                <button
                  type="button"
                  onClick={() => startCameraScanner()}
                  disabled={!selectedEventId}
                  className="px-6 py-3 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] disabled:opacity-50 text-black font-sans font-bold text-sm transition-all shadow-xl flex items-center gap-2"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Camera Scanner</span>
                </button>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleFileScan}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!selectedEventId}
                  className="px-4 py-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white font-sans text-xs transition-all flex items-center gap-2 disabled:opacity-50"
                  title="Scan QR pass from saved photo or screenshot"
                >
                  <Upload className="w-3.5 h-3.5 text-[#00f0ff]" />
                  <span>Scan from Photo</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={stopCameraScanner}
                  className="px-5 py-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-400 font-sans font-bold text-xs transition-all shadow-lg flex items-center gap-2"
                >
                  <Square className="w-4 h-4" />
                  <span>Stop Scanner</span>
                </button>

                <button
                  type="button"
                  onClick={toggleCameraFacing}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-white font-sans text-xs transition-all flex items-center gap-2"
                  title="Switch Camera (Front / Back)"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#ff9900]" />
                  <span>{cameraFacing === 'environment' ? 'Switch to Front Camera' : 'Switch to Back Camera'}</span>
                </button>
              </>
            )}
          </div>

          {/* Manual Student Search / Fast PRN Check-in */}
          <div className="p-3.5 rounded-2xl bg-[#080b10] border border-white/[0.08] space-y-2">
            <div className="text-[11px] font-mono text-slate-400 font-semibold flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-[#ff9900]" />
              <span>Manual Check-In by PRN or AWS Builder ID</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Enter 10-digit PRN or Builder ID..."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleManualCheckIn();
                }}
                className="flex-1 px-3.5 py-2 rounded-xl bg-[#0f141c] border border-white/[0.12] text-white text-xs font-mono focus:outline-none focus:border-[#ff9900] transition-colors"
              />
              <button
                type="button"
                onClick={handleManualCheckIn}
                disabled={manualLoading || !manualInput.trim() || !selectedEventId}
                className="px-4 py-2 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] disabled:opacity-40 disabled:cursor-not-allowed text-black font-mono font-bold text-xs transition-all shadow-md flex items-center gap-1.5 shrink-0"
              >
                {manualLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Check In</span>
              </button>
            </div>
          </div>

          {/* Scan Feedback Banner */}
          {scanFeedback && (
            <div
              className={`p-4 rounded-xl text-xs font-mono flex items-center gap-3 transition-all ${
                scanFeedback.type === 'success'
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                  : scanFeedback.type === 'duplicate'
                  ? 'bg-amber-500/15 border border-amber-500/40 text-amber-300'
                  : 'bg-red-500/15 border border-red-500/40 text-red-300'
              }`}
            >
              {scanFeedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-400" />
              ) : scanFeedback.type === 'duplicate' ? (
                <AlertTriangle className="w-5 h-5 shrink-0 text-amber-400" />
              ) : (
                <XCircle className="w-5 h-5 shrink-0 text-red-400" />
              )}
              <span className="font-semibold">{scanFeedback.message}</span>
            </div>
          )}
        </div>

        {/* Last Scanned Student Card */}
        {lastScannedStudent && (
          <div className="p-6 rounded-3xl bg-[#0f141c]/90 border border-emerald-500/40 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>Recently Verified Attendee</span>
              </div>
              <span className="text-[10px] font-mono text-slate-400">
                {new Date(lastScannedStudent.scannedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <h3 className="text-xl font-bold text-white font-sans">
                  {lastScannedStudent.studentName}
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400">
                  <span className="text-[#ff9900] font-bold">PRN: {lastScannedStudent.prn}</span>
                  <span>•</span>
                  <span className="text-[#00f0ff]">@{lastScannedStudent.builderId}</span>
                  <span>•</span>
                  <span>{lastScannedStudent.college}</span>
                </div>
              </div>

              <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-mono font-bold">
                ATTENDANCE RECORDED
              </span>
            </div>
          </div>
        )}

        {/* Local Scans History for Selected Event */}
        <div className="p-6 rounded-3xl bg-[#0f141c]/90 border border-white/[0.1] shadow-2xl space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
            <h3 className="text-sm font-bold text-white font-sans">
              Local Scans for Event ({localScans.length})
            </h3>
            <button
              type="button"
              onClick={async () => {
                if (confirm('Clear all local scans on this device for this event?')) {
                  await clearLocalScans(selectedEventId);
                  setLocalScans([]);
                }
              }}
              className="text-xs font-mono text-red-400 hover:text-red-300 flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Local</span>
            </button>
          </div>

          {localScans.length > 0 ? (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {localScans.map((scan) => (
                <div
                  key={scan.scanId}
                  className="p-3 rounded-xl bg-[#080b10] border border-white/[0.06] flex items-center justify-between text-xs font-mono"
                >
                  <div>
                    <span className="font-bold text-white">{scan.studentName}</span>
                    <span className="text-slate-500"> · </span>
                    <span className="text-[#ff9900]">{scan.prn}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">
                      {new Date(scan.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {scan.synced ? (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px]">
                        Cloud Synced
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 text-[10px]">
                        Local Only
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 text-center text-xs font-mono text-slate-500">
              No scans recorded yet for this event on this device.
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* CROSS-EVENT SAFETY MODAL                                              */}
      {/* Triggered when device contains local scans from another event         */}
      {/* ===================================================================== */}
      {crossEventPrompt.open && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="max-w-md w-full p-6 sm:p-7 rounded-3xl bg-[#0f141c] border-2 border-amber-500/40 shadow-2xl space-y-5">
            <div className="flex items-center gap-2.5 text-amber-400 text-sm font-mono font-bold uppercase tracking-wider">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
              <span>Cross-Event Data Detected</span>
            </div>

            <p className="text-xs text-slate-300 font-sans leading-relaxed">
              This device currently contains <strong>{crossEventPrompt.totalCount} local attendance records</strong> from another event ({crossEventPrompt.unsyncedCount} not yet synced to the cloud).
            </p>

            <p className="text-xs text-slate-400 font-sans leading-relaxed">
              To prevent mixing attendee lists across different chapter workshops, please synchronize pending scans or clear previous local records before starting attendance for this new event.
            </p>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setSyncing(true);
                  const otherScans = await getLocalScans();
                  const pendingOther = otherScans.filter((s) => s.eventId !== crossEventPrompt.targetEventId && !s.synced);
                  if (pendingOther.length > 0) {
                    const res = await syncAttendanceScansAction(pendingOther);
                    await markScansAsSynced(res.syncedIds || []);
                  }
                  await clearLocalScans(); // Clear all old scans
                  setSyncing(false);
                  setSelectedEventId(crossEventPrompt.targetEventId);
                  setCrossEventPrompt({ ...crossEventPrompt, open: false });
                }}
                disabled={syncing}
                className="w-full py-2.5 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] text-black font-mono font-bold text-xs transition-all shadow-md flex items-center justify-center gap-2"
              >
                {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                <span>Sync Previous Event &amp; Start New</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  // Clear previous events scans
                  for (const id of crossEventPrompt.otherEventIds) {
                    await clearLocalScans(id);
                  }
                  setSelectedEventId(crossEventPrompt.targetEventId);
                  setCrossEventPrompt({ ...crossEventPrompt, open: false });
                }}
                className="w-full py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-400 font-mono text-xs transition-all"
              >
                Clear Previous Records &amp; Proceed
              </button>

              <button
                type="button"
                onClick={() => {
                  setCrossEventPrompt({ ...crossEventPrompt, open: false });
                }}
                className="w-full py-2 rounded-xl text-slate-400 hover:text-white font-mono text-xs transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

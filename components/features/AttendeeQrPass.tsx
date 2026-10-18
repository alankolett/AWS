'use client';

import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { ShieldCheck, Download, Sparkles, RefreshCw, Loader2, QrCode } from 'lucide-react';

interface AttendeeQrPassProps {
  token: string;
  studentName: string;
  builderId: string;
  prn?: string;
  college?: string;
}

export const AttendeeQrPass: React.FC<AttendeeQrPassProps> = ({
  token,
  studentName,
  builderId,
  prn,
  college,
}) => {
  const [downloading, setDownloading] = useState(false);

  const handleDownloadQr = () => {
    setDownloading(true);
    try {
      const svg = document.getElementById('attendee-qr-code-svg');
      if (!svg) return;

      const svgData = new XMLSerializer().serializeToString(svg);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();

      canvas.width = 600;
      canvas.height = 600;

      img.onload = () => {
        if (!ctx) return;
        // Background
        ctx.fillStyle = '#080b10';
        ctx.fillRect(0, 0, 600, 600);
        // Draw QR in center
        ctx.drawImage(img, 50, 50, 500, 500);

        const a = document.createElement('a');
        a.download = `AWS_SBG_Pass_${builderId || 'student'}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
        setDownloading(false);
      };

      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svgData)));
    } catch (err) {
      console.error('Download QR failed:', err);
      setDownloading(false);
    }
  };

  return (
    <div className="rounded-3xl bg-[#080b10] border-2 border-white/[0.14] p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden group">
      {/* Background ambient glow */}
      <div className="absolute -top-24 -right-24 w-56 h-56 rounded-full bg-[#ff9900]/10 blur-3xl pointer-events-none" />

      {/* Header Info */}
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
        <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#ff9900] uppercase tracking-wider">
          <ShieldCheck className="w-4 h-4 text-[#ff9900]" />
          <span>EVENT ATTENDANCE PASS</span>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-semibold">
          ACTIVE PASS
        </span>
      </div>

      {/* QR Code Container (Generated on-the-fly, NOT stored in Object Storage) */}
      <div className="flex flex-col items-center justify-center space-y-4">
        <div className="relative p-5 rounded-2xl bg-white shadow-[0_0_35px_rgba(255,153,0,0.25)] flex items-center justify-center">
          {token || builderId ? (
            <QRCodeSVG
              id="attendee-qr-code-svg"
              value={token || JSON.stringify({ u: builderId, p: prn || 'N/A', b: builderId, n: studentName, c: college || 'SSPU' })}
              size={240}
              level="M"
              bgColor="#ffffff"
              fgColor="#000000"
              includeMargin={true}
            />
          ) : (
            /* Cybernetic Loading Skeleton if token is generating */
            <div className="w-[240px] h-[240px] bg-slate-900 rounded-xl flex flex-col items-center justify-center space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-[#ff9900]" />
              <span className="text-xs font-mono text-slate-400">Loading pass...</span>
            </div>
          )}
        </div>

        <div className="text-center space-y-1">
          <div className="text-sm font-mono font-bold text-white tracking-wide">
            {builderId ? `@${builderId}` : 'AWS Builder'}
          </div>
          <div className="text-xs font-mono text-slate-400">
            PRN: <span className="text-white font-semibold">{prn || 'N/A'}</span>
          </div>
        </div>
      </div>

      {/* Simple Attendance Notice */}
      <div className="p-3.5 rounded-xl bg-[#0f141c] border border-white/[0.08] text-xs font-sans text-slate-300 leading-relaxed">
        <p className="text-slate-300">
          Show this QR code to the assigned attendance capturing member at the event. After the event has passed, you can check your verified status under the <span className="text-[#00f0ff] font-medium">Verified Event Attendance</span> section.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          onClick={handleDownloadQr}
          disabled={!token || downloading}
          className="flex-1 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-mono text-white transition-all flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {downloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Download className="w-3.5 h-3.5 text-[#ff9900]" />
          )}
          <span>Save QR Pass</span>
        </button>
      </div>
    </div>
  );
};

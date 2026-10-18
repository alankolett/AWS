'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  User,
  Mail,
  Lock,
  GraduationCap,
  Sparkles,
  ArrowRight,
  AlertTriangle,
  Upload,
  CheckCircle2,
  XCircle,
  Loader2,
  Info,
  Terminal,
} from 'lucide-react';
import { AwsLogo } from '@/components/common/AwsLogo';
import { cropAndResizeProfilePhoto, ResizeResult } from '@/lib/imageResize';
import {
  registerStudentAction,
  loginStudentAction,
  checkBuilderIdAvailabilityAction,
} from '@/app/actions/userAuth';

const ENGINEERING_BRANCHES = [
  'B.Tech Computer Science & IT',
  'B.Tech Artificial Intelligence & Data Science',
  'B.Tech Cyber Security & Digital Forensics',
  'B.Tech Mechatronics & Robotics Engineering',
  'B.Tech Automobile Engineering',
  'B.Tech Construction & Infrastructure Engineering',
  'Other Degree / Specialization',
];

export default function PublicAuthPage() {
  const router = useRouter();
  const [tab, setTab] = useState<'signin' | 'register'>('signin');

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Register form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [college, setCollege] = useState('Symbiosis Skills and Professional University');
  const [otherCollege, setOtherCollege] = useState('');
  const [prn, setPrn] = useState('');
  const [year, setYear] = useState('1');
  const [branch, setBranch] = useState(ENGINEERING_BRANCHES[0]);
  const [otherBranch, setOtherBranch] = useState('');
  const [builderId, setBuilderId] = useState('');
  const [builderIdStatus, setBuilderIdStatus] = useState<'idle' | 'checking' | 'valid' | 'invalid'>('idle');
  const [builderIdMessage, setBuilderIdMessage] = useState('');

  // Image Upload & 1:1 Resizer State
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [resizeMeta, setResizeMeta] = useState<ResizeResult | null>(null);
  const [resizing, setResizing] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Register status
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState('');

  const isSspu = college === 'Symbiosis Skills and Professional University';

  // Live validation of AWS Builder ID on blur or change
  const handleValidateBuilderId = async (idInput: string) => {
    const clean = idInput.toLowerCase().trim();
    setBuilderId(clean);

    if (!clean) {
      setBuilderIdStatus('idle');
      setBuilderIdMessage('');
      return;
    }

    if (clean.length < 3) {
      setBuilderIdStatus('invalid');
      setBuilderIdMessage('Invalid');
      return;
    }

    setBuilderIdStatus('checking');
    const res = await checkBuilderIdAvailabilityAction(clean);
    if (res.available) {
      setBuilderIdStatus('valid');
      setBuilderIdMessage('Valid');
    } else {
      setBuilderIdStatus('invalid');
      setBuilderIdMessage('Invalid');
    }
  };

  // Profile Photo File Selection & 1:1 Square Auto-Resizing
  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setResizing(true);
    setRegisterError('');

    try {
      // Automatic center 1:1 square crop + 400x400 WebP resize
      const result = await cropAndResizeProfilePhoto(file, 400, 0.85);
      setPhotoFile(result.file);
      setPhotoPreview(result.previewUrl);
      setResizeMeta(result);
    } catch (err: any) {
      setRegisterError(`Image processing error: ${err?.message || 'Failed to resize photo'}`);
    } finally {
      setResizing(false);
    }
  };

  // Submit Handler: Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');

    const res = await loginStudentAction(loginEmail, loginPassword);
    setLoginLoading(false);

    if (res.error) {
      setLoginError(res.error);
    } else {
      router.push('/profile');
      router.refresh();
    }
  };

  // Submit Handler: Register
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterLoading(true);
    setRegisterError('');

    // Pre-flight validation
    if (!fullName.trim()) {
      setRegisterError('Please enter your full name.');
      setRegisterLoading(false);
      return;
    }

    if (isSspu && !/^\d{10}$/.test(prn.trim())) {
      setRegisterError('SSPU students must enter their exact 10-digit PRN for attendance recognition.');
      setRegisterLoading(false);
      return;
    }

    if (!builderId.trim() || builderIdStatus === 'invalid') {
      setRegisterError('Please provide a valid, unique AWS Builder ID.');
      setRegisterLoading(false);
      return;
    }

    if (!photoFile) {
      setRegisterError('Profile photo is mandatory. Please upload your portrait photo.');
      setRegisterLoading(false);
      return;
    }

    const formData = new FormData();
    formData.append('fullName', fullName.trim());
    formData.append('email', email.trim());
    formData.append('password', password);
    formData.append('college', college);
    formData.append('otherCollege', otherCollege);
    formData.append('prn', prn.trim());
    formData.append('year', year);
    formData.append('branch', branch === 'Other Degree / Specialization' && otherBranch ? otherBranch : branch);
    formData.append('builderId', builderId.toLowerCase().trim());
    formData.append('avatarFile', photoFile);

    const res = await registerStudentAction(formData);
    setRegisterLoading(false);

    if (res.error) {
      setRegisterError(res.error);
    } else {
      router.push('/profile');
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen py-12 px-4 sm:px-6 lg:px-8 flex items-center justify-center relative">
      <div className="max-w-xl w-full space-y-8 relative z-10">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <Link href="/home" className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#080b10] border border-white/[0.12] hover:border-[#ff9900]/50 transition-all shadow-xl group">
            <AwsLogo className="w-7 h-auto" variant="dual" />
            <span className="text-xs font-mono font-bold text-white tracking-wider uppercase group-hover:text-[#ff9900] transition-colors">
              AWS Student Builder Group @ SSPU
            </span>
          </Link>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-white font-sans tracking-tight">
            {tab === 'signin' ? 'Sign In to Builder Portal' : 'Create Student Builder Account'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 font-sans max-w-md mx-auto">
            {tab === 'signin'
              ? 'Sign in to access all events, workshops, and attendee passes seamlessly.'
              : 'Join the official AWS Student Builder Group community to access events seamlessly.'}
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex p-1 rounded-2xl bg-[#0f141c] border border-white/[0.1] shadow-xl">
          <button
            type="button"
            onClick={() => setTab('signin')}
            className={`flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-mono font-bold transition-all ${
              tab === 'signin'
                ? 'bg-[#ff9900] text-black shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setTab('register')}
            className={`flex-1 py-2.5 rounded-xl text-xs sm:text-sm font-mono font-bold transition-all ${
              tab === 'register'
                ? 'bg-[#ff9900] text-black shadow-md'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        {/* Card Box */}
        <div className="p-6 sm:p-8 rounded-3xl bg-[#0f141c]/90 backdrop-blur-2xl border border-white/[0.12] shadow-2xl space-y-6">
          {tab === 'signin' ? (
            /* ==================================================================== */
            /* 1. SIGN IN FORM                                                      */
            /* ==================================================================== */
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              {loginError && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-medium">
                  Registered Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-medium">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] text-black font-sans font-bold text-sm tracking-wide transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {loginLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Credentials...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In to Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            /* ==================================================================== */
            /* 2. REGISTRATION FORM                                                 */
            /* ==================================================================== */
            <form onSubmit={handleRegisterSubmit} className="space-y-6">
              {registerError && (
                <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs font-mono flex items-start gap-2.5">
                  <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{registerError}</span>
                </div>
              )}

              {/* NOTICE: DATA CANNOT BE CHANGED */}
              <div className="p-4 rounded-2xl bg-[#ff9900]/10 border border-[#ff9900]/30 space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono text-[#ff9900] font-bold uppercase tracking-wider">
                  <AlertTriangle className="w-4 h-4 text-[#ff9900] shrink-0" />
                  <span>Permanent Record Notice</span>
                </div>
                <p className="text-xs text-slate-300 font-sans leading-relaxed">
                  Your institutional details (<strong>Name, College, PRN, and AWS Builder ID</strong>) are strictly used for attendance purposes and <strong>cannot be changed once your account is created</strong>.
                </p>
              </div>

              {/* Full Name */}
              <div className="space-y-1.5">
                <label className="block text-xs font-mono text-slate-300 font-medium">
                  Full Name (as per University ID) *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rahul Sharma"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                </div>
              </div>

              {/* Email & Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    Password (min. 6 characters) *
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                </div>
              </div>

              {/* College Selection */}
              <div className="space-y-2">
                <label className="block text-xs font-mono text-slate-300 font-medium">
                  University / College *
                </label>
                <select
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                >
                  <option value="Symbiosis Skills and Professional University">
                    Symbiosis Skills and Professional University (SSPU, Kiwale)
                  </option>
                  <option value="Other">Other University / College</option>
                </select>
                {college === 'Other' && (
                  <input
                    type="text"
                    required
                    value={otherCollege}
                    onChange={(e) => setOtherCollege(e.target.value)}
                    placeholder="Enter College Name"
                    className="w-full px-3.5 py-2 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors mt-2"
                  />
                )}
              </div>

              {/* PRN Field with Note */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    {isSspu ? 'SSPU 10-Digit PRN *' : 'College Roll / Registration No.'}
                  </label>
                  {isSspu && (
                    <span className="text-[10px] font-mono text-[#ff9900]">Strictly 10 Digits</span>
                  )}
                </div>
                <input
                  type="text"
                  required={isSspu}
                  maxLength={isSspu ? 10 : 30}
                  value={prn}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (isSspu) {
                      setPrn(val.replace(/\D/g, '').slice(0, 10));
                    } else {
                      setPrn(val);
                    }
                  }}
                  placeholder={isSspu ? 'e.g. 2301010101' : 'Registration No.'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-mono tracking-wider focus:outline-none focus:border-[#ff9900] transition-colors"
                />
                <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] font-mono flex items-start gap-2">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-400" />
                  <span>
                    {isSspu
                      ? 'Add your PRN correctly for university attendance mapping.'
                      : 'Non-SSPU students will be tracked via their designated registration number.'}
                  </span>
                </div>
              </div>

              {/* Year & Branch */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    Academic Year *
                  </label>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  >
                    <option value="1">1st Year</option>
                    <option value="2">2nd Year</option>
                    <option value="3">3rd Year</option>
                    <option value="4">4th Year</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    Engineering Branch / Stream *
                  </label>
                  <select
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                  >
                    {ENGINEERING_BRANCHES.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {branch === 'Other Degree / Specialization' && (
                <input
                  type="text"
                  required
                  value={otherBranch}
                  onChange={(e) => setOtherBranch(e.target.value)}
                  placeholder="Specify Specialization"
                  className="w-full px-3.5 py-2 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-sans focus:outline-none focus:border-[#ff9900] transition-colors"
                />
              )}

              {/* AWS Builder ID (Mandatory) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono text-slate-300 font-medium flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#ff9900]" />
                    <span>AWS Builder ID (Mandatory) *</span>
                  </label>
                  <span className="text-[10px] font-mono text-slate-400">min 3 chars, lowercase</span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={builderId}
                    onChange={(e) => handleValidateBuilderId(e.target.value)}
                    onBlur={(e) => handleValidateBuilderId(e.target.value)}
                    placeholder="e.g. rahulcloud99"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#080b10] border border-white/[0.1] text-white text-sm font-mono focus:outline-none focus:border-[#ff9900] transition-colors"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {builderIdStatus === 'checking' && (
                      <Loader2 className="w-4 h-4 animate-spin text-[#ff9900]" />
                    )}
                    {builderIdStatus === 'valid' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )}
                    {builderIdStatus === 'invalid' && (
                      <XCircle className="w-4 h-4 text-red-400" />
                    )}
                  </div>
                </div>
                {builderIdMessage && (
                  <p
                    className={`text-[11px] font-mono ${
                      builderIdStatus === 'valid' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {builderIdMessage}
                  </p>
                )}
                <p className="text-[10px] font-mono text-slate-400">
                  Don't have an AWS Builder ID? Get one free at{' '}
                  <a
                    href="https://profile.aws.amazon.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#ff9900] hover:underline"
                  >
                    profile.aws.amazon.com
                  </a>
                </p>
              </div>

              {/* Profile Photo Upload */}
              <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono text-slate-300 font-medium">
                    Profile Photo *
                  </label>
                  <span className="text-[10px] font-mono text-[#ff9900]">1:1 Aspect Ratio Advised</span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Preview Circle */}
                  <div className="relative w-24 h-24 rounded-full overflow-hidden bg-[#080b10] border-2 border-[#ff9900] shrink-0 shadow-lg flex items-center justify-center">
                    {photoPreview ? (
                      <img
                        src={photoPreview}
                        alt="Profile preview"
                        className="w-full h-full object-cover rounded-full"
                      />
                    ) : (
                      <User className="w-10 h-10 text-slate-600" />
                    )}
                    {resizing && (
                      <div className="absolute inset-0 bg-black/75 flex items-center justify-center">
                        <Loader2 className="w-5 h-5 animate-spin text-[#ff9900]" />
                      </div>
                    )}
                  </div>

                  {/* Upload Controls & Metadata */}
                  <div className="flex-1 space-y-2 text-center sm:text-left">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-mono text-white transition-all inline-flex items-center gap-2"
                    >
                      <Upload className="w-3.5 h-3.5 text-[#ff9900]" />
                      <span>{photoPreview ? 'Change Portrait Photo' : 'Upload Profile Photo'}</span>
                    </button>

                    <p className="text-[10px] font-sans text-slate-400">
                      A 1:1 aspect ratio square photo is advised.
                    </p>
                  </div>
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={registerLoading || resizing || builderIdStatus === 'invalid'}
                className="w-full py-3.5 rounded-xl bg-[#ff9900] hover:bg-[#ffaa22] text-black font-sans font-bold text-sm tracking-wide transition-all shadow-xl flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {registerLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Creating Account & Generating QR Pass...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Complete Registration & Generate Pass</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

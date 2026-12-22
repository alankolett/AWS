'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@/lib/infrastructure/supabase/client';
import { AwsLogo } from '@/components/common/AwsLogo';
import {
  Layout,
  User,
  Calendar,
  Users,
  Shield,
  ExternalLink,
  LogOut,
  Sparkles,
  Award,
  BadgeCheck,
  MessageSquare,
  QrCode,
  UserCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X
} from 'lucide-react';

export default function OpsConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [newPassword, setNewPassword] = useState('');
  const [passwordUpdating, setPasswordUpdating] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('sbg-ops-sidebar-collapsed');
      if (saved === 'true') {
        setSidebarCollapsed(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('sbg-ops-sidebar-collapsed', String(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    async function checkAuth() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        router.push('/ops/auth');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (!profile || (profile.role !== 'admin' && profile.role !== 'member')) {
        await supabase.auth.signOut();
        router.push('/ops/auth');
        return;
      }

      setUser(profile);
      setLoading(false);
    }
    checkAuth();
  }, [router, supabase]);

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordUpdating(true);
    setPasswordError('');

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setPasswordError(error.message);
      setPasswordUpdating(false);
      return;
    }

    await supabase.from('profiles').update({ needs_password_change: false }).eq('id', user.id);
    setUser({ ...user, needs_password_change: false });
    setPasswordUpdating(false);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center w-full min-h-[60vh]">
        <div className="font-mono text-[#ff9900] text-sm animate-pulse flex items-center gap-2">
          <span>Authenticating Console Credentials...</span>
        </div>
      </div>
    );
  }

  if (user?.needs_password_change) {
    return (
      <div className="flex flex-col items-center justify-center w-full min-h-[80vh] px-4">
        <div className="w-full max-w-md p-8 rounded-2xl bg-[#0f141c] border border-[#ff9900]/30 shadow-[0_0_20px_rgba(255,153,0,0.12)]">
          <h1 className="text-xl font-bold text-[#ff9900] mb-2 font-sans">Set Permanent Password</h1>
          <p className="text-slate-400 text-xs mb-6">
            You signed in using a temporary passkey. Please set your permanent account password to continue.
          </p>
          <form onSubmit={handleSetPassword} className="space-y-4">
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-[#080b10] border border-white/[0.1] rounded-lg px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#ff9900]"
              placeholder="New Password (min 6 characters)"
              minLength={6}
            />
            <button
              type="submit"
              disabled={passwordUpdating}
              className="w-full bg-[#ff9900] hover:bg-[#e68a00] text-[#080b10] font-bold py-2.5 rounded-lg text-xs transition-colors disabled:opacity-50"
            >
              {passwordUpdating ? 'Updating...' : 'Set Permanent Password'}
            </button>
            {passwordError && <p className="text-red-400 text-xs mt-2 font-mono">{passwordError}</p>}
          </form>
        </div>
      </div>
    );
  }

  const isAdmin = user?.role === 'admin';

  const navItems = isAdmin
    ? [
        { label: 'Home CMS', href: '/ops/console/home', icon: Layout },
        { label: 'Events Manager', href: '/ops/console/events', icon: Calendar },
        { label: 'User Directory', href: '/ops/console/users', icon: UserCheck },
        { label: 'Certificates', href: '/ops/console/certificates', icon: BadgeCheck },
        { label: 'Scanner PWA', href: '/ops/scanner', icon: QrCode },
        { label: 'Team & Domains', href: '/ops/console/team', icon: Users },
        { label: 'Founder Story', href: '/ops/console/founder', icon: Award },
        { label: 'Contact Info', href: '/ops/console/contact', icon: MessageSquare },
        { label: 'My Profile', href: '/ops/console/my-profile', icon: User },
        { label: 'Provisioning', href: '/ops/console/provision', icon: Shield },
      ]
    : [
        { label: 'Scanner PWA', href: '/ops/scanner', icon: QrCode },
        { label: 'Events (View)', href: '/ops/console/events', icon: Calendar },
        { label: 'Certificates', href: '/ops/console/certificates', icon: BadgeCheck },
        { label: 'My Profile', href: '/ops/console/my-profile', icon: User },
      ];

  const renderNavLinks = (collapsed: boolean, onNavigate?: () => void) =>
    navItems.map((item) => {
      const isActive = pathname === item.href;
      const Icon = item.icon;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={onNavigate}
          title={collapsed ? item.label : undefined}
          aria-current={isActive ? 'page' : undefined}
          className={`flex items-center rounded-lg text-xs font-mono transition-all ${
            collapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
          } ${
            isActive
              ? 'bg-[#ff9900]/10 text-white font-bold border border-[#ff9900]/30 shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#ff9900]' : 'text-slate-400'}`} />
          {!collapsed && <span className="truncate">{item.label}</span>}
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-[#080b10] text-[#f1f5f9] flex flex-col w-full selection:bg-[#ff9900]/30 selection:text-white">
      {/* Compact Top Utility Bar */}
      <header className="sticky top-0 z-50 w-full h-14 bg-[#0f141c]/95 backdrop-blur-md border-b border-white/[0.08] px-3 sm:px-5 flex items-center justify-between gap-3">
        {/* Left: Sidebar Toggle + Brand & Badge */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleSidebar}
            className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/[0.1] bg-white/[0.03] text-slate-300 hover:text-[#ff9900] hover:border-[#ff9900]/40 hover:bg-[#ff9900]/10 transition-colors shrink-0"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>

          <Link href="/ops/console" className="flex items-center gap-2.5 group min-w-0">
            <div className="h-8 px-2 rounded-md bg-[#080b10] border border-white/[0.15] flex items-center justify-center shrink-0">
              <AwsLogo className="w-8 h-auto" variant="dual" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-sm tracking-tight text-white group-hover:text-[#ff9900] transition-colors font-sans truncate">
                SBG Ops Console
              </span>
              <span className="hidden sm:block text-[10px] font-mono text-slate-400 truncate">
                SSPU Chapter Engine
              </span>
            </div>
          </Link>

          <span
            className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase shrink-0 ${
              isAdmin
                ? 'bg-[#ff9900]/20 text-[#ff9900] border border-[#ff9900]/30'
                : 'bg-[#00f0ff]/20 text-[#00f0ff] border border-[#00f0ff]/30'
            }`}
          >
            {isAdmin ? 'ADMIN' : 'MEMBER'}
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/home"
            target="_blank"
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-slate-300 hover:text-white border border-white/[0.08] transition-colors"
            title="Open Public Website"
          >
            <span>Live Site</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </Link>

          <button
            onClick={async () => {
              await supabase.auth.signOut();
              router.push('/ops/auth');
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] text-xs font-mono text-slate-300 hover:text-white hover:bg-white/[0.05] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Body Shell: Vertical Left Sidebar + Main Content */}
      <div className="flex flex-1 w-full min-h-[calc(100vh-3.5rem)]">
        {/* Desktop Collapsible Left Sidebar */}
        <aside
          className={`hidden md:flex flex-col shrink-0 bg-[#0f141c] border-r border-white/[0.08] sticky top-14 h-[calc(100vh-3.5rem)] transition-[width] duration-200 ease-in-out ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 pb-2 text-[10px] font-mono uppercase tracking-[0.14em] text-slate-500">
                Console Menu
              </p>
            )}
            <nav className="space-y-1" aria-label="Ops Console Navigation">
              {renderNavLinks(sidebarCollapsed)}
            </nav>
          </div>

          <div className="border-t border-white/[0.08] p-2.5">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={toggleSidebar}
                className="w-full flex items-center justify-center py-2 rounded-lg text-slate-400 hover:text-[#ff9900] hover:bg-white/[0.04] transition-colors"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-[#080b10]/70 border border-white/[0.06]">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white truncate">
                    {user?.full_name || user?.email || 'Operator'}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 truncate">
                    {user?.email || (isAdmin ? 'admin' : 'member')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={toggleSidebar}
                  className="p-1.5 rounded-md text-slate-400 hover:text-[#ff9900] hover:bg-white/[0.06] transition-colors shrink-0"
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                >
                  <PanelLeftClose className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#0f141c] border-r border-white/[0.1] flex flex-col shadow-2xl">
              <div className="h-14 px-4 border-b border-white/[0.08] flex items-center justify-between">
                <span className="text-xs font-mono uppercase tracking-[0.12em] text-slate-300">
                  Console Menu
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-white/[0.1] text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
                  aria-label="Close navigation menu"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Mobile Ops Console Navigation">
                {renderNavLinks(false, () => setMobileMenuOpen(false))}
              </nav>

              <div className="border-t border-white/[0.08] p-3 space-y-2">
                <Link
                  href="/home"
                  target="_blank"
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-mono text-slate-300 hover:text-white border border-white/[0.08] transition-colors"
                >
                  <span>Live Site</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </Link>
              </div>
            </aside>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 w-full max-w-[1440px] mx-auto p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}

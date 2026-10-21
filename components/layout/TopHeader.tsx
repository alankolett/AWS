'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, User, QrCode, LogOut, ShieldCheck } from 'lucide-react';
import { AwsLogo } from '@/components/common/AwsLogo';
import { SignOutButton } from '@/components/features/SignOutButton';
import { getStudentSessionAction } from '@/app/actions/userAuth';
import { createClient } from '@/lib/infrastructure/supabase/client';

interface HeaderUser {
  id: string;
  name: string;
  avatarUrl?: string;
  builderId?: string;
  isOps?: boolean;
  role?: string;
}

export const TopHeader: React.FC = () => {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Authenticated user state
  const [currentUser, setCurrentUser] = useState<HeaderUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function checkUser() {
      try {
        const isOpsRoute = pathname?.startsWith('/ops');

        // 1. If on an ops route (especially /ops/scanner), prioritize /ops/auth state
        if (isOpsRoute) {
          const supabase = createClient();
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            let fullName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || '';
            let avatarUrl = session.user.user_metadata?.avatar_url || '';
            let role = 'member';

            // If online, fetch fresh role and name from profiles table
            if (typeof navigator !== 'undefined' && navigator.onLine) {
              try {
                const { data: profile } = await supabase
                  .from('profiles')
                  .select('id, full_name, avatar_url, role')
                  .eq('id', session.user.id)
                  .maybeSingle();

                if (profile) {
                  fullName = profile.full_name || fullName;
                  avatarUrl = profile.avatar_url || avatarUrl;
                  role = profile.role || role;
                }
              } catch {
                // Ignore offline network failure in PWA
              }
            }

            if (isMounted) {
              setCurrentUser({
                id: session.user.id,
                name: fullName || session.user.email?.split('@')[0] || 'Chapter Team',
                avatarUrl: avatarUrl || undefined,
                isOps: true,
                role,
              });
              setAuthLoading(false);
              return;
            }
          }
        }

        // 2. Check student session
        const session = await getStudentSessionAction();
        if (isMounted) {
          if (session.authenticated && session.user) {
            setCurrentUser({
              ...session.user,
              isOps: false,
            });
          } else {
            // Fallback for ops users on public pages if session is present
            const supabase = createClient();
            const { data: { session: opsSession } } = await supabase.auth.getSession();
            if (opsSession?.user && isOpsRoute) {
              setCurrentUser({
                id: opsSession.user.id,
                name: opsSession.user.user_metadata?.full_name || opsSession.user.email?.split('@')[0] || 'Chapter Team',
                avatarUrl: opsSession.user.user_metadata?.avatar_url || undefined,
                isOps: true,
                role: 'member',
              });
            } else {
              setCurrentUser(null);
            }
          }
        }
      } catch (err) {
        console.warn('TopHeader session check error:', err);
        if (isMounted) {
          setCurrentUser(null);
        }
      } finally {
        if (isMounted) {
          setAuthLoading(false);
        }
      }
    }

    checkUser();

    // Listen to Supabase auth state changes
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      checkUser();
    });

    return () => {
      isMounted = false;
      subscription?.unsubscribe();
    };
  }, [pathname]);

  // Don't render the public website TopHeader on the config console
  if (pathname?.startsWith('/ops/console')) {
    return null;
  }

  const navLinks = [
    { label: 'About', href: '/home' },
    { label: 'Events', href: '/events' },
    { label: 'Founder', href: '/founder' },
    { label: 'Team', href: '/team' },
    { label: 'Contact', href: '/contact' },
  ];

  return (
    <header className="sticky top-0 z-50 w-full h-16 bg-[#080b10]/90 backdrop-blur-md border-b border-white/[0.08] transition-colors">
      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        {/* Left: Clean Brand Logo & Location Pill */}
        <div className="flex items-center gap-3">
          <Link href="/home" className="flex items-center gap-2.5 group">
            <div className="h-8 px-2 rounded-md bg-[#0f141c] border border-white/[0.12] flex items-center justify-center">
              <AwsLogo className="w-8 h-auto" variant="dual" />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-sm tracking-tight text-white group-hover:text-[#ff9900] transition-colors font-sans">
                SBG @ SSPU
              </span>
              <span className="text-[10px] text-slate-400 font-sans hidden sm:block">
                Symbiosis Skills Univ.
              </span>
            </div>
          </Link>

          <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-slate-400">
            Kiwale Campus, Pune
          </span>
        </div>

        {/* Center: Clean Text Navigation with Subtle Hover Underlines */}
        <nav className="hidden lg:flex items-center gap-8">
          {navLinks.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.label}
                href={link.href}
                className={`relative text-sm font-sans transition-colors py-1 ${
                  isActive
                    ? 'text-white font-semibold after:w-full'
                    : 'text-slate-300 hover:text-white'
                } after:content-[''] after:absolute after:bottom-0 after:left-0 after:w-0 after:h-[2px] after:bg-[#ff9900] hover:after:w-full after:transition-all after:duration-200`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: User Authentication Action & Chapter Badge */}
        <div className="flex items-center gap-3">
          {/* Public Auth Button / Authenticated Profile Avatar Pill */}
          {!authLoading && (
            <>
              {currentUser ? (
                <div className="flex items-center gap-2">
                  <Link
                    href={currentUser.isOps ? '/ops/console' : '/profile'}
                    className={`flex items-center gap-2 p-1 pl-1.5 pr-3 rounded-full bg-[#0f141c] hover:bg-[#141b26] border transition-all shadow-md group ${
                      currentUser.isOps
                        ? 'border-purple-500/40 hover:border-purple-500/80 shadow-[0_0_12px_rgba(168,85,247,0.15)]'
                        : 'border-white/[0.14] hover:border-[#ff9900]/60'
                    }`}
                    title={currentUser.isOps ? 'Chapter Ops Session · Open Console' : 'My Builder Profile & QR Pass'}
                  >
                    <div className={`relative w-7 h-7 rounded-full overflow-hidden bg-[#080b10] border shrink-0 flex items-center justify-center ${
                      currentUser.isOps ? 'border-purple-400' : 'border-[#ff9900]'
                    }`}>
                      {currentUser.avatarUrl ? (
                        <img
                          src={currentUser.avatarUrl}
                          alt={currentUser.name}
                          className="w-full h-full object-cover rounded-full"
                        />
                      ) : currentUser.isOps ? (
                        <ShieldCheck className="w-4 h-4 text-purple-400" />
                      ) : (
                        <User className="w-4 h-4 text-[#ff9900]" />
                      )}
                    </div>
                    <div className="flex flex-col text-left">
                      <span className={`text-xs font-mono font-bold text-white transition-colors max-w-[90px] sm:max-w-[120px] truncate ${
                        currentUser.isOps ? 'group-hover:text-purple-300' : 'group-hover:text-[#ff9900]'
                      }`}>
                        {currentUser.name.split(' ')[0]}
                      </span>
                      {currentUser.isOps && (
                        <span className="text-[9px] font-mono font-bold text-purple-400 uppercase leading-none">
                          {currentUser.role || 'OPS'}
                        </span>
                      )}
                    </div>
                  </Link>

                  {currentUser.isOps && (
                    <button
                      onClick={async () => {
                        const supabase = createClient();
                        await supabase.auth.signOut();
                        window.location.href = '/ops/auth';
                      }}
                      className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/[0.1] hover:border-red-500/40 text-[11px] font-mono text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-all"
                      title="Sign Out of Ops"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
              ) : (
                <Link
                  href={pathname?.startsWith('/ops') ? '/ops/auth' : '/auth'}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#ff9900] hover:bg-[#ffaa22] text-black font-sans font-bold text-xs tracking-wide transition-all shadow-md hover:scale-105 active:scale-95"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{pathname?.startsWith('/ops') ? 'Ops Sign In' : 'Sign In'}</span>
                </Link>
              )}
            </>
          )}

          <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-slate-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>ap-south-1</span>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="lg:hidden p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
            aria-label="Toggle Navigation"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#080b10] border-b border-white/[0.08] px-4 py-4 space-y-3">
          <div className="flex flex-col space-y-2">
            {navLinks.map((link) => (
              <Link
                key={link.label}
                href={link.href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-md text-sm text-slate-300 hover:text-white hover:bg-white/[0.04] transition-colors"
              >
                {link.label}
              </Link>
            ))}

            {/* Mobile Auth Actions */}
            <div className="pt-2 border-t border-white/[0.08]">
              {currentUser ? (
                <div className="flex items-center justify-between py-1">
                  <Link
                    href={currentUser.isOps ? '/ops/console' : '/profile'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2 text-xs font-mono font-bold ${
                      currentUser.isOps ? 'text-purple-400' : 'text-[#ff9900]'
                    }`}
                  >
                    {currentUser.isOps ? <ShieldCheck className="w-4 h-4 text-purple-400" /> : <QrCode className="w-4 h-4" />}
                    <span>{currentUser.isOps ? `Ops Session (${(currentUser.role || 'Member').toUpperCase()})` : 'My Profile & QR Pass'}</span>
                  </Link>
                  {currentUser.isOps ? (
                    <button
                      onClick={async () => {
                        setMobileMenuOpen(false);
                        const supabase = createClient();
                        await supabase.auth.signOut();
                        window.location.href = '/ops/auth';
                      }}
                      className="text-xs font-mono text-slate-400 hover:text-red-400 transition-colors"
                    >
                      Sign Out
                    </button>
                  ) : (
                    <SignOutButton
                      redirectTo="/auth"
                      className="text-xs font-mono text-slate-400 hover:text-red-400"
                    >
                      Sign Out
                    </SignOutButton>
                  )}
                </div>
              ) : (
                <Link
                  href={pathname?.startsWith('/ops') ? '/ops/auth' : '/auth'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-2 w-full py-2 rounded-xl bg-[#ff9900] text-black font-sans font-bold text-xs"
                >
                  <User className="w-4 h-4" />
                  <span>{pathname?.startsWith('/ops') ? 'Ops Team Sign In' : 'Sign In / Create Account'}</span>
                </Link>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between text-xs font-mono text-slate-400">
            <span>SSPU Kiwale Campus</span>
            <span>ap-south-1</span>
          </div>
        </div>
      )}
    </header>
  );
};

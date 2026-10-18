'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/infrastructure/supabase/client';
import { logoutUserAction } from '@/app/actions/userAuth';
import { Loader2 } from 'lucide-react';

interface SignOutButtonProps {
  className?: string;
  redirectTo?: string;
  children?: React.ReactNode;
}

export function SignOutButton({
  className,
  redirectTo = '/auth',
  children,
}: SignOutButtonProps) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleSignOut = async (e: React.MouseEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const supabase = createClient();
      // 1. Sign out on client to clear localStorage/sessionStorage tokens immediately
      await supabase.auth.signOut();
      // 2. Sign out on server to clear HTTP cookies and revalidate layout
      await logoutUserAction();
      // 3. Transition to destination
      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      console.error('Sign out error:', err);
      window.location.href = redirectTo;
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={loading}
      className={className}
    >
      {loading ? (
        <span className="flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Signing out...</span>
        </span>
      ) : (
        children || 'Sign Out'
      )}
    </button>
  );
}

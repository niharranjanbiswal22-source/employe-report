import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Session, User } from '@supabase/supabase-js';
import { getAuthRedirectUrl, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { Profile } from '@/types/database';
import { registerPushTokenForUser } from '@/lib/notifications';

export type AuthGateStatus =
  | 'loading'
  | 'unauthenticated'
  | 'unverified_email'
  | 'pending_approval'
  | 'blocked'
  | 'recovery'
  | 'authenticated';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  gateStatus: AuthGateStatus;
  gateMessage: string | null;
  unreadNotifications: number;
  refreshProfile: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  resendVerificationEmail: (email: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [gateStatus, setGateStatus] = useState<AuthGateStatus>('loading');
  const [gateMessage, setGateMessage] = useState<string | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const recordedLoginRef = useRef<string | null>(null);

  const refreshUnreadCount = useCallback(async (profileId?: string) => {
    const pid = profileId ?? profile?.id;
    if (!pid) return;
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', pid)
      .eq('is_read', false);
    setUnreadNotifications(count ?? 0);
  }, [profile?.id]);

  const loadAuthorizedProfile = useCallback(
    async (activeSession: Session | null, inRecovery = false) => {
      if (inRecovery) {
        setGateStatus('recovery');
        return;
      }
      if (!activeSession?.user) {
        setProfile(null);
        setGateStatus('unauthenticated');
        setGateMessage(null);
        setUnreadNotifications(0);
        return;
      }

      const authUser = activeSession.user;
      setUser(authUser);

      // Enforce email verification
      if (!authUser.email_confirmed_at) {
        setGateStatus('unverified_email');
        setGateMessage('Please verify your email address using the link sent to your inbox before accessing your workspace.');
        return;
      }

      const { data: profData, error: profErr } = await supabase
        .from('profiles')
        .select('*, companies(*), departments(*)')
        .eq('auth_user_id', authUser.id)
        .single();

      if (profErr || !profData) {
        setProfile(null);
        setGateStatus('blocked');
        setGateMessage('Authorized profile not found. Please contact your Company Administrator.');
        return;
      }

      const typedProfile = profData as Profile;
      setProfile(typedProfile);

      // Sync email_verified flag if needed
      if (!typedProfile.email_verified && authUser.email_confirmed_at) {
        await supabase
          .from('profiles')
          .update({ email_verified: true })
          .eq('id', typedProfile.id);
      }

      if (typedProfile.status === 'blocked' || typedProfile.status === 'deactivated' || typedProfile.status === 'rejected') {
        setGateStatus('blocked');
        setGateMessage(
          `Your account status is "${typedProfile.status.toUpperCase()}". Please contact your administrator.`
        );
        return;
      }

      if (typedProfile.role !== 'super_admin') {
        const compStatus = typedProfile.companies?.status;
        if (compStatus === 'pending' || typedProfile.status === 'pending_approval') {
          setGateStatus('pending_approval');
          setGateMessage(
            compStatus === 'pending'
              ? 'Your company registration is awaiting App Owner approval.'
              : 'Your employee account is awaiting Company Admin approval.'
          );
          return;
        }
        if (compStatus && compStatus !== 'active') {
          setGateStatus('blocked');
          setGateMessage(`Your company workspace is currently ${compStatus}.`);
          return;
        }
      }

      setGateStatus('authenticated');
      setGateMessage(null);

      // Record login once per session
      if (recordedLoginRef.current !== activeSession.access_token) {
        recordedLoginRef.current = activeSession.access_token;
        await Promise.all([
          supabase.from('login_history').insert({
            company_id: typedProfile.company_id,
            user_id: typedProfile.id,
            platform: Platform.OS,
            device_info: `${Platform.OS} (${Platform.Version})`,
          }),
          supabase
            .from('profiles')
            .update({ last_login_at: new Date().toISOString() })
            .eq('id', typedProfile.id),
          registerPushTokenForUser(typedProfile.id),
          refreshUnreadCount(typedProfile.id),
        ]);
      } else {
        await refreshUnreadCount(typedProfile.id);
      }
    },
    [refreshUnreadCount]
  );

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setGateStatus('unauthenticated');
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      loadAuthorizedProfile(data.session);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        loadAuthorizedProfile(nextSession, true);
      } else {
        loadAuthorizedProfile(nextSession, false);
      }
    });

    return () => listener.subscription.unsubscribe();
  }, [loadAuthorizedProfile]);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await loadAuthorizedProfile(data.session);
  }, [loadAuthorizedProfile]);

  const resendVerificationEmail = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: getAuthRedirectUrl('/login') },
    });
    return error ? { error: error.message } : {};
  }, []);

  const signOut = useCallback(async () => {
    recordedLoginRef.current = null;
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
    setGateStatus('unauthenticated');
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        gateStatus,
        gateMessage,
        unreadNotifications,
        refreshProfile,
        refreshUnreadCount: () => refreshUnreadCount(),
        resendVerificationEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

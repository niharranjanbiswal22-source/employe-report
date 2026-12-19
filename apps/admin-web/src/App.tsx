import { useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import { Profile } from './types/database';
import { LoginView } from './components/LoginView';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';

export function App() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);

  const loadSessionProfile = async () => {
    setLoading(true);
    try {
      const { data: sessionRes } = await supabase.auth.getSession();
      const user = sessionRes.session?.user;
      if (!user) {
        setProfile(null);
        return;
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('*')
        .eq('auth_user_id', user.id)
        .single();

      if (prof && prof.role === 'super_admin' && prof.status === 'active') {
        setProfile(prof as Profile);
      } else {
        setProfile(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSessionProfile();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
      }
      if (event === 'SIGNED_OUT') {
        setProfile(null);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F5F7FB]">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#2563EB] border-t-transparent" />
          <p className="mt-3 text-sm font-medium text-slate-600">Loading EMPLOYE REPORT...</p>
        </div>
      </div>
    );
  }

  if (!profile || recoveryMode) {
    return (
      <LoginView
        recoveryMode={recoveryMode}
        onExitRecovery={() => setRecoveryMode(false)}
        onAuthSuccess={loadSessionProfile}
      />
    );
  }

  return (
    <SuperAdminDashboard
      profile={profile}
      onLogout={async () => {
        await supabase.auth.signOut();
        setProfile(null);
      }}
    />
  );
}

export default App;

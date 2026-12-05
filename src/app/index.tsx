import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { logout } from '../lib/auth';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { AppShell } from '../screens/AppShell';
import { LoginScreen } from '../screens/LoginScreen';
import { WelcomeScreen } from '../screens/WelcomeScreen';
import { Button } from '../ui/Button';
import { styles } from '../ui/styles';
import { colors, spacing } from '../ui/theme';

// Entry point (this is the only file Expo Router treats as a page).
// It decides: loading -> login screen -> the app.
export default function Root() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // The loaded profile remembers which user it belongs to, so a stale one is never shown.
  const [loadedProfile, setLoadedProfile] = useState<{ userId: string; profile: Profile | null; error: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [welcomeDone, setWelcomeDone] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // The role comes from the database (profiles table), never from the app.
  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id, email, full_name, role')
      .eq('id', userId)
      .single()
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data) setLoadedProfile({ userId, profile: null, error: error?.message || 'Profile not found.' });
        else setLoadedProfile({ userId, profile: data as Profile, error: '' });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, reloadKey]);

  const current = loadedProfile && loadedProfile.userId === userId ? loadedProfile : null;
  const profile = current?.profile ?? null;
  const profileError = current?.error ?? '';

  if (!authReady) {
    return (
      <SafeAreaView style={[styles.safeArea, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.hint} size="large" />
      </SafeAreaView>
    );
  }

  // Logged-out visitors see the welcome slides first, then the login page.
  if (!session) return welcomeDone ? <LoginScreen /> : <WelcomeScreen onDone={() => setWelcomeDone(true)} />;

  if (profileError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.container, { padding: spacing.lg, justifyContent: 'center' }]}>
          <Text style={styles.screenHeadingTitle}>Could not load your account</Text>
          <Text style={styles.screenSubDescription}>{profileError}</Text>
          <Button title="Try again" size="md" block icon="refresh" onPress={() => setReloadKey((k) => k + 1)} style={{ marginBottom: spacing.smd }} />
          <Button title="Log out" size="md" block variant="outline" icon="log-out-outline" onPress={logout} />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={[styles.safeArea, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={colors.hint} size="large" />
      </SafeAreaView>
    );
  }

  return <AppShell key={profile.id} profile={profile} onProfileUpdated={() => setReloadKey((k) => k + 1)} />;
}

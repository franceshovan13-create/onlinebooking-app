import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import * as SystemUI from 'expo-system-ui';
import { completeWebOAuth, logout } from '../lib/auth';
import { loadLang, t, useLang } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { AppShell } from './AppShell';
import { LoginScreen } from './LoginScreen';
import { WelcomeScreen } from './WelcomeScreen';
import { Button } from '../ui/Button';
import { fadeScreen } from '../ui/motion';
import { colors, spacing, type } from '../ui/theme';

// The app's root (mounted by src/app/index.tsx once the colour scheme is known).
// It decides: loading -> login screen -> the app.
export function Root() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  // The loaded profile remembers which user it belongs to, so a stale one is never shown.
  const [loadedProfile, setLoadedProfile] = useState<{ userId: string; profile: Profile | null; error: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [welcomeDone, setWelcomeDone] = useState(false);
  const [oauthError, setOauthError] = useState('');
  // Changing the language remounts the app below, so every screen shows it.
  const lang = useLang();

  useEffect(() => {
    // The window behind the app (seen during transitions and under the keyboard).
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});
    loadLang();
    // Web: finish a Google sign-in first (the tokens are in the address bar).
    completeWebOAuth()
      .catch((e: unknown) => setOauthError(e instanceof Error ? e.message : String(e)))
      .then(() => supabase.auth.getSession())
      .then(({ data }) => {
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
      .select('id, email, full_name, role, phone, address, avatar_path')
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
      <SafeAreaView style={s.center}>
        <ActivityIndicator color={colors.hint} size="large" />
      </SafeAreaView>
    );
  }

  // Logged-out visitors see the welcome slides first, then the login page.
  if (!session) {
    return (
      <Animated.View key={`${welcomeDone || oauthError ? 'login' : 'welcome'}-${lang}`} entering={fadeScreen} style={s.phase}>
        {welcomeDone || oauthError ? <LoginScreen initialError={oauthError} /> : <WelcomeScreen onDone={() => setWelcomeDone(true)} />}
      </Animated.View>
    );
  }

  if (profileError) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.errorBox}>
          <Text style={s.title}>{t('Could not load your account')}</Text>
          <Text style={s.sub}>{profileError}</Text>
          <Button title={t('Try again')} size="md" block icon="refresh" onPress={() => setReloadKey((k) => k + 1)} style={{ marginBottom: spacing.smd }} />
          <Button title={t('Log out')} size="md" block variant="outline" icon="log-out-outline" onPress={logout} />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator color={colors.hint} size="large" />
      </SafeAreaView>
    );
  }

  return (
    <Animated.View key={`${profile.id}-${lang}`} entering={fadeScreen} style={s.phase}>
      <AppShell profile={profile} onProfileUpdated={() => setReloadKey((k) => k + 1)} />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  // Welcome, Login and the app each fade in when they take over the screen
  phase: { flex: 1 },
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', alignItems: 'center' },
  errorBox: { flex: 1, padding: spacing.lg, justifyContent: 'center', width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: type.title,
  sub: { ...type.subhead, marginTop: spacing.xs, marginBottom: spacing.lg },
});

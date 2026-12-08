import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { signInWithGoogle } from '../lib/auth';
import { MIN_PASSWORD } from '../lib/constants';
import { normalizePhone } from '../lib/format';
import { LANGUAGES, setLang, t, useLang } from '../lib/i18n';
import type { LegalDoc } from '../lib/legal';
import { supabase } from '../lib/supabase';
import { Banner } from '../ui/Banner';
import { Button } from '../ui/Button';
import { LegalSheet } from '../ui/LegalSheet';
import { TextField } from '../ui/TextField';
import { colors, radius, shadows, spacing, type } from '../ui/theme';

type Mode = 'login' | 'signup' | 'reset';

// Login, sign up and password reset (one screen, three modes).
// Reset uses a one-time code from the "Reset Password" email, so it works
// inside the app without deep links (the email template must show {{ .Token }}).
export function LoginScreen({ initialError = '' }: { initialError?: string }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mode, setMode] = useState<Mode>('login');
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [legal, setLegal] = useState<LegalDoc | null>(null);
  const lang = useLang();
  const [info, setInfo] = useState('');

  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';

  const switchMode = (next: Mode) => {
    setMode(next);
    setResetStep('request');
    setCode('');
    setError('');
    setInfo('');
    setPassword('');
    setConfirmPassword('');
  };

  const sendResetCode = async (cleanEmail: string) => {
    setBusy(true);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail);
    setBusy(false);
    if (resetError) return setError(resetError.message);
    setResetStep('verify');
    setInfo(t('If {email} has an account, a reset code is on its way. Check your inbox and spam folder.', { email: cleanEmail }));
  };

  const submitReset = async (cleanEmail: string) => {
    if (resetStep === 'request') return sendResetCode(cleanEmail);
    const token = code.trim();
    if (!/^\d{6,10}$/.test(token)) return setError(t('Enter the code from the email.'));
    if (password.length < MIN_PASSWORD) return setError(t('Password must be at least {n} characters.', { n: MIN_PASSWORD }));
    if (password !== confirmPassword) return setError(t('The two passwords do not match.'));

    setBusy(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type: 'recovery' });
    if (verifyError) {
      setBusy(false);
      return setError(verifyError.message);
    }
    // The code signed the user in; set the new password before the app opens.
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) setError(`${updateError.message} ${t('You are logged in; change your password from your profile.')}`);
  };

  const submit = async () => {
    if (busy) return;
    setError('');
    setInfo('');

    const cleanEmail = email.trim().toLowerCase();
    if (isReset) {
      if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return setError(t('Enter a valid email address.'));
      return submitReset(cleanEmail);
    }
    if (!cleanEmail || !password) {
      setError(t('Enter your email and password.'));
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError(t('Enter a valid email address.'));
      return;
    }
    if (isSignup && fullName.trim().length < 2) {
      setError(t('Enter your full name.'));
      return;
    }
    const cleanPhone = normalizePhone(phone);
    if (isSignup && !cleanPhone) {
      setError(t('Enter a valid mobile number, e.g. 0917 123 4567.'));
      return;
    }
    if (isSignup && address.trim().length < 5) {
      setError(t('Enter your address (barangay, city).'));
      return;
    }
    if (isSignup && password.length < MIN_PASSWORD) {
      setError(t('Password must be at least {n} characters.', { n: MIN_PASSWORD }));
      return;
    }
    if (isSignup && password !== confirmPassword) {
      setError(t('The two passwords do not match.'));
      return;
    }

    setBusy(true);
    if (isSignup) {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: { data: { full_name: fullName.trim(), phone: cleanPhone, address: address.trim() } },
      });
      if (signUpError) {
        setError(signUpError.message);
      } else if (!data.session) {
        switchMode('login');
        setInfo(t('Account created. Check your email to confirm it, then log in.'));
      }
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (signInError) setError(signInError.message);
    }
    setBusy(false);
  };

  const google = async () => {
    if (busy) return;
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Google sign-in failed. Please try again.'));
    }
    setBusy(false);
  };

  return (
    <View style={s.safe}>
      {/* light icons over the dark hero */}
      <StatusBar barStyle="light-content" />
      {/* padding on both platforms: Android is edge-to-edge, so the window no longer resizes for the keyboard */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={[s.scroll, { paddingBottom: insets.bottom + spacing.lg }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
        >
          {/* dark hero: logo (login) or back button (sign up / reset), then the title */}
          <View style={[s.hero, { paddingTop: insets.top + spacing.md, minHeight: isSignup ? 0 : Math.round(height * 0.36) }]}>
            <View style={s.heroInner}>
              <View style={s.topRow}>
                {isSignup || isReset ? (
                  <Pressable onPress={() => switchMode('login')} accessibilityRole="button" accessibilityLabel={t('Back to log in')} hitSlop={6}>
                    {({ pressed }) => (
                      <View style={[s.backButton, pressed && { opacity: 0.7 }]}>
                        <Ionicons name="arrow-back" size={20} color={colors.onPrimary} />
                      </View>
                    )}
                  </Pressable>
                ) : (
                  <View style={s.logoTile}>
                    <Image source={require('../../assets/images/logo-dark.png')} style={s.logoImg} resizeMode="contain" />
                  </View>
                )}
              </View>

              <Text style={s.brand}>MotoCare · C-19 Motor Shop</Text>
              <Text style={s.title} accessibilityRole="header">
                {isSignup ? t('Create your account') : isReset ? t('Reset your password') : t('Welcome back')}
              </Text>
              <Text style={s.subtitle}>
                {isSignup
                  ? t('Sign up to book repairs and track their progress.')
                  : isReset
                    ? resetStep === 'request'
                      ? t("Enter your account's email and we'll send you a reset code.")
                      : t('Enter the code from the email and choose a new password.')
                    : t('Log in to book a repair and follow its progress.')}
              </Text>
            </View>
          </View>

          {/* white form card overlapping the bottom of the hero */}
          <View style={s.cardWrap}>
            <View style={s.card}>
              {isSignup && (
                <TextField label={t('Full name')} icon="person-outline" value={fullName} onChangeText={setFullName} placeholder="Juan Dela Cruz" autoCapitalize="words" autoCorrect={false} maxLength={60} />
              )}
              {!(isReset && resetStep === 'verify') && (
                <TextField
                  label={t('Email')}
                  icon="mail-outline"
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  onSubmitEditing={isReset ? submit : undefined}
                />
              )}
              {isSignup && (
                <>
                  <TextField
                    label={t('Mobile number')}
                    icon="call-outline"
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="0917 123 4567"
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    maxLength={16}
                  />
                  <TextField
                    label={t('Address')}
                    icon="home-outline"
                    value={address}
                    onChangeText={setAddress}
                    placeholder={t('House no., street, barangay, city')}
                    autoCapitalize="words"
                    autoComplete="street-address"
                    maxLength={200}
                  />
                </>
              )}
              {isReset && resetStep === 'verify' && (
                <TextField
                  label={t('Reset code')}
                  icon="key-outline"
                  value={code}
                  onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}
                  placeholder={t('Code from the email')}
                  keyboardType="number-pad"
                  maxLength={10}
                />
              )}
              {!(isReset && resetStep === 'request') && (
                <TextField
                  label={isReset ? t('New password') : t('Password')}
                  icon="lock-closed-outline"
                  value={password}
                  onChangeText={setPassword}
                  placeholder={isSignup || isReset ? t('At least {n} characters', { n: MIN_PASSWORD }) : t('Your password')}
                  secure
                  autoCapitalize="none"
                  onSubmitEditing={isSignup || isReset ? undefined : submit}
                />
              )}
              {mode === 'login' && (
                <Pressable onPress={() => switchMode('reset')} style={s.forgot} accessibilityRole="button" hitSlop={4}>
                  <Text style={s.bottomLink}>{t('Forgot password?')}</Text>
                </Pressable>
              )}
              {(isSignup || (isReset && resetStep === 'verify')) && (
                <TextField
                  label={t('Confirm password')}
                  icon="lock-closed-outline"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder={t('Type it again')}
                  secure
                  autoCapitalize="none"
                  onSubmitEditing={submit}
                />
              )}

              {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.md }} />}
              {!!info && <Banner type="ok" text={info} style={{ marginBottom: spacing.md }} />}

              <Button
                title={isSignup ? t('Create account') : isReset ? (resetStep === 'request' ? t('Send reset code') : t('Set new password')) : t('Log in')}
                variant="brand"
                size="lg"
                block
                loading={busy}
                onPress={submit}
                style={{ marginTop: spacing.xs }}
              />

              {!isReset && (
                <>
                  <View style={s.orRow}>
                    <View style={s.orLine} />
                    <Text style={s.orText}>{t('or')}</Text>
                    <View style={s.orLine} />
                  </View>
                  <Button title={t('Continue with Google')} icon="logo-google" variant="outline" size="lg" block disabled={busy} onPress={google} />
                </>
              )}

              {isSignup && (
                <Text style={s.consent}>
                  {t('By creating an account you agree to the')}{' '}
                  <Text style={s.consentLink} onPress={() => setLegal('terms')} accessibilityRole="link">
                    {t('Terms of Use')}
                  </Text>{' '}
                  {t('and')}{' '}
                  <Text style={s.consentLink} onPress={() => setLegal('privacy')} accessibilityRole="link">
                    {t('Privacy Notice')}
                  </Text>
                  .
                </Text>
              )}
            </View>
          </View>

          <View style={s.footer}>
            {isReset && resetStep === 'verify' && (
              <View style={s.bottomRow}>
                <Text style={s.bottomText}>{t('No email?')} </Text>
                <Pressable onPress={() => sendResetCode(email.trim().toLowerCase())} disabled={busy} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.bottomLink}>{t('Send a new code')}</Text>
                </Pressable>
              </View>
            )}

            {!isReset && (
              <View style={s.bottomRow}>
                <Text style={s.bottomText}>{isSignup ? t('Already have an account?') : t("Don't have an account?")} </Text>
                <Pressable onPress={() => switchMode(isSignup ? 'login' : 'signup')} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.bottomLink}>{isSignup ? t('Log in') : t('Sign up')}</Text>
                </Pressable>
              </View>
            )}

            <View style={s.langRow}>
              {LANGUAGES.map((l) => (
                <Pressable key={l.key} onPress={() => setLang(l.key)} accessibilityRole="button" accessibilityState={{ selected: lang === l.key }} hitSlop={8}>
                  <Text style={[s.langText, lang === l.key && s.langOn]}>{l.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
      <LegalSheet doc={legal} onClose={() => setLegal(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1 },
  // content sits at the bottom of the hero, just above the overlapping card
  hero: { backgroundColor: colors.dark, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl + spacing.lg, justifyContent: 'flex-end' },
  heroInner: { maxWidth: 440, width: '100%', alignSelf: 'center' },
  topRow: { height: 56, justifyContent: 'center', marginBottom: spacing.md },
  logoTile: { width: 56, height: 56, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  logoImg: { width: 40, height: 40 },
  backButton: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.onPrimaryFill, alignItems: 'center', justifyContent: 'center' },
  brand: { ...type.caption, color: colors.accent, fontWeight: '600', marginBottom: spacing.xs },
  title: { ...type.hero, color: colors.onPrimary },
  subtitle: { ...type.subhead, color: colors.onPrimaryMuted, marginTop: spacing.xs + 2 },
  cardWrap: { marginTop: -spacing.xl, paddingHorizontal: spacing.md },
  card: {
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.xxl,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: colors.line,
    boxShadow: shadows.raised,
    paddingHorizontal: spacing.mdl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.mdl,
  },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.sm, marginBottom: spacing.md, paddingVertical: spacing.xs },
  // fills the space under the card so the links sit at the bottom instead of leaving a gap
  footer: { flexGrow: 1, justifyContent: 'flex-end', paddingHorizontal: spacing.lg },
  bottomRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: spacing.lg },
  bottomText: type.subhead,
  bottomLink: { ...type.label, fontSize: 14, color: colors.accentInk },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.smd, marginVertical: spacing.md },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  orText: type.caption,
  consent: { ...type.caption, color: colors.sub, textAlign: 'center', marginTop: spacing.md, lineHeight: 18 },
  consentLink: { color: colors.accentInk, fontWeight: '600' },
  langRow: { flexDirection: 'row', justifyContent: 'center', gap: spacing.lg, marginTop: spacing.md },
  langText: { ...type.caption, fontWeight: '600', color: colors.sub },
  langOn: { color: colors.accentInk, textDecorationLine: 'underline' },
});

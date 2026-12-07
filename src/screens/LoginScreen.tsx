import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MIN_PASSWORD } from '../lib/constants';
import { normalizePhone } from '../lib/format';
import { supabase } from '../lib/supabase';
import { Banner } from '../ui/Banner';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { TextField } from '../ui/TextField';
import { colors, radius, spacing, type } from '../ui/theme';

type Mode = 'login' | 'signup' | 'reset';

// Login, sign up and password reset (one screen, three modes).
// Reset uses a one-time code from the "Reset Password" email, so it works
// inside the app without deep links (the email template must show {{ .Token }}).
export function LoginScreen() {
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
  const [error, setError] = useState('');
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
    setInfo(`If ${cleanEmail} has an account, a reset code is on its way. Check your inbox and spam folder.`);
  };

  const submitReset = async (cleanEmail: string) => {
    if (resetStep === 'request') return sendResetCode(cleanEmail);
    const token = code.trim();
    if (!/^\d{6,10}$/.test(token)) return setError('Enter the code from the email.');
    if (password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    if (password !== confirmPassword) return setError('The two passwords do not match.');

    setBusy(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({ email: cleanEmail, token, type: 'recovery' });
    if (verifyError) {
      setBusy(false);
      return setError(verifyError.message);
    }
    // The code signed the user in; set the new password before the app opens.
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) setError(`${updateError.message} You are logged in; change your password from your profile.`);
  };

  const submit = async () => {
    if (busy) return;
    setError('');
    setInfo('');

    const cleanEmail = email.trim().toLowerCase();
    if (isReset) {
      if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) return setError('Enter a valid email address.');
      return submitReset(cleanEmail);
    }
    if (!cleanEmail || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (isSignup && fullName.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    const cleanPhone = normalizePhone(phone);
    if (isSignup && !cleanPhone) {
      setError('Enter a valid mobile number, e.g. 0917 123 4567.');
      return;
    }
    if (isSignup && address.trim().length < 5) {
      setError('Enter your address (barangay, city).');
      return;
    }
    if (isSignup && password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`);
      return;
    }
    if (isSignup && password !== confirmPassword) {
      setError('The two passwords do not match.');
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
        setInfo('Account created. Check your email to confirm it, then log in.');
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

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* top: back button (sign up / reset) or logo mark (login) */}
          <View style={s.topRow}>
            {isSignup || isReset ? (
              <IconButton icon="arrow-back" tone="outline" size={44} onPress={() => switchMode('login')} accessibilityLabel="Back to log in" />
            ) : (
              <View style={s.logoTile}>
                <Image source={require('../../assets/images/logo-dark.png')} style={s.logoImg} resizeMode="contain" />
              </View>
            )}
          </View>

          <Text style={s.brand}>MotoCare · C-19 Motor Shop</Text>
          <Text style={s.title} accessibilityRole="header">
            {isSignup ? 'Create your account' : isReset ? 'Reset your password' : 'Welcome back'}
          </Text>
          <Text style={s.subtitle}>
            {isSignup
              ? 'Sign up to book repairs and track their progress.'
              : isReset
                ? resetStep === 'request'
                  ? "Enter your account's email and we'll send you a reset code."
                  : 'Enter the code from the email and choose a new password.'
                : 'Log in to book a repair and follow its progress.'}
          </Text>

          {isSignup && (
            <TextField label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} placeholder="Juan Dela Cruz" autoCapitalize="words" autoCorrect={false} maxLength={60} />
          )}
          {!(isReset && resetStep === 'verify') && (
            <TextField
              label="Email"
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
                label="Mobile number"
                icon="call-outline"
                value={phone}
                onChangeText={setPhone}
                placeholder="0917 123 4567"
                keyboardType="phone-pad"
                autoComplete="tel"
                maxLength={16}
              />
              <TextField
                label="Address"
                icon="home-outline"
                value={address}
                onChangeText={setAddress}
                placeholder="House no., street, barangay, city"
                autoCapitalize="words"
                autoComplete="street-address"
                maxLength={200}
              />
            </>
          )}
          {isReset && resetStep === 'verify' && (
            <TextField
              label="Reset code"
              icon="key-outline"
              value={code}
              onChangeText={(t) => setCode(t.replace(/[^0-9]/g, ''))}
              placeholder="Code from the email"
              keyboardType="number-pad"
              maxLength={10}
            />
          )}
          {!(isReset && resetStep === 'request') && (
            <TextField
              label={isReset ? 'New password' : 'Password'}
              icon="lock-closed-outline"
              value={password}
              onChangeText={setPassword}
              placeholder={isSignup || isReset ? `At least ${MIN_PASSWORD} characters` : 'Your password'}
              secure
              autoCapitalize="none"
              onSubmitEditing={isSignup || isReset ? undefined : submit}
            />
          )}
          {mode === 'login' && (
            <Pressable onPress={() => switchMode('reset')} style={s.forgot} accessibilityRole="button" hitSlop={4}>
              <Text style={s.bottomLink}>Forgot password?</Text>
            </Pressable>
          )}
          {(isSignup || (isReset && resetStep === 'verify')) && (
            <TextField
              label="Confirm password"
              icon="lock-closed-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Type it again"
              secure
              autoCapitalize="none"
              onSubmitEditing={submit}
            />
          )}

          {!!error && <Banner type="error" text={error} style={{ marginBottom: spacing.md }} />}
          {!!info && <Banner type="ok" text={info} style={{ marginBottom: spacing.md }} />}

          <Button
            title={isSignup ? 'Create account' : isReset ? (resetStep === 'request' ? 'Send reset code' : 'Set new password') : 'Log in'}
            size="lg"
            block
            loading={busy}
            onPress={submit}
            style={{ marginTop: spacing.xs }}
          />

          {isReset && resetStep === 'verify' && (
            <View style={s.bottomRow}>
              <Text style={s.bottomText}>No email? </Text>
              <Pressable onPress={() => sendResetCode(email.trim().toLowerCase())} disabled={busy} accessibilityRole="button" hitSlop={8}>
                <Text style={s.bottomLink}>Send a new code</Text>
              </Pressable>
            </View>
          )}

          {!isReset && (
            <View style={s.bottomRow}>
              <Text style={s.bottomText}>{isSignup ? 'Already have an account? ' : "Don't have an account? "}</Text>
              <Pressable onPress={() => switchMode(isSignup ? 'login' : 'signup')} accessibilityRole="button" hitSlop={8}>
                <Text style={s.bottomLink}>{isSignup ? 'Log in' : 'Sign up'}</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl + 8, maxWidth: 440, width: '100%', alignSelf: 'center' },
  topRow: { height: 64, justifyContent: 'center', marginBottom: spacing.lg },
  logoTile: { width: 60, height: 60, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  logoImg: { width: 40, height: 40 },
  brand: { ...type.caption, color: colors.accentInk, fontWeight: '600', marginBottom: spacing.xs },
  title: type.hero,
  subtitle: { ...type.subhead, marginTop: spacing.xs + 2, marginBottom: spacing.xl - 4 },
  forgot: { alignSelf: 'flex-end', marginTop: -spacing.sm, marginBottom: spacing.md, paddingVertical: spacing.xs },
  bottomRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: spacing.lg },
  bottomText: type.subhead,
  bottomLink: { ...type.label, fontSize: 14, color: colors.accentInk },
});

import { useState } from 'react';
import type { ComponentProps } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  Pressable,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MIN_PASSWORD } from '../lib/constants';
import { supabase } from '../lib/supabase';
import { Banner } from '../ui/Banner';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { colors, radius, spacing, type } from '../ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// One labelled, pill-shaped input with an icon (and a show/hide eye for passwords)
function Field({
  label,
  icon,
  value,
  onChangeText,
  placeholder,
  secure,
  keyboardType,
  autoCapitalize,
  onSubmitEditing,
  maxLength,
}: {
  label: string;
  icon: IconName;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  secure?: boolean;
  keyboardType?: 'default' | 'email-address' | 'number-pad';
  autoCapitalize?: 'none' | 'words';
  onSubmitEditing?: () => void;
  maxLength?: number;
}) {
  const [hidden, setHidden] = useState(!!secure);
  return (
    <View style={s.fieldWrap}>
      <Text style={s.label}>{label}</Text>
      <View style={s.inputPill}>
        <Ionicons name={icon} size={20} color={colors.sub} />
        <TextInput
          style={s.input}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.hint}
          accessibilityLabel={label}
          secureTextEntry={secure && hidden}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize ?? 'none'}
          autoCorrect={false}
          onSubmitEditing={onSubmitEditing}
          maxLength={maxLength}
        />
        {secure && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityRole="button" accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
            <Ionicons name={hidden ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.sub} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

type Mode = 'login' | 'signup' | 'reset';

// Login, sign up and password reset (one screen, three modes).
// Reset uses a one-time code from the "Reset Password" email, so it works
// inside the app without deep links (the email template must show {{ .Token }}).
export function LoginScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [resetStep, setResetStep] = useState<'request' | 'verify'>('request');
  const [code, setCode] = useState('');
  const [fullName, setFullName] = useState('');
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
        options: { data: { full_name: fullName.trim() } },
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
          {/* top: back button (sign up) or logo mark (login) */}
          <View style={s.topRow}>
            {isSignup || isReset ? (
              <IconButton icon="arrow-back" size={48} onPress={() => switchMode('login')} accessibilityLabel="Back to log in" />
            ) : (
              <Image source={require('../../assets/images/logo-dark.png')} style={s.logoImg} resizeMode="contain" />
            )}
          </View>

          <Text style={s.brand}>MOTOCARE · C-19 MOTOR SHOP</Text>
          <Text style={s.title} accessibilityRole="header">{isSignup ? 'Create Account' : isReset ? 'Reset Password' : 'Welcome Back'}</Text>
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
            <Field label="Full name" icon="person-outline" value={fullName} onChangeText={setFullName} placeholder="Enter your full name" autoCapitalize="words" maxLength={60} />
          )}
          {!(isReset && resetStep === 'verify') && (
            <Field
              label="Email"
              icon="mail-outline"
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email"
              keyboardType="email-address"
              onSubmitEditing={isReset ? submit : undefined}
            />
          )}
          {isReset && resetStep === 'verify' && (
            <Field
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
            <Field
              label={isReset ? 'New password' : 'Password'}
              icon="lock-closed-outline"
              value={password}
              onChangeText={setPassword}
              placeholder={isSignup || isReset ? `At least ${MIN_PASSWORD} characters` : 'Enter your password'}
              secure
              onSubmitEditing={isSignup || isReset ? undefined : submit}
            />
          )}
          {mode === 'login' && (
            <Pressable onPress={() => switchMode('reset')} style={s.forgot} accessibilityRole="button" hitSlop={4}>
              <Text style={s.bottomLink}>Forgot password?</Text>
            </Pressable>
          )}
          {(isSignup || (isReset && resetStep === 'verify')) && (
            <Field
              label="Confirm Password"
              icon="lock-closed-outline"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Enter your password again"
              secure
              onSubmitEditing={submit}
            />
          )}

          {!!error && <Banner type="error" text={error} style={{ marginTop: 0, marginBottom: 14 }} />}
          {!!info && <Banner type="ok" text={info} style={{ marginTop: 0, marginBottom: 14 }} />}

          <Button
            title={isSignup ? 'Create Account' : isReset ? (resetStep === 'request' ? 'Send Reset Code' : 'Set New Password') : 'Log In'}
            size="lg"
            block
            loading={busy}
            onPress={submit}
            style={{ marginTop: spacing.sm }}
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
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl + 8, maxWidth: 520, width: '100%', alignSelf: 'center' },
  topRow: { height: 72, justifyContent: 'center', marginBottom: spacing.lg },
  logoImg: { width: 72, height: 72, marginLeft: -6 },
  brand: { ...type.overline, marginBottom: spacing.sm },
  title: { ...type.hero, fontWeight: '800' },
  subtitle: { ...type.body, fontWeight: '400', color: colors.sub, marginTop: spacing.xs + 2, marginBottom: spacing.xl - 2 },
  fieldWrap: { marginBottom: spacing.md + 2 },
  forgot: { alignSelf: 'flex-end', marginTop: -6, marginBottom: spacing.md + 2, paddingVertical: spacing.xs },
  label: { ...type.label, marginBottom: spacing.sm },
  inputPill: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.full, borderWidth: 1, borderColor: colors.line, paddingHorizontal: spacing.md + 2, height: 56 },
  input: { flex: 1, fontSize: 14, color: colors.ink, marginLeft: spacing.smd, height: '100%', outlineStyle: 'none' } as any,
  bottomRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: spacing.xl - 4 },
  bottomText: { ...type.body, fontWeight: '400', color: colors.sub },
  bottomLink: { ...type.bodyStrong, fontWeight: '800' },
});

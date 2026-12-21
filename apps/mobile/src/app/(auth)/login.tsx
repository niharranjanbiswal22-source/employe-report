import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Href, Link, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Svg, { Path } from 'react-native-svg';
import {
  ArrowRight,
  Building2,
  CheckSquare,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Square,
  User,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { isValidSixDigitOtp, loginSchema } from '@/lib/validation';
import { extractEdgeFunctionError, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

const REMEMBER_EMAIL_KEY = 'employe_report_remember_email';

type LoginForm = {
  email: string;
  password: string;
};

export default function LoginScreen() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [superAdminMode, setSuperAdminMode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    AsyncStorage.getItem(REMEMBER_EMAIL_KEY).then((saved) => {
      if (saved) {
        setValue('email', saved);
        setOtpEmail(saved);
      }
    });
  }, [setValue]);

  const verifySuperAdminIfRequested = async (authUserId: string): Promise<boolean> => {
    if (!superAdminMode) return true;
    const { data: prof } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('auth_user_id', authUserId)
      .single();

    if (!prof || prof.role !== 'super_admin' || prof.status !== 'active') {
      await supabase.auth.signOut();
      setAuthError('Access denied: This login mode is restricted to active App Owner (Super Admin) accounts.');
      return false;
    }
    return true;
  };

  const onSubmitPassword = async (values: LoginForm) => {
    setAuthError(null);
    if (!isSupabaseConfigured) {
      setAuthError('Supabase credentials are not configured in .env.');
      return;
    }

    setSubmitting(true);
    try {
      const normalizedEmail = values.email.trim().toLowerCase();
      if (rememberMe) {
        await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, normalizedEmail);
      } else {
        await AsyncStorage.removeItem(REMEMBER_EMAIL_KEY);
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: values.password,
      });

      if (error || !data.user) {
        setAuthError(error?.message ?? 'Login failed');
        return;
      }

      if (!(await verifySuperAdminIfRequested(data.user.id))) {
        return;
      }

      await refreshProfile();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendLoginOtp = async () => {
    setAuthError(null);
    setOtpNotice(null);
    const emailClean = otpEmail.trim().toLowerCase();
    if (!emailClean.includes('@')) {
      setAuthError('Enter a valid registered email address.');
      return;
    }
    if (!isSupabaseConfigured) {
      setAuthError('Supabase credentials are not configured in .env.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('otp-auth', {
        body: { action: 'send_otp', purpose: 'login', email: emailClean },
      });
      if (error || data?.error) {
        setAuthError(await extractEdgeFunctionError(error, data, 'Failed to send OTP.'));
        return;
      }
      setOtpSent(true);
      setOtpNotice(data?.message ?? '6-digit OTP sent to your email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyLoginOtp = async () => {
    setAuthError(null);
    const emailClean = otpEmail.trim().toLowerCase();
    if (!isValidSixDigitOtp(otpCode)) {
      setAuthError('Enter the 6-digit OTP code from your email.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('otp-auth', {
        body: { action: 'verify_otp_login', email: emailClean, otp: otpCode.trim() },
      });
      if (error || data?.error || !data?.token_hash) {
        setAuthError(await extractEdgeFunctionError(error, data, 'Invalid or expired OTP.'));
        return;
      }

      const { data: verifyRes, error: verifyErr } = await supabase.auth.verifyOtp({
        token_hash: data.token_hash,
        type: 'magiclink',
      });
      if (verifyErr || !verifyRes.user) {
        setAuthError(verifyErr?.message ?? 'OTP verification failed.');
        return;
      }

      if (!(await verifySuperAdminIfRequested(verifyRes.user.id))) {
        return;
      }

      if (rememberMe) {
        await AsyncStorage.setItem(REMEMBER_EMAIL_KEY, emailClean);
      }
      await refreshProfile();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Soft Blue Top Curved Header */}
        <View style={styles.topBg} pointerEvents="none">
          <Svg width="100%" height={110} viewBox="0 0 390 110" preserveAspectRatio="none">
            <Path d="M0 0 L390 0 L390 68 Q195 110 0 68 Z" fill="#EAF2FF" />
          </Svg>
        </View>

        <View style={styles.header}>
          <View style={styles.logoRing}>
            <Image
              source={require('@/assets/images/icon-emblem.png')}
              style={styles.logo}
              resizeMode="cover"
            />
          </View>
          <Text style={styles.brandNavy}>EMPLOYE</Text>
          <Text style={styles.brandGold}>REPORT</Text>
        </View>

        <View style={styles.body}>
          {superAdminMode ? (
            <View style={styles.saBanner}>
              <ShieldCheck size={14} color="#102B50" />
              <Text style={styles.saBannerText}>Super Admin Portal Login</Text>
            </View>
          ) : null}

          <Text style={styles.welcome}>
            {superAdminMode ? 'App Owner Login' : 'Welcome Back!'}
          </Text>
          <Text style={styles.subtitle}>
            {loginMode === 'password'
              ? superAdminMode
                ? 'Sign in with Super Admin credentials'
                : 'Sign in to your account'
              : 'Sign in with Email OTP'}
          </Text>

          {authError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{authError}</Text>
            </View>
          ) : null}

          {otpNotice ? (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeBannerText}>{otpNotice}</Text>
            </View>
          ) : null}

          {loginMode === 'password' ? (
            <>
              <Controller
                control={control}
                name="email"
                render={({ field: { onChange, value } }) => (
                  <View style={styles.inputGroup}>
                    <View
                      style={[
                        styles.inputBox,
                        focusedField === 'email' && styles.inputBoxFocused,
                        errors.email && styles.inputBoxErr,
                      ]}
                    >
                      <Mail size={17} color={focusedField === 'email' ? '#2563EB' : '#64748B'} />
                      <TextInput
                        value={value}
                        onChangeText={onChange}
                        onFocus={() => setFocusedField('email')}
                        onBlur={() => setFocusedField(null)}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        autoComplete="email"
                        placeholder={superAdminMode ? 'Super Admin Email' : 'Email Address'}
                        placeholderTextColor="#94A3B8"
                        style={styles.textInput}
                      />
                    </View>
                    {errors.email ? (
                      <Text style={styles.errText}>{errors.email.message}</Text>
                    ) : null}
                  </View>
                )}
              />

              <Controller
                control={control}
                name="password"
                render={({ field: { onChange, value } }) => (
                  <View style={styles.inputGroup}>
                    <View
                      style={[
                        styles.inputBox,
                        focusedField === 'password' && styles.inputBoxFocused,
                        errors.password && styles.inputBoxErr,
                      ]}
                    >
                      <Lock size={17} color={focusedField === 'password' ? '#2563EB' : '#64748B'} />
                      <TextInput
                        value={value}
                        onChangeText={onChange}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        secureTextEntry={!showPassword}
                        placeholder="Password"
                        placeholderTextColor="#94A3B8"
                        style={styles.textInput}
                      />
                      <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={10}>
                        {showPassword ? (
                          <EyeOff size={17} color="#64748B" />
                        ) : (
                          <Eye size={17} color="#64748B" />
                        )}
                      </Pressable>
                    </View>
                    {errors.password ? (
                      <Text style={styles.errText}>{errors.password.message}</Text>
                    ) : null}
                  </View>
                )}
              />

              <View style={styles.rowBetween}>
                <Pressable onPress={() => setRememberMe((v) => !v)} style={styles.rememberRow}>
                  {rememberMe ? (
                    <CheckSquare size={17} color={BRAND.colors.blue} />
                  ) : (
                    <Square size={17} color="#94A3B8" />
                  )}
                  <Text style={styles.rememberText}>Remember Me</Text>
                </Pressable>

                <Link href="/(auth)/forgot-password" asChild>
                  <Pressable>
                    <Text style={styles.forgotLink}>Forgot Password?</Text>
                  </Pressable>
                </Link>
              </View>

              <Pressable
                onPress={() => handleSubmit(onSubmitPassword)()}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.loginBtn,
                  superAdminMode && { backgroundColor: '#102B50' },
                  pressed && { opacity: 0.9 },
                ]}
              >
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.loginBtnInner}>
                    <Text style={styles.loginBtnText}>
                      {superAdminMode ? 'Super Admin Login' : 'Login'}
                    </Text>
                    <ArrowRight size={17} color="#FFFFFF" />
                  </View>
                )}
              </Pressable>

              <Pressable
                onPress={() => {
                  setAuthError(null);
                  setLoginMode('otp');
                }}
                style={styles.otpSwitchLink}
              >
                <Text style={styles.otpSwitchText}>Or login using Email OTP</Text>
              </Pressable>
            </>
          ) : (
            <>
              <View style={styles.inputGroup}>
                <View style={styles.inputBox}>
                  <Mail size={17} color="#64748B" />
                  <TextInput
                    value={otpEmail}
                    onChangeText={setOtpEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="Registered Email Address"
                    placeholderTextColor="#94A3B8"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {otpSent ? (
                <>
                  <View style={styles.inputGroup}>
                    <View style={styles.inputBox}>
                      <KeyRound size={17} color="#64748B" />
                      <TextInput
                        value={otpCode}
                        onChangeText={setOtpCode}
                        keyboardType="number-pad"
                        maxLength={6}
                        placeholder="6-Digit OTP Code"
                        placeholderTextColor="#94A3B8"
                        style={styles.textInput}
                      />
                    </View>
                  </View>
                  <Pressable onPress={handleVerifyLoginOtp} disabled={submitting} style={styles.loginBtn}>
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <View style={styles.loginBtnInner}>
                        <Text style={styles.loginBtnText}>Verify OTP & Login</Text>
                        <ArrowRight size={17} color="#FFFFFF" />
                      </View>
                    )}
                  </Pressable>
                </>
              ) : (
                <Pressable onPress={handleSendLoginOtp} disabled={submitting} style={styles.loginBtn}>
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <View style={styles.loginBtnInner}>
                      <Text style={styles.loginBtnText}>Send OTP</Text>
                      <ArrowRight size={17} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>
              )}

              <Pressable
                onPress={() => {
                  setAuthError(null);
                  setOtpNotice(null);
                  setLoginMode('password');
                }}
                style={styles.otpSwitchLink}
              >
                <Text style={styles.otpSwitchText}>Back to Password Login</Text>
              </Pressable>
            </>
          )}

          {/* OR Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Outlined Registration Cards */}
          <Pressable
            onPress={() => router.push('/(auth)/register-company')}
            style={({ pressed }) => [styles.outlineBtn, pressed && { backgroundColor: '#F8FAFC' }]}
          >
            <Building2 size={17} color={BRAND.colors.navy} />
            <Text style={styles.outlineBtnText}>Company Registration</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(auth)/register-employee')}
            style={({ pressed }) => [styles.outlineBtn, pressed && { backgroundColor: '#F8FAFC' }]}
          >
            <User size={17} color={BRAND.colors.navy} />
            <Text style={styles.outlineBtnText}>Employee Registration</Text>
          </Pressable>

          <Text style={styles.footerTag}>Secure • Reliable • Professional</Text>

          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 12, marginTop: 6 }}>
            <Pressable onPress={() => router.push('/privacy' as Href)}>
              <Text style={{ fontSize: 11, color: '#2563EB', fontWeight: '600' }}>Privacy Policy</Text>
            </Pressable>
            <Text style={{ fontSize: 11, color: '#CBD5E1' }}>•</Text>
            <Pressable onPress={() => router.push('/terms' as Href)}>
              <Text style={{ fontSize: 11, color: '#2563EB', fontWeight: '600' }}>Terms & Conditions</Text>
            </Pressable>
          </View>

          {/* Subtle small Super Admin login trigger at bottom */}
          <Pressable
            onPress={() => {
              setAuthError(null);
              setSuperAdminMode((v) => !v);
            }}
            style={styles.superAdminFootLink}
          >
            <ShieldCheck size={12} color="#64748B" />
            <Text style={styles.superAdminFootText}>
              {superAdminMode ? 'Back to Company / Employee Login' : 'Super Admin Login'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => Linking.openURL('https://niharbiswal.vercel.app/')}
            style={styles.devCreditWrap}
          >
            <Text style={styles.devCreditText}>
              Developed by <Text style={styles.devCreditName}>Nihar Ranjan Biswal</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { flexGrow: 1, paddingBottom: 14 },
  topBg: { position: 'absolute', top: 0, left: 0, right: 0 },
  header: { alignItems: 'center', marginTop: 20, marginBottom: 6 },
  logoRing: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#FFFFFF',
    padding: 3,
    overflow: 'hidden',
    shadowColor: '#102B50',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 6,
  },
  logo: { width: '100%', height: '100%', borderRadius: 33 },
  brandNavy: {
    marginTop: 5,
    fontSize: 19,
    fontWeight: '900',
    color: '#102B50',
    letterSpacing: 1,
  },
  brandGold: {
    fontSize: 16,
    fontWeight: '900',
    color: '#F59E0B',
    letterSpacing: 1.5,
    marginTop: -3,
  },
  body: { paddingHorizontal: 22 },
  saBanner: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 4,
  },
  saBannerText: { fontSize: 11, fontWeight: '800', color: '#102B50' },
  welcome: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
    marginBottom: 10,
  },
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: 10,
    padding: 8,
    marginBottom: 8,
  },
  errorBannerText: { color: '#DC2626', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  noticeBanner: {
    backgroundColor: '#DCFCE7',
    borderRadius: 10,
    padding: 8,
    marginBottom: 8,
  },
  noticeBannerText: { color: '#16A34A', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  inputGroup: { marginBottom: 9 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    height: 43,
  },
  inputBoxErr: { borderColor: '#DC2626' },
  inputBoxFocused: { borderColor: '#2563EB', borderWidth: 1.5 },
  textInput: { flex: 1, fontSize: 14, color: '#0F172A' },
  errText: { marginTop: 2, fontSize: 11, color: '#DC2626', fontWeight: '600' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rememberText: { fontSize: 12, color: '#334155', fontWeight: '500' },
  forgotLink: { fontSize: 12, color: '#2563EB', fontWeight: '700' },
  loginBtn: {
    backgroundColor: '#1D6CE0',
    borderRadius: 11,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1D6CE0',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  loginBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  loginBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  otpSwitchLink: { marginTop: 7, alignItems: 'center' },
  otpSwitchText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 9,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  dividerText: { fontSize: 11, fontWeight: '700', color: '#94A3B8' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    height: 41,
    backgroundColor: '#FFFFFF',
    marginBottom: 7,
  },
  outlineBtnText: { fontSize: 13.5, fontWeight: '700', color: '#102B50' },
  footerTag: {
    marginTop: 4,
    textAlign: 'center',
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  superAdminFootLink: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  superAdminFootText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
    textDecorationLine: 'underline',
  },
  devCreditWrap: {
    marginTop: 6,
    alignItems: 'center',
    paddingVertical: 2,
  },
  devCreditText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  devCreditName: {
    color: '#2563EB',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});

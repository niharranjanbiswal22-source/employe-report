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
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react-native';
import { isValidSixDigitOtp, loginSchema } from '@/lib/validation';
import { extractEdgeFunctionError, isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

const REMEMBER_EMAIL_KEY = 'employe_report_remember_email';

type LoginForm = {
  email: string;
  password: string;
};

type RoleCardKey = 'employee' | 'company_admin' | 'super_admin';

export default function LoginScreen() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [selectedRoleCard, setSelectedRoleCard] = useState<RoleCardKey>('company_admin');
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [superAdminMode, setSuperAdminMode] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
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
    formState: { errors },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  useEffect(() => {
    // Clear any previously remembered email so login fields always start empty by default
    AsyncStorage.removeItem(REMEMBER_EMAIL_KEY).catch(() => {});
  }, []);

  const handleSelectRoleCard = (role: RoleCardKey) => {
    setAuthError(null);
    setSelectedRoleCard(role);
    setSuperAdminMode(role === 'super_admin');
  };

  // Security note: UI role card is only a visual selector / optional Super Admin restriction.
  // Actual role routing ALWAYS comes from the server-verified `profiles.role` in Supabase.
  const verifySuperAdminIfRequested = async (authUserId: string): Promise<boolean> => {
    if (!superAdminMode) return true;
    const { data: prof } = await supabase
      .from('profiles')
      .select('role, status')
      .eq('auth_user_id', authUserId)
      .single();

    if (!prof || prof.role !== 'super_admin' || prof.status !== 'active') {
      await supabase.auth.signOut();
      setAuthError(
        'Access denied: This login mode is restricted to active App Owner (Super Admin) accounts.'
      );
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

  const roleCards: Array<{
    key: Exclude<RoleCardKey, 'super_admin'>;
    title: string;
    subtitle: string;
    accentBorder: string;
    iconColor: string;
  }> = [
    {
      key: 'employee',
      title: 'Employee',
      subtitle: 'Submit Reports',
      accentBorder: '#DCE6F7',
      iconColor: '#0A47A9',
    },
    {
      key: 'company_admin',
      title: 'Company Admin',
      subtitle: 'Manage & Review',
      accentBorder: '#DCE6F7',
      iconColor: '#0A47A9',
    },
  ];

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.scrollBg}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* TOP HERO BANNER */}
        <View style={styles.hero}>
          <Image
            source={require('@/assets/images/login-hero-bg.jpg')}
            style={styles.heroImg}
            resizeMode="cover"
          />

          {/* Left Branding Overlay */}
          <View style={styles.heroLeft}>
            <View style={styles.emblemBox}>
              <Image
                source={require('@/assets/images/icon-emblem.png')}
                style={styles.emblemImg}
                resizeMode="cover"
              />
            </View>
            <Text style={styles.heroBrandWhite}>EMPLOYE</Text>
            <Text style={styles.heroBrandGold}>REPORT</Text>
            <Text style={styles.heroTagline}>
              Every Employee.{'\n'}Every Activity. One Report.
            </Text>
            <Svg width={94} height={8} viewBox="0 0 94 8" style={{ marginTop: 4 }}>
              <Path
                d="M4 5 Q47 0 90 4"
                stroke="#FACC15"
                strokeWidth="2.4"
                strokeLinecap="round"
                fill="none"
              />
            </Svg>
          </View>

          {/* Curved Yellow Accent + Sheet Transition Wave */}
          <Svg
            width="100%"
            height={42}
            viewBox="0 0 390 42"
            preserveAspectRatio="none"
            style={styles.heroWave}
          >
            <Path d="M0 10 Q145 46 390 2 L390 42 L0 42 Z" fill="#07348A" />
            <Path
              d="M0 12 Q155 47 390 4"
              stroke="#FACC15"
              strokeWidth="4.2"
              fill="none"
            />
            <Path
              d="M0 42 L0 26 Q18 14 48 16 L342 16 Q372 14 390 26 L390 42 Z"
              fill="#F5F9FF"
            />
          </Svg>
        </View>

        {/* MAIN ROUNDED WHITE CARD */}
        <View style={styles.sheet}>
          <Text style={styles.welcome}>Welcome Back!</Text>
          <Text style={styles.subtitle}>
            {loginMode === 'password'
              ? superAdminMode
                ? 'Sign in with Super Admin credentials'
                : 'Sign in to your account'
              : 'Sign in with 6-digit Email OTP'}
          </Text>

          {/* Interactive indicator bars synced with Employee / Company Admin */}
          <View style={styles.indicatorRow}>
            <Pressable
              onPress={() => handleSelectRoleCard('employee')}
              hitSlop={8}
              accessibilityLabel="Select Employee role"
              style={
                !superAdminMode && selectedRoleCard === 'employee'
                  ? styles.indicatorActive
                  : styles.indicatorIdle
              }
            />
            <Pressable
              onPress={() => handleSelectRoleCard('company_admin')}
              hitSlop={8}
              accessibilityLabel="Select Company Admin role"
              style={
                !superAdminMode && selectedRoleCard === 'company_admin'
                  ? styles.indicatorActive
                  : styles.indicatorIdle
              }
            />
          </View>

          {/* 2 ROLE SELECTOR CARDS (Super Admin is accessed from the pill below) */}
          <View style={styles.rolesRow}>
            {roleCards.map((card) => {
              const active = !superAdminMode && selectedRoleCard === card.key;
              return (
                <Pressable
                  key={card.key}
                  onPress={() => handleSelectRoleCard(card.key)}
                  style={({ pressed }) => [
                    styles.roleCard,
                    active ? styles.roleCardActive : { borderColor: card.accentBorder },
                    pressed && { opacity: 0.92 },
                  ]}
                >
                  {active ? (
                    <Svg
                      style={StyleSheet.absoluteFill}
                      width="100%"
                      height="100%"
                      viewBox="0 0 170 92"
                      preserveAspectRatio="none"
                    >
                      <Defs>
                        <LinearGradient id={`roleGrad_${card.key}`} x1="0%" y1="0%" x2="100%" y2="100%">
                          <Stop offset="0%" stopColor="#0E6EFD" />
                          <Stop offset="100%" stopColor="#073B99" />
                        </LinearGradient>
                      </Defs>
                      <Rect
                        x="0"
                        y="0"
                        width="170"
                        height="92"
                        rx="14"
                        fill={`url(#roleGrad_${card.key})`}
                      />
                    </Svg>
                  ) : null}

                  {active ? (
                    <View style={styles.roleCheckBadge}>
                      <Check size={10} color="#FFFFFF" strokeWidth={3.5} />
                    </View>
                  ) : null}

                  <View style={styles.roleIconWrap}>
                    {card.key === 'employee' ? (
                      <Users size={26} color={active ? '#FFFFFF' : card.iconColor} strokeWidth={2.2} />
                    ) : (
                      <Building2
                        size={26}
                        color={active ? '#FFFFFF' : card.iconColor}
                        strokeWidth={2.2}
                      />
                    )}
                  </View>

                  <Text
                    style={[
                      styles.roleTitle,
                      active && styles.roleTitleActive,
                    ]}
                    numberOfLines={1}
                  >
                    {card.title}
                  </Text>
                  <Text
                    style={[
                      styles.roleSub,
                      active && styles.roleSubActive,
                    ]}
                    numberOfLines={1}
                  >
                    {card.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>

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
                      <Mail size={18} color={focusedField === 'email' ? '#0D6EFD' : '#102B50'} />
                      <TextInput
                        value={value}
                        onChangeText={onChange}
                        onFocus={() => setFocusedField('email')}
                        onBlur={() => setFocusedField(null)}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="email-address"
                        autoComplete="off"
                        textContentType="none"
                        placeholder={superAdminMode ? 'Super Admin Email' : 'Email Address'}
                        placeholderTextColor="#64748B"
                        style={styles.textInput}
                      />
                    </View>
                    {errors.email ? <Text style={styles.errText}>{errors.email.message}</Text> : null}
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
                      <Lock size={18} color={focusedField === 'password' ? '#0D6EFD' : '#102B50'} />
                      <TextInput
                        value={value}
                        onChangeText={onChange}
                        onFocus={() => setFocusedField('password')}
                        onBlur={() => setFocusedField(null)}
                        secureTextEntry={!showPassword}
                        placeholder="Password"
                        placeholderTextColor="#64748B"
                        style={styles.textInput}
                      />
                      <Pressable onPress={() => setShowPassword((s) => !s)} hitSlop={10}>
                        {showPassword ? (
                          <EyeOff size={18} color="#102B50" />
                        ) : (
                          <Eye size={18} color="#102B50" />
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
                  <View style={[styles.checkBox, rememberMe && styles.checkBoxActive]}>
                    {rememberMe ? <Check size={12} color="#FFFFFF" strokeWidth={3.5} /> : null}
                  </View>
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
                style={({ pressed }) => [styles.loginBtn, pressed && { opacity: 0.92 }]}
              >
                <Svg
                  style={StyleSheet.absoluteFill}
                  width="100%"
                  height="100%"
                  viewBox="0 0 340 48"
                  preserveAspectRatio="none"
                >
                  <Defs>
                    <LinearGradient id="loginBtnGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <Stop offset="0%" stopColor={superAdminMode ? '#0A2558' : '#063C9B'} />
                      <Stop offset="55%" stopColor={superAdminMode ? '#143D85' : '#0D6EFD'} />
                      <Stop offset="100%" stopColor={superAdminMode ? '#0A2558' : '#063C9B'} />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="340" height="48" rx="24" fill="url(#loginBtnGrad)" />
                </Svg>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <View style={styles.loginBtnInner}>
                    <Text style={styles.loginBtnText}>
                      {superAdminMode ? 'Super Admin Login' : 'Login'}
                    </Text>
                    <View style={styles.loginArrowCircle}>
                      <ArrowRight size={15} color="#FFFFFF" strokeWidth={2.6} />
                    </View>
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
                  <Mail size={18} color="#102B50" />
                  <TextInput
                    value={otpEmail}
                    onChangeText={setOtpEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    autoComplete="off"
                    textContentType="none"
                    placeholder="Registered Email Address"
                    placeholderTextColor="#64748B"
                    style={styles.textInput}
                  />
                </View>
              </View>

              {otpSent ? (
                <>
                  <View style={styles.inputGroup}>
                    <View style={styles.inputBox}>
                      <KeyRound size={18} color="#102B50" />
                      <TextInput
                        value={otpCode}
                        onChangeText={setOtpCode}
                        keyboardType="number-pad"
                        maxLength={6}
                        placeholder="6-Digit OTP Code"
                        placeholderTextColor="#64748B"
                        style={styles.textInput}
                      />
                    </View>
                  </View>
                  <Pressable
                    onPress={handleVerifyLoginOtp}
                    disabled={submitting}
                    style={styles.loginBtn}
                  >
                    <Svg
                      style={StyleSheet.absoluteFill}
                      width="100%"
                      height="100%"
                      viewBox="0 0 340 48"
                      preserveAspectRatio="none"
                    >
                      <Defs>
                        <LinearGradient id="otpBtnGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                          <Stop offset="0%" stopColor="#063C9B" />
                          <Stop offset="55%" stopColor="#0D6EFD" />
                          <Stop offset="100%" stopColor="#063C9B" />
                        </LinearGradient>
                      </Defs>
                      <Rect x="0" y="0" width="340" height="48" rx="24" fill="url(#otpBtnGrad)" />
                    </Svg>
                    {submitting ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <View style={styles.loginBtnInner}>
                        <Text style={styles.loginBtnText}>Verify OTP & Login</Text>
                        <View style={styles.loginArrowCircle}>
                          <ArrowRight size={15} color="#FFFFFF" strokeWidth={2.6} />
                        </View>
                      </View>
                    )}
                  </Pressable>
                </>
              ) : (
                <Pressable onPress={handleSendLoginOtp} disabled={submitting} style={styles.loginBtn}>
                  <Svg
                    style={StyleSheet.absoluteFill}
                    width="100%"
                    height="100%"
                    viewBox="0 0 340 48"
                    preserveAspectRatio="none"
                  >
                    <Defs>
                      <LinearGradient id="sendOtpGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <Stop offset="0%" stopColor="#063C9B" />
                        <Stop offset="55%" stopColor="#0D6EFD" />
                        <Stop offset="100%" stopColor="#063C9B" />
                      </LinearGradient>
                    </Defs>
                    <Rect x="0" y="0" width="340" height="48" rx="24" fill="url(#sendOtpGrad)" />
                  </Svg>
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <View style={styles.loginBtnInner}>
                      <Text style={styles.loginBtnText}>Send OTP</Text>
                      <View style={styles.loginArrowCircle}>
                        <ArrowRight size={15} color="#FFFFFF" strokeWidth={2.6} />
                      </View>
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

          {/* Or Divider */}
          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <View style={styles.orPill}>
              <Text style={styles.dividerText}>Or</Text>
            </View>
            <View style={styles.dividerLine} />
          </View>

          {/* 2 Side-by-Side Registration Pill Buttons */}
          <View style={styles.regRow}>
            <Pressable
              onPress={() => router.push('/(auth)/register-company')}
              style={({ pressed }) => [styles.regPill, pressed && { backgroundColor: '#EFF6FF' }]}
            >
              <Building2 size={18} color="#0A2D6E" />
              <Text style={styles.regPillText}>Company{'\n'}Registration</Text>
              <ChevronRight size={15} color="#0A2D6E" />
            </Pressable>

            <Pressable
              onPress={() => router.push('/(auth)/register-employee')}
              style={({ pressed }) => [styles.regPill, pressed && { backgroundColor: '#EFF6FF' }]}
            >
              <UserPlus size={18} color="#0A2D6E" />
              <Text style={styles.regPillText}>Employee{'\n'}Registration</Text>
              <ChevronRight size={15} color="#0A2D6E" />
            </Pressable>
          </View>

          {/* Super Admin Login Pill with golden accent rays */}
          <View style={styles.saWrap}>
            <Svg width={20} height={24} viewBox="0 0 20 24">
              <Path d="M4 4 L14 8" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
              <Path d="M2 12 L13 12" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
              <Path d="M4 20 L14 16" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
            </Svg>

            <Pressable
              onPress={() => {
                setAuthError(null);
                const next = !superAdminMode;
                setSuperAdminMode(next);
                setSelectedRoleCard(next ? 'super_admin' : 'company_admin');
              }}
              style={({ pressed }) => [styles.saPill, pressed && { opacity: 0.85 }]}
            >
              <ShieldCheck size={15} color="#0A47A9" fill="#DBEAFE" />
              <Crown size={14} color="#D97706" fill="#FACC15" />
              <Text style={styles.saPillText}>
                {superAdminMode ? 'Company / Employee Login' : 'Super Admin Login'}
              </Text>
            </Pressable>

            <Svg width={20} height={24} viewBox="0 0 20 24">
              <Path d="M16 4 L6 8" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
              <Path d="M18 12 L7 12" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
              <Path d="M16 20 L6 16" stroke="#F59E0B" strokeWidth="2.4" strokeLinecap="round" />
            </Svg>
          </View>

          <View style={styles.legalRow}>
            <Pressable onPress={() => router.push('/privacy' as Href)}>
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </Pressable>
            <Text style={styles.legalDot}>•</Text>
            <Pressable onPress={() => router.push('/terms' as Href)}>
              <Text style={styles.legalLink}>Terms &amp; Conditions</Text>
            </Pressable>
          </View>
        </View>

        {/* BOTTOM CURVED NAVY WAVE + SKYLINE FOOTER */}
        <View style={styles.bottomWaveWrap}>
          <Svg
            width="100%"
            height={78}
            viewBox="0 0 390 78"
            preserveAspectRatio="none"
            style={StyleSheet.absoluteFill}
          >
            {/* Soft Skyline Silhouette */}
            <Path
              d="M240 48 L240 24 L256 24 L256 48 M262 48 L262 14 L278 14 L278 48 M284 48 L284 20 L300 20 L300 48 M306 48 L306 8 L328 8 L328 48 M334 48 L334 18 L354 18 L354 48 M360 48 L360 28 L382 28 L382 48"
              fill="#CBD5E1"
              opacity={0.45}
            />
            {/* Yellow Accent Wave */}
            <Path
              d="M0 32 Q72 2 180 34 Q285 60 390 18 L390 78 L0 78 Z"
              fill="#FACC15"
            />
            {/* Royal Navy Bottom Wave */}
            <Path
              d="M0 40 Q105 8 235 44 Q320 62 390 30 L390 78 L0 78 Z"
              fill="#072761"
            />
          </Svg>

          <View style={styles.footerContent}>
            <View style={styles.footerTagRow}>
              <View style={styles.footerLine} />
              <Text style={styles.footerTag}>Secure • Reliable • Professional</Text>
              <View style={styles.footerLine} />
            </View>
            <Pressable
              onPress={() => Linking.openURL('https://niharbiswal.vercel.app/')}
              style={styles.devCreditWrap}
            >
              <Text style={styles.devCreditText}>
                Developed by <Text style={styles.devCreditName}>Nihar Ranjan Biswal</Text>
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#F5F9FF' },
  scrollBg: { backgroundColor: '#F5F9FF' },
  scroll: { flexGrow: 1, justifyContent: 'space-between' },

  // Hero
  hero: {
    height: 224,
    width: '100%',
    backgroundColor: '#072C75',
    overflow: 'hidden',
    position: 'relative',
  },
  heroImg: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  heroLeft: {
    width: '54%',
    paddingTop: 22,
    paddingLeft: 18,
    paddingRight: 6,
    alignItems: 'center',
    zIndex: 2,
  },
  emblemBox: {
    width: 58,
    height: 58,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    padding: 2,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
    marginBottom: 6,
  },
  emblemImg: { width: '100%', height: '100%', borderRadius: 13 },
  heroBrandWhite: {
    fontSize: 21,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.9,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroBrandGold: {
    fontSize: 21,
    fontWeight: '900',
    color: '#FACC15',
    letterSpacing: 1.2,
    marginTop: -4,
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  heroTagline: {
    marginTop: 4,
    fontSize: 10,
    fontWeight: '600',
    fontStyle: 'italic',
    color: '#F1F5F9',
    textAlign: 'center',
    lineHeight: 13,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  heroWave: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    zIndex: 3,
  },

  // Sheet
  sheet: {
    backgroundColor: '#F5F9FF',
    paddingHorizontal: 18,
    paddingTop: 2,
    paddingBottom: 6,
    flex: 1,
  },
  welcome: {
    fontSize: 25,
    fontWeight: '900',
    color: '#0B2559',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '500',
    color: '#475569',
    textAlign: 'center',
    marginTop: 2,
  },
  indicatorRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 7,
    marginBottom: 14,
  },
  indicatorActive: {
    width: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#0D6EFD',
  },
  indicatorIdle: {
    width: 24,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
  },

  // 2 Role Cards
  rolesRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 14,
  },
  roleCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#DCE6F7',
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 88,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0B2559',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  roleCardActive: {
    borderColor: '#3B82F6',
    shadowColor: '#0D6EFD',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  roleCheckBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#2563EB',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleIconWrap: {
    marginBottom: 5,
  },
  roleTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0B2559',
    textAlign: 'center',
  },
  roleTitleActive: {
    color: '#FFFFFF',
  },
  roleSub: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
  },
  roleSubActive: {
    color: '#DBEAFE',
  },

  // Alerts
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 9,
    marginBottom: 10,
  },
  errorBannerText: { color: '#DC2626', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  noticeBanner: {
    backgroundColor: '#DCFCE7',
    borderRadius: 12,
    padding: 9,
    marginBottom: 10,
  },
  noticeBannerText: { color: '#16A34A', fontSize: 12, fontWeight: '600', textAlign: 'center' },

  // Inputs
  inputGroup: { marginBottom: 10 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#DCE6F7',
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    height: 46,
    shadowColor: '#0B2559',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  inputBoxErr: { borderColor: '#DC2626' },
  inputBoxFocused: { borderColor: '#0D6EFD', borderWidth: 1.5 },
  textInput: { flex: 1, fontSize: 14, color: '#0F172A' },
  errText: { marginTop: 3, marginLeft: 12, fontSize: 11, color: '#DC2626', fontWeight: '600' },

  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  rememberRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  checkBox: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkBoxActive: {
    backgroundColor: '#1D6CE0',
    borderColor: '#1D6CE0',
  },
  rememberText: { fontSize: 12.5, color: '#1E293B', fontWeight: '600' },
  forgotLink: { fontSize: 12.5, color: '#1D6CE0', fontWeight: '700' },

  // Login Pill CTA
  loginBtn: {
    borderRadius: 24,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#0D6EFD',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  loginBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loginBtnText: { color: '#FFFFFF', fontSize: 16.5, fontWeight: '800', letterSpacing: 0.3 },
  loginArrowCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpSwitchLink: { marginTop: 8, alignItems: 'center' },
  otpSwitchText: { fontSize: 12, fontWeight: '700', color: '#1D6CE0' },

  // Or Divider
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 10,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: '#CBD5E1' },
  orPill: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 10,
  },
  dividerText: { fontSize: 11, fontWeight: '700', color: '#475569' },

  // 2 Registration Pills
  regRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  regPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#CBD5E1',
    borderRadius: 22,
    paddingHorizontal: 11,
    paddingVertical: 8,
    shadowColor: '#0B2559',
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  regPillText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#0A2D6E',
    textAlign: 'center',
    lineHeight: 14,
  },

  // Super Admin bottom pill
  saWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginBottom: 4,
  },
  saPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE6F7',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 6,
    shadowColor: '#0B2559',
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  saPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A47A9',
    textDecorationLine: 'underline',
  },

  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 2,
  },
  legalLink: { fontSize: 10.5, color: '#2563EB', fontWeight: '600' },
  legalDot: { fontSize: 10.5, color: '#94A3B8' },

  // Bottom Wave Footer
  bottomWaveWrap: {
    height: 78,
    width: '100%',
    position: 'relative',
    justifyContent: 'flex-end',
  },
  footerContent: {
    paddingBottom: 8,
    paddingHorizontal: 20,
    alignItems: 'center',
    zIndex: 2,
  },
  footerTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  footerLine: { width: 32, height: 1, backgroundColor: 'rgba(255,255,255,0.45)' },
  footerTag: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  devCreditWrap: { paddingVertical: 1 },
  devCreditText: { fontSize: 10, color: '#CBD5E1', fontWeight: '500' },
  devCreditName: {
    color: '#FACC15',
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});

import React, { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { Controller, FieldErrors, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckSquare, Eye, EyeOff, ImagePlus, Square } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { companyRegisterSchema, getPasswordStrength } from '@/lib/validation';
import { extractEdgeFunctionError, getAuthRedirectUrl, supabase } from '@/lib/supabase';

type CompanyRegForm = {
  companyName: string;
  companyEmail: string;
  companyPhone: string;
  address: string;
  city: string;
  state: string;
  country: string;
  website?: string;
  adminFullName: string;
  adminEmail: string;
  adminPhone: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
};

export default function RegisterCompanyScreen() {
  const router = useRouter();
  const [logoUri, setLogoUri] = useState<string | null>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [logoMime, setLogoMime] = useState<string>('image/jpeg');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [registered, setRegistered] = useState(false);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CompanyRegForm>({
    resolver: zodResolver(companyRegisterSchema),
    defaultValues: {
      companyName: '',
      companyEmail: '',
      companyPhone: '',
      address: '',
      city: '',
      state: '',
      country: 'India',
      website: '',
      adminFullName: '',
      adminEmail: '',
      adminPhone: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const pwdVal = watch('password');
  const strength = getPasswordStrength(pwdVal || '');

  const pickLogo = async () => {
    setErrorMsg(null);
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    try {
      const manipulated = await ImageManipulator.manipulateAsync(
        asset.uri,
        [{ resize: { width: 512 } }],
        { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      setLogoUri(manipulated.uri);
      setLogoBase64(manipulated.base64 ?? null);
      setLogoMime('image/jpeg');
    } catch {
      const fallbackBase64 = asset.base64 ?? null;
      if (fallbackBase64 && fallbackBase64.length > 2_000_000) {
        setErrorMsg('Selected logo is too large. Please pick a smaller image (under 1.5 MB).');
        return;
      }
      setLogoUri(asset.uri);
      setLogoBase64(fallbackBase64);
      setLogoMime(asset.mimeType ?? 'image/png');
    }
  };

  const onInvalid = (formErrors: FieldErrors<CompanyRegForm>) => {
    const first =
      formErrors.companyName?.message ??
      formErrors.companyEmail?.message ??
      formErrors.companyPhone?.message ??
      formErrors.address?.message ??
      formErrors.city?.message ??
      formErrors.state?.message ??
      formErrors.country?.message ??
      formErrors.adminFullName?.message ??
      formErrors.adminEmail?.message ??
      formErrors.adminPhone?.message ??
      formErrors.password?.message ??
      formErrors.confirmPassword?.message ??
      formErrors.acceptTerms?.message ??
      'Please fix the highlighted fields above.';
    setErrorMsg(first);
  };

  const onSubmit = async (values: CompanyRegForm) => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const rawWebsite = values.website?.trim() ?? '';
      const normalizedWebsite = rawWebsite
        ? /^https?:\/\//i.test(rawWebsite)
          ? rawWebsite
          : `https://${rawWebsite}`
        : undefined;

      const { data, error } = await supabase.functions.invoke('company-register', {
        body: {
          companyName: values.companyName.trim(),
          companyEmail: values.companyEmail.trim().toLowerCase(),
          companyPhone: values.companyPhone.trim(),
          address: values.address.trim(),
          city: values.city.trim(),
          state: values.state.trim(),
          country: values.country.trim(),
          website: normalizedWebsite,
          adminFullName: values.adminFullName.trim(),
          adminEmail: values.adminEmail.trim().toLowerCase(),
          adminPhone: values.adminPhone.trim(),
          password: values.password,
          acceptTerms: values.acceptTerms,
          logoBase64,
          logoMimeType: logoMime,
          redirectTo: getAuthRedirectUrl('/login'),
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Company registration failed.');
        setErrorMsg(msg);
        return;
      }
      setRegistered(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (registered) {
    return (
      <ScrollView contentContainerStyle={styles.centered}>
        <Card>
          <Text style={styles.heading}>Registration Submitted!</Text>
          <Text style={styles.bodyText}>
            Your company workspace request has been received and is currently PENDING App Owner approval.
            {'\n\n'}
            1. Check your admin email inbox to verify your email address.{'\n'}
            2. Once the App Owner approves your company, your unique Company Code will be generated and you can sign in to your Company Admin workspace.
          </Text>
          <PrimaryButton
            title="Return to Login"
            variant="navy"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 18 }}
          />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.heading}>Company Workspace Registration</Text>
        <Text style={styles.sub}>
          Register your organization on EMPLOYE REPORT. Access begins after email verification and App Owner approval.
        </Text>

        {errorMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <Pressable onPress={pickLogo} style={styles.logoPicker}>
          {logoUri ? (
            <Image source={{ uri: logoUri }} style={styles.logoPreview} />
          ) : (
            <ImagePlus size={22} color={BRAND.colors.blue} />
          )}
          <Text style={styles.logoPickerText}>
            {logoUri ? 'Change Company Logo' : 'Upload Company Logo (Optional)'}
          </Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Company Details</Text>
        <Controller
          control={control}
          name="companyName"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Company Name *"
              value={value}
              onChangeText={onChange}
              placeholder="e.g. Strongmate Chemicals Pvt. Ltd."
              error={errors.companyName?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="companyEmail"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Company Email *"
              value={value}
              onChangeText={onChange}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="info@company.com"
              error={errors.companyEmail?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="companyPhone"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Company Phone *"
              value={value}
              onChangeText={onChange}
              keyboardType="phone-pad"
              placeholder="+91 9876543210"
              error={errors.companyPhone?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="address"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Address *"
              value={value}
              onChangeText={onChange}
              placeholder="Street / Industrial Estate"
              error={errors.address?.message}
            />
          )}
        />
        <View style={styles.row2}>
          <View style={styles.half}>
            <Controller
              control={control}
              name="city"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="City *" value={value} onChangeText={onChange} error={errors.city?.message} />
              )}
            />
          </View>
          <View style={styles.half}>
            <Controller
              control={control}
              name="state"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="State *" value={value} onChangeText={onChange} error={errors.state?.message} />
              )}
            />
          </View>
        </View>
        <Controller
          control={control}
          name="country"
          render={({ field: { onChange, value } }) => (
            <FieldInput label="Country *" value={value} onChangeText={onChange} error={errors.country?.message} />
          )}
        />
        <Controller
          control={control}
          name="website"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Website (Optional)"
              value={value}
              onChangeText={onChange}
              autoCapitalize="none"
              placeholder="https://strongmatechemicals.com/"
            />
          )}
        />

        <Text style={styles.sectionTitle}>Primary Company Admin Account</Text>
        <Controller
          control={control}
          name="adminFullName"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Company Admin Full Name *"
              value={value}
              onChangeText={onChange}
              error={errors.adminFullName?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="adminEmail"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Admin Email *"
              value={value}
              onChangeText={onChange}
              autoCapitalize="none"
              keyboardType="email-address"
              error={errors.adminEmail?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="adminPhone"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Admin Mobile Number *"
              value={value}
              onChangeText={onChange}
              keyboardType="phone-pad"
              error={errors.adminPhone?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Password (Min 8 chars) *"
              value={value}
              onChangeText={onChange}
              secureTextEntry={!showPassword}
              rightElement={
                <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  {showPassword ? (
                    <EyeOff size={18} color={BRAND.colors.textMuted} />
                  ) : (
                    <Eye size={18} color={BRAND.colors.textMuted} />
                  )}
                </Pressable>
              }
              error={errors.password?.message}
            />
          )}
        />
        {pwdVal ? <Text style={styles.strength}>Strength: {strength.label}</Text> : null}
        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Confirm Password *"
              value={value}
              onChangeText={onChange}
              secureTextEntry={!showConfirmPassword}
              rightElement={
                <Pressable onPress={() => setShowConfirmPassword((v) => !v)} hitSlop={8}>
                  {showConfirmPassword ? (
                    <EyeOff size={18} color={BRAND.colors.textMuted} />
                  ) : (
                    <Eye size={18} color={BRAND.colors.textMuted} />
                  )}
                </Pressable>
              }
              error={errors.confirmPassword?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="acceptTerms"
          render={({ field: { onChange, value } }) => (
            <View style={{ marginBottom: 14 }}>
              <Pressable onPress={() => onChange(!value)} style={styles.termsRow}>
                {value ? (
                  <CheckSquare size={20} color={BRAND.colors.blue} />
                ) : (
                  <Square size={20} color={BRAND.colors.textMuted} />
                )}
                <Text style={styles.termsText}>
                  I accept the{' '}
                  <Text
                    style={styles.termsLink}
                    onPress={() => router.push('/terms' as Href)}
                  >
                    Terms & Conditions
                  </Text>{' '}
                  and{' '}
                  <Text
                    style={styles.termsLink}
                    onPress={() => router.push('/privacy' as Href)}
                  >
                    Privacy Policy
                  </Text>
                  .
                </Text>
              </Pressable>
              {errors.acceptTerms ? (
                <Text style={styles.errText}>{errors.acceptTerms.message}</Text>
              ) : null}
            </View>
          )}
        />

        {errorMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <PrimaryButton
          title="Register Company"
          variant="navy"
          loading={submitting}
          onPress={handleSubmit(onSubmit, onInvalid)}
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40 },
  centered: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  heading: { fontSize: 20, fontWeight: '800', color: BRAND.colors.navy },
  sub: { fontSize: 13, color: BRAND.colors.textMuted, marginTop: 4, marginBottom: 16 },
  bodyText: { fontSize: 14, color: BRAND.colors.text, lineHeight: 21, marginTop: 10 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: BRAND.colors.navy,
    marginTop: 10,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.colors.border,
    paddingBottom: 6,
  },
  logoPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: BRAND.colors.blue,
    backgroundColor: BRAND.colors.blueLight,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  logoPreview: { width: 42, height: 42, borderRadius: 10 },
  logoPickerText: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  row2: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  strength: { fontSize: 12, fontWeight: '600', color: BRAND.colors.blue, marginBottom: 10 },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  termsText: { flex: 1, fontSize: 12, color: BRAND.colors.textMuted },
  termsLink: { color: BRAND.colors.blue, fontWeight: '700', textDecorationLine: 'underline' },
  errBox: { backgroundColor: BRAND.colors.dangerLight, padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: BRAND.colors.danger, fontSize: 12, fontWeight: '600' },
});

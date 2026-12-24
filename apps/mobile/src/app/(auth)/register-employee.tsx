import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Controller, FieldErrors, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, CheckSquare, Eye, EyeOff, Search, Square } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { employeeRegisterSchema, getPasswordStrength } from '@/lib/validation';
import { extractEdgeFunctionError, getAuthRedirectUrl, supabase } from '@/lib/supabase';

type EmployeeRegForm = {
  companyName: string;
  fullName: string;
  email: string;
  phone: string;
  departmentId?: string;
  designation: string;
  employeeId?: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
};

interface CompanyMatchOption {
  company_id: string;
  company_name: string;
  company_code: string;
  city?: string;
  state?: string;
}

export default function RegisterEmployeeScreen() {
  const router = useRouter();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [verifyingCompany, setVerifyingCompany] = useState(false);
  const [verifiedCompany, setVerifiedCompany] = useState<{
    company_name: string;
    company_code: string;
    departments: { id: string; department_name: string }[];
  } | null>(null);
  const [matchingOptions, setMatchingOptions] = useState<CompanyMatchOption[]>([]);
  const [companyLookupError, setCompanyLookupError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    formState: { errors },
  } = useForm<EmployeeRegForm>({
    resolver: zodResolver(employeeRegisterSchema),
    defaultValues: {
      companyName: '',
      fullName: '',
      email: '',
      phone: '',
      departmentId: '',
      designation: '',
      employeeId: '',
      password: '',
      confirmPassword: '',
      acceptTerms: false,
    },
  });

  const companyNameVal = watch('companyName');
  const deptVal = watch('departmentId');
  const pwdVal = watch('password');
  const strength = getPasswordStrength(pwdVal || '');

  const runCompanyLookup = async (
    queryText: string
  ): Promise<{
    company_name: string;
    company_code: string;
    departments: { id: string; department_name: string }[];
  } | null> => {
    setCompanyLookupError(null);
    setVerifiedCompany(null);
    setMatchingOptions([]);
    const cleaned = queryText.trim();
    if (cleaned.length < 2) {
      setCompanyLookupError('Enter your Company Name first.');
      return null;
    }

    setVerifyingCompany(true);
    try {
      const { data, error } = await supabase.rpc('verify_company_lookup', {
        p_query: cleaned,
      });
      if (error) {
        setCompanyLookupError(error.message ?? 'Unable to verify Company Name.');
        return null;
      }
      if (data?.multiple && Array.isArray(data.matches)) {
        setMatchingOptions(data.matches as CompanyMatchOption[]);
        setCompanyLookupError(data.reason ?? 'Multiple companies matched. Tap your company below.');
        return null;
      }
      if (!data?.valid) {
        setCompanyLookupError(data?.reason ?? 'Company Name not found.');
        return null;
      }
      const matched = {
        company_name: String(data.company_name),
        company_code: String(data.company_code ?? ''),
        departments: (data.departments ?? []) as { id: string; department_name: string }[],
      };
      setValue('companyName', matched.company_name);
      setVerifiedCompany(matched);
      if (matched.departments.length > 0 && !deptVal) {
        setValue('departmentId', matched.departments[0].id);
      }
      return matched;
    } finally {
      setVerifyingCompany(false);
    }
  };

  const handleVerifyCompanyName = () => runCompanyLookup(companyNameVal);

  const onInvalid = (formErrors: FieldErrors<EmployeeRegForm>) => {
    const first =
      formErrors.companyName?.message ??
      formErrors.fullName?.message ??
      formErrors.email?.message ??
      formErrors.phone?.message ??
      formErrors.designation?.message ??
      formErrors.password?.message ??
      formErrors.confirmPassword?.message ??
      formErrors.acceptTerms?.message ??
      'Please fix the highlighted fields above.';
    setErrorMsg(first);
  };

  const onSubmit = async (values: EmployeeRegForm) => {
    setErrorMsg(null);
    let targetCompany = verifiedCompany;
    if (!targetCompany) {
      targetCompany = await runCompanyLookup(values.companyName);
      if (!targetCompany) {
        setErrorMsg('Please verify your Company Name first (tap Verify or pick from matches).');
        scrollRef.current?.scrollTo({ y: 0, animated: true });
        return;
      }
    }

    setSubmitting(true);
    try {
      const cleanedEmail = values.email.trim().toLowerCase();
      const cleanedEmpId = values.employeeId?.trim().toUpperCase() || undefined;
      const { data, error } = await supabase.functions.invoke('employee-register', {
        body: {
          companyName: targetCompany.company_name,
          companyCode: targetCompany.company_code || undefined,
          fullName: values.fullName.trim(),
          email: cleanedEmail,
          phone: values.phone.trim(),
          departmentId: values.departmentId || undefined,
          designation: values.designation.trim(),
          employeeId: cleanedEmpId,
          password: values.password,
          acceptTerms: values.acceptTerms,
          redirectTo: getAuthRedirectUrl('/login'),
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Employee registration failed.');
        setErrorMsg(msg);
        return;
      }
      setDoneMessage(
        `${data.message}\n\nAssigned Employee ID: ${data.employee_id}\nCompany: ${data.company_name}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (doneMessage) {
    return (
      <ScrollView contentContainerStyle={styles.centered}>
        <Card>
          <Text style={styles.heading}>Employee Registration Complete</Text>
          <Text style={styles.bodyText}>{doneMessage}</Text>
          <PrimaryButton
            title="Back to Login"
            variant="navy"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: 18 }}
          />
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        <Text style={styles.heading}>Join Your Company Workspace</Text>
        <Text style={styles.sub}>Enter your Company Name to verify your organization.</Text>

        {errorMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.codeRow}>
          <View style={{ flex: 1 }}>
            <Controller
              control={control}
              name="companyName"
              render={({ field: { onChange, value } }) => (
                <FieldInput
                  label="Company Name *"
                  value={value}
                  onChangeText={(t) => {
                    onChange(t);
                    setVerifiedCompany(null);
                    setMatchingOptions([]);
                    setCompanyLookupError(null);
                  }}
                  onBlur={() => {
                    if (value.trim().length >= 2 && !verifiedCompany) {
                      runCompanyLookup(value);
                    }
                  }}
                  autoCapitalize="words"
                  placeholder="Strongmate Chemicals Pvt. Ltd."
                  error={errors.companyName?.message ?? companyLookupError ?? undefined}
                />
              )}
            />
          </View>
          <PrimaryButton
            title={verifyingCompany ? '...' : 'Verify'}
            onPress={handleVerifyCompanyName}
            loading={verifyingCompany}
            icon={<Search size={16} color="#FFF" />}
            style={styles.verifyBtn}
          />
        </View>

        {matchingOptions.length > 0 ? (
          <View style={{ marginBottom: 14 }}>
            <Text style={styles.deptLabel}>Select Matching Company</Text>
            <View style={styles.deptWrap}>
              {matchingOptions.map((m) => (
                <Pressable
                  key={m.company_id}
                  onPress={() => runCompanyLookup(m.company_name)}
                  style={styles.deptChip}
                >
                  <Text style={styles.deptChipText}>
                    {m.company_name}
                    {m.city ? ` (${m.city})` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {verifiedCompany ? (
          <View style={styles.verifiedBanner}>
            <CheckCircle2 size={18} color={BRAND.colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={styles.verifiedTitle}>{verifiedCompany.company_name}</Text>
              <Text style={styles.verifiedSub}>Company verified</Text>
            </View>
          </View>
        ) : null}

        <Controller
          control={control}
          name="fullName"
          render={({ field: { onChange, value } }) => (
            <FieldInput label="Full Name *" value={value} onChangeText={onChange} error={errors.fullName?.message} />
          )}
        />
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Email Address *"
              value={value}
              onChangeText={onChange}
              autoCapitalize="none"
              keyboardType="email-address"
              error={errors.email?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="phone"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Mobile Number *"
              value={value}
              onChangeText={onChange}
              keyboardType="phone-pad"
              error={errors.phone?.message}
            />
          )}
        />

        {verifiedCompany && verifiedCompany.departments.length > 0 ? (
          <View style={{ marginBottom: 14 }}>
            <Text style={styles.deptLabel}>Department</Text>
            <View style={styles.deptWrap}>
              {verifiedCompany.departments.map((d) => {
                const selected = deptVal === d.id;
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => setValue('departmentId', d.id)}
                    style={[styles.deptChip, selected && styles.deptChipSelected]}
                  >
                    <Text style={[styles.deptChipText, selected && styles.deptChipTextSelected]}>
                      {d.department_name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <Controller
          control={control}
          name="designation"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Designation *"
              value={value}
              onChangeText={onChange}
              placeholder="e.g. Sales Executive / Field Representative"
              error={errors.designation?.message}
            />
          )}
        />
        <Controller
          control={control}
          name="employeeId"
          render={({ field: { onChange, value } }) => (
            <FieldInput
              label="Employee ID (Optional - auto-generated if blank)"
              value={value}
              onChangeText={(t) => onChange(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="Leave blank to auto-generate (e.g. EMP004)"
              error={errors.employeeId?.message}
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
          title="Register Employee Account"
          variant="navy"
          loading={submitting || verifyingCompany}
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
  codeRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  verifyBtn: { marginTop: 23, paddingHorizontal: 14, paddingVertical: 13 },
  verifiedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: BRAND.colors.successLight,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
  },
  verifiedTitle: { fontSize: 14, fontWeight: '800', color: BRAND.colors.navy },
  verifiedSub: { fontSize: 12, color: BRAND.colors.success, fontWeight: '600' },
  deptLabel: { fontSize: 13, fontWeight: '600', color: BRAND.colors.navy, marginBottom: 8 },
  deptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  deptChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    backgroundColor: '#FFFFFF',
  },
  deptChipSelected: { backgroundColor: BRAND.colors.navy, borderColor: BRAND.colors.navy },
  deptChipText: { fontSize: 12, fontWeight: '600', color: BRAND.colors.text },
  deptChipTextSelected: { color: '#FFFFFF' },
  strength: { fontSize: 12, fontWeight: '600', color: BRAND.colors.blue, marginBottom: 10 },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  termsText: { flex: 1, fontSize: 12, color: BRAND.colors.textMuted },
  termsLink: { color: BRAND.colors.blue, fontWeight: '700', textDecorationLine: 'underline' },
  errBox: { backgroundColor: BRAND.colors.dangerLight, padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: BRAND.colors.danger, fontSize: 12, fontWeight: '600' },
});

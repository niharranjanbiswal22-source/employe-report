import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, CheckSquare, Search, Square } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { employeeRegisterSchema, getPasswordStrength } from '@/lib/validation';
import { getAuthRedirectUrl, supabase } from '@/lib/supabase';

type EmployeeRegForm = {
  companyCode: string;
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

export default function RegisterEmployeeScreen() {
  const router = useRouter();
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verifiedCompany, setVerifiedCompany] = useState<{
    company_name: string;
    company_code: string;
    departments: { id: string; department_name: string }[];
  } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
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
      companyCode: '',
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

  const codeVal = watch('companyCode');
  const deptVal = watch('departmentId');
  const pwdVal = watch('password');
  const strength = getPasswordStrength(pwdVal || '');

  const handleVerifyCompanyCode = async () => {
    setCodeError(null);
    setVerifiedCompany(null);
    const cleaned = codeVal.trim().toUpperCase();
    if (!cleaned) {
      setCodeError('Enter a Company Code first.');
      return;
    }

    setVerifyingCode(true);
    try {
      const { data, error } = await supabase.rpc('verify_company_code', {
        p_company_code: cleaned,
      });
      if (error || !data?.valid) {
        setCodeError(data?.reason ?? error?.message ?? 'Invalid Company Code.');
        return;
      }
      setVerifiedCompany({
        company_name: data.company_name,
        company_code: data.company_code,
        departments: data.departments ?? [],
      });
      if (data.departments?.length > 0) {
        setValue('departmentId', data.departments[0].id);
      }
    } finally {
      setVerifyingCode(false);
    }
  };

  const onSubmit = async (values: EmployeeRegForm) => {
    setErrorMsg(null);
    if (!verifiedCompany) {
      setErrorMsg('Please verify your Company Code first.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await supabase.functions.invoke('employee-register', {
        body: {
          ...values,
          companyCode: verifiedCompany.company_code,
          redirectTo: getAuthRedirectUrl('/login'),
        },
      });
      if (error || data?.error) {
        setErrorMsg(data?.error ?? error?.message ?? 'Employee registration failed.');
        return;
      }
      setDoneMessage(
        `${data.message}\n\nAssigned Employee ID: ${data.employee_id}\nCompany: ${data.company_name}`
      );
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
    <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      <Card>
        <Text style={styles.heading}>Join Your Company Workspace</Text>
        <Text style={styles.sub}>Enter your Company Code (e.g., SMC001) to verify your organization.</Text>

        {errorMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.codeRow}>
          <View style={{ flex: 1 }}>
            <Controller
              control={control}
              name="companyCode"
              render={({ field: { onChange, value } }) => (
                <FieldInput
                  label="Company Code *"
                  value={value}
                  onChangeText={(t) => {
                    onChange(t.toUpperCase());
                    setVerifiedCompany(null);
                  }}
                  autoCapitalize="characters"
                  placeholder="SMC001"
                  error={errors.companyCode?.message ?? codeError ?? undefined}
                />
              )}
            />
          </View>
          <PrimaryButton
            title={verifyingCode ? '...' : 'Verify'}
            onPress={handleVerifyCompanyCode}
            loading={verifyingCode}
            icon={<Search size={16} color="#FFF" />}
            style={styles.verifyBtn}
          />
        </View>

        {verifiedCompany ? (
          <View style={styles.verifiedBanner}>
            <CheckCircle2 size={18} color={BRAND.colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={styles.verifiedTitle}>{verifiedCompany.company_name}</Text>
              <Text style={styles.verifiedSub}>Code {verifiedCompany.company_code} verified</Text>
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
              onChangeText={onChange}
              autoCapitalize="characters"
              placeholder="EMP001"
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
              secureTextEntry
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
              secureTextEntry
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
                  I accept the EMPLOYE REPORT Terms and Conditions.
                </Text>
              </Pressable>
              {errors.acceptTerms ? (
                <Text style={styles.errText}>{errors.acceptTerms.message}</Text>
              ) : null}
            </View>
          )}
        />

        <PrimaryButton
          title="Register Employee Account"
          variant="navy"
          loading={submitting}
          onPress={handleSubmit(onSubmit)}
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
  errBox: { backgroundColor: BRAND.colors.dangerLight, padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: BRAND.colors.danger, fontSize: 12, fontWeight: '600' },
});

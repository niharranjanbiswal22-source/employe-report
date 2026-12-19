import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { BRAND } from '@/constants/branding';

export const Card: React.FC<{ children: React.ReactNode; style?: ViewStyle }> = ({
  children,
  style,
}) => <View style={[styles.card, style]}>{children}</View>;

export const PrimaryButton: React.FC<{
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'navy' | 'blue' | 'success' | 'danger' | 'outline';
  icon?: React.ReactNode;
  style?: ViewStyle;
}> = ({ title, onPress, loading, disabled, variant = 'blue', icon, style }) => {
  const bgMap = {
    navy: BRAND.colors.navy,
    blue: BRAND.colors.blue,
    success: BRAND.colors.success,
    danger: BRAND.colors.danger,
    outline: 'transparent',
  };
  const isOutline = variant === 'outline';

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bgMap[variant],
          borderWidth: isOutline ? 1.5 : 0,
          borderColor: isOutline ? BRAND.colors.border : 'transparent',
          opacity: disabled || loading ? 0.6 : pressed ? 0.88 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isOutline ? BRAND.colors.navy : '#FFFFFF'} size="small" />
      ) : (
        <View style={styles.buttonInner}>
          {icon}
          <Text style={[styles.buttonText, isOutline && { color: BRAND.colors.navy }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
};

export const FieldInput: React.FC<
  TextInputProps & {
    label: string;
    error?: string;
    rightElement?: React.ReactNode;
  }
> = ({ label, error, rightElement, style, ...props }) => (
  <View style={styles.fieldGroup}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <View style={[styles.inputWrapper, error ? styles.inputErrorBorder : null]}>
      <TextInput
        placeholderTextColor="#94A3B8"
        style={[styles.input, style]}
        {...props}
      />
      {rightElement}
    </View>
    {error ? <Text style={styles.errorText}>{error}</Text> : null}
  </View>
);

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const palette: Record<string, { bg: string; fg: string }> = {
    active: { bg: BRAND.colors.successLight, fg: BRAND.colors.success },
    paid: { bg: BRAND.colors.successLight, fg: BRAND.colors.success },
    reviewed: { bg: BRAND.colors.successLight, fg: BRAND.colors.success },
    trial: { bg: BRAND.colors.blueLight, fg: BRAND.colors.blue },
    submitted: { bg: BRAND.colors.blueLight, fg: BRAND.colors.blue },
    resubmitted: { bg: BRAND.colors.blueLight, fg: BRAND.colors.blue },
    under_review: { bg: '#E0E7FF', fg: '#4338CA' },
    draft: { bg: '#F1F5F9', fg: '#475569' },
    created: { bg: BRAND.colors.warningLight, fg: '#B45309' },
    pending: { bg: BRAND.colors.warningLight, fg: '#B45309' },
    pending_approval: { bg: BRAND.colors.warningLight, fg: '#B45309' },
    correction_requested: { bg: BRAND.colors.warningLight, fg: '#B45309' },
    expired: { bg: BRAND.colors.warningLight, fg: '#B45309' },
    blocked: { bg: BRAND.colors.dangerLight, fg: BRAND.colors.danger },
    rejected: { bg: BRAND.colors.dangerLight, fg: BRAND.colors.danger },
    failed: { bg: BRAND.colors.dangerLight, fg: BRAND.colors.danger },
    refunded: { bg: '#F3E8FF', fg: '#7E22CE' },
    cancelled: { bg: '#F1F5F9', fg: '#475569' },
    deactivated: { bg: '#F1F5F9', fg: '#475569' },
  };
  const colors = palette[status] ?? { bg: '#F1F5F9', fg: '#475569' };

  return (
    <View style={[styles.badge, { backgroundColor: colors.bg }]}>
      <Text style={[styles.badgeText, { color: colors.fg }]}>
        {status.replace(/_/g, ' ').toUpperCase()}
      </Text>
    </View>
  );
};

export const EmptyState: React.FC<{
  title: string;
  subtitle: string;
  icon?: React.ReactNode;
}> = ({ title, subtitle, icon }) => (
  <View style={styles.emptyBox}>
    {icon}
    <Text style={styles.emptyTitle}>{title}</Text>
    <Text style={styles.emptySubtitle}>{subtitle}</Text>
  </View>
);

const styles = StyleSheet.create({
  card: {
    backgroundColor: BRAND.colors.white,
    borderRadius: BRAND.radii.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  button: {
    borderRadius: BRAND.radii.md,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: BRAND.colors.navy,
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    borderRadius: BRAND.radii.md,
    paddingHorizontal: 12,
  },
  inputErrorBorder: {
    borderColor: BRAND.colors.danger,
  },
  input: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    color: BRAND.colors.text,
  },
  errorText: {
    marginTop: 4,
    fontSize: 12,
    color: BRAND.colors.danger,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: '#FFFFFF',
    borderRadius: BRAND.radii.lg,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '700',
    color: BRAND.colors.navy,
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: BRAND.colors.textMuted,
    textAlign: 'center',
  },
});

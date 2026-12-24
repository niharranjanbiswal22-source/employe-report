import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { showAlert } from '@/lib/alert';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';

export default function SuperAdminSettingsMobile() {
  const { profile, signOut } = useAuth();
  const [serviceId, setServiceId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [publicKey, setPublicKey] = useState('');

  const [rzpEnabled, setRzpEnabled] = useState(true);
  const [rzpSelfServe, setRzpSelfServe] = useState(true);
  const [rzpCurrency, setRzpCurrency] = useState('INR');
  const [rzpKeyId, setRzpKeyId] = useState('');
  const [rzpSecretConfigured, setRzpSecretConfigured] = useState(false);
  const [supportWhatsapp, setSupportWhatsapp] = useState('9556637112');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from('platform_settings')
      .select('setting_value')
      .eq('setting_key', 'support_contact')
      .maybeSingle()
      .then(({ data }) => {
        const cfg = (data?.setting_value ?? {}) as Record<string, string>;
        if (cfg.whatsapp) setSupportWhatsapp(String(cfg.whatsapp));
      });

    supabase
      .from('platform_settings')
      .select('setting_value')
      .eq('setting_key', 'emailjs_config')
      .maybeSingle()
      .then(({ data }) => {
        const cfg = (data?.setting_value ?? {}) as Record<string, string>;
        setServiceId(cfg.service_id ?? '');
        setTemplateId(cfg.template_id ?? '');
        setPublicKey(cfg.public_key ?? '');
      });

    supabase.functions
      .invoke('razorpay-payments', { body: { action: 'get_billing_overview' } })
      .then(({ data }) => {
        if (data?.gateway) {
          setRzpEnabled(Boolean(data.gateway.enabled));
          setRzpSelfServe(Boolean(data.gateway.allow_self_serve));
          setRzpCurrency(data.gateway.currency || 'INR');
          setRzpKeyId(data.gateway.key_id || '');
          setRzpSecretConfigured(Boolean(data.gateway.secret_configured));
        }
      });
  }, []);

  const saveEmailJs = async () => {
    setSaving(true);
    try {
      await supabase.from('platform_settings').upsert(
        {
          setting_key: 'emailjs_config',
          setting_value: {
            service_id: serviceId.trim(),
            template_id: templateId.trim(),
            public_key: publicKey.trim(),
          },
        },
        { onConflict: 'setting_key' }
      );
      showAlert('Saved', 'EmailJS OTP configuration updated.');
    } finally {
      setSaving(false);
    }
  };

  const saveRazorpayConfig = async () => {
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('razorpay-payments', {
        body: {
          action: 'update_gateway_settings',
          enabled: rzpEnabled,
          allowSelfServe: rzpSelfServe,
          currency: rzpCurrency.trim().toUpperCase() || 'INR',
          keyId: rzpKeyId.trim(),
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Failed to save gateway config');
        showAlert('Error', msg);
        return;
      }
      showAlert('Saved', 'Razorpay payment gateway controls updated.');
    } finally {
      setSaving(false);
    }
  };

  const saveSupportWhatsapp = async () => {
    setSaving(true);
    try {
      const cleaned = supportWhatsapp.replace(/\D/g, '');
      if (!cleaned) {
        showAlert('Invalid Number', 'Enter a valid WhatsApp support number.');
        return;
      }
      await supabase.from('platform_settings').upsert(
        {
          setting_key: 'support_contact',
          setting_value: {
            whatsapp: cleaned,
            label: 'EMPLOYE REPORT Support',
          },
        },
        { onConflict: 'setting_key' }
      );
      showAlert('Saved', `WhatsApp support number updated to ${cleaned}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Card>
        <Text style={styles.heading}>App Owner Account</Text>
        <Text style={styles.sub}>
          {profile?.full_name} ({profile?.email})
        </Text>
      </Card>

      <Card>
        <Text style={styles.heading}>Razorpay Gateway Control</Text>
        <Text style={styles.sub}>
          Server Secret: {rzpSecretConfigured ? 'Configured securely on server' : 'Not configured'}
        </Text>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Gateway Enabled</Text>
          <Switch value={rzpEnabled} onValueChange={setRzpEnabled} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Allow Company Self-Serve Upgrade</Text>
          <Switch value={rzpSelfServe} onValueChange={setRzpSelfServe} />
        </View>
        <FieldInput label="Razorpay Key ID" value={rzpKeyId} onChangeText={setRzpKeyId} />
        <FieldInput label="Currency (INR / USD)" value={rzpCurrency} onChangeText={setRzpCurrency} />
        <PrimaryButton title="Save Gateway Controls" loading={saving} onPress={saveRazorpayConfig} />
      </Card>

      <Card>
        <Text style={styles.heading}>EmailJS OTP Configuration</Text>
        <FieldInput label="Service ID" value={serviceId} onChangeText={setServiceId} placeholder="service_..." />
        <FieldInput label="Template ID" value={templateId} onChangeText={setTemplateId} placeholder="template_..." />
        <FieldInput label="Public Key" value={publicKey} onChangeText={setPublicKey} />
        <PrimaryButton title="Save EmailJS Config" loading={saving} onPress={saveEmailJs} />
      </Card>

      <Card>
        <Text style={styles.heading}>Support Contact (WhatsApp)</Text>
        <FieldInput
          label="WhatsApp Number (digits only)"
          value={supportWhatsapp}
          onChangeText={setSupportWhatsapp}
          keyboardType="phone-pad"
          placeholder="9556637112"
        />
        <PrimaryButton title="Save WhatsApp Number" loading={saving} onPress={saveSupportWhatsapp} />
      </Card>

      <PrimaryButton title="Logout" variant="danger" onPress={signOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  heading: { fontSize: 16, fontWeight: '800', color: '#0E2954', marginBottom: 8 },
  sub: { fontSize: 13, color: '#64748B', marginBottom: 8 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  switchLbl: { fontSize: 13, fontWeight: '600', color: '#0E2954', flex: 1 },
});

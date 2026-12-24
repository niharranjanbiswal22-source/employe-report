import React, { useEffect, useState } from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Href, useRouter } from 'expo-router';
import { showAlert } from '@/lib/alert';
import { getSignedAvatarUrls, getSignedCompanyLogoUrl, uploadProfileAvatar } from '@/lib/storage';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Edit2,
  FileText,
  Globe,
  HelpCircle,
  Info,
  Lock,
  MessageCircle,
  Settings,
  X,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { CompanySocialLinksCard } from '@/components/CompanySocialLinksCard';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import {
  DEFAULT_SUPPORT_WHATSAPP,
  fetchSupportWhatsappNumber,
  openWhatsAppSupport,
} from '@/lib/support';
import { supabase } from '@/lib/supabase';

export default function EmployeeProfileScreen() {
  const router = useRouter();
  const { profile, unreadNotifications, refreshProfile, signOut } = useAuth();

  const [activeModal, setActiveModal] = useState<
    'password' | 'settings' | 'about' | 'support' | 'social' | null
  >(null);
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [pushPref, setPushPref] = useState(profile?.notification_preferences?.push ?? true);
  const [reminderPref, setReminderPref] = useState(
    profile?.notification_preferences?.daily_reminder ?? true
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMsg, setSupportMsg] = useState('');
  const [supportWhatsapp, setSupportWhatsapp] = useState(DEFAULT_SUPPORT_WHATSAPP);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchSupportWhatsappNumber().then(setSupportWhatsapp);
  }, []);

  useEffect(() => {
    if (!profile?.companies?.logo_url) {
      setCompanyLogoUrl(null);
      return;
    }
    getSignedCompanyLogoUrl(profile.companies.logo_url).then(setCompanyLogoUrl);
  }, [profile?.companies?.logo_url]);

  useEffect(() => {
    if (!profile?.avatar_url) {
      setAvatarUrl(null);
      return;
    }
    getSignedAvatarUrls([profile.avatar_url]).then((map) => {
      setAvatarUrl(map[profile.avatar_url!] ?? null);
    });
  }, [profile?.avatar_url]);

  const handlePickAvatar = async () => {
    if (!profile || !profile.company_id) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (res.canceled || !res.assets[0]) return;
    setBusy(true);
    try {
      const path = await uploadProfileAvatar({
        companyId: profile.company_id,
        profileId: profile.id,
        localUri: res.assets[0].uri,
      });
      await supabase.from('profiles').update({ avatar_url: path }).eq('id', profile.id);
      await refreshProfile();
    } catch (err) {
      showAlert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload avatar');
    } finally {
      setBusy(false);
    }
  };

  const initials = (profile?.full_name ?? 'ER')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const handleSaveSettings = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          phone: phone.trim(),
          notification_preferences: {
            ...profile.notification_preferences,
            push: pushPref,
            daily_reminder: reminderPref,
          },
        })
        .eq('id', profile.id);
      if (error) throw error;
      await refreshProfile();
      setActiveModal(null);
      showAlert('Saved', 'Settings updated.');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      showAlert('Invalid Password', 'Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showAlert('Mismatch', 'Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setConfirmPassword('');
      setActiveModal(null);
      showAlert('Password Changed', 'Your password has been updated securely.');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Password update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSendSupport = async () => {
    if (!profile || !supportSubject.trim() || !supportMsg.trim()) return;
    setBusy(true);
    try {
      const { error } = await supabase.from('support_requests').insert({
        company_id: profile.company_id,
        user_id: profile.id,
        subject: supportSubject.trim(),
        message: supportMsg.trim(),
      });
      if (error) throw error;
      setSupportSubject('');
      setSupportMsg('');
      setActiveModal(null);
      showAlert('Submitted', 'Your support request has been sent.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.scroll}>
      {/* Deep Navy Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.hdrBtn}>
          <ArrowLeft size={20} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>My Profile</Text>
        <Pressable onPress={() => setActiveModal('settings')} style={styles.hdrBtn}>
          <Settings size={20} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Overlapping Avatar */}
      <View style={styles.avatarWrap}>
        <Pressable onPress={handlePickAvatar} style={styles.avatarCircle}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={{ width: 81, height: 81, borderRadius: 41 }} />
          ) : (
            <Text style={styles.avatarText}>{initials}</Text>
          )}
          <Pressable onPress={handlePickAvatar} style={styles.editBadge}>
            <Edit2 size={12} color="#FFFFFF" />
          </Pressable>
        </Pressable>
        <Text style={styles.userName}>{profile?.full_name}</Text>
        <View style={styles.empIdPill}>
          <Text style={styles.empIdText}>{profile?.employee_id ?? 'EMP001'}</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          {companyLogoUrl ? (
            <Image
              source={{ uri: companyLogoUrl }}
              style={{ width: 18, height: 18, borderRadius: 5, backgroundColor: '#E2E8F0' }}
              resizeMode="cover"
            />
          ) : null}
          <Text style={[styles.subMeta, { marginTop: 0 }]}>
            {profile?.companies?.company_name} • {profile?.departments?.department_name ?? 'General'}
          </Text>
        </View>
      </View>

      {/* Menu List */}
      <View style={styles.menuContainer}>
        <View style={styles.menuCard}>
          <MenuRow
            icon={<FileText size={18} color="#102B50" />}
            label="My Reports"
            onPress={() => router.push('/(employee)/reports')}
          />
          <MenuRow
            icon={<Bell size={18} color="#102B50" />}
            label="Notifications"
            badge={unreadNotifications}
            onPress={() => router.push('/(employee)/notifications')}
          />
          <MenuRow
            icon={<Lock size={18} color="#102B50" />}
            label="Change Password"
            onPress={() => setActiveModal('password')}
          />
          <MenuRow
            icon={<Settings size={18} color="#102B50" />}
            label="App Settings"
            onPress={() => setActiveModal('settings')}
          />
          <MenuRow
            icon={<Info size={18} color="#102B50" />}
            label="About App"
            onPress={() => setActiveModal('about')}
          />
          <MenuRow
            icon={<HelpCircle size={18} color="#102B50" />}
            label="Help & Support"
            onPress={() => setActiveModal('support')}
          />
          <MenuRow
            icon={<Globe size={18} color="#102B50" />}
            label="Company Social Media Links"
            isLast
            onPress={() => setActiveModal('social')}
          />
        </View>

        <Pressable onPress={signOut} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Logout</Text>
        </Pressable>

        <Pressable
          onPress={() => Linking.openURL('https://niharbiswal.vercel.app/')}
          style={{ marginTop: 14, alignItems: 'center' }}
        >
          <Text style={{ fontSize: 12, color: '#64748B' }}>
            Developed by{' '}
            <Text style={{ color: '#2563EB', fontWeight: '700', textDecorationLine: 'underline' }}>
              Nihar Ranjan Biswal
            </Text>
          </Text>
        </Pressable>
      </View>

      {/* Modals */}
      <Modal visible={activeModal !== null} animationType="slide" presentationStyle="pageSheet">
        <ScrollView contentContainerStyle={styles.modalBody}>
          <View style={styles.modalTop}>
            <Text style={styles.modalTitle}>
              {activeModal === 'password'
                ? 'Change Password'
                : activeModal === 'settings'
                ? 'App Settings'
                : activeModal === 'about'
                ? 'About EMPLOYE REPORT'
                : activeModal === 'social'
                ? 'Company Social Media Links'
                : 'Help & Support'}
            </Text>
            <Pressable onPress={() => setActiveModal(null)}>
              <X size={22} color={BRAND.colors.navy} />
            </Pressable>
          </View>

          {activeModal === 'social' && (
            <CompanySocialLinksCard company={profile?.companies} showEmptyState />
          )}

          {activeModal === 'password' && (
            <Card>
              <FieldInput
                label="New Password (Min 8 chars)"
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
              />
              <FieldInput
                label="Confirm New Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
              />
              <PrimaryButton title="Update Password" loading={busy} onPress={handleChangePassword} />
            </Card>
          )}

          {activeModal === 'settings' && (
            <View style={{ gap: 14 }}>
              <Card>
                <FieldInput
                  label="Mobile Number"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                />
                <View style={styles.switchRow}>
                  <Text style={styles.switchLbl}>Push Notifications</Text>
                  <Switch value={pushPref} onValueChange={setPushPref} />
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLbl}>Daily Report Reminders</Text>
                  <Switch value={reminderPref} onValueChange={setReminderPref} />
                </View>
                <PrimaryButton title="Save Settings" loading={busy} onPress={handleSaveSettings} />
              </Card>

              <Card>
                <Text style={styles.aboutHeading}>Account Deletion</Text>
                <Text style={[styles.aboutText, { marginBottom: 10 }]}>
                  Need to permanently delete your account and personal profile data? Submit an official deletion request to our support team (niharbiswal955@gmail.com).
                </Text>
                <PrimaryButton
                  title="Request Account Deletion"
                  variant="danger"
                  loading={busy}
                  onPress={async () => {
                    if (!profile) return;
                    setBusy(true);
                    try {
                      const { error } = await supabase.from('support_requests').insert({
                        company_id: profile.company_id,
                        user_id: profile.id,
                        subject: 'Account Deletion Request',
                        message: `User ${profile.full_name} (${profile.email}) requested account and data deletion from the mobile app.`,
                      });
                      if (error) throw error;
                      setActiveModal(null);
                      showAlert(
                        'Request Submitted',
                        'Your account deletion request has been logged. Our team (niharbiswal955@gmail.com) will process it promptly.'
                      );
                    } catch (err) {
                      showAlert('Error', err instanceof Error ? err.message : 'Unable to submit deletion request.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </Card>
            </View>
          )}

          {activeModal === 'about' && (
            <Card>
              <Text style={styles.aboutHeading}>EMPLOYE REPORT v1.0.0</Text>
              <Text style={styles.aboutText}>
                Every Employee. Every Activity. One Report.{'\n\n'}
                Secure Multi-Company Employee Reporting SaaS for Android, iOS, and Web.
                {'\n'}Company: {profile?.companies?.company_name}
                {'\n'}Company Code: {profile?.companies?.company_code ?? '—'}
                {'\n'}Email: {profile?.email}
                {'\n'}Support: niharbiswal955@gmail.com
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <PrimaryButton
                  title="Privacy Policy"
                  variant="outline"
                  onPress={() => {
                    setActiveModal(null);
                    router.push('/privacy' as Href);
                  }}
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title="Terms"
                  variant="outline"
                  onPress={() => {
                    setActiveModal(null);
                    router.push('/terms' as Href);
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </Card>
          )}

          {activeModal === 'support' && (
            <View style={{ gap: 14 }}>
              <Card>
                <Text style={styles.aboutHeading}>Instant WhatsApp Support</Text>
                <Text style={[styles.aboutText, { marginBottom: 12 }]}>
                  Need quick help? Tap below to message our support team directly on WhatsApp (+91 {supportWhatsapp}).
                </Text>
                <PrimaryButton
                  title={`Message on WhatsApp (${supportWhatsapp})`}
                  variant="success"
                  icon={<MessageCircle size={16} color="#FFFFFF" />}
                  onPress={() =>
                    openWhatsAppSupport({
                      phone: supportWhatsapp,
                      name: profile?.full_name,
                      email: profile?.email,
                      role: 'Employee',
                      companyName: profile?.companies?.company_name,
                      companyCode: profile?.companies?.company_code,
                      subject: supportSubject.trim() || supportMsg.trim() || undefined,
                    })
                  }
                />
              </Card>

              <Card>
                <Text style={styles.aboutHeading}>Or Submit Support Ticket</Text>
                <FieldInput
                  label="Subject"
                  value={supportSubject}
                  onChangeText={setSupportSubject}
                  placeholder="Describe your issue..."
                />
                <FieldInput
                  label="Message"
                  value={supportMsg}
                  onChangeText={setSupportMsg}
                  multiline
                  numberOfLines={4}
                />
                <PrimaryButton title="Submit Request" loading={busy} onPress={handleSendSupport} />
              </Card>
            </View>
          )}
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}

const MenuRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  badge?: number;
  isLast?: boolean;
  onPress: () => void;
}> = ({ icon, label, badge, isLast, onPress }) => (
  <Pressable onPress={onPress} style={[styles.menuRow, isLast && { borderBottomWidth: 0 }]}>
    <View style={styles.menuLeft}>
      {icon}
      <Text style={styles.menuLabel}>{label}</Text>
    </View>
    <View style={styles.menuRight}>
      {badge !== undefined && badge > 0 ? (
        <View style={styles.menuBadge}>
          <Text style={styles.menuBadgeText}>{badge}</Text>
        </View>
      ) : null}
      <ChevronRight size={18} color="#94A3B8" />
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F5F7FB' },
  scroll: { paddingBottom: 32 },
  header: {
    backgroundColor: '#0E2954',
    paddingTop: 46,
    paddingBottom: 62,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  hdrBtn: { padding: 4 },
  headerTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  avatarWrap: { alignItems: 'center', marginTop: -44, marginBottom: 18 },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#2563EB',
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#0F172A',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 6,
  },
  avatarText: { color: '#FFFFFF', fontSize: 28, fontWeight: '800' },
  editBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#1D6CE0',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: { marginTop: 10, fontSize: 19, fontWeight: '800', color: '#0F172A' },
  empIdPill: {
    marginTop: 6,
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
  },
  empIdText: { color: '#1D4ED8', fontSize: 12, fontWeight: '800' },
  subMeta: { marginTop: 6, fontSize: 12, color: '#64748B' },
  menuContainer: { paddingHorizontal: 16 },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 16,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 15,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  menuLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  menuLabel: { fontSize: 14, fontWeight: '600', color: '#0F172A' },
  menuRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  menuBadge: {
    backgroundColor: '#EF4444',
    borderRadius: 999,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  menuBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  logoutBtn: {
    backgroundColor: '#FFF5F5',
    borderWidth: 1.2,
    borderColor: '#FCA5A5',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  logoutText: { color: '#DC2626', fontSize: 15, fontWeight: '800' },
  modalBody: { padding: 20, backgroundColor: '#F5F7FB', flexGrow: 1 },
  modalTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: '#102B50' },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  switchLbl: { fontSize: 14, fontWeight: '600', color: '#102B50' },
  aboutHeading: { fontSize: 17, fontWeight: '800', color: '#102B50', marginBottom: 8 },
  aboutText: { fontSize: 13, color: '#334155', lineHeight: 20 },
});

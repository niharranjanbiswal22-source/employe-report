import React, { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Href, useRouter } from 'expo-router';
import { CreditCard, MessageCircle } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { CompanyNoticeAndBanner } from '@/components/CompanyNoticeAndBanner';
import { CompanySocialLinksCard, normalizeExternalUrl } from '@/components/CompanySocialLinksCard';
import { Card, FieldInput, PrimaryButton } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { showAlert } from '@/lib/alert';
import {
  deleteStoredMedia,
  getSignedCompanyBannerUrl,
  getSignedCompanyLogoUrl,
  uploadCompanyBanner,
  uploadCompanyLogo,
} from '@/lib/storage';
import {
  DEFAULT_SUPPORT_WHATSAPP,
  fetchSupportWhatsappNumber,
  openWhatsAppSupport,
} from '@/lib/support';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';
import { CompanyOtherLink, Department } from '@/types/database';

const WEEKDAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 7, label: 'Sun' },
];

export default function CompanyAdminProfileSettingsScreen() {
  const router = useRouter();
  const { profile, refreshProfile, signOut } = useAuth();
  const company = profile?.companies;

  const [companyName, setCompanyName] = useState(company?.company_name ?? '');
  const [adminEmployeeId, setAdminEmployeeId] = useState(profile?.employee_id ?? '');
  const [adminDesignation, setAdminDesignation] = useState(profile?.designation ?? '');
  const [companyPhone, setCompanyPhone] = useState(company?.company_phone ?? '');
  const [address, setAddress] = useState(company?.address ?? '');
  const [website, setWebsite] = useState(company?.website ?? '');
  const [instagramUrl, setInstagramUrl] = useState(company?.instagram_url ?? '');
  const [facebookUrl, setFacebookUrl] = useState(company?.facebook_url ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(company?.linkedin_url ?? '');
  const [youtubeUrl, setYoutubeUrl] = useState(company?.youtube_url ?? '');
  const [otherLinks, setOtherLinks] = useState<CompanyOtherLink[]>(
    Array.isArray(company?.other_links) ? company.other_links : []
  );
  const [newOtherLabel, setNewOtherLabel] = useState('');
  const [newOtherUrl, setNewOtherUrl] = useState('');
  const [autoApprove, setAutoApprove] = useState(company?.auto_approve_employees ?? false);
  const [requireGps, setRequireGps] = useState(company?.require_gps ?? false);
  const [requirePhoto, setRequirePhoto] = useState(company?.require_photo ?? false);
  const [allowEditAfterSubmit, setAllowEditAfterSubmit] = useState(
    company?.allow_report_edit_after_submit ?? false
  );
  const [deadline, setDeadline] = useState(company?.submission_deadline ?? '21:00:00');
  const [workingDays, setWorkingDays] = useState<number[]>(
    company?.working_days ?? [1, 2, 3, 4, 5, 6]
  );

  const [departments, setDepartments] = useState<Department[]>([]);
  const [newDeptName, setNewDeptName] = useState('');
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayName, setHolidayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [supportWhatsapp, setSupportWhatsapp] = useState(DEFAULT_SUPPORT_WHATSAPP);
  const [companyLogoUrl, setCompanyLogoUrl] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState(company?.notice_title ?? '');
  const [noticeMessage, setNoticeMessage] = useState(company?.notice_message ?? '');
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!company?.banner_media_path) {
      setBannerUrl(null);
      return;
    }
    getSignedCompanyBannerUrl(company.banner_media_path).then(setBannerUrl);
  }, [company?.banner_media_path]);

  useEffect(() => {
    if (!company?.logo_url) {
      setCompanyLogoUrl(null);
      return;
    }
    getSignedCompanyLogoUrl(company.logo_url).then(setCompanyLogoUrl);
  }, [company?.logo_url]);

  useEffect(() => {
    fetchSupportWhatsappNumber().then(setSupportWhatsapp);
  }, []);

  const loadDepartments = useCallback(async () => {
    if (!profile?.company_id) return;
    const { data } = await supabase
      .from('departments')
      .select('*')
      .eq('company_id', profile.company_id)
      .order('department_name');
    setDepartments((data ?? []) as Department[]);
  }, [profile?.company_id]);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const toggleDay = (dayId: number) => {
    setWorkingDays((prev) =>
      prev.includes(dayId) ? prev.filter((d) => d !== dayId) : [...prev, dayId].sort()
    );
  };

  const handleUploadLogo = async () => {
    if (!profile?.company_id) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.75,
    });
    if (res.canceled || !res.assets[0]) return;
    const oldPath = company?.logo_url;
    setBusy(true);
    try {
      const path = await uploadCompanyLogo({
        companyId: profile.company_id,
        localUri: res.assets[0].uri,
      });
      await supabase.from('companies').update({ logo_url: path }).eq('id', profile.company_id);
      if (oldPath && oldPath !== path) {
        await deleteStoredMedia('company-logos', oldPath);
      }
      await refreshProfile();
      showAlert('Logo Updated', 'Company logo saved.');
    } catch (err) {
      showAlert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload logo');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBanner = async () => {
    if (!profile?.company_id) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.8,
    });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    const mediaType: 'image' | 'video' = asset.type === 'video' ? 'video' : 'image';
    const oldPath = company?.banner_media_path;
    setBusy(true);
    try {
      const uploaded = await uploadCompanyBanner({
        companyId: profile.company_id,
        localUri: asset.uri,
        mediaType,
        mimeType: asset.mimeType,
      });
      const { error } = await supabase
        .from('companies')
        .update({
          banner_media_path: uploaded.path,
          banner_media_type: uploaded.mediaType,
        })
        .eq('id', profile.company_id);
      if (error) throw error;
      if (oldPath && oldPath !== uploaded.path) {
        await deleteStoredMedia('company-banners', oldPath);
      }
      await refreshProfile();
      showAlert('Banner Updated', 'Your 16:9 advertisement banner is now live for your employees.');
    } catch (err) {
      showAlert('Upload Failed', err instanceof Error ? err.message : 'Unable to upload banner');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveBanner = async () => {
    if (!profile?.company_id) return;
    const oldPath = company?.banner_media_path;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('companies')
        .update({ banner_media_path: null, banner_media_type: null })
        .eq('id', profile.company_id);
      if (error) throw error;
      await deleteStoredMedia('company-banners', oldPath);
      await refreshProfile();
      showAlert('Removed', 'Advertisement banner removed.');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Could not remove banner');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveNotice = async () => {
    if (!profile?.company_id) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from('companies')
        .update({
          notice_title: noticeTitle.trim() || null,
          notice_message: noticeMessage.trim() || null,
          notice_updated_at: noticeMessage.trim() ? new Date().toISOString() : null,
        })
        .eq('id', profile.company_id);
      if (error) throw error;
      await refreshProfile();
      showAlert('Notice Saved', 'Company notice board updated for your employees.');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Could not save notice');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCompany = async () => {
    if (!profile?.company_id) return;
    setBusy(true);
    try {
      const weeklyHolidays = WEEKDAYS.map((w) => w.id).filter((id) => !workingDays.includes(id));
      const { error } = await supabase
        .from('companies')
        .update({
          company_name: companyName.trim(),
          company_phone: companyPhone.trim(),
          address: address.trim(),
          website: normalizeExternalUrl(website),
          instagram_url: normalizeExternalUrl(instagramUrl),
          facebook_url: normalizeExternalUrl(facebookUrl),
          linkedin_url: normalizeExternalUrl(linkedinUrl),
          youtube_url: normalizeExternalUrl(youtubeUrl),
          other_links: otherLinks
            .map((item) => ({
              label: item.label.trim(),
              url: normalizeExternalUrl(item.url) ?? '',
            }))
            .filter((item) => item.label && item.url),
          auto_approve_employees: autoApprove,
          require_gps: requireGps,
          require_photo: requirePhoto,
          allow_report_edit_after_submit: allowEditAfterSubmit,
          submission_deadline: deadline,
          working_days: workingDays,
          weekly_holidays: weeklyHolidays,
        })
        .eq('id', profile.company_id);
      if (error) throw error;
      await refreshProfile();
      showAlert('Saved', 'Company profile & reporting rules updated.');
    } catch (err) {
      showAlert('Error', err instanceof Error ? err.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  const handleAddDepartment = async () => {
    if (!profile?.company_id || !newDeptName.trim()) return;
    const { error } = await supabase.from('departments').insert({
      company_id: profile.company_id,
      department_name: newDeptName.trim(),
    });
    if (error) {
      showAlert('Error', error.message);
      return;
    }
    setNewDeptName('');
    loadDepartments();
    showAlert('Added', 'Department added.');
  };

  const handleAddHoliday = async () => {
    if (!profile?.company_id || !holidayDate.trim() || !holidayName.trim()) return;
    const { error } = await supabase.from('company_holidays').insert({
      company_id: profile.company_id,
      holiday_date: holidayDate.trim(),
      holiday_name: holidayName.trim(),
    });
    if (error) {
      showAlert('Error', error.message);
      return;
    }
    setHolidayDate('');
    setHolidayName('');
    showAlert('Holiday Added', 'Compliance calendar updated.');
  };

  const handleSaveAdminProfile = async () => {
    if (!profile) return;
    const cleaned = adminEmployeeId.trim().toUpperCase();
    if (!cleaned) {
      showAlert('Invalid ID', 'Employee ID cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: {
          action: 'update_member_profile',
          profileId: profile.id,
          employeeId: cleaned,
          designation: adminDesignation.trim(),
          departmentId: profile.department_id,
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Update failed.');
        showAlert('Error', msg);
        return;
      }
      await refreshProfile();
      showAlert('Saved', `Your Employee ID (${cleaned}) has been updated.`);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      showAlert('Invalid Password', 'Minimum 8 characters required.');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      showAlert('Error', error.message);
      return;
    }
    setNewPassword('');
    showAlert('Password Changed', 'Your Company Admin password has been updated.');
  };

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Card style={styles.section}>
        <Text style={styles.heading}>Subscription & Razorpay Billing</Text>
        <Text style={styles.label}>
          View active plan, employee & storage quotas, upgrade via Razorpay, and check receipts.
        </Text>
        <PrimaryButton
          title="Manage Subscription & Billing"
          icon={<CreditCard size={16} color="#FFFFFF" />}
          onPress={() => router.push('/(company-admin)/subscription')}
        />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>My Admin Profile</Text>
        <FieldInput
          label="My Employee ID *"
          value={adminEmployeeId}
          onChangeText={(t) => setAdminEmployeeId(t.toUpperCase())}
          autoCapitalize="characters"
          placeholder="e.g. SMC-ADMIN-01"
        />
        <FieldInput
          label="Designation"
          value={adminDesignation}
          onChangeText={setAdminDesignation}
        />
        <PrimaryButton
          title="Save My Employee ID"
          variant="navy"
          loading={busy}
          onPress={handleSaveAdminProfile}
        />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Company Profile</Text>
        <Text style={styles.codeBadge}>Company Code: {company?.company_code ?? '—'}</Text>
        <FieldInput label="Company Name" value={companyName} onChangeText={setCompanyName} />
        <FieldInput label="Phone" value={companyPhone} onChangeText={setCompanyPhone} />
        <FieldInput label="Address" value={address} onChangeText={setAddress} />
        <FieldInput
          label="Website"
          value={website}
          onChangeText={setWebsite}
          autoCapitalize="none"
          placeholder="https://strongmatechemicals.com/"
        />
        <FieldInput
          label="Instagram Link"
          value={instagramUrl}
          onChangeText={setInstagramUrl}
          autoCapitalize="none"
          placeholder="https://instagram.com/yourcompany"
        />
        <FieldInput
          label="Facebook Link"
          value={facebookUrl}
          onChangeText={setFacebookUrl}
          autoCapitalize="none"
          placeholder="https://facebook.com/yourcompany"
        />
        <FieldInput
          label="LinkedIn Link"
          value={linkedinUrl}
          onChangeText={setLinkedinUrl}
          autoCapitalize="none"
          placeholder="https://linkedin.com/company/yourcompany"
        />
        <FieldInput
          label="YouTube Link"
          value={youtubeUrl}
          onChangeText={setYoutubeUrl}
          autoCapitalize="none"
          placeholder="https://youtube.com/@yourcompany"
        />
        <Text style={[styles.label, { marginTop: 8 }]}>Other Custom Links ({otherLinks.length})</Text>
        {otherLinks.map((item, idx) => (
          <View
            key={`${item.label}_${idx}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#F8FAFC',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 8,
              marginBottom: 8,
              borderWidth: 1,
              borderColor: '#E2E8F0',
            }}
          >
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={{ fontWeight: '700', color: BRAND.colors.navy, fontSize: 13 }}>
                {item.label}
              </Text>
              <Text style={{ color: BRAND.colors.textMuted, fontSize: 12 }} numberOfLines={1}>
                {item.url}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                setOtherLinks((prev) => prev.filter((_, i) => i !== idx))
              }
              style={{
                backgroundColor: '#FEE2E2',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
              }}
            >
              <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 12 }}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <FieldInput
          label="Other Link Title (e.g. WhatsApp Channel, Catalog)"
          value={newOtherLabel}
          onChangeText={setNewOtherLabel}
          placeholder="e.g. WhatsApp Channel"
        />
        <FieldInput
          label="Other Link URL"
          value={newOtherUrl}
          onChangeText={setNewOtherUrl}
          autoCapitalize="none"
          placeholder="https://..."
        />
        <PrimaryButton
          title="+ Add Other Link"
          variant="outline"
          onPress={() => {
            const lbl = newOtherLabel.trim();
            const url = normalizeExternalUrl(newOtherUrl);
            if (!lbl || !url) {
              showAlert('Missing Details', 'Enter both link title and URL.');
              return;
            }
            setOtherLinks((prev) => [...prev, { label: lbl, url }]);
            setNewOtherLabel('');
            setNewOtherUrl('');
          }}
          style={{ marginBottom: 12 }}
        />
        <PrimaryButton
          title="Save Company Profile & Links"
          loading={busy}
          onPress={handleSaveCompany}
          style={{ marginBottom: 10 }}
        />
        {companyLogoUrl ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <Image
              source={{ uri: companyLogoUrl }}
              style={{ width: 52, height: 52, borderRadius: 12, backgroundColor: '#F1F5F9' }}
              resizeMode="cover"
            />
            <Text style={{ fontSize: 12, color: BRAND.colors.textMuted, flex: 1 }}>
              Current Company Logo (visible only to your company&apos;s admin & employees)
            </Text>
          </View>
        ) : null}
        <PrimaryButton
          title="Upload / Change Company Logo"
          variant="outline"
          onPress={handleUploadLogo}
          style={{ marginBottom: 12 }}
        />
        <CompanySocialLinksCard
          company={{
            company_name: companyName || company?.company_name || 'Your Company',
            website,
            instagram_url: instagramUrl,
            facebook_url: facebookUrl,
            linkedin_url: linkedinUrl,
            youtube_url: youtubeUrl,
            other_links: otherLinks,
          }}
          title="Employee View Preview (Clickable Links)"
        />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Notice Board &amp; Advertisement Banner</Text>
        <Text style={styles.label}>
          Recommended Banner Size: 16:9 Landscape (1280 × 720 px or 1920 × 1080 px).{'\n'}
          • Image: Max 5 MB (JPG, PNG, WEBP){'\n'}
          • Video: Max 20 MB (MP4, MOV, WEBM){'\n'}
          Visible only to your company&apos;s employees.
        </Text>
        <FieldInput
          label="Notice Board Title"
          value={noticeTitle}
          onChangeText={setNoticeTitle}
          placeholder="e.g. Monthly Target & Meeting Notice"
        />
        <FieldInput
          label="Notice Message"
          value={noticeMessage}
          onChangeText={setNoticeMessage}
          multiline
          placeholder="Write announcement or notice for your employees..."
        />
        <PrimaryButton
          title="Save Notice Board"
          loading={busy}
          onPress={handleSaveNotice}
          style={{ marginBottom: 12 }}
        />
        <PrimaryButton
          title="Upload Banner Image / Video (16:9 Landscape)"
          variant="outline"
          loading={busy}
          onPress={handleUploadBanner}
          style={{ marginBottom: 8 }}
        />
        {company?.banner_media_path ? (
          <PrimaryButton
            title="Remove Banner"
            variant="danger"
            loading={busy}
            onPress={handleRemoveBanner}
            style={{ marginBottom: 10 }}
          />
        ) : null}
        <CompanyNoticeAndBanner
          noticeTitle={noticeTitle}
          noticeMessage={noticeMessage}
          noticeUpdatedAt={company?.notice_updated_at}
          bannerUrl={bannerUrl}
          bannerType={company?.banner_media_type}
        />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Reporting Rules & Schedule</Text>
        <Text style={styles.label}>Working Days (unchecked days are Weekly Holidays)</Text>
        <View style={styles.daysRow}>
          {WEEKDAYS.map((d) => {
            const active = workingDays.includes(d.id);
            return (
              <Pressable
                key={d.id}
                onPress={() => toggleDay(d.id)}
                style={[styles.dayChip, active && styles.dayChipActive]}
              >
                <Text style={[styles.dayText, active && { color: '#FFF' }]}>{d.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <FieldInput
          label="Daily Submission Deadline (HH:MM:SS)"
          value={deadline}
          onChangeText={setDeadline}
        />

        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Auto-approve New Employees</Text>
          <Switch value={autoApprove} onValueChange={setAutoApprove} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Require GPS Location on Reports</Text>
          <Switch value={requireGps} onValueChange={setRequireGps} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Require Photo Attachment</Text>
          <Switch value={requirePhoto} onValueChange={setRequirePhoto} />
        </View>
        <View style={styles.switchRow}>
          <Text style={styles.switchLbl}>Allow Editing After Submit</Text>
          <Switch value={allowEditAfterSubmit} onValueChange={setAllowEditAfterSubmit} />
        </View>

        <PrimaryButton title="Save Company Settings" loading={busy} onPress={handleSaveCompany} />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Departments ({departments.length})</Text>
        <View style={styles.deptList}>
          {departments.map((d) => (
            <View key={d.id} style={styles.deptPill}>
              <Text style={styles.deptPillText}>{d.department_name}</Text>
            </View>
          ))}
        </View>
        <FieldInput
          label="New Department Name"
          value={newDeptName}
          onChangeText={setNewDeptName}
          placeholder="e.g. Export Sales"
        />
        <PrimaryButton title="Add Department" variant="outline" onPress={handleAddDepartment} />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Add Company Holiday</Text>
        <FieldInput
          label="Holiday Date (YYYY-MM-DD)"
          value={holidayDate}
          onChangeText={setHolidayDate}
          placeholder="2026-12-25"
        />
        <FieldInput
          label="Holiday Name"
          value={holidayName}
          onChangeText={setHolidayName}
          placeholder="Christmas Day"
        />
        <PrimaryButton title="Add Holiday" variant="outline" onPress={handleAddHoliday} />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Change Admin Password</Text>
        <FieldInput
          label="New Password (Min 8 chars)"
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
        />
        <PrimaryButton title="Update Password" variant="navy" onPress={handleChangePassword} />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>User Support (WhatsApp)</Text>
        <Text style={styles.label}>
          Need assistance with setup, reports, or billing? Tap to chat on WhatsApp ({supportWhatsapp}).
        </Text>
        <PrimaryButton
          title={`WhatsApp Support (${supportWhatsapp})`}
          variant="success"
          icon={<MessageCircle size={16} color="#FFFFFF" />}
          onPress={() =>
            openWhatsAppSupport({
              phone: supportWhatsapp,
              name: profile?.full_name,
              email: profile?.email,
              role: 'Company Admin',
              companyName: company?.company_name,
              companyCode: company?.company_code,
            })
          }
        />
      </Card>

      <Card style={styles.section}>
        <Text style={styles.heading}>Legal &amp; Account Deletion</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
          <PrimaryButton
            title="Privacy Policy"
            variant="outline"
            onPress={() => router.push('/privacy' as Href)}
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title="Terms & Conditions"
            variant="outline"
            onPress={() => router.push('/terms' as Href)}
            style={{ flex: 1 }}
          />
        </View>
        <PrimaryButton
          title="Request Account Deletion"
          variant="outline"
          loading={busy}
          onPress={async () => {
            if (!profile) return;
            setBusy(true);
            try {
              const { error } = await supabase.from('support_requests').insert({
                company_id: profile.company_id,
                user_id: profile.id,
                subject: 'Account Deletion Request',
                message: `Company Admin ${profile.full_name} (${profile.email}) requested account/workspace deletion from the mobile app.`,
              });
              if (error) throw error;
              showAlert(
                'Request Submitted',
                'Your account deletion request has been logged. Platform support (niharbiswal955@gmail.com) will process it promptly.'
              );
            } catch (err) {
              showAlert('Error', err instanceof Error ? err.message : 'Unable to submit request.');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Card>

      <PrimaryButton title="Logout" variant="danger" onPress={signOut} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40 },
  section: { marginBottom: 14 },
  heading: { fontSize: 16, fontWeight: '800', color: BRAND.colors.navy, marginBottom: 10 },
  codeBadge: {
    alignSelf: 'flex-start',
    backgroundColor: BRAND.colors.blueLight,
    color: BRAND.colors.blue,
    fontWeight: '800',
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 12,
  },
  label: { fontSize: 12, fontWeight: '600', color: BRAND.colors.textMuted, marginBottom: 8 },
  daysRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  dayChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  dayChipActive: { backgroundColor: BRAND.colors.navy, borderColor: BRAND.colors.navy },
  dayText: { fontSize: 12, fontWeight: '700', color: BRAND.colors.navy },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
  },
  switchLbl: { fontSize: 13, fontWeight: '600', color: BRAND.colors.navy, flex: 1 },
  deptList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  deptPill: {
    backgroundColor: BRAND.colors.background,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deptPillText: { fontSize: 12, fontWeight: '700', color: BRAND.colors.navy },
});

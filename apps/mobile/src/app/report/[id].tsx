import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Download, Edit3, ExternalLink, FileSpreadsheet, MapPin, Printer } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Card, PrimaryButton, StatusBadge } from '@/components/UI';
import { useAuth } from '@/context/AuthContext';
import { showAlert } from '@/lib/alert';
import { extractEdgeFunctionError, supabase } from '@/lib/supabase';
import { getSignedCompanyLogoUrl, getSignedReportImageUrls } from '@/lib/storage';
import { exportReportToPdf, exportReportsToExcel } from '@/lib/exports';
import { formatDurationLabel } from '@/lib/validation';
import { Report, ReportVersion } from '@/types/database';

export default function ReportDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { profile } = useAuth();

  const [report, setReport] = useState<Report | null>(null);
  const [versions, setVersions] = useState<ReportVersion[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadReport = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [{ data: rpt }, { data: vers }] = await Promise.all([
        supabase
          .from('reports')
          .select(
            '*, profiles(full_name, employee_id, designation, department_id, departments(department_name)), report_images(*), report_reviews(*, profiles(full_name, designation))'
          )
          .eq('id', id)
          .single(),
        supabase
          .from('report_versions')
          .select('*')
          .eq('report_id', id)
          .order('version_number', { ascending: false }),
      ]);

      if (rpt) {
        const typed = rpt as Report;
        setReport(typed);
        const paths = (typed.report_images ?? []).map((img) => img.image_path);
        const [urls, signedLogo] = await Promise.all([
          getSignedReportImageUrls(paths),
          getSignedCompanyLogoUrl(profile?.companies?.logo_url),
        ]);
        setSignedUrls(urls);
        setLogoUrl(signedLogo);
      }
      setVersions((vers ?? []) as ReportVersion[]);
    } finally {
      setLoading(false);
    }
  }, [id, profile?.companies?.logo_url]);

  useFocusEffect(
    useCallback(() => {
      loadReport();
    }, [loadReport])
  );

  const submitReview = async (reviewStatus: 'under_review' | 'reviewed' | 'correction_requested') => {
    if (!report) return;
    if (!reviewComment.trim()) {
      showAlert('Comment Required', 'Please enter review comments or feedback.');
      return;
    }
    setSubmittingReview(true);
    try {
      const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: {
          action: 'review_report',
          reportId: report.id,
          reviewStatus,
          comments: reviewComment.trim(),
        },
      });
      if (error || data?.error) {
        const msg = await extractEdgeFunctionError(error, data, 'Review action failed.');
        showAlert('Error', msg);
        return;
      }
      setReviewComment('');
      await loadReport();
      showAlert('Success', `Report marked as ${reviewStatus.replace('_', ' ')}.`);
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (profile?.role === 'super_admin') {
      router.replace('/(super-admin)');
    } else if (profile?.role === 'company_admin') {
      router.replace('/(company-admin)/reports');
    } else {
      router.replace('/(employee)/reports');
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={BRAND.colors.blue} />
      </View>
    );
  }

  if (!report) {
    return (
      <View style={styles.center}>
        <Text style={styles.errText}>Report not found or access denied.</Text>
      </View>
    );
  }

  const isCompanyAdmin = profile?.role === 'company_admin' || profile?.role === 'super_admin';
  const canEmployeeEdit =
    profile?.role === 'employee' &&
    report.employee_id === profile.id &&
    (report.status === 'draft' ||
      report.status === 'correction_requested' ||
      Boolean(profile.companies?.allow_report_edit_after_submit));

  const photoSignedList = (report.report_images ?? [])
    .filter((img) => signedUrls[img.image_path])
    .map((img) => ({ url: signedUrls[img.image_path], description: img.description }));

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <Stack.Screen
        options={{
          headerLeft: () => (
            <Pressable onPress={handleGoBack} style={{ marginLeft: 12, padding: 4 }}>
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
          ),
        }}
      />
      {/* Header Summary */}
      <Card style={styles.section}>
        <View style={styles.rowBetween}>
          <Text style={styles.code}>{report.report_code ?? report.id.slice(0, 8)}</Text>
          <StatusBadge status={report.status} />
        </View>
        <Text style={styles.title}>{report.report_title}</Text>
        <Text style={styles.meta}>
          {report.profiles?.full_name} ({report.profiles?.employee_id ?? '—'}) •{' '}
          {report.profiles?.departments?.department_name ?? 'General'}
        </Text>
        <Text style={styles.meta}>
          Date: {report.report_date} • Submitted:{' '}
          {report.submitted_at ? new Date(report.submitted_at).toLocaleString() : 'Draft'}
        </Text>

        <View style={[styles.row2, { marginTop: 14 }]}>
          <PrimaryButton
            title="PDF / Print"
            variant="navy"
            icon={<Printer size={16} color="#FFF" />}
            onPress={() =>
              exportReportToPdf({
                report,
                company: profile?.companies,
                logoSignedUrl: logoUrl,
                photoSignedUrls: photoSignedList,
              })
            }
            style={{ flex: 1 }}
          />
          <PrimaryButton
            title="Excel"
            variant="outline"
            icon={<FileSpreadsheet size={16} color={BRAND.colors.navy} />}
            onPress={() => exportReportsToExcel([report], report.report_code ?? 'report')}
            style={{ flex: 1 }}
          />
        </View>

        {canEmployeeEdit ? (
          <PrimaryButton
            title={
              report.status === 'correction_requested'
                ? 'Correct & Resubmit Report'
                : 'Edit Draft Report'
            }
            variant="blue"
            icon={<Edit3 size={16} color="#FFF" />}
            onPress={() =>
              router.push({ pathname: '/(employee)/new-report', params: { reportId: report.id } })
            }
            style={{ marginTop: 10 }}
          />
        ) : null}
      </Card>

      {/* Work Details */}
      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>Work Details</Text>
        <DetailRow label="Category" value={report.work_category} />
        <DetailRow
          label="Work Hours"
          value={`${report.start_time ?? '—'} - ${report.end_time ?? '—'} (${formatDurationLabel(
            report.total_duration_minutes
          )})`}
        />
        <DetailRow label="Today's Summary" value={report.work_summary} />
        <DetailRow label="Detailed Description" value={report.work_description} />
      </Card>

      {/* Customer Visit Details */}
      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>Customer / Dealer Visit</Text>
        <DetailRow label="Customer / Dealer" value={report.customer_name} />
        <DetailRow label="Contact Person" value={report.contact_person} />
        <DetailRow label="Customer Phone" value={report.customer_phone} />
        <DetailRow label="Visit Address" value={report.visit_address} />
        <DetailRow label="Purpose of Visit" value={report.visit_purpose} />
        <DetailRow label="Products Discussed" value={report.products_discussed} />
        <DetailRow label="Meeting Summary" value={report.meeting_summary} />
        <DetailRow label="Business Opportunity" value={report.business_opportunity} />
        <DetailRow
          label="Order Received"
          value={report.order_received ? `Yes (${report.order_value ?? 'N/A'})` : 'No'}
        />
        <DetailRow
          label="Follow-up"
          value={report.followup_required ? `Yes (${report.followup_date ?? 'TBD'})` : 'No'}
        />
      </Card>

      {/* Achievements */}
      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>Daily Achievement & Plan</Text>
        <DetailRow label="Today's Target" value={report.daily_target} />
        <DetailRow label="Today's Achievement" value={report.achievement} />
        <DetailRow label="Pending Work" value={report.pending_work} />
        <DetailRow label="Challenges Faced" value={report.challenges} />
        <DetailRow label="Tomorrow's Plan" value={report.tomorrow_plan} />
        <DetailRow label="Additional Notes" value={report.additional_notes} />
      </Card>

      {/* GPS Location */}
      {report.latitude != null && report.longitude != null ? (
        <Card style={styles.section}>
          <View style={styles.gpsHeaderRow}>
            <View style={styles.gpsHeader}>
              <MapPin size={16} color={BRAND.colors.blue} />
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Visit GPS Location</Text>
            </View>
            <Pressable
              onPress={() => {
                const mapUrl = `https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`;
                Linking.openURL(mapUrl).catch(() =>
                  showAlert('Unable to Open Map', 'Could not open map for this location.')
                );
              }}
              style={({ pressed }) => [styles.viewMapBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.viewMapText}>View</Text>
              <ExternalLink size={13} color="#FFFFFF" />
            </Pressable>
          </View>
          <Text style={styles.meta}>
            Coordinates: {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
          </Text>
          {report.location_address &&
          report.location_address.trim() !==
            `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}` ? (
            <Text style={styles.meta}>{report.location_address}</Text>
          ) : null}
        </Card>
      ) : null}

      {/* Photo Gallery */}
      {(report.report_images?.length ?? 0) > 0 && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>
            Uploaded Photos ({report.report_images?.length ?? 0})
          </Text>
          {report.report_images?.map((img) => {
            const url = signedUrls[img.image_path];
            return (
              <View key={img.id} style={styles.galleryItem}>
                {url ? (
                  <Image source={{ uri: url }} style={styles.galleryImg} resizeMode="cover" />
                ) : (
                  <View style={[styles.galleryImg, styles.center]}>
                    <Download size={20} color={BRAND.colors.textMuted} />
                  </View>
                )}
                <Text style={styles.galleryDesc}>
                  {img.description || 'Report attachment'} •{' '}
                  {new Date(img.uploaded_at).toLocaleString()}
                </Text>
              </View>
            );
          })}
        </Card>
      )}

      {/* Manager / Company Admin Feedback History */}
      <Card style={styles.section}>
        <Text style={styles.sectionTitle}>Review & Feedback History</Text>
        {(report.report_reviews?.length ?? 0) === 0 ? (
          <Text style={styles.meta}>No reviews recorded yet.</Text>
        ) : (
          report.report_reviews?.map((rev) => (
            <View key={rev.id} style={styles.reviewBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.reviewAuthor}>{rev.profiles?.full_name ?? 'Company Admin'}</Text>
                <StatusBadge status={rev.review_status} />
              </View>
              <Text style={styles.reviewComment}>{rev.comments}</Text>
              <Text style={styles.reviewTime}>{new Date(rev.created_at).toLocaleString()}</Text>
            </View>
          ))
        )}
      </Card>

      {/* Company Admin Review Controls */}
      {isCompanyAdmin && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Company Admin Review Action</Text>
          <TextInput
            value={reviewComment}
            onChangeText={setReviewComment}
            multiline
            numberOfLines={3}
            placeholder="Write feedback, approval note, or correction instructions..."
            style={styles.reviewInput}
          />
          <View style={[styles.row2, { marginTop: 10 }]}>
            <PrimaryButton
              title="Mark Reviewed"
              variant="success"
              loading={submittingReview}
              onPress={() => submitReview('reviewed')}
              style={{ flex: 1 }}
            />
            <PrimaryButton
              title="Request Correction"
              variant="danger"
              loading={submittingReview}
              onPress={() => submitReview('correction_requested')}
              style={{ flex: 1 }}
            />
          </View>
          <PrimaryButton
            title="Mark Under Review"
            variant="outline"
            loading={submittingReview}
            onPress={() => submitReview('under_review')}
            style={{ marginTop: 8 }}
          />
        </Card>
      )}

      {/* Edit Version History */}
      {versions.length > 0 && (
        <Card style={styles.section}>
          <Text style={styles.sectionTitle}>Edit Version History ({versions.length})</Text>
          {versions.map((v) => (
            <View key={v.id} style={styles.versionRow}>
              <Text style={styles.versionTitle}>Version {v.version_number}</Text>
              <Text style={styles.meta}>Archived {new Date(v.changed_at).toLocaleString()}</Text>
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const DetailRow: React.FC<{ label: string; value?: string | null }> = ({ label, value }) => {
  if (!value) return null;
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailVal}>{value}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  scroll: { padding: 16, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errText: { color: BRAND.colors.danger, fontSize: 15, fontWeight: '700' },
  section: { marginBottom: 14 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row2: { flexDirection: 'row', gap: 10 },
  code: { fontSize: 13, fontWeight: '800', color: BRAND.colors.blue },
  title: { fontSize: 19, fontWeight: '800', color: BRAND.colors.navy, marginTop: 6 },
  meta: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: BRAND.colors.navy, marginBottom: 10 },
  detailRow: { marginBottom: 10 },
  detailLabel: { fontSize: 11, fontWeight: '700', color: BRAND.colors.textMuted, textTransform: 'uppercase' },
  detailVal: { fontSize: 14, color: BRAND.colors.text, marginTop: 2, lineHeight: 20 },
  gpsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  gpsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  viewMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND.colors.blue,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  viewMapText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  galleryItem: { marginBottom: 12 },
  galleryImg: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#F1F5F9' },
  galleryDesc: { fontSize: 12, color: BRAND.colors.textMuted, marginTop: 4 },
  reviewBox: {
    backgroundColor: BRAND.colors.background,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  reviewAuthor: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
  reviewComment: { fontSize: 13, color: BRAND.colors.text, marginTop: 6 },
  reviewTime: { fontSize: 11, color: BRAND.colors.textMuted, marginTop: 4 },
  reviewInput: {
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    minHeight: 84,
    textAlignVertical: 'top',
  },
  versionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: BRAND.colors.border,
  },
  versionTitle: { fontSize: 13, fontWeight: '700', color: BRAND.colors.navy },
});

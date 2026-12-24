import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { showAlert } from '@/lib/alert';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  MapPin,
  Plus,
  Send,
  X,
} from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { FieldInput, PrimaryButton } from '@/components/UI';
import { DatePickerModal } from '@/components/DatePickerModal';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import {
  calculateDurationMinutes,
  dailyReportSchema,
  formatDurationLabel,
  generateIdempotencyToken,
  getLocalDateStr,
  validateImageAttachment,
} from '@/lib/validation';
import { LocalPhotoDraft, uploadReportPhotoWithRetry } from '@/lib/storage';
import { clearLocalDraft, loadLocalDraft, saveLocalDraft } from '@/lib/draftStorage';
import { Report, ReportTemplate } from '@/types/database';

type ReportFormValues = {
  report_date: string;
  report_title?: string;
  work_category?: string;
  work_summary: string;
  work_description?: string;
  start_time?: string;
  end_time?: string;
  customer_name?: string;
  contact_person?: string;
  customer_phone?: string;
  visit_address?: string;
  visit_purpose?: string;
  products_discussed?: string;
  meeting_summary?: string;
  business_opportunity?: string;
  order_received: boolean;
  order_value?: string;
  followup_required: boolean;
  followup_date?: string;
  daily_target?: string;
  achievement?: string;
  pending_work?: string;
  challenges?: string;
  tomorrow_plan?: string;
  additional_notes?: string;
};

export default function NewReportScreen() {
  const router = useRouter();
  const { reportId } = useLocalSearchParams<{ reportId?: string }>();
  const { profile } = useAuth();
  const company = profile?.companies;

  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<ReportTemplate | null>(null);
  const [editingReport, setEditingReport] = useState<Report | null>(null);
  const [photos, setPhotos] = useState<LocalPhotoDraft[]>([]);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [showExtended, setShowExtended] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [gps, setGps] = useState<{
    latitude: number;
    longitude: number;
    location_address: string;
    location_captured_at: string;
  } | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const submissionInFlightRef = useRef(false);
  const idempotencyTokenRef = useRef<string>(generateIdempotencyToken());
  const todayStr = getLocalDateStr();

  const {
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<ReportFormValues>({
    resolver: zodResolver(dailyReportSchema),
    defaultValues: {
      report_date: todayStr,
      report_title: 'Daily Customer Visit Report',
      work_category: 'Field Visit',
      work_summary: '',
      work_description: '',
      start_time: '09:30',
      end_time: '18:00',
      customer_name: '',
      contact_person: '',
      customer_phone: '',
      visit_address: '',
      visit_purpose: '',
      products_discussed: '',
      meeting_summary: '',
      business_opportunity: '',
      order_received: false,
      order_value: '',
      followup_required: false,
      followup_date: '',
      daily_target: '',
      achievement: '',
      pending_work: '',
      challenges: '',
      tomorrow_plan: '',
      additional_notes: '',
    },
  });

  const summaryVal = watch('work_summary') ?? '';
  const startVal = watch('start_time');
  const endVal = watch('end_time');
  const orderReceived = watch('order_received');
  const followupRequired = watch('followup_required');
  const durationMinutes = useMemo(
    () => calculateDurationMinutes(startVal, endVal),
    [startVal, endVal]
  );

  useEffect(() => {
    if (!profile) return;
    (async () => {
      const { data: tplData } = await supabase
        .from('report_templates')
        .select('*')
        .eq('is_active', true)
        .or(`company_id.is.null,company_id.eq.${profile.company_id}`);

      const tplList = (tplData ?? []) as ReportTemplate[];
      setTemplates(tplList);
      if (tplList.length > 0) setSelectedTemplate(tplList[0]);

      if (reportId) {
        const { data: existing } = await supabase
          .from('reports')
          .select('*')
          .eq('id', reportId)
          .eq('employee_id', profile.id)
          .single();

        if (existing) {
          const r = existing as Report;
          setEditingReport(r);
          reset({
            report_date: r.report_date,
            report_title: r.report_title,
            work_category: r.work_category,
            work_summary: r.work_summary,
            work_description: r.work_description ?? '',
            start_time: r.start_time ?? '09:30',
            end_time: r.end_time ?? '18:00',
            customer_name: r.customer_name ?? '',
            contact_person: r.contact_person ?? '',
            customer_phone: r.customer_phone ?? '',
            visit_address: r.visit_address ?? '',
            visit_purpose: r.visit_purpose ?? '',
            products_discussed: r.products_discussed ?? '',
            meeting_summary: r.meeting_summary ?? '',
            business_opportunity: r.business_opportunity ?? '',
            order_received: r.order_received,
            order_value: r.order_value !== null ? String(r.order_value) : '',
            followup_required: r.followup_required,
            followup_date: r.followup_date ?? '',
            daily_target: r.daily_target ?? '',
            achievement: r.achievement ?? '',
            pending_work: r.pending_work ?? '',
            challenges: r.challenges ?? '',
            tomorrow_plan: r.tomorrow_plan ?? '',
            additional_notes: r.additional_notes ?? '',
          });
          if (r.latitude && r.longitude) {
            setGps({
              latitude: r.latitude,
              longitude: r.longitude,
              location_address: r.location_address ?? '',
              location_captured_at: r.location_captured_at ?? new Date().toISOString(),
            });
          }
          return;
        }
      }

      const localDraft = await loadLocalDraft(profile.id);
      if (localDraft && localDraft.work_summary) {
        reset({ ...getValues(), ...(localDraft as Partial<ReportFormValues>) });
      }
    })();
  }, [profile, reportId, reset, getValues]);

  useEffect(() => {
    if (!profile || editingReport) return;
    const sub = watch((val) => {
      saveLocalDraft(profile.id, val as Record<string, unknown>).catch(() => {});
    });
    return () => sub.unsubscribe();
  }, [profile, editingReport, watch]);

  const maxImages = company?.max_images_per_report ?? 5;
  const maxImageMb = company?.max_image_size_mb ?? 5;

  const handlePickFromGallery = async () => {
    if (photos.length >= maxImages) {
      showAlert('Limit Reached', `Maximum ${maxImages} photos allowed per report.`);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      showAlert('Permission Needed', 'Allow photo library access to attach report photos.');
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: maxImages - photos.length,
      quality: 0.85,
    });

    if (res.canceled) return;
    const accepted: LocalPhotoDraft[] = [];
    for (const asset of res.assets) {
      const check = validateImageAttachment({
        mimeType: asset.mimeType,
        fileSizeBytes: asset.fileSize,
        maxSizeMb: maxImageMb,
      });
      if (!check.valid) {
        showAlert('Invalid Image', check.reason ?? 'File rejected');
        continue;
      }
      accepted.push({
        localUri: asset.uri,
        description: '',
        mimeType: asset.mimeType ?? 'image/jpeg',
        fileSizeBytes: asset.fileSize,
      });
    }
    setPhotos((prev) => [...prev, ...accepted].slice(0, maxImages));
  };

  const handleCaptureCamera = async () => {
    if (photos.length >= maxImages) {
      showAlert('Limit Reached', `Maximum ${maxImages} photos allowed per report.`);
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      showAlert('Camera Permission', 'Allow camera access to capture work photos.');
      return;
    }

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });

    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      setPhotos((prev) => [
        ...prev,
        {
          localUri: asset.uri,
          description: '',
          mimeType: asset.mimeType ?? 'image/jpeg',
          fileSizeBytes: asset.fileSize,
        },
      ]);
    }
  };

  const handleCaptureGps = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        showAlert(
          'Location Unavailable',
          company?.require_gps
            ? 'Your company requires GPS location for report submission.'
            : 'Location permission denied. You can still submit your report without GPS.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      let resolvedAddress = `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`;
      try {
        const rev = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        if (rev[0]) {
          resolvedAddress = [rev[0].name, rev[0].street, rev[0].city, rev[0].region]
            .filter(Boolean)
            .join(', ');
        }
      } catch {
        // fallback to coordinates
      }

      setGps({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        location_address: resolvedAddress,
        location_captured_at: new Date().toISOString(),
      });
    } finally {
      setLocLoading(false);
    }
  };

  const persistReport = async (values: ReportFormValues, mode: 'draft' | 'submit') => {
    if (!profile || !profile.company_id) return;
    if (submissionInFlightRef.current) return;

    setFormError(null);
    const reportDateClean = (values.report_date?.trim() || todayStr);
    if (reportDateClean > todayStr) {
      setFormError('Future dates are not allowed. Select today or a past date.');
      return;
    }
    if (mode === 'submit') {
      if (company?.require_gps && !gps) {
        setFormError('Your company requires GPS visit location before submitting.');
        return;
      }
      if (company?.require_photo && photos.length === 0 && !editingReport) {
        setFormError('Your company requires at least one attached photo before submitting.');
        return;
      }
    }

    submissionInFlightRef.current = true;
    setSubmitting(true);
    try {
      const targetStatus =
        mode === 'draft'
          ? 'draft'
          : editingReport?.status === 'correction_requested'
          ? 'resubmitted'
          : 'submitted';

      const payload = {
        company_id: profile.company_id,
        employee_id: profile.id,
        template_id: selectedTemplate?.id ?? null,
        client_submission_token: editingReport ? undefined : idempotencyTokenRef.current,
        report_date: values.report_date?.trim() || todayStr,
        report_title:
          values.report_title?.trim() ||
          (values.customer_name?.trim()
            ? `Visit: ${values.customer_name.trim()}`
            : 'Daily Work Report'),
        work_category: values.work_category?.trim() || 'Daily Work',
        work_summary: values.work_summary.trim(),
        work_description: values.work_description?.trim() || null,
        start_time: values.start_time?.trim() || null,
        end_time: values.end_time?.trim() || null,
        total_duration_minutes: durationMinutes,
        customer_name: values.customer_name?.trim() || null,
        contact_person: values.contact_person?.trim() || null,
        customer_phone: values.customer_phone?.trim() || null,
        visit_address: values.visit_address?.trim() || null,
        visit_purpose: values.visit_purpose?.trim() || null,
        products_discussed: values.products_discussed?.trim() || null,
        meeting_summary: values.meeting_summary?.trim() || null,
        business_opportunity: values.business_opportunity?.trim() || null,
        order_received: Boolean(values.order_received),
        order_value: values.order_value ? Number(values.order_value) : null,
        followup_required: Boolean(values.followup_required),
        followup_date: values.followup_date?.trim() || null,
        daily_target: values.daily_target?.trim() || null,
        achievement: values.achievement?.trim() || null,
        pending_work: values.pending_work?.trim() || null,
        challenges: values.challenges?.trim() || null,
        tomorrow_plan: values.tomorrow_plan?.trim() || null,
        additional_notes: values.additional_notes?.trim() || null,
        latitude: gps?.latitude ?? null,
        longitude: gps?.longitude ?? null,
        location_address: gps?.location_address ?? null,
        location_captured_at: gps?.location_captured_at ?? null,
        status: targetStatus,
        submitted_at: mode === 'submit' ? new Date().toISOString() : null,
      };

      let savedReport: Report;
      if (editingReport) {
        const { data, error } = await supabase
          .from('reports')
          .update(payload)
          .eq('id', editingReport.id)
          .eq('employee_id', profile.id)
          .select()
          .single();
        if (error || !data) throw new Error(error?.message ?? 'Failed to update report');
        savedReport = data as Report;
      } else {
        const { data, error } = await supabase
          .from('reports')
          .insert(payload)
          .select()
          .single();
        if (error || !data) {
          // Handle duplicate submission token idempotently if double-tapped
          if (error?.code === '23505') {
            const { data: existingDup } = await supabase
              .from('reports')
              .select('*')
              .eq('employee_id', profile.id)
              .eq('client_submission_token', idempotencyTokenRef.current)
              .single();
            if (!existingDup) throw new Error(error.message);
            savedReport = existingDup as Report;
          } else {
            throw new Error(error?.message ?? 'Failed to save report');
          }
        } else {
          savedReport = data as Report;
        }
      }

      for (let i = 0; i < photos.length; i += 1) {
        setUploadProgress(`Uploading photo ${i + 1} of ${photos.length}...`);
        const uploaded = await uploadReportPhotoWithRetry({
          companyId: profile.company_id,
          reportId: savedReport.id,
          photo: photos[i],
        });
        await supabase.from('report_images').insert({
          company_id: profile.company_id,
          report_id: savedReport.id,
          image_path: uploaded.imagePath,
          description: photos[i].description.trim() || null,
          file_size_bytes: uploaded.fileSizeBytes,
          mime_type: photos[i].mimeType,
        });
      }

      if (mode === 'submit') {
        await supabase.functions
          .invoke('send-notification', {
            body: {
              event: targetStatus === 'resubmitted' ? 'report_resubmitted' : 'report_submitted',
              reportId: savedReport.id,
            },
          })
          .catch(() => {});
        await clearLocalDraft(profile.id);
      }

      idempotencyTokenRef.current = generateIdempotencyToken();
      setPhotos([]);
      setUploadProgress(null);

      if (mode === 'submit') {
        reset({
          report_date: todayStr,
          report_title: 'Daily Customer Visit Report',
          work_category: 'Field Visit',
          work_summary: '',
          work_description: '',
          start_time: '09:30',
          end_time: '18:00',
          customer_name: '',
          contact_person: '',
          customer_phone: '',
          visit_address: '',
          visit_purpose: '',
          products_discussed: '',
          meeting_summary: '',
          business_opportunity: '',
          order_received: false,
          order_value: '',
          followup_required: false,
          followup_date: '',
          daily_target: '',
          achievement: '',
          pending_work: '',
          challenges: '',
          tomorrow_plan: '',
          additional_notes: '',
        });
      }

      if (Platform.OS === 'web') {
        router.replace(`/report/${savedReport.id}`);
      } else {
        showAlert(
          mode === 'draft' ? 'Draft Saved' : 'Report Submitted',
          mode === 'draft'
            ? 'Your draft has been saved.'
            : `Report ${savedReport.report_code ?? ''} confirmed by backend.`,
          () => router.replace(`/report/${savedReport.id}`)
        );
      }
    } catch (err) {
      setUploadProgress(null);
      setFormError(
        err instanceof Error
          ? `${err.message}. Your local draft is safely preserved.`
          : 'Failed to save report.'
      );
    } finally {
      submissionInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Report Date Box */}
        <Text style={styles.fieldLabel}>Report Date</Text>
        <View style={[styles.dateBox, errors.report_date ? { borderColor: '#DC2626' } : null]}>
          <Pressable onPress={() => setDatePickerOpen(true)} hitSlop={8}>
            <Calendar size={18} color="#2563EB" />
          </Pressable>
          <Controller
            control={control}
            name="report_date"
            render={({ field: { onChange, value } }) => (
              <TextInput
                value={value}
                onChangeText={onChange}
                style={styles.dateInput}
                placeholder="YYYY-MM-DD"
              />
            )}
          />
          <Pressable
            onPress={() => setDatePickerOpen(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Choose report date"
            style={styles.dateIconBtn}
          >
            <Calendar size={18} color="#2563EB" />
          </Pressable>
        </View>
        {errors.report_date ? (
          <Text style={{ fontSize: 12, color: '#DC2626', marginTop: -8, marginBottom: 10 }}>
            {errors.report_date.message}
          </Text>
        ) : null}

        <DatePickerModal
          visible={datePickerOpen}
          value={watch('report_date') || todayStr}
          maxDate={todayStr}
          onSelect={(iso) => {
            setValue('report_date', iso, { shouldValidate: true, shouldDirty: true });
            setFormError(null);
          }}
          onClose={() => setDatePickerOpen(false)}
        />

        {/* Customer Visit Details */}
        <Text style={styles.sectionHeading}>Customer Visit Details</Text>
        <View style={styles.groupCard}>
          <View style={styles.groupedField}>
            <Text style={styles.miniLabel}>Customer Name</Text>
            <Controller
              control={control}
              name="customer_name"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  placeholder="ABC Construction Ltd."
                  placeholderTextColor="#94A3B8"
                  style={styles.miniInput}
                />
              )}
            />
          </View>
          <View style={styles.groupedField}>
            <Text style={styles.miniLabel}>Contact Person</Text>
            <Controller
              control={control}
              name="contact_person"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  placeholder="Mr. Rajesh Kumar"
                  placeholderTextColor="#94A3B8"
                  style={styles.miniInput}
                />
              )}
            />
          </View>
          <View style={[styles.groupedField, { borderBottomWidth: 0 }]}>
            <Text style={styles.miniLabel}>Visit Address</Text>
            <Controller
              control={control}
              name="visit_address"
              render={({ field: { onChange, value } }) => (
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  placeholder="Bhubaneswar, Odisha"
                  placeholderTextColor="#94A3B8"
                  style={styles.miniInput}
                />
              )}
            />
          </View>
        </View>

        {/* Work Summary with 0/500 counter */}
        <Text style={styles.sectionHeading}>Work Summary *</Text>
        <View style={styles.summaryBox}>
          <Controller
            control={control}
            name="work_summary"
            render={({ field: { onChange, value } }) => (
              <TextInput
                value={value}
                onChangeText={(txt) => onChange(txt.slice(0, 500))}
                multiline
                numberOfLines={4}
                placeholder="Discussed sealant products for new project."
                placeholderTextColor="#94A3B8"
                style={styles.summaryInput}
              />
            )}
          />
          <Text style={styles.charCounter}>{summaryVal.length}/500</Text>
        </View>
        {errors.work_summary ? (
          <Text style={styles.errText}>{errors.work_summary.message}</Text>
        ) : null}

        {/* Photos Upload Strip */}
        <Text style={styles.sectionHeading}>Photos Upload</Text>
        <View style={styles.photoStrip}>
          {photos.slice(0, 3).map((p, idx) => (
            <Pressable
              key={`${p.localUri}-${idx}`}
              onPress={() => setPhotoModalOpen(true)}
              style={styles.stripThumbWrap}
            >
              <Image source={{ uri: p.localUri }} style={styles.stripThumb} />
            </Pressable>
          ))}
          <Pressable onPress={() => setPhotoModalOpen(true)} style={styles.addTile}>
            <Plus size={26} color="#64748B" />
          </Pressable>
        </View>

        {/* Expandable Additional Details (Templates, Product, Order, Achievement, GPS) */}
        <Pressable
          onPress={() => setShowExtended((v) => !v)}
          style={styles.expandToggle}
        >
          <Text style={styles.expandText}>
            {showExtended ? 'Hide' : 'Show'} Work Hours, Product, Achievement & GPS Details
          </Text>
          {showExtended ? (
            <ChevronUp size={18} color="#2563EB" />
          ) : (
            <ChevronDown size={18} color="#2563EB" />
          )}
        </Pressable>

        {showExtended && (
          <View style={styles.extendedCard}>
            {templates.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {templates.map((tpl) => {
                    const active = selectedTemplate?.id === tpl.id;
                    return (
                      <Pressable
                        key={tpl.id}
                        onPress={() => setSelectedTemplate(tpl)}
                        style={[styles.tplChip, active && styles.tplChipActive]}
                      >
                        <Text style={[styles.tplText, active && { color: '#FFF' }]}>
                          {tpl.target_role_type}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            )}

            <Controller
              control={control}
              name="report_title"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Report Title" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="work_category"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Work Category" value={value} onChangeText={onChange} />
              )}
            />
            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="start_time"
                  render={({ field: { onChange, value } }) => (
                    <FieldInput label="Start (HH:MM)" value={value} onChangeText={onChange} />
                  )}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Controller
                  control={control}
                  name="end_time"
                  render={({ field: { onChange, value } }) => (
                    <FieldInput label="End (HH:MM)" value={value} onChangeText={onChange} />
                  )}
                />
              </View>
            </View>
            <Text style={styles.durationText}>
              Duration: {formatDurationLabel(durationMinutes)}
            </Text>

            <Controller
              control={control}
              name="customer_phone"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Customer Phone" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="visit_purpose"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Purpose of Visit" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="products_discussed"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Products Discussed" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="business_opportunity"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Business Opportunity" value={value} onChangeText={onChange} />
              )}
            />
            <View style={styles.switchRow}>
              <Text style={styles.miniLabel}>Order Received?</Text>
              <Controller
                control={control}
                name="order_received"
                render={({ field: { onChange, value } }) => (
                  <Switch value={value} onValueChange={onChange} />
                )}
              />
            </View>
            {orderReceived && (
              <Controller
                control={control}
                name="order_value"
                render={({ field: { onChange, value } }) => (
                  <FieldInput label="Order Value" value={value} onChangeText={onChange} keyboardType="numeric" />
                )}
              />
            )}
            <View style={styles.switchRow}>
              <Text style={styles.miniLabel}>Follow-up Required?</Text>
              <Controller
                control={control}
                name="followup_required"
                render={({ field: { onChange, value } }) => (
                  <Switch value={value} onValueChange={onChange} />
                )}
              />
            </View>
            {followupRequired && (
              <Controller
                control={control}
                name="followup_date"
                render={({ field: { onChange, value } }) => (
                  <FieldInput label="Next Follow-up Date (YYYY-MM-DD)" value={value} onChangeText={onChange} />
                )}
              />
            )}
            <Controller
              control={control}
              name="daily_target"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Today's Target" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="achievement"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Today's Achievement" value={value} onChangeText={onChange} />
              )}
            />
            <Controller
              control={control}
              name="tomorrow_plan"
              render={({ field: { onChange, value } }) => (
                <FieldInput label="Tomorrow's Planned Work" value={value} onChangeText={onChange} />
              )}
            />

            <PrimaryButton
              title={locLoading ? 'Capturing GPS...' : gps ? 'GPS Captured (Tap to Refresh)' : 'Capture Visit GPS Location'}
              variant="outline"
              loading={locLoading}
              icon={<MapPin size={16} color={BRAND.colors.navy} />}
              onPress={handleCaptureGps}
            />
            {gps ? <Text style={styles.gpsLabel}>{gps.location_address}</Text> : null}
          </View>
        )}

        {formError || Object.values(errors)[0]?.message ? (
          <View style={styles.errBox}>
            <Text style={styles.errText}>
              {formError ?? String(Object.values(errors)[0]?.message ?? 'Please check required fields.')}
            </Text>
          </View>
        ) : null}

        {uploadProgress ? (
          <View style={styles.progressBox}>
            <ActivityIndicator size="small" color={BRAND.colors.blue} />
            <Text style={styles.progressText}>{uploadProgress}</Text>
          </View>
        ) : null}

        {/* Sticky-style Save Draft / Submit Report Row */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={() => handleSubmit((vals) => persistReport(vals, 'draft'))()}
            disabled={submitting}
            style={styles.draftBtn}
          >
            <Text style={styles.draftBtnText}>Save Draft</Text>
          </Pressable>
          <Pressable
            onPress={() => handleSubmit((vals) => persistReport(vals, 'submit'))()}
            disabled={submitting}
            style={styles.submitBtn}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <View style={styles.submitBtnInner}>
                <Send size={16} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>
                  {editingReport?.status === 'correction_requested' ? 'Resubmit' : 'Submit Report'}
                </Text>
              </View>
            )}
          </Pressable>
        </View>
      </ScrollView>

      {/* Screen 6: Upload Photos 2x2 Grid Modal */}
      <Modal visible={photoModalOpen} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modalPage}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setPhotoModalOpen(false)} style={{ padding: 4 }}>
              <ArrowLeft size={20} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.modalHeaderTitle}>Upload Photos</Text>
            <View style={{ width: 28 }} />
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={styles.photoGrid}>
              {photos.map((p, idx) => (
                <View key={`${p.localUri}-${idx}`} style={styles.gridPhotoCard}>
                  <Image source={{ uri: p.localUri }} style={styles.gridPhotoImg} />
                  <Pressable
                    onPress={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    style={styles.removeBadge}
                  >
                    <X size={13} color="#FFFFFF" />
                  </Pressable>
                </View>
              ))}
            </View>

            <Pressable onPress={handlePickFromGallery} style={styles.addMoreDashed}>
              <Camera size={28} color="#2563EB" />
              <Text style={styles.addMoreTitle}>Add More Photos</Text>
              <Text style={styles.addMoreSub}>Tap to select from gallery</Text>
            </Pressable>

            <PrimaryButton
              title="Take Photo with Camera"
              variant="outline"
              icon={<Camera size={16} color={BRAND.colors.navy} />}
              onPress={handleCaptureCamera}
              style={{ marginTop: 10 }}
            />

            <View style={styles.selectedRow}>
              <CheckCircle2 size={18} color="#16A34A" />
              <Text style={styles.selectedText}>
                {photos.length} Photo{photos.length === 1 ? '' : 's'} Selected (max {maxImages})
              </Text>
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <Pressable onPress={() => setPhotoModalOpen(false)} style={styles.continueBtn}>
              <Text style={styles.continueText}>Continue</Text>
              <ArrowRight size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 16, paddingBottom: 32 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginBottom: 6 },
  dateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 16,
  },
  dateInput: { flex: 1, fontSize: 14, fontWeight: '600', color: '#0F172A' },
  dateIconBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  sectionHeading: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  groupCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    marginBottom: 16,
    overflow: 'hidden',
  },
  groupedField: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  miniLabel: { fontSize: 11, fontWeight: '700', color: '#64748B', marginBottom: 3 },
  miniInput: { fontSize: 14, color: '#0F172A', fontWeight: '500', paddingVertical: 2 },
  summaryBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
  },
  summaryInput: { minHeight: 84, fontSize: 14, color: '#0F172A', textAlignVertical: 'top' },
  charCounter: { textAlign: 'right', fontSize: 11, color: '#64748B', fontWeight: '600' },
  photoStrip: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  stripThumbWrap: { width: 78, height: 64, borderRadius: 10, overflow: 'hidden' },
  stripThumb: { width: '100%', height: '100%' },
  addTile: {
    width: 78,
    height: 64,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  expandText: { fontSize: 12, fontWeight: '700', color: '#1D4ED8' },
  extendedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 14,
  },
  tplChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  tplChipActive: { backgroundColor: '#102B50', borderColor: '#102B50' },
  tplText: { fontSize: 12, fontWeight: '600', color: '#102B50' },
  row2: { flexDirection: 'row', gap: 10 },
  durationText: { fontSize: 12, fontWeight: '700', color: '#2563EB', marginBottom: 10 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    marginBottom: 6,
  },
  gpsLabel: { fontSize: 12, color: '#2563EB', fontWeight: '600', marginTop: 6 },
  errBox: { backgroundColor: '#FEE2E2', padding: 12, borderRadius: 10, marginBottom: 12 },
  errText: { color: '#DC2626', fontSize: 12, fontWeight: '600', marginBottom: 8 },
  progressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EFF6FF',
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  progressText: { fontSize: 13, fontWeight: '700', color: '#102B50' },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  draftBtn: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftBtnText: { fontSize: 15, fontWeight: '700', color: '#1D6CE0' },
  submitBtn: {
    flex: 1.3,
    backgroundColor: '#1D6CE0',
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  submitBtnText: { fontSize: 15, fontWeight: '800', color: '#FFFFFF' },
  modalPage: { flex: 1, backgroundColor: '#F5F7FB' },
  modalHeader: {
    backgroundColor: '#0E2954',
    paddingTop: 44,
    paddingBottom: 16,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalHeaderTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  modalBody: { padding: 16 },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridPhotoCard: {
    width: '48.4%',
    aspectRatio: 1.1,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  gridPhotoImg: { width: '100%', height: '100%' },
  removeBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addMoreDashed: {
    marginTop: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#94A3B8',
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    paddingVertical: 28,
    alignItems: 'center',
  },
  addMoreTitle: { marginTop: 8, fontSize: 15, fontWeight: '800', color: '#0F172A' },
  addMoreSub: { marginTop: 2, fontSize: 12, color: '#64748B' },
  selectedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  selectedText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  modalFooter: { padding: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' },
  continueBtn: {
    backgroundColor: '#1D6CE0',
    borderRadius: 12,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  continueText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});

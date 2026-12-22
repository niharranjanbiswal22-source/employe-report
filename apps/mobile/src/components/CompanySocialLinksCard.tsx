import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ExternalLink, Globe, Link2 } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { Company } from '@/types/database';
import { showAlert } from '@/lib/alert';

export function normalizeExternalUrl(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

const InstagramOfficialIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Defs>
      <LinearGradient id="igGrad" x1="0%" y1="100%" x2="100%" y2="0%">
        <Stop offset="0%" stopColor="#F58529" />
        <Stop offset="35%" stopColor="#DD2A7B" />
        <Stop offset="70%" stopColor="#8134AF" />
        <Stop offset="100%" stopColor="#515BD4" />
      </LinearGradient>
    </Defs>
    <Rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
    <Rect
      x="6.2"
      y="6.2"
      width="11.6"
      height="11.6"
      rx="3.4"
      stroke="#FFFFFF"
      strokeWidth="1.7"
      fill="none"
    />
    <Circle cx="12" cy="12" r="2.8" stroke="#FFFFFF" strokeWidth="1.7" fill="none" />
    <Circle cx="15.8" cy="8.2" r="0.95" fill="#FFFFFF" />
  </Svg>
);

const FacebookOfficialIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx="12" cy="12" r="10.5" fill="#1877F2" />
    <Path
      d="M15.4 12.6L15.9 9.7H13.1V7.8C13.1 7.0 13.5 6.2 14.8 6.2H16.1V3.7C16.1 3.7 14.9 3.5 13.8 3.5C11.4 3.5 9.9 4.9 9.9 7.5V9.7H7.3V12.6H9.9V19.6C10.5 19.7 11.1 19.8 11.7 19.8C12.2 19.8 12.7 19.7 13.1 19.6V12.6H15.4Z"
      fill="#FFFFFF"
    />
  </Svg>
);

const LinkedInOfficialIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x="2" y="2" width="20" height="20" rx="4.5" fill="#0A66C2" />
    <Circle cx="7.4" cy="7.6" r="1.45" fill="#FFFFFF" />
    <Rect x="6.15" y="10.3" width="2.5" height="7.7" rx="0.4" fill="#FFFFFF" />
    <Path
      d="M10.7 10.3H13.1V11.35C13.55 10.65 14.45 10.05 15.7 10.05C17.85 10.05 18.75 11.45 18.75 13.7V18H16.25V14.15C16.25 13.05 15.95 12.3 14.9 12.3C13.8 12.3 13.2 13.05 13.2 14.15V18H10.7V10.3Z"
      fill="#FFFFFF"
    />
  </Svg>
);

const YouTubeOfficialIcon: React.FC<{ size?: number }> = ({ size = 24 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Rect x="1.5" y="4.5" width="21" height="15" rx="4.2" fill="#FF0000" />
    <Path d="M10 8.8L16 12L10 15.2V8.8Z" fill="#FFFFFF" />
  </Svg>
);

interface Props {
  company?: Pick<
    Company,
    | 'company_name'
    | 'website'
    | 'instagram_url'
    | 'facebook_url'
    | 'linkedin_url'
    | 'youtube_url'
    | 'other_links'
  > | null;
  title?: string;
  showEmptyState?: boolean;
}

export const CompanySocialLinksCard: React.FC<Props> = ({
  company,
  title,
  showEmptyState = false,
}) => {
  if (!company) return null;

  const baseItems = [
    {
      key: 'website',
      label: 'Website',
      url: normalizeExternalUrl(company.website),
      icon: <Globe size={22} color="#2563EB" />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      key: 'instagram',
      label: 'Instagram',
      url: normalizeExternalUrl(company.instagram_url),
      icon: <InstagramOfficialIcon size={24} />,
      bg: '#FDF2F8',
      border: '#FBCFE8',
    },
    {
      key: 'facebook',
      label: 'Facebook',
      url: normalizeExternalUrl(company.facebook_url),
      icon: <FacebookOfficialIcon size={24} />,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      url: normalizeExternalUrl(company.linkedin_url),
      icon: <LinkedInOfficialIcon size={24} />,
      bg: '#EFF6FF',
      border: '#93C5FD',
    },
    {
      key: 'youtube',
      label: 'YouTube',
      url: normalizeExternalUrl(company.youtube_url),
      icon: <YouTubeOfficialIcon size={24} />,
      bg: '#FEF2F2',
      border: '#FECACA',
    },
  ].filter((item): item is typeof item & { url: string } => Boolean(item.url));

  const customItems = (Array.isArray(company.other_links) ? company.other_links : [])
    .map((entry, idx) => {
      const normalized = normalizeExternalUrl(entry?.url);
      const lbl = (entry?.label ?? '').trim();
      if (!normalized || !lbl) return null;
      return {
        key: `other_${idx}_${lbl}`,
        label: lbl,
        url: normalized,
        icon: <Link2 size={20} color="#0F172A" />,
        bg: '#F8FAFC',
        border: '#CBD5E1',
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const items = [...baseItems, ...customItems];

  if (items.length === 0) {
    if (!showEmptyState) return null;
    return (
      <View style={styles.card}>
        <Text style={styles.heading}>
          {title ?? `Connect with ${company.company_name}`}
        </Text>
        <Text style={styles.emptyText}>
          Your Company Admin has not added any social media or website links yet.
        </Text>
      </View>
    );
  }

  const openLink = async (label: string, url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      showAlert('Unable to Open Link', `Could not open ${label}: ${url}`);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>
        {title ?? `Connect with ${company.company_name}`}
      </Text>
      <Text style={styles.sub}>Tap any official link below to visit or join.</Text>
      <View style={styles.grid}>
        {items.map((item) => (
          <Pressable
            key={item.key}
            onPress={() => openLink(item.label, item.url)}
            style={({ pressed }) => [
              styles.linkBtn,
              { backgroundColor: item.bg, borderColor: item.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            {item.icon}
            <Text style={styles.linkLabel} numberOfLines={1}>
              {item.label}
            </Text>
            <ExternalLink size={13} color={BRAND.colors.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: BRAND.radii.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  heading: {
    fontSize: 15,
    fontWeight: '700',
    color: BRAND.colors.navy,
    marginBottom: 2,
  },
  sub: {
    fontSize: 12,
    color: BRAND.colors.textMuted,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 13,
    color: BRAND.colors.textMuted,
    marginTop: 6,
    lineHeight: 19,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    minWidth: '47%',
    flexGrow: 1,
  },
  linkLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: BRAND.colors.navy,
    flex: 1,
  },
});

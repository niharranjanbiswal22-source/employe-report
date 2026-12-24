import React, { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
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

function extractDomain(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.hostname || null;
  } catch {
    return null;
  }
}

function getGoogleFaviconUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

const GoogleBrandIcon: React.FC<{
  domain: string | null;
  fallback: 'globe' | 'link';
  size?: number;
}> = ({ domain, fallback, size = 24 }) => {
  const [failed, setFailed] = useState(false);

  if (!domain || failed) {
    return fallback === 'globe' ? (
      <Globe size={size - 2} color="#2563EB" />
    ) : (
      <Link2 size={size - 2} color="#0F172A" />
    );
  }

  return (
    <Image
      source={{ uri: getGoogleFaviconUrl(domain) }}
      style={{ width: size, height: size, borderRadius: 6 }}
      resizeMode="contain"
      onError={() => setFailed(true)}
    />
  );
};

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
      domain: null as string | null,
      fallback: 'globe' as const,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      key: 'instagram',
      label: 'Instagram',
      url: normalizeExternalUrl(company.instagram_url),
      domain: 'instagram.com',
      fallback: 'link' as const,
      bg: '#FDF2F8',
      border: '#FBCFE8',
    },
    {
      key: 'facebook',
      label: 'Facebook',
      url: normalizeExternalUrl(company.facebook_url),
      domain: 'facebook.com',
      fallback: 'link' as const,
      bg: '#EFF6FF',
      border: '#BFDBFE',
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      url: normalizeExternalUrl(company.linkedin_url),
      domain: 'linkedin.com',
      fallback: 'link' as const,
      bg: '#EFF6FF',
      border: '#93C5FD',
    },
    {
      key: 'youtube',
      label: 'YouTube',
      url: normalizeExternalUrl(company.youtube_url),
      domain: 'youtube.com',
      fallback: 'link' as const,
      bg: '#FEF2F2',
      border: '#FECACA',
    },
  ]
    .filter((item): item is typeof item & { url: string } => Boolean(item.url))
    .map((item) => ({
      ...item,
      domain: item.domain ?? extractDomain(item.url),
    }));

  const customItems = (Array.isArray(company.other_links) ? company.other_links : [])
    .map((entry, idx) => {
      const normalized = normalizeExternalUrl(entry?.url);
      const lbl = (entry?.label ?? '').trim();
      if (!normalized || !lbl) return null;
      return {
        key: `other_${idx}_${lbl}`,
        label: lbl,
        url: normalized,
        domain: extractDomain(normalized),
        fallback: 'link' as const,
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
            <GoogleBrandIcon domain={item.domain} fallback={item.fallback} size={24} />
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
    minWidth: '44%',
    flexGrow: 1,
  },
  linkLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: BRAND.colors.navy,
    flex: 1,
  },
});

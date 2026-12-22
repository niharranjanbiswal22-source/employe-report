import React from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Megaphone, PlayCircle } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { showAlert } from '@/lib/alert';

interface Props {
  noticeTitle?: string | null;
  noticeMessage?: string | null;
  noticeUpdatedAt?: string | null;
  bannerUrl?: string | null;
  bannerType?: 'image' | 'video' | null;
}

export const CompanyNoticeAndBanner: React.FC<Props> = ({
  noticeTitle,
  noticeMessage,
  noticeUpdatedAt,
  bannerUrl,
  bannerType,
}) => {
  const hasNotice = Boolean(noticeMessage && noticeMessage.trim());
  const hasBanner = Boolean(bannerUrl);

  if (!hasNotice && !hasBanner) return null;

  const updatedLabel = noticeUpdatedAt
    ? new Date(noticeUpdatedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <View style={styles.wrap}>
      {hasBanner && bannerUrl ? (
        <View style={styles.bannerCard}>
          {bannerType === 'video' ? (
            Platform.OS === 'web' ? (
              React.createElement('video', {
                src: bannerUrl,
                controls: true,
                playsInline: true,
                style: {
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: 14,
                  backgroundColor: '#0F172A',
                },
              })
            ) : (
              <Pressable
                onPress={() =>
                  Linking.openURL(bannerUrl).catch(() =>
                    showAlert('Unable to Play', 'Could not open company video.')
                  )
                }
                style={styles.nativeVideoBox}
              >
                <PlayCircle size={44} color="#FFFFFF" />
                <Text style={styles.nativeVideoText}>Tap to Watch Company Video</Text>
              </Pressable>
            )
          ) : (
            <Image
              source={{ uri: bannerUrl }}
              style={styles.bannerImg}
              resizeMode="cover"
            />
          )}
        </View>
      ) : null}

      {hasNotice ? (
        <View style={styles.noticeCard}>
          <View style={styles.noticeHeader}>
            <View style={styles.noticeIconWrap}>
              <Megaphone size={16} color="#B45309" />
            </View>
            <Text style={styles.noticeTitle}>
              {noticeTitle?.trim() || 'Company Notice Board'}
            </Text>
            {updatedLabel ? <Text style={styles.noticeDate}>{updatedLabel}</Text> : null}
          </View>
          <Text style={styles.noticeBody}>{noticeMessage?.trim()}</Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    marginTop: 14,
    gap: 12,
  },
  bannerCard: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: BRAND.colors.border,
  },
  bannerImg: {
    width: '100%',
    height: '100%',
  },
  nativeVideoBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0E2954',
    gap: 8,
  },
  nativeVideoText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  noticeCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  noticeIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
    color: '#78350F',
  },
  noticeDate: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
  },
  noticeBody: {
    fontSize: 13,
    color: '#451A03',
    lineHeight: 19,
  },
});

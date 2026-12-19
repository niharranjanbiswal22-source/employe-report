import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export default function IndexSplashGate() {
  return (
    <View style={styles.container}>
      {/* Background Gradient + Gold Swoosh + Corporate Skyline */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 390 844"
        preserveAspectRatio="xMidYMid slice"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id="bgGrad" x1="0" y1="0" x2="0.8" y2="1">
            <Stop offset="0%" stopColor="#091E3E" />
            <Stop offset="50%" stopColor="#0F356E" />
            <Stop offset="100%" stopColor="#0A234A" />
          </LinearGradient>
          <LinearGradient id="goldArc" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#D97706" />
            <Stop offset="50%" stopColor="#FBBF24" />
            <Stop offset="100%" stopColor="#F59E0B" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="390" height="844" fill="url(#bgGrad)" />
        {/* Light arc glow behind skyline */}
        <Path d="M0 540 Q195 455 390 525 L390 730 L0 730 Z" fill="#E2EEFF" opacity={0.95} />
        {/* Corporate Buildings Silhouette */}
        <Rect x="22" y="610" width="44" height="105" rx="3" fill="#4B83D8" opacity={0.5} />
        <Rect x="74" y="572" width="52" height="143" rx="3" fill="#2563EB" opacity={0.65} />
        <Rect x="134" y="538" width="60" height="177" rx="3" fill="#1D4ED8" opacity={0.85} />
        <Rect x="202" y="562" width="54" height="153" rx="3" fill="#1E40AF" opacity={0.8} />
        <Rect x="264" y="590" width="48" height="125" rx="3" fill="#3B82F6" opacity={0.65} />
        <Rect x="320" y="555" width="48" height="160" rx="3" fill="#1D4ED8" opacity={0.75} />
        {/* Golden Swoosh */}
        <Path d="M0 505 Q175 615 390 485 L390 510 Q175 642 0 532 Z" fill="url(#goldArc)" />
        {/* Bottom Navy Footer */}
        <Path d="M0 685 Q195 735 390 670 L390 844 L0 844 Z" fill="#0A2248" />
        <Path d="M0 678 Q195 728 390 663 L390 676 Q195 741 0 691 Z" fill="url(#goldArc)" />
      </Svg>

      <View style={styles.centerContent}>
        <View style={styles.logoFrame}>
          <Image source={require('@/assets/images/icon-emblem.png')} style={styles.logo} resizeMode="contain" />
        </View>
        <Text style={styles.titleWhite}>EMPLOYE</Text>
        <Text style={styles.titleGold}>REPORT</Text>
        <Text style={styles.tagline}>
          Every Employee.{'\n'}Every Activity. One Report.
        </Text>
      </View>

      <View style={styles.footer}>
        <ActivityIndicator size="large" color="#FBBF24" />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A2248',
    justifyContent: 'space-between',
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  centerContent: {
    alignItems: 'center',
    marginTop: 48,
  },
  logoFrame: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: '#FFFFFF',
    padding: 3,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(251, 191, 36, 0.7)',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
  },
  logo: {
    width: '100%',
    height: '100%',
    borderRadius: 54,
  },
  titleWhite: {
    marginTop: 18,
    fontSize: 34,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1.5,
  },
  titleGold: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FBBF24',
    letterSpacing: 2,
    marginTop: -4,
  },
  tagline: {
    marginTop: 10,
    fontSize: 13,
    color: '#E2E8F0',
    textAlign: 'center',
    lineHeight: 19,
    fontWeight: '500',
  },
  footer: {
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '600',
  },
});

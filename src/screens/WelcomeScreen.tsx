import { useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import type { LayoutChangeEvent, ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image, Pressable, StatusBar, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Button } from '../ui/Button';
import { colors, motion, radius, spacing, type } from '../ui/theme';
import { t } from '../lib/i18n';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Edit the text here to change what the welcome slides say (keep descriptions to 2-3 lines).
const SLIDES: { key: string; icon: IconName; tag: string; title: string; text: string }[] = [
  {
    key: 'welcome',
    icon: 'moped',
    tag: 'C-19 Motor Shop',
    title: 'Welcome to MotoCare',
    text: 'Book motorcycle repairs and follow their progress, all from your phone.',
  },
  {
    key: 'book',
    icon: 'calendar-check',
    tag: 'Easy booking',
    title: 'Book in just a few taps',
    text: 'Pick a service, a date and a time. Full slots are blocked, so there are no double bookings.',
  },
  {
    key: 'track',
    icon: 'bell-ring',
    tag: 'Live updates',
    title: 'Follow every step',
    text: 'See when work starts, if it is delayed, and when your bike is ready for pickup.',
  },
  {
    key: 'shop',
    icon: 'wrench',
    tag: 'For the shop',
    title: 'Built for the mechanics too',
    text: 'Staff and mechanics manage every job, its parts and the final price in one place.',
  },
];

const TOP_BAR = 52;
const PROGRESS = 20; // progress bar plus the space under it
const SHEET_SHARE = 0.48; // the white sheet's share of the screen height
const SHEET_MIN = 340; // enough for the text and footer on small phones

// First screen a logged-out visitor sees: a swipeable overview of the system.
// A dark hero (top ~52%) holds one emblem per slide; a fixed white sheet (bottom ~48%)
// holds the text and the footer. Only the emblem and text swipe; the sheet stays put.
type SlideData = (typeof SLIDES)[number];

// One page. As it scrolls off centre, the emblem and the text fade and drift a
// little further than the page itself, so the change reads as a soft cross-fade.
function Slide({ slide, i, scrollX, pageWidth, heroHeight, emblem }: { slide: SlideData; i: number; scrollX: SharedValue<number>; pageWidth: number; heroHeight: number; emblem: number }) {
  const emblemStyle = useAnimatedStyle(() => {
    const d = scrollX.get() / pageWidth - i; // -1 (next page) .. 0 (centred) .. 1 (previous page)
    return {
      opacity: interpolate(Math.abs(d), [0, 0.6], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: d * motion.slide * 2 }, { scale: interpolate(Math.abs(d), [0, 1], [1, 0.92], Extrapolation.CLAMP) }],
    };
  });
  const copyStyle = useAnimatedStyle(() => {
    const d = scrollX.get() / pageWidth - i;
    return {
      opacity: interpolate(Math.abs(d), [0, 0.5], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: d * motion.slide * 3 }],
    };
  });

  return (
    <View style={{ width: pageWidth }}>
      <View style={[s.hero, { height: heroHeight }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Animated.View style={[s.halo, { width: emblem + 36, height: emblem + 36 }, emblemStyle]}>
          <View style={[s.glass, { width: emblem, height: emblem }]}>
            <MaterialCommunityIcons name={slide.icon} size={Math.round(emblem * 0.42)} color={colors.glassLine} />
          </View>
        </Animated.View>
      </View>

      <Animated.View style={[s.copy, copyStyle]}>
        <Text style={s.tag}>{t(slide.tag)}</Text>
        <Text style={s.title} accessibilityRole="header">
          {t(slide.title)}
        </Text>
        <Text style={s.text}>{t(slide.text)}</Text>
      </Animated.View>
    </View>
  );
}

// One progress segment. Its fill grows with the swipe into its slide and stays
// full for every slide already seen.
function Segment({ i, scrollX, pageWidth }: { i: number; scrollX: SharedValue<number>; pageWidth: number }) {
  const fillStyle = useAnimatedStyle(() => ({
    width: `${interpolate(scrollX.get() / pageWidth, [i - 1, i], [0, 100], Extrapolation.CLAMP)}%`,
  }));
  return (
    <View style={s.segment}>
      <Animated.View style={[s.segmentFill, fillStyle]} />
    </View>
  );
}

export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [screenHeight, setScreenHeight] = useState(window.height);
  const pageWidth = Math.min(window.width, 520);

  const sheetHeight = Math.max(SHEET_MIN, Math.round(screenHeight * SHEET_SHARE));
  const headerHeight = insets.top + TOP_BAR + PROGRESS;
  const heroHeight = Math.max(120, screenHeight - sheetHeight - headerHeight);
  const emblem = Math.round(Math.max(104, Math.min(heroHeight * 0.62, 184)));

  const scrollRef = useRef<ScrollViewInstance>(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const onLayout = (e: LayoutChangeEvent) => setScreenHeight(e.nativeEvent.layout.height);

  // Horizontal scroll position, tracked on the UI thread. The progress bar,
  // the emblems and the text all follow it, so they move with the finger.
  const scrollX = useSharedValue(0);
  const shownIndex = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.set(e.contentOffset.x);
    const i = Math.round(e.contentOffset.x / pageWidth);
    if (i !== shownIndex.get() && i >= 0 && i < SLIDES.length) {
      shownIndex.set(i);
      scheduleOnRN(setIndex, i);
    }
  });

  const next = () => {
    if (last) onDone();
    else scrollRef.current?.scrollTo({ x: (index + 1) * pageWidth, animated: true });
  };

  return (
    <View style={s.root} onLayout={onLayout}>
      <StatusBar barStyle="light-content" />
      {/* the white sheet, fixed behind the swiping content */}
      <View style={[s.sheet, { height: sheetHeight }]} />

      <View style={[s.frame, { width: pageWidth, paddingTop: insets.top }]}>
        <View style={s.topBar}>
          <View style={s.brandRow}>
            <View style={s.brandTile}>
              <Image source={require('../../assets/images/logo-dark.png')} style={s.brandLogo} resizeMode="contain" />
            </View>
            <Text style={s.brand}>{t('MotoCare')}</Text>
          </View>
          {/* the slot stays when Skip is hidden, so the bar keeps its height on the last slide */}
          <View style={s.skipSlot}>
            {!last && (
              <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Skip introduction')}>
                {({ pressed }) => <Text style={[s.skip, pressed && { opacity: 0.6 }]}>{t('Skip')}</Text>}
              </Pressable>
            )}
          </View>
        </View>

        <View style={s.progress} accessible accessibilityRole="progressbar" accessibilityLabel={`Slide ${index + 1} of ${SLIDES.length}`}>
          {SLIDES.map((slide, i) => (
            <Segment key={slide.key} i={i} scrollX={scrollX} pageWidth={pageWidth} />
          ))}
        </View>

        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
        >
          {SLIDES.map((slide, i) => (
            <Slide key={slide.key} slide={slide} i={i} scrollX={scrollX} pageWidth={pageWidth} heroHeight={heroHeight} emblem={emblem} />
          ))}
        </Animated.ScrollView>

        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
          <Button title={last ? t('Get started') : t('Next')} variant="brand" icon="arrow-forward" iconRight size="lg" block onPress={next} />
          <View style={s.loginRow}>
            <Text style={s.loginText}>{t('Already have an account?')} </Text>
            <Pressable onPress={onDone} accessibilityRole="button" accessibilityLabel={t('Log in')} hitSlop={8}>
              {({ pressed }) => <Text style={[s.loginLink, pressed && { opacity: 0.6 }]}>{t('Log in')}</Text>}
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.hero },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderCurve: 'continuous',
  },
  frame: { flex: 1, alignSelf: 'center' },

  // header on the dark hero
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, height: TOP_BAR },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brandTile: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
  brandLogo: { width: 24, height: 24 },
  brand: { ...type.headline, fontWeight: '700', color: colors.onPrimary },
  skipSlot: { minWidth: 44, alignItems: 'flex-end' },
  skip: { ...type.bodyStrong, color: colors.onPrimaryMuted },
  progress: { flexDirection: 'row', gap: spacing.xs + 2, paddingHorizontal: spacing.lg, height: PROGRESS, paddingBottom: PROGRESS - 4 },
  segment: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: colors.onPrimaryLine, overflow: 'hidden' },
  segmentFill: { height: '100%', borderRadius: radius.full, backgroundColor: colors.brand },

  // emblem centred in the hero
  hero: { alignItems: 'center', justifyContent: 'center' },
  halo: { borderRadius: radius.full, borderWidth: 1, borderColor: colors.onPrimaryLine, alignItems: 'center', justifyContent: 'center' },
  glass: { borderRadius: radius.full, backgroundColor: colors.glass, borderWidth: 1.5, borderColor: colors.glassLine, alignItems: 'center', justifyContent: 'center' },

  // text on the white sheet
  copy: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl },
  tag: { ...type.overline, color: colors.accentInk, marginBottom: spacing.sm },
  title: type.hero,
  text: { ...type.body, color: colors.sub, marginTop: spacing.sm + 2, lineHeight: 23 },

  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingVertical: spacing.smd },
  loginText: type.subhead,
  loginLink: { ...type.label, fontSize: 14, color: colors.accentInk },
});

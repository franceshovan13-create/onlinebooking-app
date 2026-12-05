import { useRef, useState } from 'react';
import type { ComponentProps } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui/Button';
import { colors, radius, shadows, spacing, type } from '../ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Edit the text here to change what the welcome slides say.
const SLIDES: { key: string; icon: IconName; chips: [IconName, IconName]; tag: string; title: string; text: string }[] = [
  {
    key: 'welcome',
    icon: 'construct',
    chips: ['speedometer-outline', 'shield-checkmark-outline'],
    tag: 'C-19 Motor Shop',
    title: 'Welcome to MotoCare',
    text: 'Book your motorcycle repairs and follow their progress, all from your phone.',
  },
  {
    key: 'book',
    icon: 'calendar',
    chips: ['time-outline', 'checkmark-circle-outline'],
    tag: 'Easy booking',
    title: 'Book in just a few taps',
    text: 'Pick your motorcycle, a service, a date and a time. Taken time slots are blocked automatically, so there are no double bookings.',
  },
  {
    key: 'track',
    icon: 'notifications',
    chips: ['document-text-outline', 'speedometer-outline'],
    tag: 'Live updates',
    title: 'Follow every step',
    text: 'See when work starts, when it is delayed and why, and when your bike is ready. Your service history and service reminders are saved for you.',
  },
  {
    key: 'shop',
    icon: 'clipboard',
    chips: ['pricetag-outline', 'people-outline'],
    tag: 'For the shop',
    title: 'Built for the mechanics too',
    text: 'Staff manage every job, update progress, record the final price and odometer, and set service prices in one place.',
  },
];

// First screen a logged-out visitor sees: a swipeable overview of the system.
export function WelcomeScreen({ onDone }: { onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const pageWidth = Math.min(width, 520);
  const visual = Math.max(180, Math.min(pageWidth - 90, height * 0.34, 300));

  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    if (i !== index && i >= 0 && i < SLIDES.length) setIndex(i);
  };

  const next = () => {
    if (last) onDone();
    else scrollRef.current?.scrollTo({ x: (index + 1) * pageWidth, animated: true });
  };

  return (
    <SafeAreaView style={s.safe}>
      <StatusBar barStyle="dark-content" />
      <View style={[s.frame, { width: pageWidth }]}>
        <View style={s.topBar}>
          <View style={s.brandRow}>
            <Image source={require('../../assets/images/logo-dark.png')} style={s.brandLogo} resizeMode="contain" />
            <Text style={s.brand}>MOTOCARE</Text>
          </View>
          {!last ? (
            <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip introduction">
              <Text style={s.skip}>Skip</Text>
            </Pressable>
          ) : (
            <View />
          )}
        </View>

        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
        >
          {SLIDES.map((slide) => (
            <View key={slide.key} style={{ width: pageWidth, paddingHorizontal: spacing.lg }}>
              <View style={[s.visualArea, { height: visual + 40 }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <View style={[s.outerCircle, { width: visual, height: visual, borderRadius: visual / 2 }]}>
                  <View style={[s.innerCircle, { width: visual * 0.58, height: visual * 0.58, borderRadius: (visual * 0.58) / 2 }]}>
                    {slide.key === 'welcome' ? (
                      <Image
                        source={require('../../assets/images/logo-light.png')}
                        style={{ width: visual * 0.42, height: visual * 0.42 }}
                        resizeMode="contain"
                      />
                    ) : (
                      <Ionicons name={slide.icon} size={visual * 0.28} color={colors.onPrimary} />
                    )}
                  </View>
                </View>
                <View style={[s.chip, { top: 6, right: (pageWidth - 48 - visual) / 2 - 6 }]}>
                  <Ionicons name={slide.chips[0]} size={22} color={colors.ink} />
                </View>
                <View style={[s.chip, { bottom: 6, left: (pageWidth - 48 - visual) / 2 - 6 }]}>
                  <Ionicons name={slide.chips[1]} size={22} color={colors.ink} />
                </View>
              </View>

              <View style={s.tag}>
                <Text style={s.tagText}>{slide.tag}</Text>
              </View>
              <Text style={s.title} accessibilityRole="header">{slide.title}</Text>
              <Text style={s.text}>{slide.text}</Text>
            </View>
          ))}
        </ScrollView>

        <View style={s.bottom}>
          <View style={s.dots} accessible accessibilityLabel={`Slide ${index + 1} of ${SLIDES.length}`}>
            {SLIDES.map((slide, i) => (
              <View key={slide.key} style={[s.dot, i === index && s.dotActive]} />
            ))}
          </View>
          <Button title={last ? 'Get Started' : 'Next'} icon="arrow-forward" iconRight size="lg" onPress={next} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  frame: { flex: 1, alignSelf: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, height: 56 },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brandLogo: { width: 34, height: 34, marginRight: spacing.sm },
  brand: { ...type.bodyStrong, fontWeight: '900', letterSpacing: 3 },
  skip: { ...type.bodyStrong, color: colors.sub },
  visualArea: { alignItems: 'center', justifyContent: 'center', marginTop: spacing.smd, marginBottom: spacing.lg },
  outerCircle: { backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  innerCircle: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', boxShadow: shadows.raised },
  chip: { position: 'absolute', width: 52, height: 52, borderRadius: radius.full, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', boxShadow: shadows.raised },
  tag: { alignSelf: 'flex-start', backgroundColor: colors.card, borderRadius: radius.full, paddingHorizontal: spacing.md - 2, paddingVertical: spacing.sm, marginBottom: spacing.md - 2 },
  tagText: { ...type.caption, fontWeight: '800', color: colors.ink },
  title: type.hero,
  text: { ...type.body, fontWeight: '400', fontSize: 15, color: colors.sub, marginTop: spacing.smd, lineHeight: 22 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.smd, paddingBottom: spacing.xl - 4 },
  dots: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: radius.full, backgroundColor: colors.muted, marginRight: spacing.xs + 2 },
  dotActive: { width: 28, backgroundColor: colors.primary },
});

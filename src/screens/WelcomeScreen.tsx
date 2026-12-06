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
import { colors, radius, spacing, type } from '../ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Edit the text here to change what the welcome slides say.
const SLIDES: { key: string; icon: IconName; tag: string; title: string; text: string }[] = [
  {
    key: 'welcome',
    icon: 'construct',
    tag: 'C-19 Motor Shop',
    title: 'Welcome to MotoCare',
    text: 'Book your motorcycle repairs and follow their progress, all from your phone.',
  },
  {
    key: 'book',
    icon: 'calendar',
    tag: 'Easy booking',
    title: 'Book in just a few taps',
    text: 'Pick your motorcycle, a service, a date and a time. Taken time slots are blocked automatically, so there are no double bookings.',
  },
  {
    key: 'track',
    icon: 'notifications',
    tag: 'Live updates',
    title: 'Follow every step',
    text: 'See when work starts, when it is delayed and why, and when your bike is ready. Your service history and service reminders are saved for you.',
  },
  {
    key: 'shop',
    icon: 'clipboard',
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
            <Text style={s.brand}>MotoCare</Text>
          </View>
          {!last && (
            <Pressable onPress={onDone} hitSlop={10} accessibilityRole="button" accessibilityLabel="Skip introduction">
              {({ pressed }) => <Text style={[s.skip, pressed && { opacity: 0.6 }]}>Skip</Text>}
            </Pressable>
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
            <View key={slide.key} style={[s.slide, { width: pageWidth }]}>
              <View style={[s.visual, { height: visual }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <View style={[s.tile, { width: visual * 0.62, height: visual * 0.62 }]}>
                  {slide.key === 'welcome' ? (
                    <Image source={require('../../assets/images/logo-dark.png')} style={{ width: visual * 0.4, height: visual * 0.4 }} resizeMode="contain" />
                  ) : (
                    <Ionicons name={slide.icon} size={visual * 0.22} color={colors.primary} />
                  )}
                </View>
              </View>

              <Text style={s.tag}>{slide.tag}</Text>
              <Text style={s.title} accessibilityRole="header">
                {slide.title}
              </Text>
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
          <Button title={last ? 'Get started' : 'Next'} icon="arrow-forward" iconRight size="lg" onPress={next} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  frame: { flex: 1, alignSelf: 'center' },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, height: 56 },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  brandLogo: { width: 28, height: 28, marginRight: spacing.sm },
  brand: { ...type.headline, fontWeight: '700' },
  skip: { ...type.bodyStrong, color: colors.sub },
  slide: { paddingHorizontal: spacing.lg, justifyContent: 'center' },
  visual: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl },
  tile: { borderRadius: radius.xl * 2, borderCurve: 'continuous', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  tag: { ...type.overline, color: colors.accentInk, marginBottom: spacing.sm },
  title: type.hero,
  text: { ...type.body, color: colors.sub, marginTop: spacing.smd, lineHeight: 23 },
  bottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.smd, paddingBottom: spacing.lg },
  dots: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  dot: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: colors.muted },
  dotActive: { width: 20, backgroundColor: colors.primary },
});

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Line, Path } from 'react-native-svg';
import { SERVICE_INTERVAL_KM } from '../lib/constants';
import type { Motorcycle } from '../lib/types';
import { colors, motion, spacing, type } from './theme';
import { t } from '../lib/i18n';

// Instrument-cluster dial for the dark Home card. Like a fuel gauge, the moss
// sage arc shows the distance left before the next service: full just after a
// service, shrinking as the bike is ridden. Major ticks are warm copper, and the
// arc turns copper when service is due.

const SIZE = 232;
const STROKE = 12;
const R = (SIZE - STROKE) / 2;
const C = SIZE / 2;
const START = 150; // degrees, clockwise from 3 o'clock (lower left)
const SWEEP = 240; // lower left, over the top, to lower right
const HEIGHT = Math.ceil(C + R * Math.sin((30 * Math.PI) / 180) + STROKE);
const TICKS = 13;
const ARC_LENGTH = (R * SWEEP * Math.PI) / 180; // length of the full track, for the dash trick below

const AnimatedPath = Animated.createAnimatedComponent(Path);

const point = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) };
};

const arc = (sweep: number) => {
  const a = point(START, R);
  const b = point(START + sweep, R);
  return `M ${a.x} ${a.y} A ${R} ${R} 0 ${sweep > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
};

export function ServiceGauge({ bike }: { bike: Motorcycle }) {
  const kmLeft = bike.next_service_km - bike.odometer;
  const left = Math.min(1, Math.max(0, kmLeft / SERVICE_INTERVAL_KM));
  const due = kmLeft <= 500;
  const fill = due ? colors.gaugeCopper : colors.gauge;
  // keep a visible sliver while any distance is left; round caps need a few degrees
  const sweep = left > 0 ? Math.max(SWEEP * left, 4) : 0;

  // The fill is the full arc drawn as one dash; sliding the dash offset reveals
  // it from the left. It sweeps up from empty on mount and glides to the new
  // reading whenever the odometer changes.
  const shown = useSharedValue(0);
  const target = sweep / SWEEP;
  useEffect(() => {
    shown.set(withTiming(target, { duration: motion.gauge, easing: Easing.out(Easing.cubic) }));
  }, [shown, target]);
  const fillProps = useAnimatedProps(() => ({
    strokeDashoffset: ARC_LENGTH * (1 - shown.get()),
    // hide the round cap's dot while the arc is empty
    strokeOpacity: shown.get() > 0.003 ? 1 : 0,
  }));

  return (
    <View
      style={s.wrap}
      accessible
      accessibilityLabel={kmLeft > 0 ? t('Next service in {km} kilometres', { km: kmLeft.toLocaleString() }) : t('Service overdue by {km} kilometres', { km: (-kmLeft).toLocaleString() })}
    >
      <Svg width={SIZE} height={HEIGHT}>
        {Array.from({ length: TICKS }, (_, i) => {
          const deg = START + (SWEEP * i) / (TICKS - 1);
          const major = i % 3 === 0;
          const a = point(deg, R - STROKE - 4);
          const b = point(deg, R - STROKE - (major ? 14 : 9));
          return <Line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={major ? colors.gaugeCopper : colors.onPrimaryLine} strokeWidth={2} strokeLinecap="round" />;
        })}
        <Path d={arc(SWEEP)} stroke={due ? colors.onPrimaryLine : colors.accentTrack} strokeWidth={STROKE} strokeLinecap="round" fill="none" />
        <AnimatedPath
          d={arc(SWEEP)}
          stroke={fill}
          strokeWidth={STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={[ARC_LENGTH, ARC_LENGTH]}
          animatedProps={fillProps}
        />
      </Svg>

      <View style={s.center} pointerEvents="none">
        <Text style={s.label}>{kmLeft > 0 ? t('Next service in') : t('Service overdue')}</Text>
        <Text style={[s.value, due && { color: colors.onPrimaryWarn }]}>{Math.abs(kmLeft).toLocaleString()}</Text>
        <Text style={[s.unit, !due && { color: colors.gauge }]}>{kmLeft > 0 ? 'km' : t('km over')}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignSelf: 'center', width: SIZE, height: HEIGHT, marginTop: spacing.md },
  center: { position: 'absolute', left: 0, right: 0, top: C - 44, alignItems: 'center' },
  label: { ...type.caption, color: colors.onPrimaryMuted },
  value: { fontSize: 40, fontWeight: '700', letterSpacing: -1, color: colors.onPrimary, fontVariant: ['tabular-nums'], marginTop: 2 },
  unit: { ...type.label, color: colors.onPrimaryMuted },
});

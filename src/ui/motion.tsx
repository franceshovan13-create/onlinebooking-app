import { useState } from 'react';
import type { ReactNode } from 'react';
import type { GestureResponderEvent, PressableProps, StyleProp, ViewStyle } from 'react-native';
import { Pressable } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeInLeft, FadeInRight, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { motion } from './theme';

// Shared motion for the app. Everything is short and quiet: fades, small drifts
// and a gentle press scale. Reanimated follows the system "Reduce motion"
// setting by default, so these all fall back to instant changes there.

const ease = Easing.out(Easing.cubic);

// Switching between Welcome, Login and the app, and between tabs.
export const fadeScreen = FadeIn.duration(motion.base).easing(ease);
// Moving forward or back through a step-by-step flow (booking).
export const stepForward = FadeInRight.duration(motion.base + 40).easing(ease);
export const stepBack = FadeInLeft.duration(motion.base + 40).easing(ease);
// Inline panels that open in place (odometer editor), like a small sheet rising.
export const riseIn = FadeInDown.duration(motion.base).easing(ease);

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type State = { pressed: boolean };
type Props = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle> | ((state: State) => StyleProp<ViewStyle>);
  children?: ReactNode | ((state: State) => ReactNode);
  scaleTo?: number;
};

// A Pressable that shrinks slightly while held and springs back on release.
// Drop-in for Pressable (style and children may be functions of `pressed`).
export function PressableScale({ style, children, onPressIn, onPressOut, scaleTo = motion.pressScale, ...rest }: Props) {
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const scaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const handleIn = (e: GestureResponderEvent) => {
    setPressed(true);
    scale.set(withTiming(scaleTo, { duration: motion.pressIn, easing: ease }));
    onPressIn?.(e);
  };
  const handleOut = (e: GestureResponderEvent) => {
    setPressed(false);
    scale.set(withSpring(1, motion.spring));
    onPressOut?.(e);
  };

  const state = { pressed };
  return (
    <AnimatedPressable {...rest} onPressIn={handleIn} onPressOut={handleOut} style={[typeof style === 'function' ? style(state) : style, scaleStyle]}>
      {typeof children === 'function' ? children(state) : children}
    </AnimatedPressable>
  );
}

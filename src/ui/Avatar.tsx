import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { avatarUrl } from '../lib/avatar';
import { initialsOf } from '../lib/format';
import { colors, radius } from './theme';

// Round profile photo, or initials when there is no photo. localUri shows a
// just-picked photo before it is uploaded.
export function Avatar({ name, path, localUri, size = 40 }: { name: string; path?: string; localUri?: string; size?: number }) {
  const uri = localUri || avatarUrl(path);
  return (
    <View style={[s.circle, { width: size, height: size }]}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
      ) : (
        <Text style={[s.text, { fontSize: Math.round(size * 0.36) }]}>{initialsOf(name)}</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  circle: { borderRadius: radius.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  text: { color: colors.onPrimary, fontWeight: '700' },
});

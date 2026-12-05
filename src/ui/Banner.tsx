import type { StyleProp, ViewStyle } from 'react-native';
import { Text, View } from 'react-native';
import { styles } from './styles';

// Red error box or green success box.
export function Banner({ type, text, style }: { type: 'error' | 'ok'; text: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[type === 'error' ? styles.authErrorBox : styles.emailLogIndicatorBox, style]}>
      <Text style={type === 'error' ? styles.delayText : styles.emailLogText}>{text}</Text>
    </View>
  );
}

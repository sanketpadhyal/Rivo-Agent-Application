import { Image, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const size = Math.min(230, width * 0.56, height * 0.56);

  return (
    <View
      style={[
        styles.screen,
        {
          backgroundColor: isDark ? '#131F22' : '#F0F4F7',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <Image
        source={require('./assets/rivo.png')}
        accessibilityLabel="Rivo"
        style={{ width: size, height: size }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

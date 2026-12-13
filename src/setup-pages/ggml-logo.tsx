import React from 'react';
import { Image, StyleSheet } from 'react-native';

export default function GgmlLogo() {
  return (
    <Image
      source={require('../assets/gg.png')}
      style={styles.logo}
      resizeMode="contain"
      accessibilityLabel="GGML"
    />
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 116,
    height: 116,
  },
});

import React from 'react';
import { Image, StyleSheet, Text, useColorScheme } from 'react-native';
import SetupShell, {
  AppleCard,
  AppleInfoRow,
  type SetupPageProps,
} from './setup-shell';

const CHAT_PROVIDERS = [
  {
    company: 'Google DeepMind',
    model: 'Gemma 4',
    logo: require('../assets/model-logos/google-deepmind.png'),
  },
  {
    company: 'Meta',
    model: 'Llama 3.2',
    logo: require('../assets/model-logos/meta.png'),
  },
  {
    company: 'Mistral AI',
    model: 'Ministral & Mistral',
    logo: require('../assets/model-logos/mistral.png'),
  },
  {
    company: 'Alibaba Qwen',
    model: 'Qwen 3.5',
    logo: require('../assets/model-logos/qwen.png'),
  },
  {
    company: 'Hugging Face',
    model: 'SmolLM2',
    logo: require('../assets/hugging-face.png'),
  },
] as const;

export default function ChatModelPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const tileBg = isDark ? '#1E293B' : '#F2F2F7';

  return (
    <SetupShell
      {...props}
      step={3}
      totalSteps={6}
      showPlaceholder={false}
      title="Chat Model"
      subtitle="Supported on-device chat model providers."
      iconSource={require('../assets/setup-icons/chat-model.png')}
      iconLabel="Chat Model"
      iconSize={72}
    >
      <AppleCard>
        {CHAT_PROVIDERS.map(({ company, model, logo }, index) => (
          <AppleInfoRow
            key={company}
            title={company}
            description={model}
            iconBg={tileBg}
            showDivider={index < CHAT_PROVIDERS.length - 1}
            icon={
              <Image
                source={logo}
                accessibilityLabel={company}
                style={styles.logo}
                resizeMode="contain"
              />
            }
          />
        ))}
      </AppleCard>
      <Text style={[styles.footerNote, isDark && styles.footerNoteDark]}>
        Once you continue, you will be redirected to the model download page where you can download local chat models.
      </Text>
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  logo: {
    width: 22,
    height: 22,
  },
  footerNote: {
    fontSize: 13,
    lineHeight: 18,
    color: '#8E8E93',
    marginTop: 12,
  },
  footerNoteDark: {
    color: '#94A3B8',
  },
});

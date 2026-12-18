import React, { useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import SetupShell, { type SetupPageProps } from './setup-shell';
import { saveAboutYouDetails } from './user-profile';

const INTEREST_OPTIONS: readonly {
  label: string;
  icon?: ImageSourcePropType;
  fallbackPath?: string;
}[] = [
  { label: 'Coding', icon: require('../assets/interest-icons/coding.png') },
  { label: 'AI & Tech', icon: require('../assets/interest-icons/ai-tech.png') },
  { label: 'Study', icon: require('../assets/interest-icons/study.png') },
  { label: 'Writing', icon: require('../assets/interest-icons/writing.png') },
  { label: 'Design', icon: require('../assets/interest-icons/design.png') },
  { label: 'Business', icon: require('../assets/interest-icons/business.png') },
  { label: 'Fitness', icon: require('../assets/interest-icons/fitness.png') },
  { label: 'Gaming', icon: require('../assets/interest-icons/gaming.png') },
  {
    label: 'Science',
    fallbackPath: 'M9 3h6M10 3v5l-4.5 9A2 2 0 0 0 7.3 20h9.4a2 2 0 0 0 1.8-3L14 8V3',
  },
  { label: 'Music', icon: require('../assets/interest-icons/music.png') },
];

export default function AboutYouPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const [name, setName] = useState(props.profile.name || '');
  const [interests, setInterests] = useState<string[]>(props.profile.interests || []);

  const toggleInterest = (topic: string) => {
    setInterests((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic],
    );
  };

  const handleFinish = async () => {
    Keyboard.dismiss();
    try {
      await saveAboutYouDetails({
        name,
        interests,
        about: '',
        replyStyle: 'balanced',
      });
    } catch {
    }
    props.onNext();
  };

  const firstName = (name.trim() || props.profile.name || '').split(' ')[0];

  return (
    <SetupShell
      {...props}
      onNext={handleFinish}
      step={7}
      totalSteps={7}
      showPlaceholder={false}
      ctaLabel="Get Started"
      title={firstName ? `About You, ${firstName}` : 'About You'}
      subtitle="Share a few details so Rivo tailors replies in your chats."
    >
      <View style={styles.sections}>
        <View style={[styles.card, isDark && styles.cardDark]}>
          <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
            What should Rivo call you?
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={isDark ? '#64748B' : '#9CA3AF'}
            selectionColor={isDark ? '#0A84FF' : '#007AFF'}
            returnKeyType="done"
            style={[styles.inputBox, styles.nameInput, isDark && styles.inputBoxDark, isDark && styles.textDark]}
          />
        </View>

        <View style={[styles.card, isDark && styles.cardDark]}>
          <Text style={[styles.sectionTitle, isDark && styles.textDark]}>
            Your Interests
          </Text>
          <Text style={[styles.sectionHint, isDark && styles.mutedDark]}>
            Pick topics you ask about most
          </Text>
          <View style={styles.chipsWrap}>
            {INTEREST_OPTIONS.map((topic) => {
              const selected = interests.includes(topic.label);
              return (
                <Pressable
                  key={topic.label}
                  onPress={() => toggleInterest(topic.label)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.chip,
                    isDark && styles.chipDark,
                    selected && (isDark ? styles.chipSelectedDark : styles.chipSelected),
                  ]}
                >
                  {topic.icon ? (
                    <Image
                      source={topic.icon}
                      accessibilityElementsHidden
                      importantForAccessibility="no"
                      style={styles.chipIcon}
                    />
                  ) : (
                    <View style={styles.scienceIconTile}>
                      <Svg width={13} height={13} viewBox="0 0 24 24">
                        <Path
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d={topic.fallbackPath}
                        />
                      </Svg>
                    </View>
                  )}
                  <Text
                    style={[
                      styles.chipText,
                      isDark && styles.chipTextDark,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {topic.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: 14,
  },
  card: {
    backgroundColor: '#F2F2F7',
    borderRadius: 16,
    padding: 16,
  },
  cardDark: {
    backgroundColor: '#1B2B30',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6E6E73',
    marginBottom: 8,
  },
  inputBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15.5,
    color: '#000000',
  },
  inputBoxDark: {
    backgroundColor: '#121E22',
  },
  nameInput: {
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000000',
  },
  sectionHint: {
    fontSize: 13,
    color: '#6E6E73',
    marginTop: 2,
    marginBottom: 12,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingLeft: 8,
    paddingRight: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  chipIcon: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  scienceIconTile: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: '#0EA5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipDark: {
    backgroundColor: '#121E22',
  },
  chipSelected: {
    backgroundColor: '#007AFF',
  },
  chipSelectedDark: {
    backgroundColor: '#0A84FF',
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  chipTextDark: {
    color: '#CBD5E1',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  textDark: {
    color: '#F8FAFC',
  },
  mutedDark: {
    color: '#94A3B8',
  },
});

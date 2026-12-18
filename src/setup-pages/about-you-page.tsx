import React, { useState } from 'react';
import {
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

const INTEREST_OPTIONS = [
  {
    label: 'Coding',
    d: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  },
  {
    label: 'AI & Tech',
    d: 'M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z',
  },
  {
    label: 'Study',
    d: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z',
  },
  {
    label: 'Writing',
    d: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z',
  },
  {
    label: 'Design',
    d: 'M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
  },
  {
    label: 'Business',
    d: 'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M2 9h20v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9z',
  },
  {
    label: 'Fitness',
    d: 'M22 12h-4l-3 9L9 3l-3 9H2',
  },
  {
    label: 'Gaming',
    d: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z',
  },
  {
    label: 'Science',
    d: 'M9 3h6M10 3v5l-4.5 9A2 2 0 0 0 7.3 20h9.4a2 2 0 0 0 1.8-3L14 8V3',
  },
  {
    label: 'Music',
    d: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  },
] as const;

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
              const iconColor = selected
                ? '#FFFFFF'
                : isDark
                  ? '#CBD5E1'
                  : '#1C1C1E';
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
                  <Svg width={15} height={15} viewBox="0 0 24 24">
                    <Path
                      fill="none"
                      stroke={iconColor}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d={topic.d}
                    />
                  </Svg>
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
    gap: 6,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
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

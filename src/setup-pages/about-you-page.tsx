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
import SetupShell, { type SetupPageProps } from './setup-shell';
import { saveAboutYouDetails, type ReplyStyle } from './user-profile';

const INTEREST_OPTIONS = [
  'Coding',
  'AI & Tech',
  'Study',
  'Writing',
  'Design',
  'Business',
  'Fitness',
  'Gaming',
  'Science',
  'Music',
] as const;

const REPLY_STYLES: { key: ReplyStyle; label: string }[] = [
  { key: 'concise', label: 'Short & Fast' },
  { key: 'balanced', label: 'Balanced' },
  { key: 'detailed', label: 'Detailed' },
];

export default function AboutYouPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const [name, setName] = useState(props.profile.name || '');
  const [interests, setInterests] = useState<string[]>(props.profile.interests || []);
  const [about, setAbout] = useState(props.profile.about || '');
  const [replyStyle, setReplyStyle] = useState<ReplyStyle>(
    props.profile.replyStyle || 'balanced',
  );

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
        about,
        replyStyle,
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
      headerLogo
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
              const selected = interests.includes(topic);
              return (
                <Pressable
                  key={topic}
                  onPress={() => toggleInterest(topic)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[
                    styles.chip,
                    isDark && styles.chipDark,
                    selected && (isDark ? styles.chipSelectedDark : styles.chipSelected),
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      isDark && styles.chipTextDark,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {topic}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={[styles.card, isDark && styles.cardDark]}>
          <Text style={[styles.sectionTitle, isDark && styles.textDark]}>
            Reply Style
          </Text>
          <View style={[styles.segmentedTrack, isDark && styles.segmentedTrackDark]}>
            {REPLY_STYLES.map((opt) => {
              const active = replyStyle === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setReplyStyle(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.segmentPill,
                    active && (isDark ? styles.segmentPillActiveDark : styles.segmentPillActive),
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      isDark && styles.mutedDark,
                      active && (isDark ? styles.segmentTextActiveDark : styles.segmentTextActive),
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.fieldLabel, styles.noteLabel, isDark && styles.mutedDark]}>
            Small note for chats (optional)
          </Text>
          <TextInput
            value={about}
            onChangeText={setAbout}
            placeholder="e.g. App developer, prefer quick examples"
            placeholderTextColor={isDark ? '#64748B' : '#9CA3AF'}
            selectionColor={isDark ? '#0A84FF' : '#007AFF'}
            multiline
            maxLength={140}
            style={[styles.inputBox, styles.bioInput, isDark && styles.inputBoxDark, isDark && styles.textDark]}
          />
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
  noteLabel: {
    marginTop: 16,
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
    paddingHorizontal: 14,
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
  segmentedTrack: {
    flexDirection: 'row',
    backgroundColor: '#E5E5EA',
    borderRadius: 12,
    padding: 3,
    marginTop: 10,
    gap: 3,
  },
  segmentedTrackDark: {
    backgroundColor: '#121E22',
  },
  segmentPill: {
    flex: 1,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  segmentPillActiveDark: {
    backgroundColor: '#24363C',
  },
  segmentText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#6E6E73',
  },
  segmentTextActive: {
    color: '#000000',
  },
  segmentTextActiveDark: {
    color: '#FFFFFF',
  },
  bioInput: {
    fontSize: 14.5,
    minHeight: 58,
    textAlignVertical: 'top',
  },
  textDark: {
    color: '#F8FAFC',
  },
  mutedDark: {
    color: '#94A3B8',
  },
});

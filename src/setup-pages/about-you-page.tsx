import React, { useState } from 'react';
import {
  Image,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import SetupShell, { AppleCard, type SetupPageProps } from './setup-shell';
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
  const photoUrl = props.profile['profile-photo'];
  const initials = (name.trim() || 'R').slice(0, 1).toUpperCase();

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
        <AppleCard>
          <View style={styles.identityRow}>
            {photoUrl ? (
              <Image
                source={{ uri: photoUrl }}
                accessibilityLabel="Profile photo"
                style={styles.avatar}
              />
            ) : (
              <View style={[styles.avatarFallback, isDark && styles.avatarFallbackDark]}>
                <Text style={styles.avatarInitial}>{initials}</Text>
              </View>
            )}
            <View style={styles.nameFieldWrap}>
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
                style={[styles.nameInput, isDark && styles.textDark]}
              />
            </View>
          </View>
        </AppleCard>

        <AppleCard>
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
        </AppleCard>

        <AppleCard>
          <Text style={[styles.sectionTitle, isDark && styles.textDark]}>
            Chat Style & Context
          </Text>
          <View style={styles.styleRow}>
            {REPLY_STYLES.map((opt) => {
              const active = replyStyle === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setReplyStyle(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.stylePill,
                    isDark && styles.stylePillDark,
                    active && (isDark ? styles.stylePillActiveDark : styles.stylePillActive),
                  ]}
                >
                  <Text
                    style={[
                      styles.styleText,
                      isDark && styles.chipTextDark,
                      active && (isDark ? styles.styleTextActiveDark : styles.styleTextActive),
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, isDark && styles.dividerDark]} />

          <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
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
            style={[styles.bioInput, isDark && styles.textDark]}
          />
        </AppleCard>
      </View>
    </SetupShell>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: 12,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  avatarFallback: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#007AFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackDark: {
    backgroundColor: '#0A84FF',
  },
  avatarInitial: {
    fontSize: 19,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  nameFieldWrap: {
    flex: 1,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#6E6E73',
    marginBottom: 4,
  },
  nameInput: {
    fontSize: 16.5,
    fontWeight: '600',
    color: '#000000',
    paddingVertical: 2,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#000000',
  },
  sectionHint: {
    fontSize: 13,
    color: '#6E6E73',
    marginTop: 2,
    marginBottom: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  chipDark: {
    backgroundColor: '#121E22',
    borderColor: '#263940',
  },
  chipSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  chipSelectedDark: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  chipText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1F2937',
  },
  chipTextDark: {
    color: '#CBD5E1',
  },
  chipTextSelected: {
    color: '#FFFFFF',
  },
  styleRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  stylePill: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stylePillDark: {
    backgroundColor: '#121E22',
    borderColor: '#263940',
  },
  stylePillActive: {
    backgroundColor: '#EAF3FF',
    borderColor: '#007AFF',
  },
  stylePillActiveDark: {
    backgroundColor: '#132C47',
    borderColor: '#0A84FF',
  },
  styleText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#3A3A3C',
  },
  styleTextActive: {
    color: '#007AFF',
  },
  styleTextActiveDark: {
    color: '#60A5FA',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E5E7EB',
    marginVertical: 12,
  },
  dividerDark: {
    backgroundColor: '#223338',
  },
  bioInput: {
    fontSize: 14.5,
    color: '#000000',
    minHeight: 44,
    paddingVertical: 4,
    textAlignVertical: 'top',
  },
  textDark: {
    color: '#F8FAFC',
  },
  mutedDark: {
    color: '#94A3B8',
  },
});

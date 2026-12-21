import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  type ImageSourcePropType,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import UniversalButton from '../universalbutton';
import SetupShell, { type SetupPageProps } from './setup-shell';
import { saveAboutYouDetails } from './user-profile';

const MAX_NAME_LENGTH = 14;
const MAX_INTERESTS = 4;

function sanitizeName(value: string): string {
  return value
    .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2600-\u27BF\uFE0E\uFE0F\u200D]/g, '')
    .slice(0, MAX_NAME_LENGTH);
}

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

type InterestOption = (typeof INTEREST_OPTIONS)[number];

function InterestChip({
  topic,
  selected,
  disabled,
  isDark,
  onPress,
}: {
  topic: InterestOption;
  selected: boolean;
  disabled: boolean;
  isDark: boolean;
  onPress: () => void;
}) {
  const selectAnim = useRef(new Animated.Value(selected ? 1 : 0)).current;
  const popAnim = useRef(new Animated.Value(1)).current;
  const didMount = useRef(false);

  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      selectAnim.setValue(selected ? 1 : 0);
      return;
    }
    Animated.parallel([
      Animated.timing(selectAnim, {
        toValue: selected ? 1 : 0,
        duration: 200,
        useNativeDriver: false,
      }),
      Animated.sequence([
        Animated.spring(popAnim, {
          toValue: selected ? 1.06 : 0.96,
          speed: 45,
          bounciness: 6,
          useNativeDriver: true,
        }),
        Animated.spring(popAnim, {
          toValue: 1,
          speed: 32,
          bounciness: 8,
          useNativeDriver: true,
        }),
      ]),
    ]).start();
  }, [selected, selectAnim, popAnim]);

  const bgColor = selectAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [
      isDark ? '#1B2B30' : '#F2F2F7',
      isDark ? '#0A84FF' : '#007AFF',
    ],
  });

  return (
    <Animated.View style={{ transform: [{ scale: popAnim }], opacity: disabled ? 0.45 : 1 }}>
      <UniversalButton
        onPress={onPress}
        disabled={disabled}
        pressedScale={0.93}
        pressedOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected, disabled }}
      >
        <Animated.View style={[styles.chip, { backgroundColor: bgColor }]}>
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
        </Animated.View>
      </UniversalButton>
    </Animated.View>
  );
}

export default function AboutYouPage(props: SetupPageProps) {
  const isDark = useColorScheme() === 'dark';
  const [name, setName] = useState(() => sanitizeName(props.profile.name || ''));
  const [interests, setInterests] = useState<string[]>(() =>
    (props.profile.interests || []).slice(0, MAX_INTERESTS),
  );

  const handleNameChange = (text: string) => {
    setName(sanitizeName(text));
  };

  const toggleInterest = (topic: string) => {
    setInterests((prev) => {
      if (prev.includes(topic)) {
        return prev.filter((t) => t !== topic);
      }
      if (prev.length >= MAX_INTERESTS) {
        return prev;
      }
      return [...prev, topic];
    });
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
  const canContinue = name.trim().length > 0 && interests.length === MAX_INTERESTS;

  return (
    <SetupShell
      {...props}
      onNext={handleFinish}
      step={6}
      totalSteps={6}
      showPlaceholder={false}
      ctaLabel="Get Started"
      nextDisabled={!canContinue}
      title={firstName ? `About You, ${firstName}` : 'About You'}
      subtitle="Share a few details so Rivo tailors replies in your chats."
    >
      <View style={styles.sections}>
        <View style={styles.section}>
          <View style={styles.labelRow}>
            <Text style={[styles.fieldLabel, isDark && styles.mutedDark]}>
              What should Rivo call you?
            </Text>
            <Text style={[styles.counterText, isDark && styles.mutedDark]}>
              {name.length}/{MAX_NAME_LENGTH}
            </Text>
          </View>
          <TextInput
            value={name}
            onChangeText={handleNameChange}
            placeholder="Your name"
            placeholderTextColor={isDark ? '#64748B' : '#9CA3AF'}
            selectionColor={isDark ? '#0A84FF' : '#007AFF'}
            returnKeyType="done"
            maxLength={MAX_NAME_LENGTH}
            style={[styles.inputBox, styles.nameInput, isDark && styles.inputBoxDark, isDark && styles.textDark]}
          />
        </View>

        <View style={styles.section}>
          <View style={styles.labelRow}>
            <Text style={[styles.sectionTitle, isDark && styles.textDark]}>
              Your Interests
            </Text>
            <Text style={[styles.counterText, isDark && styles.mutedDark]}>
              {interests.length}/{MAX_INTERESTS}
            </Text>
          </View>
          <Text style={[styles.sectionHint, isDark && styles.mutedDark]}>
            Pick 4 topics you ask about most
          </Text>
          <View style={styles.chipsWrap}>
            {INTEREST_OPTIONS.map((topic) => {
              const selected = interests.includes(topic.label);
              const limitReached = interests.length >= MAX_INTERESTS && !selected;
              return (
                <InterestChip
                  key={topic.label}
                  topic={topic}
                  selected={selected}
                  disabled={limitReached}
                  isDark={isDark}
                  onPress={() => toggleInterest(topic.label)}
                />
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
    gap: 26,
  },
  section: {
    gap: 2,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#6E6E73',
  },
  counterText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#8E8E93',
  },
  inputBox: {
    backgroundColor: '#F2F2F7',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: '#000000',
  },
  inputBoxDark: {
    backgroundColor: '#1B2B30',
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
    marginBottom: 16,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 12,
    columnGap: 11,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 10,
    paddingRight: 15,
    paddingVertical: 9,
    borderRadius: 999,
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

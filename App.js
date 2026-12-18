import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AllSetScreen from './src/all-set';
import AuthScreen from './src/auth/auth';
import { signOutGoogle, subscribeToAuthState } from './src/auth/google-auth';
import PageTransition from './src/navigation/page-transition';
import SetupFlow from './src/setup-pages/setup';
import {
  clearUserProfile,
  getNextPendingSetupIndex,
  syncUserProfileFromAuth,
} from './src/setup-pages/user-profile';
import UniversalButton from './src/universalbutton';
import UniversalLoader from './src/universal-loader';

function SignedInView({ user, profile, onSignedOut }) {
  const insets = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  const [signingOut, setSigningOut] = useState(false);

  const displayName = profile?.name || user.displayName || 'Rivo User';
  const photoUrl = profile?.['profile-photo'] || user.photoURL || '';

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await clearUserProfile();
      await signOutGoogle();
      onSignedOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: isDark ? '#131F22' : '#FFFFFF',
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingHorizontal: 24,
        },
      ]}
    >
      {photoUrl ? <Image source={{ uri: photoUrl }} style={styles.avatar} /> : null}
      <Text style={[styles.name, isDark && styles.textLight]}>{displayName}</Text>
      {user.email ? (
        <Text style={[styles.email, isDark && styles.textMutedDark]}>
          {user.email}
        </Text>
      ) : null}
      <UniversalButton
        onPress={handleSignOut}
        disabled={signingOut}
        pressedScale={0.96}
        pressedOpacity={0.85}
        style={[styles.signOutButton, isDark && styles.signOutButtonDark]}
      >
        {signingOut ? (
          <UniversalLoader size="mini" color={isDark ? '#FFFFFF' : '#0F172A'} />
        ) : (
          <Text style={[styles.signOutText, isDark && styles.textLight]}>
            Sign out
          </Text>
        )}
      </UniversalButton>
    </View>
  );
}

function RootNavigator() {
  const isDark = useColorScheme() === 'dark';
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [showAllSet, setShowAllSet] = useState(false);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToAuthState(async (nextUser) => {
      if (!active) return;
      if (!nextUser) {
        setUser(null);
        setProfile(null);
        setShowAllSet(false);
        setInitializing(false);
        return;
      }

      setInitializing(true);
      try {
        const synced = await syncUserProfileFromAuth(nextUser);
        if (!active) return;
        setUser(nextUser);
        setProfile(synced);
      } finally {
        if (active) setInitializing(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (initializing) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: isDark ? '#131F22' : '#FFFFFF' },
        ]}
      >
        <UniversalLoader
          size="large"
          color={isDark ? '#0A84FF' : '#007AFF'}
          label="Loading Rivo"
        />
      </View>
    );
  }

  const backgroundColor = isDark ? '#131F22' : '#FFFFFF';
  const mainScreens = ['auth', 'setup', 'allset', 'home'];
  const activeScreenIndex =
    !user || !profile
      ? 0
      : getNextPendingSetupIndex(profile) !== -1
        ? 1
        : showAllSet
          ? 2
          : 3;

  return (
    <PageTransition
      items={mainScreens}
      activeIndex={activeScreenIndex}
      backgroundColor={backgroundColor}
      renderPage={(screen) => {
        if (screen === 'setup' && profile) {
          return (
            <SetupFlow
              profile={profile}
              onComplete={(nextProfile) => {
                setShowAllSet(true);
                setProfile(nextProfile);
              }}
            />
          );
        }
        if (screen === 'allset' && profile) {
          return (
            <AllSetScreen
              profile={profile}
              isActive={activeScreenIndex === 2}
              onContinue={() => setShowAllSet(false)}
            />
          );
        }
        if (screen === 'home' && user && profile) {
          return (
            <SignedInView
              user={user}
              profile={profile}
              onSignedOut={() => {
                setShowAllSet(false);
                setProfile(null);
              }}
            />
          );
        }
        return <AuthScreen />;
      }}
    />
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      <RootNavigator />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    marginBottom: 16,
  },
  name: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  email: {
    fontSize: 15,
    fontWeight: '500',
    color: '#64748B',
    marginBottom: 28,
  },
  textLight: {
    color: '#F8FAFC',
  },
  textMutedDark: {
    color: '#94A3B8',
  },
  signOutButton: {
    height: 46,
    paddingHorizontal: 28,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutButtonDark: {
    backgroundColor: '#1B2B30',
  },
  signOutText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
});

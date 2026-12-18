import { useEffect, useState } from 'react';
import { StyleSheet, View, useColorScheme } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AllSetScreen from './src/all-set';
import AuthScreen from './src/auth/auth';
import { signOutGoogle, subscribeToAuthState } from './src/auth/google-auth';
import ChatPage from './src/dashboard/chatpage';
import PageTransition from './src/navigation/page-transition';
import SetupFlow from './src/setup-pages/setup';
import {
  clearUserProfile,
  getNextPendingSetupIndex,
  syncUserProfileFromAuth,
} from './src/setup-pages/user-profile';
import UniversalLoader from './src/universal-loader';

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

  const mainScreens = ['auth', 'setup', 'allset', 'home'];
  const activeScreenIndex =
    !user || !profile
      ? 0
      : getNextPendingSetupIndex(profile) !== -1
        ? 1
        : showAllSet
          ? 2
          : 3;
  const backgroundColor =
    isDark
      ? activeScreenIndex === 3
        ? '#0F1012'
        : '#131F22'
      : '#FFFFFF';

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
            <ChatPage
              user={user}
              profile={profile}
              onSignOut={async () => {
                await clearUserProfile();
                await signOutGoogle();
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
});

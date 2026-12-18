import { useEffect, useState } from 'react';
import { View, useColorScheme } from 'react-native';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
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

ExpoSplashScreen.preventAutoHideAsync().catch(() => { });

function RootNavigator() {
  const isDark = useColorScheme() === 'dark';
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToAuthState(async (nextUser) => {
      if (!active) return;
      if (!nextUser) {
        setUser(null);
        setProfile(null);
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

  useEffect(() => {
    if (!initializing) {
      ExpoSplashScreen.hideAsync().catch(() => { });
    }
  }, [initializing]);

  if (initializing) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: isDark ? '#0F1012' : '#FFFFFF',
        }}
      />
    );
  }

  const mainScreens = ['auth', 'setup', 'home'];
  const activeScreenIndex =
    !user || !profile
      ? 0
      : getNextPendingSetupIndex(profile) !== -1
        ? 1
        : 2;
  const backgroundColor =
    isDark
      ? activeScreenIndex === 2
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
                setProfile(nextProfile);
              }}
            />
          );
        }
        if (screen === 'home' && user && profile) {
          return (
            <ChatPage
              user={user}
              profile={profile}
              isActive={activeScreenIndex === 2}
              onSignOut={async () => {
                await clearUserProfile();
                await signOutGoogle();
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

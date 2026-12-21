import { useCallback, useEffect, useRef, useState } from 'react';
import { View, useColorScheme } from 'react-native';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AuthScreen from './src/auth/auth';
import { signOutGoogle, subscribeToAuthState } from './src/auth/google-auth';
import UpdateSheet from './src/components/update-sheet';
import ChatPage from './src/dashboard/chatpage';
import PageTransition from './src/navigation/page-transition';
import SetupFlow from './src/setup-pages/setup';
import {
  clearUserProfile,
  getNextPendingSetupIndex,
  syncUserProfileFromAuth,
} from './src/setup-pages/user-profile';
import { checkForAppUpdate, dismissAppUpdateTag } from './src/utils/app-update';

ExpoSplashScreen.preventAutoHideAsync().catch(() => { });

function RootNavigator() {
  const isDark = useColorScheme() === 'dark';
  const [initializing, setInitializing] = useState(true);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [availableUpdate, setAvailableUpdate] = useState(null);
  const [updateSheetVisible, setUpdateSheetVisible] = useState(false);
  const splashHiddenRef = useRef(false);
  const updateCheckedRef = useRef(false);

  const hideSplashOnce = useCallback(() => {
    if (splashHiddenRef.current) return;
    splashHiddenRef.current = true;
    ExpoSplashScreen.hideAsync().catch(() => { });
  }, []);

  const handleRootLayout = useCallback(() => {
    if (splashHiddenRef.current) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        hideSplashOnce();
      });
    });
  }, [hideSplashOnce]);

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
    if (initializing) return;
    const fallbackTimer = setTimeout(hideSplashOnce, 1200);
    return () => clearTimeout(fallbackTimer);
  }, [initializing, hideSplashOnce]);

  useEffect(() => {
    if (initializing || !user || !profile || getNextPendingSetupIndex(profile) !== -1) {
      return undefined;
    }
    if (updateCheckedRef.current) return undefined;
    updateCheckedRef.current = true;
    let active = true;
    const timer = setTimeout(() => {
      checkForAppUpdate()
        .then((info) => {
          if (!active || !info) return;
          setAvailableUpdate(info);
          setUpdateSheetVisible(true);
        })
        .catch(() => { });
    }, 2200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [initializing, user, profile]);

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
    <View
      style={{ flex: 1, backgroundColor }}
      onLayout={handleRootLayout}
    >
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
      <UpdateSheet
        update={availableUpdate}
        visible={updateSheetVisible}
        onLater={() => {
          setUpdateSheetVisible(false);
          if (availableUpdate?.tagName) {
            dismissAppUpdateTag(availableUpdate.tagName).catch(() => { });
          }
        }}
      />
    </View>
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

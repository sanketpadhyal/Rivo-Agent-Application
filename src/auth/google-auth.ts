import { NativeModules, Platform } from 'react-native';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithCredential,
  signOut,
  type User,
} from '@react-native-firebase/auth';
import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  statusCodes,
} from '@react-native-google-signin/google-signin';

const WEB_CLIENT_ID =
  '961036114831-a44bb7j0ihncpl0ghot7m66dcrkl7eng.apps.googleusercontent.com';

let configured = false;

function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({
    webClientId: WEB_CLIENT_ID,
    offlineAccess: false,
  });
  configured = true;
}

export async function pickGoogleIdToken(): Promise<string | null> {
  if (Platform.OS === 'android' && NativeModules.RivoGoogleCredential?.signIn) {
    try {
      const credResult = await NativeModules.RivoGoogleCredential.signIn(
        WEB_CLIENT_ID,
        false,
      );
      if (credResult?.idToken) {
        return credResult.idToken;
      }
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code ?? '')
          : '';
      if (code === 'SIGN_IN_CANCELLED') {
        return null;
      }
      if (code !== 'NO_CREDENTIAL') {
        throw error;
      }
    }
  }

  ensureConfigured();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();

  if (isCancelledResponse(response)) {
    return null;
  }

  const idToken = response.data?.idToken;
  if (!idToken) {
    throw new Error('Google Sign-In did not return an ID token.');
  }

  return idToken;
}

export async function completeGoogleSignInWithIdToken(
  idToken: string,
): Promise<User> {
  const credential = GoogleAuthProvider.credential(idToken);
  const result = await signInWithCredential(getAuth(), credential);
  return result.user;
}

export async function signInWithGoogle(): Promise<User | null> {
  const idToken = await pickGoogleIdToken();
  if (!idToken) return null;
  return completeGoogleSignInWithIdToken(idToken);
}

export async function signOutGoogle(): Promise<void> {
  ensureConfigured();
  const auth = getAuth();
  if (auth.currentUser) {
    await signOut(auth);
  }
  if (Platform.OS === 'android' && NativeModules.RivoGoogleCredential?.signOut) {
    await NativeModules.RivoGoogleCredential.signOut().catch(() => {});
  }
  await GoogleSignin.signOut().catch(() => {});
}

export function subscribeToAuthState(
  listener: (user: User | null) => void,
) {
  return onAuthStateChanged(getAuth(), listener);
}

export function formatGoogleSignInError(error: unknown): string {
  if (isErrorWithCode(error)) {
    if (error.code === statusCodes.SIGN_IN_CANCELLED) return '';
    if (error.code === statusCodes.IN_PROGRESS) return 'Sign-in is already in progress.';
    if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      return 'Google Play Services is unavailable on this device.';
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Could not sign in with Google. Please try again.';
}

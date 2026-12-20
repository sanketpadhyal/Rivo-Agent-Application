import { NativeModules } from 'react-native';

export const rivoSpeech = NativeModules.RivoSpeech as {
    speak: (text: string, serial: number) => Promise<void>;
    stop: () => void;
} | undefined;

export function stopSystemVoice(): void {
    rivoSpeech?.stop();
}

export async function speakWithSystemVoice(text: string, serial: number): Promise<void> {
    if (!rivoSpeech?.speak) {
        throw new Error('Update the Android build to use system read-aloud.');
    }
    await rivoSpeech.speak(text, serial);
}

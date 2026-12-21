import assert from 'node:assert/strict';
import { test } from 'node:test';
import AsyncStorage from '../__mocks__/async-storage.mjs';
import { NativeModules, PermissionsAndroid, Platform } from '../__mocks__/react-native.mjs';

test('react-native mock exposes Rivo native modules and Android permissions', async () => {
    assert.equal(Platform.OS, 'android');
    assert.equal(typeof NativeModules.RivoSpeech.speak, 'function');
    assert.equal(typeof NativeModules.RivoAudioVad.beginManualCapture, 'function');
    assert.equal(typeof NativeModules.RivoVoiceCall.setSpeakerphone, 'function');
    assert.equal(await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO), 'granted');
    const dl = await NativeModules.RivoModelDownloader.isDownloaded('test.gguf', 0);
    assert.equal(dl.exists, false);
});

test('async-storage mock supports set, get, multiGet, remove, and clear', async () => {
    await AsyncStorage.clear();
    await AsyncStorage.setItem('@rivo_test_key', 'ok');
    assert.equal(await AsyncStorage.getItem('@rivo_test_key'), 'ok');
    assert.deepEqual(await AsyncStorage.multiGet(['@rivo_test_key', '@missing']), [
        ['@rivo_test_key', 'ok'],
        ['@missing', null],
    ]);
    await AsyncStorage.removeItem('@rivo_test_key');
    assert.equal(await AsyncStorage.getItem('@rivo_test_key'), null);
});

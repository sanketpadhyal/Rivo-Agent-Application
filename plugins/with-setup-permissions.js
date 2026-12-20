const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidManifest, withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

module.exports = function withSetupPermissions(config) {
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const action = 'android.intent.action.TTS_SERVICE';
    const queries = manifest.queries ??= [{}];
    const alreadyDeclared = queries.some((query) => query.intent?.some((intent) =>
      intent.action?.some((entry) => entry.$['android:name'] === action),
    ));
    if (!alreadyDeclared) {
      const first = queries[0] ?? (queries[0] = {});
      (first.intent ??= []).push({ action: [{ $: { 'android:name': action } }] });
    }
    return config;
  });

  config = withAppBuildGradle(config, async (config) => {
    const statement = 'apply from: "rivo-speech.gradle"';
    if (!config.modResults.contents.includes(statement)) {
      config.modResults.contents += '\n' + statement + '\n';
    }
    const appDir = path.join(config.modRequest.platformProjectRoot, 'app');
    await fs.copyFile(path.join(__dirname, 'rivo-speech.gradle'), path.join(appDir, 'rivo-speech.gradle'));
    const assetsDir = path.join(appDir, 'src', 'main', 'assets');
    await fs.mkdir(assetsDir, { recursive: true });
    for (const filename of ['kokoro-voice-af_heart.gguf', 'kokoro-voice-LICENSE.txt']) {
      await fs.copyFile(path.join(__dirname, 'assets', filename), path.join(assetsDir, filename));
    }
    return config;
  });

  return withMainApplication(config, async (config) => {
    const application = config.modResults;
    const packageName = application.contents.match(/^package\s+([\w.]+)/m)?.[1];
    const packageList = /PackageList\(this\)\.packages\.apply \{/;

    if (application.language !== 'kt' || !packageName || !packageList.test(application.contents)) {
      throw new Error('Could not register Rivo permissions in the Android application.');
    }

    if (!application.contents.includes('add(SetupPermissionsPackage())')) {
      application.contents = application.contents.replace(
        packageList,
        '$&\n          add(SetupPermissionsPackage())',
      );
    }

    for (const filename of ['SetupPermissionsPackage.kt', 'RivoSpeechModule.kt', 'RivoDeviceVoices.kt']) {
      const nativeSource = await fs.readFile(path.join(__dirname, filename), 'utf8');
      await fs.writeFile(
        path.join(path.dirname(application.path), filename),
        nativeSource.replace(/^package\s+[\w.]+/m, `package ${packageName}`),
      );
    }

    return config;
  });
};

const fs = require('node:fs/promises');
const path = require('node:path');
const { withAndroidManifest, withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

module.exports = function withSetupPermissions(config) {
  config = withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;
    const permissions = manifest['uses-permission'] ??= [];
    for (const name of ['android.permission.FOREGROUND_SERVICE', 'android.permission.FOREGROUND_SERVICE_DATA_SYNC']) {
      if (!permissions.some((permission) => permission.$['android:name'] === name)) {
        permissions.push({ $: { 'android:name': name } });
      }
    }

    const services = manifest.application[0].service ??= [];
    if (!services.some((service) => service.$['android:name'].endsWith('.ModelDownloadService'))) {
      services.push({
        $: {
          'android:name': '.ModelDownloadService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'dataSync',
        },
      });
    }
    return config;
  });

  config = withAppBuildGradle(config, (config) => {
    const dependency = "implementation 'com.microsoft.onnxruntime:onnxruntime-android:1.22.0'";
    if (!config.modResults.contents.includes(dependency)) {
      config.modResults.contents += '\ndependencies { ' + dependency + ' }\n';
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

    for (const filename of ['SetupPermissionsPackage.kt', 'RivoSpeechModule.kt', 'ModelDownloaderModule.kt', 'ModelDownloadService.kt']) {
      const nativeSource = await fs.readFile(path.join(__dirname, filename), 'utf8');
      await fs.writeFile(
        path.join(path.dirname(application.path), filename),
        nativeSource.replace(/^package\s+[\w.]+/m, `package ${packageName}`),
      );
    }

    return config;
  });
};

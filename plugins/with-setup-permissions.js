const fs = require('node:fs/promises');
const path = require('node:path');
const { withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

module.exports = function withSetupPermissions(config) {
  config = withAppBuildGradle(config, async (config) => {
    const statement = 'apply from: "rivo-speech.gradle"';
    if (!config.modResults.contents.includes(statement)) {
      config.modResults.contents += '\n' + statement + '\n';
    }
    await fs.copyFile(path.join(__dirname, 'rivo-speech.gradle'), path.join(config.modRequest.platformProjectRoot, 'app', 'rivo-speech.gradle'));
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

    for (const filename of ['SetupPermissionsPackage.kt', 'RivoSpeechModule.kt']) {
      const nativeSource = await fs.readFile(path.join(__dirname, filename), 'utf8');
      await fs.writeFile(
        path.join(path.dirname(application.path), filename),
        nativeSource.replace(/^package\s+[\w.]+/m, `package ${packageName}`),
      );
    }

    return config;
  });
};

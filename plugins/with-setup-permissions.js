const fs = require('node:fs/promises');
const path = require('node:path');
const { withMainApplication } = require('expo/config-plugins');

module.exports = function withSetupPermissions(config) {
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

    const nativeSource = await fs.readFile(path.join(__dirname, 'SetupPermissionsPackage.kt'), 'utf8');
    await fs.writeFile(
      path.join(path.dirname(application.path), 'SetupPermissionsPackage.kt'),
      nativeSource.replace(/^package\s+[\w.]+/m, `package ${packageName}`),
    );

    return config;
  });
};

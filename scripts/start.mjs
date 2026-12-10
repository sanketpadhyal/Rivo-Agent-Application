import {startServer} from './dev-server.mjs';
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const sdk = process.env.ANDROID_HOME
  || process.env.ANDROID_SDK_ROOT
  || join(homedir(), 'Library', 'Android', 'sdk');
const adb = join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
const serial = process.env.ANDROID_SERIAL || 'emulator-5554';

function run(command, args) {
  const result = spawnSync(command, args, {cwd: project, stdio: 'inherit'});
  if (result.error) {
    process.stderr.write(result.error.message + '\n');
  }
  if (result.error || result.status !== 0) {
    process.exit(result.status || 1);
  }
}

if (!existsSync(adb)) {
  process.stderr.write('Set ANDROID_HOME to your Android SDK directory.\n');
  process.exit(1);
}

run(adb, ['-s', serial, 'get-state']);
await startServer(join(project, 'src'));
run(adb, ['-s', serial, 'reverse', 'tcp:8081', 'tcp:8081']);
if (process.platform === 'win32') {
  run('cmd.exe', ['/c', 'gradlew.bat', ':app:assembleDebug', '--console=plain']);
} else {
  run(join(project, 'gradlew'), [':app:assembleDebug', '--console=plain']);
}
run(adb, ['-s', serial, 'install', '-r', join(project, 'app/build/outputs/apk/debug/app-debug.apk')]);
run(adb, ['-s', serial, 'shell', 'am', 'force-stop', 'com.rivoagent.v4']);
run(adb, ['-s', serial, 'shell', 'am', 'start', '-W', '-n', 'com.rivoagent.v4/.MainActivity']);

// Instala la versión de desarrollo y deja una copia de Norma en los archivos privados de la app.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk');
const adbPath = join(sdk, 'platform-tools/adb');
const adb = existsSync(adbPath) ? adbPath : 'adb';
const { appId } = JSON.parse(readFileSync(join(root, 'capacitor.config.json'), 'utf8'));
const destination = 'files/norma-restore.json';

function transfer() {
  const contents = readFileSync(join(root, 'privado/norma.local.json'));
  const copy = JSON.parse(contents);
  if (copy.format !== 'norma.training.v1' || !copy.id || !copy.routines?.length || !copy.workouts?.length) {
    throw new Error('Revisa el formato de la copia local de Norma.');
  }
  const devices = execFileSync(adb, ['devices'], { encoding: 'utf8' }).split(/\r?\n/)
    .map(line => line.split(/\s+/))
    .filter(([id, state]) => state === 'device' && !id.startsWith('emulator-') &&
      (!process.env.ANDROID_SERIAL || id === process.env.ANDROID_SERIAL));
  if (devices.length !== 1) {
    throw new Error('Conecta un único móvil Android con depuración USB y autoriza el ordenador en la pantalla del móvil.');
  }
  const target = ['-s', devices[0][0]];
  const env = { ...process.env };
  if (!env.JAVA_HOME) {
    const installedJdk = spawnSync('/usr/libexec/java_home', ['-v', '21'], { encoding: 'utf8' });
    const androidStudioJdk = '/Applications/Android Studio.app/Contents/jbr/Contents/Home';
    if (!installedJdk.error && installedJdk.status === 0) env.JAVA_HOME = installedJdk.stdout.trim();
    else if (existsSync(androidStudioJdk)) env.JAVA_HOME = androidStudioJdk;
  }
  if (env.JAVA_HOME) console.log('Usando Java de ' + env.JAVA_HOME);
  execFileSync('npm', ['run', 'android'], { cwd: root, stdio: 'inherit', env });
  execFileSync('./gradlew', [':app:assembleDebug'], { cwd: join(root, 'android'), stdio: 'inherit', env });
  const apk = join(root, 'android/app/build/outputs/apk/debug/app-debug.apk');
  execFileSync(adb, [...target, 'install', '-r', apk], { stdio: 'inherit' });

  const runAs = (command, input) => execFileSync(adb,
    [...target, 'shell', '-T', 'run-as', appId, 'sh', '-c', "'" + command + "'"],
    { input, maxBuffer: contents.length + 65536 });
  const previous = runAs('if test -f ' + destination + '; then cat ' + destination + '; fi');
  if (previous.length && !previous.equals(contents)) {
    throw new Error('El móvil tiene otra copia pendiente. Recupérala antes de enviar esta.');
  }
  if (!previous.length) {
    const temp = destination + '.tmp';
    runAs('umask 077; mkdir -p files && cat > ' + temp, contents);
    if (!runAs('cat ' + temp).equals(contents)) {
      runAs('rm -f ' + temp);
      throw new Error('La copia recibida no coincide con la original. Vuelve a ejecutar el comando.');
    }
    runAs('mv ' + temp + ' ' + destination);
  }
  console.log('Copia verificada en el móvil. Abre tu cuenta de Norma y pulsa «Añadir a mi cuenta».');
  execFileSync(adb, [...target, 'shell', 'am', 'start', '-n', appId + '/.MainActivity'], { stdio: 'inherit' });
}

try {
  transfer();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

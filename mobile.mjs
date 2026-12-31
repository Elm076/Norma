import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const platform = process.argv[2];
if (!['android', 'ios'].includes(platform)) throw new Error('Selecciona android o ios.');

function capacitor(command) {
  execFileSync('cap', [command, platform], { stdio: 'inherit' });
}

async function bundle() {
  const vision = 'node_modules/@mediapipe/tasks-vision';
  const vendor = 'dist/vendor';
  const modelPath = vendor + '/pose_landmarker_lite.task';
  await cp('www', 'dist', { recursive: true });
  const initialRoutines = 'dist/hevy-initial.js';
  await rm(initialRoutines, { force: true });
  const localRoutines = 'rutinas-hevy.local.json';
  const importFile = process.env.FORMA_HEVY_ROUTINES_FILE ??
    (existsSync(localRoutines) ? localRoutines : '');
  if (importFile) {
    const routines = JSON.parse(await readFile(importFile, 'utf8'));
    const indexPath = 'dist/index.html';
    const index = await readFile(indexPath, 'utf8');
    await writeFile(initialRoutines, 'globalThis.FormaInitialHevyRoutines = ' + JSON.stringify(routines) + ';\n');
    await writeFile(indexPath, index.replace('  <script defer src="app.js"></script>',
      '  <script defer src="hevy-initial.js"></script>\n  <script defer src="app.js"></script>'));
  }
  await mkdir(vendor, { recursive: true });
  await cp('node_modules/@capacitor/core/dist/index.js', vendor + '/capacitor.js');
  await cp(vision + '/vision_bundle.mjs', vendor + '/vision.js');
  await cp(vision + '/wasm', vendor + '/wasm', { recursive: true });
  if (!existsSync(modelPath)) {
    const response = await fetch('https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task');
    if (!response.ok) throw new Error('Descarga del modelo fallida. HTTP ' + response.status);
    const model = Buffer.from(await response.arrayBuffer());
    if (model.length < 1000000 || !model.includes('pose_landmarks_detector.tflite')) {
      throw new Error('El archivo descargado no contiene el modelo de pose esperado.');
    }
    await writeFile(modelPath, model);
  }
}

async function cameraPermission() {
  const android = platform === 'android';
  const file = android ? 'android/app/src/main/AndroidManifest.xml' : 'ios/App/App/Info.plist';
  const permission = android ? 'android.permission.CAMERA' : 'NSCameraUsageDescription';
  const xml = await readFile(file, 'utf8');
  if (xml.includes(permission)) return;
  const insertion = android ? xml.indexOf('<application') : xml.lastIndexOf('</dict>');
  if (insertion < 0) throw new Error('Estructura de permisos desconocida en ' + file);
  const entry = android
    ? '<uses-permission android:name="android.permission.CAMERA" />\n    '
    : '    <key>NSCameraUsageDescription</key>\n    <string>Norma usa la cámara para analizar y grabar tu serie en este dispositivo.</string>\n';
  await writeFile(file, xml.slice(0, insertion) + entry + xml.slice(insertion));
}

async function oauthDeepLink() {
  const scheme = 'app.normagym.coach';
  const legacyScheme = 'app.formagym.coach';
  const android = platform === 'android';
  const file = android ? 'android/app/src/main/AndroidManifest.xml' : 'ios/App/App/Info.plist';
  let xml = await readFile(file, 'utf8');
  if (xml.includes(legacyScheme)) {
    xml = xml.replaceAll(legacyScheme, scheme);
    await writeFile(file, xml);
  }
  if (android) {
    const stringsFile = 'android/app/src/main/res/values/strings.xml';
    if (existsSync(stringsFile)) {
      const stringsXml = await readFile(stringsFile, 'utf8');
      const updatedStrings = stringsXml.replace(
        /(<string name="custom_url_scheme">)[^<]*(<\/string>)/,
        `$1${scheme}$2`
      );
      if (updatedStrings !== stringsXml) await writeFile(stringsFile, updatedStrings);
    }
  }
  if (xml.includes(scheme)) return;
  if (android) {
    const marker = '</activity>';
    const insertion = xml.indexOf(marker);
    if (insertion < 0) throw new Error('Estructura de actividad desconocida en ' + file);
    const filter = [
      '            <intent-filter>',
      '                <action android:name="android.intent.action.VIEW" />',
      '                <category android:name="android.intent.category.DEFAULT" />',
      '                <category android:name="android.intent.category.BROWSABLE" />',
      `                <data android:scheme="${scheme}" android:host="auth-callback" />`,
      '            </intent-filter>',
      '        ',
    ].join('\n');
    await writeFile(file, xml.slice(0, insertion) + filter + xml.slice(insertion));
  } else {
    const insertion = xml.lastIndexOf('</dict>');
    if (insertion < 0) throw new Error('Estructura de URL Types desconocida en ' + file);
    const urlTypes = [
      '    <key>CFBundleURLTypes</key>',
      '    <array>',
      '        <dict>',
      '            <key>CFBundleURLName</key>',
      `            <string>${scheme}</string>`,
      '            <key>CFBundleURLSchemes</key>',
      '            <array>',
      `                <string>${scheme}</string>`,
      '            </array>',
      '        </dict>',
      '    </array>',
      '',
    ].join('\n');
    await writeFile(file, xml.slice(0, insertion) + urlTypes + xml.slice(insertion));
  }
}

async function iosPrivacyManifest() {
  const { default: xcode } = await import('xcode');
  const file = 'PrivacyInfo.xcprivacy';
  const projectPath = 'ios/App/App.xcodeproj/project.pbxproj';
  const project = xcode.project(projectPath);
  project.parseSync();
  if (!existsSync('ios/App/App/' + file)) await cp(file, 'ios/App/App/' + file);
  if (project.hasFile(file)) return;
  const group = project.findPBXGroupKey({ path: 'App' });
  if (!group) throw new Error('No se encontró el grupo App de iOS.');
  project.addResourceFile(file, { lastKnownFileType: 'text.xml' }, group);
  await writeFile(projectPath, project.writeSync({ omitEmptyValues: true }));
}

async function syncAppName() {
  const { appName } = JSON.parse(await readFile('capacitor.config.json', 'utf8'));
  if (!appName) return;
  if (platform === 'android') {
    const file = 'android/app/src/main/res/values/strings.xml';
    if (!existsSync(file)) return;
    const xml = await readFile(file, 'utf8');
    const updated = xml
      .replace(/(<string name="app_name">)[^<]*(<\/string>)/, `$1${appName}$2`)
      .replace(/(<string name="title_activity_main">)[^<]*(<\/string>)/, `$1${appName}$2`);
    if (updated !== xml) await writeFile(file, updated);
  } else if (platform === 'ios') {
    const file = 'ios/App/App/Info.plist';
    if (!existsSync(file)) return;
    const xml = await readFile(file, 'utf8');
    const updated = xml.replace(
      /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/,
      `$1${appName}$2`
    );
    if (updated !== xml) await writeFile(file, updated);
  }
}

async function iosGoogleSignIn() {
  if (platform !== 'ios') return;
  const plistPath = 'ios/App/App/Info.plist';
  const cfgPath = 'www/supabase-config.js';
  if (!existsSync(plistPath) || !existsSync(cfgPath)) return;
  const cfgSrc = await readFile(cfgPath, 'utf8');
  const match = cfgSrc.match(/googleIosClientId\s*:\s*['"]([^'"]+)['"]/);
  const clientId = match?.[1]?.trim() || '';
  if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) return;
  const reversed = clientId.split('.').reverse().join('.');
  let xml = await readFile(plistPath, 'utf8');
  let changed = false;
  if (xml.includes('<key>GIDClientID</key>')) {
    const next = xml.replace(
      /(<key>GIDClientID<\/key>\s*<string>)[^<]*(<\/string>)/,
      `$1${clientId}$2`
    );
    if (next !== xml) {
      xml = next;
      changed = true;
    }
  } else {
    const insertion = xml.lastIndexOf('</dict>');
    if (insertion >= 0) {
      const entry = `    <key>GIDClientID</key>\n    <string>${clientId}</string>\n`;
      xml = xml.slice(0, insertion) + entry + xml.slice(insertion);
      changed = true;
    }
  }
  if (!xml.includes(`<string>${reversed}</string>`)) {
    const urlTypesMatch = xml.match(/<key>CFBundleURLTypes<\/key>\s*<array>/);
    if (urlTypesMatch) {
      const idx = urlTypesMatch.index + urlTypesMatch[0].length;
      const entry = [
        '',
        '        <dict>',
        '            <key>CFBundleURLSchemes</key>',
        '            <array>',
        `                <string>${reversed}</string>`,
        '            </array>',
        '        </dict>',
      ].join('\n');
      xml = xml.slice(0, idx) + entry + xml.slice(idx);
      changed = true;
    }
  }
  if (changed) await writeFile(plistPath, xml);
}

async function syncAndroidBrandIcon() {
  if (platform !== 'android') return;
  const resDir = 'android/app/src/main/res';
  if (!existsSync(resDir)) return;
  const bgFile = resDir + '/values/ic_launcher_background.xml';
  await writeFile(bgFile, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#111214</color>\n</resources>\n');
  const fgDir = resDir + '/drawable';
  await mkdir(fgDir, { recursive: true });
  const fgXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"',
    '    android:width="108dp"',
    '    android:height="108dp"',
    '    android:viewportWidth="108"',
    '    android:viewportHeight="108">',
    '    <group',
    '        android:translateX="26"',
    '        android:translateY="26"',
    '        android:scaleX="1.4"',
    '        android:scaleY="1.4">',
    '        <path',
    '            android:fillColor="#FFFFFF"',
    '            android:pathData="M6,34V6h7.8l7,10.4l-4.7,3.2l-3,-4.5V34H6zM34,6v28h-7.8l-7,-10.4l4.7,-3.2l3,4.5V6H34z" />',
    '    </group>',
    '</vector>',
    '',
  ].join('\n');
  await writeFile(fgDir + '/ic_launcher_foreground.xml', fgXml);
  const adaptiveXml = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">',
    '    <background android:drawable="@color/ic_launcher_background"/>',
    '    <foreground android:drawable="@drawable/ic_launcher_foreground"/>',
    '    <monochrome android:drawable="@drawable/ic_launcher_foreground"/>',
    '</adaptive-icon>',
    '',
  ].join('\n');
  const anydpi = resDir + '/mipmap-anydpi-v26';
  await mkdir(anydpi, { recursive: true });
  await writeFile(anydpi + '/ic_launcher.xml', adaptiveXml);
  await writeFile(anydpi + '/ic_launcher_round.xml', adaptiveXml);
}

await bundle();
if (!existsSync(platform)) capacitor('add');
await syncAppName();
await syncAndroidBrandIcon();
await cameraPermission();
await oauthDeepLink();
if (platform === 'ios') {
  await iosGoogleSignIn();
  await iosPrivacyManifest();
}
capacitor('sync');

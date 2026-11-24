const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const android = path.resolve(__dirname, '../apps/android/android');
const properties = path.join(android, 'local.properties');
const localSdk = fs.existsSync(properties)
  ? fs.readFileSync(properties, 'utf8').match(/^sdk\.dir\s*=\s*(.+)$/m)?.[1].trim().replace(/\\:/g, ':').replace(/\\\\/g, '\\')
  : undefined;
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || localSdk;
const avd = process.argv[2] || 'MarketMonitor_API36';

function main() {
  if (!sdk) throw new Error('请设置 ANDROID_HOME，或在 apps/android/android/local.properties 中配置 sdk.dir。');
  const emulator = path.resolve(android, sdk, 'emulator', process.platform === 'win32' ? 'emulator.exe' : 'emulator');
  if (!fs.existsSync(emulator)) throw new Error('Android Emulator 尚未安装，请通过 SDK Manager 安装 emulator 组件。');
  const listed = spawnSync(emulator, ['-list-avds'], { encoding: 'utf8', windowsHide: true });
  if (listed.error || listed.status !== 0) throw new Error('无法读取 Android 虚拟设备列表。');
  if (!listed.stdout.split(/\r?\n/).map(line => line.trim()).includes(avd)) throw new Error(`未找到虚拟设备 ${avd}。`);
  const acceleration = spawnSync(emulator, ['-accel-check'], { encoding: 'utf8', windowsHide: true });
  if (acceleration.error || acceleration.status !== 0) throw new Error('Android 模拟器硬件加速尚不可用，请检查虚拟化与 WHPX 配置。');
  const output = path.resolve(__dirname, '../output');
  fs.mkdirSync(output, { recursive: true });
  const logPath = path.join(output, 'android-emulator.log');
  const log = fs.openSync(logPath, 'a');
  console.log(`启动 Android 模拟器：${avd}（不编译或安装 APK）`);
  console.log(`启动日志：${logPath}`);
  const child = spawn(emulator, ['-avd', avd, '-timezone', 'Asia/Shanghai', '-no-boot-anim'], {
    stdio: ['ignore', log, log], windowsHide: true, env: { ...process.env, ANDROID_HOME: path.resolve(android, sdk) },
  });
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', code => { process.exitCode = code ?? 1; });
  child.on('close', () => fs.closeSync(log));
}

try { main(); }
catch (error) { console.error(error.message); process.exitCode = 1; }

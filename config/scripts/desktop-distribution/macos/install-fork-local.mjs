import { execFileSync } from 'node:child_process'
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { getLocalBuildIdentity } from './build-mac-local.mjs'

function parseArgs(argv) {
  let skipBuild = false
  let skipTypecheck = false
  let quiet = false
  let arch = process.arch === 'x64' ? 'x64' : 'arm64'
  let targetApp = '/Applications/Orca Fork.app'

  for (const arg of argv) {
    if (arg === '--skip-build') {
      skipBuild = true
    } else if (arg === '--skip-typecheck') {
      skipTypecheck = true
    } else if (arg === '--quiet' || arg === '-q') {
      quiet = true
    } else if (arg.startsWith('--arch=')) {
      const value = arg.slice('--arch='.length)
      if (value !== 'arm64' && value !== 'x64') {
        throw new Error(`Unsupported --arch value: ${value}`)
      }
      arch = value
    } else if (arg.startsWith('--target=')) {
      targetApp = arg.slice('--target='.length)
    }
  }

  return { arch, quiet, skipBuild, skipTypecheck, targetApp }
}

function run(command, args, env, logFile) {
  if (!logFile) {
    execFileSync(command, args, { env, stdio: 'inherit' })
    return
  }

  const fd = openSync(logFile, 'a')
  try {
    execFileSync(command, args, { env, stdio: ['ignore', fd, fd] })
  } catch (error) {
    closeSync(fd)
    const tail = readFileSync(logFile, 'utf8').trim().split('\n').slice(-40).join('\n')
    console.error(`[install:mac:fork] FAILED: ${command} ${args.join(' ')}`)
    console.error(`[install:mac:fork] Full log: ${logFile}`)
    if (tail) {
      console.error(tail)
    }
    throw error
  }
  closeSync(fd)
}

const LSREGISTER_PATH =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'

function runLsregister(args, env, logFile) {
  if (!existsSync(LSREGISTER_PATH)) {
    return
  }
  try {
    run(LSREGISTER_PATH, args, env, logFile)
  } catch {
    // LaunchServices registration is best-effort; never fail an install if lsregister exits non-zero.
  }
}

function readPlist(plistPath, key) {
  return execFileSync('plutil', ['-extract', key, 'raw', plistPath], {
    encoding: 'utf8'
  }).trim()
}

function main() {
  if (process.platform !== 'darwin') {
    throw new Error('install:mac:fork is only supported on macOS.')
  }

  const startedAt = performance.now()
  const { arch, quiet, skipBuild, skipTypecheck, targetApp } = parseArgs(process.argv.slice(2))
  const identity = getLocalBuildIdentity()
  const logFile = quiet ? join(tmpdir(), `orca-fork-install-${identity.commit}.log`) : null
  if (logFile) {
    writeFileSync(logFile, `[install:mac:fork] ${identity.version}\n`)
  }

  const env = {
    ...process.env,
    ORCA_LOCAL_APP_ID: process.env.ORCA_LOCAL_APP_ID || 'com.stablyai.orca.dev.local',
    ORCA_COMPUTER_MACOS_BUNDLE_ID:
      process.env.ORCA_COMPUTER_MACOS_BUNDLE_ID || 'com.stablyai.orca.dev.local.computer-use',
    CSC_NAME: process.env.CSC_NAME || 'Reins Local Signing',
    // Local self-signed installs skip Apple's remote timestamp server (saves ~3 min of network roundtrips).
    ORCA_LOCAL_SIGN_NO_TIMESTAMP: process.env.ORCA_LOCAL_SIGN_NO_TIMESTAMP || '1',
    ORCA_BUILD_COMMIT: identity.commit,
    ORCA_LOCAL_BUILD_VERSION: identity.version
  }

  if (!quiet) {
    console.log(`[install:mac:fork] ${identity.version} (arch=${arch}, skipBuild=${skipBuild})`)
  }

  if (!skipBuild) {
    run('pnpm', ['run', skipTypecheck ? 'build:desktop:assets' : 'build:desktop'], env, logFile)
    run('pnpm', ['run', 'build:native'], env, logFile)
    run('pnpm', ['run', 'ensure:electron-runtime'], env, logFile)
  }

  // Host-arch unpacked .app only: avoids cross-arch builds and DMG/ZIP compression.
  run(
    'pnpm',
    [
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      'dir',
      `--${arch}`
    ],
    env,
    logFile
  )

  const appSource = resolve(arch === 'arm64' ? 'dist/mac-arm64/Orca.app' : 'dist/mac/Orca.app')
  const stagingApp = `${targetApp}.staging`
  const previousApp = `${targetApp}.old`

  rmSync(stagingApp, { recursive: true, force: true })
  rmSync(previousApp, { recursive: true, force: true })
  run('ditto', [appSource, stagingApp], env, logFile)

  const hadExisting = existsSync(targetApp)
  if (hadExisting) {
    run('mv', [targetApp, previousApp], env, logFile)
  }
  try {
    run('mv', [stagingApp, targetApp], env, logFile)
  } catch (error) {
    if (hadExisting && existsSync(previousApp) && !existsSync(targetApp)) {
      run('mv', [previousApp, targetApp], env, logFile)
    }
    throw error
  }
  rmSync(previousApp, { recursive: true, force: true })

  // Unregister and remove unpacked dist/ bundles so Spotlight/LaunchServices only ever launch targetApp.
  for (const staleBundle of new Set([
    appSource,
    resolve('dist/mac-arm64/Orca.app'),
    resolve('dist/mac/Orca.app'),
    resolve('dist/fork/mac-arm64/Orca.app'),
    resolve('dist/fork/mac/Orca.app')
  ])) {
    if (staleBundle !== resolve(targetApp) && existsSync(staleBundle)) {
      runLsregister(['-u', staleBundle], env, logFile)
      rmSync(staleBundle, { recursive: true, force: true })
    }
  }

  run('codesign', ['--verify', '--deep', '--strict', targetApp], env, logFile)
  runLsregister(['-f', targetApp], env, logFile)

  const plistPath = `${targetApp}/Contents/Info.plist`
  const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1)
  console.log(`[install:mac:fork] Installed ${targetApp} in ${elapsedSec}s`)
  console.log(`  Bundle ID:    ${readPlist(plistPath, 'CFBundleIdentifier')}`)
  console.log(`  Display Name: ${readPlist(plistPath, 'CFBundleDisplayName')}`)
  console.log(`  Version:      ${readPlist(plistPath, 'CFBundleShortVersionString')}`)
  if (logFile) {
    console.log(`  Log:          ${logFile}`)
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  main()
}

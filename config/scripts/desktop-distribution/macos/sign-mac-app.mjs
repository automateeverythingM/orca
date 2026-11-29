import { createRequire } from 'node:module'

// serve-sim launches these with `simctl spawn`, whose DYLD_ROOT_PATH the hardened runtime drops (#40509).
const IOS_SIMULATOR_HELPER_PATHS = [
  '/node_modules/serve-sim/dist/simduo/serve-sim-duo-hid',
  '/node_modules/serve-sim/dist/simax/serve-sim-ax-settings'
]
const IOS_SIMULATOR_HELPER_ENTITLEMENTS = ['com.apple.security.cs.allow-dyld-environment-variables']

export function signMacApp(options, { sign, retry }) {
  const skipTimestamp =
    process.env.ORCA_MAC_RELEASE !== '1' && process.env.ORCA_LOCAL_SIGN_NO_TIMESTAMP === '1'
  const optionsForFile = (filePath, context) => {
    const fileOptions = options.optionsForFile?.(filePath, context)
    const withTimestamp = skipTimestamp ? { ...fileOptions, timestamp: 'none' } : fileOptions
    return IOS_SIMULATOR_HELPER_PATHS.some((helperPath) => filePath.endsWith(helperPath))
      ? { ...withTimestamp, entitlements: IOS_SIMULATOR_HELPER_ENTITLEMENTS }
      : withTimestamp
  }
  // A custom signer bypasses electron-builder's retry wrapper.
  return retry(
    () =>
      sign({
        ...options,
        ...(skipTimestamp ? { timestamp: 'none' } : {}),
        optionsForFile,
        batchCodesignCalls: true
      }),
    {
      retries: 3,
      interval: 5000,
      backoff: 5000
    }
  )
}

export default async function sign(options) {
  const { sign: signApplication } = await import('@electron/osx-sign')
  const builderRequire = createRequire(createRequire(import.meta.url).resolve('electron-builder'))
  const require = createRequire(builderRequire.resolve('app-builder-lib'))
  const { retry } = require('builder-util')
  const started = performance.now()
  await signMacApp(options, { sign: signApplication, retry })
  console.log(
    `[mac-sign] batched signing completed in ${Math.round(performance.now() - started)}ms`
  )
}

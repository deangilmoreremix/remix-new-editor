#!/usr/bin/env node
/**
 * Runs a command while holding the machine-wide browser lock (one Chromium at a time):
 *   node scripts/speech-live/audio-stretch-rnnoise/run-locked.mjs <owner> -- <command...>
 */
import { spawn } from 'node:child_process'
import { withBrowserLock } from '../browserLock.mjs'

const argv = process.argv.slice(2)
const sep = argv.indexOf('--')
const owner = argv[0]
const cmd = argv.slice(sep + 1)
if (sep < 1 || !cmd.length) { console.error('usage: run-locked.mjs <owner> -- <command...>'); process.exit(2) }
const code = await withBrowserLock(owner, () => new Promise((resolve) => {
  const p = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', env: process.env })
  p.on('exit', (c) => resolve(c ?? 1))
}))
process.exit(code)

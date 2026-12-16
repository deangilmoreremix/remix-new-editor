/* global process */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vb-mf-'))
process.env.VIDBEE_DOWNLOAD_DIR = path.join(root, 'dl')
delete process.env.VIDBEE_DATA_DIR
process.env.HOME = root

test('private data inside the download dir is not served', async () => {
  const { resolveReadableMediaFile } = await import('../src/lib/managed-files.ts')
  const { apiDataDir, apiDefaultDownloadDir } = await import('../src/lib/api-paths.ts')
  fs.mkdirSync(apiDefaultDownloadDir, { recursive: true })
  const media = path.join(apiDefaultDownloadDir, 'a.mp4')
  fs.writeFileSync(media, 'x')
  const secret = path.join(apiDataDir, 'ai-settings.json')
  fs.mkdirSync(apiDataDir, { recursive: true })
  fs.writeFileSync(secret, '{"apiKey":"sk"}')
  assert.equal(await resolveReadableMediaFile(media), media)
  assert.equal(await resolveReadableMediaFile(secret), null)
})

// [host patch] Per-user isolation: each user's API only serves, deletes and transcribes files in its own download folder.
test("another user's files are never served, even through a symlink or .. (host-lockdown.ts)", async () => {
  const { resolveReadableMediaFile, resolveReadableMediaFileSync } = await import('../src/lib/managed-files.ts')
  const { apiDefaultDownloadDir } = await import('../src/lib/api-paths.ts')
  fs.mkdirSync(apiDefaultDownloadDir, { recursive: true })
  const otherUser = path.join(root, 'other-user', 'downloads')
  fs.mkdirSync(otherUser, { recursive: true })
  const theirs = path.join(otherUser, 'theirs.mp4')
  fs.writeFileSync(theirs, 'x')
  const link = path.join(apiDefaultDownloadDir, 'looks-mine.mp4')
  fs.symlinkSync(theirs, link)
  for (const candidate of [theirs, link, path.join(apiDefaultDownloadDir, '..', 'other-user', 'downloads', 'theirs.mp4')]) {
    assert.equal(await resolveReadableMediaFile(candidate), null, candidate)
    assert.equal(resolveReadableMediaFileSync(candidate), null, candidate)
  }
})

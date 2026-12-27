import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkForAppUpdate,
  compareVersions,
  extractApkDownloadUrl,
  normalizeGithubRepo,
  parseVersionTuple,
} from './appUpdate';

test('normalizeGithubRepo parses slugs and full GitHub URLs', () => {
  assert.equal(normalizeGithubRepo('user/aptechka'), 'user/aptechka');
  assert.equal(normalizeGithubRepo('https://github.com/user/aptechka.git'), 'user/aptechka');
  assert.equal(normalizeGithubRepo('https://github.com/user/aptechka/releases'), 'user/aptechka');
  assert.equal(normalizeGithubRepo('invalid value'), '');
});

test('parseVersionTuple and compareVersions handle v-prefixes and monotonic build numbers', () => {
  assert.deepEqual(parseVersionTuple('v1.0.12'), [1, 0, 12]);
  assert.equal(compareVersions('1.0.12', '1.0.2'), 1);
  assert.equal(compareVersions('1.0.2', '1.0.12'), -1);
  assert.equal(compareVersions('v1.0.5', '1.0.5'), 0);
});

test('extractApkDownloadUrl picks .apk asset or falls back to latest release download URL', () => {
  const fromAsset = extractApkDownloadUrl(
    {
      assets: [
        { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt' },
        { name: 'aptechka-android.apk', browser_download_url: 'https://example.com/aptechka-android.apk' },
      ],
    },
    'user/aptechka',
  );
  assert.equal(fromAsset, 'https://example.com/aptechka-android.apk');

  const fallback = extractApkDownloadUrl({ assets: [] }, 'user/aptechka');
  assert.equal(fallback, 'https://github.com/user/aptechka/releases/latest/download/aptechka-android.apk');
});

test('checkForAppUpdate detects newer APK release from mocked GitHub API response', async () => {
  const mockFetch = (async () =>
    ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v1.0.25',
        html_url: 'https://github.com/demo/aptechka/releases/tag/v1.0.25',
        assets: [
          {
            name: 'aptechka-android.apk',
            browser_download_url: 'https://github.com/demo/aptechka/releases/download/v1.0.25/aptechka-android.apk',
          },
        ],
      }),
    }) as Response) as unknown as typeof fetch;

  const result = await checkForAppUpdate('demo/aptechka', mockFetch);
  assert.equal(result.status, 'update_available');
  assert.equal(result.latestVersion, '1.0.25');
  assert.equal(
    result.downloadUrl,
    'https://github.com/demo/aptechka/releases/download/v1.0.25/aptechka-android.apk',
  );
});

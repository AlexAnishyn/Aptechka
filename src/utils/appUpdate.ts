export interface AppVersionInfo {
  version: string;
  buildNumber: number;
  githubRepo: string;
}

export interface UpdateCheckResult {
  status: 'update_available' | 'up_to_date' | 'no_repo' | 'error';
  currentVersion: string;
  latestVersion?: string;
  downloadUrl?: string;
  releaseUrl?: string;
  publishedAt?: string;
  message: string;
}

const REPO_STORAGE_KEY = 'aptechka_github_repo_v1';

export function getAppVersionInfo(): AppVersionInfo {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
  const version = (env.VITE_APP_VERSION || '1.0.0').trim();
  const buildRaw = Number(env.VITE_APP_BUILD_NUMBER || '0');
  const buildNumber = Number.isFinite(buildRaw) && buildRaw > 0 ? Math.floor(buildRaw) : parseVersionTuple(version)[2] || 0;
  const envRepo = normalizeGithubRepo(env.VITE_GITHUB_REPO || '');
  let storedRepo = '';
  try {
    if (typeof localStorage !== 'undefined') {
      storedRepo = normalizeGithubRepo(localStorage.getItem(REPO_STORAGE_KEY) || '');
    }
  } catch {
    storedRepo = '';
  }
  return {
    version,
    buildNumber,
    githubRepo: envRepo || storedRepo,
  };
}

export function saveGithubRepoOverride(repoInput: string): string {
  const normalized = normalizeGithubRepo(repoInput);
  try {
    if (typeof localStorage !== 'undefined') {
      if (normalized) {
        localStorage.setItem(REPO_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(REPO_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

/**
 * Accepts either "owner/repo" or full GitHub URL "https://github.com/owner/repo(.git)".
 */
export function normalizeGithubRepo(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2].replace(/\.git$/i, '')}`;
  }
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2].replace(/\.git$/i, '')}`;
  }
  return '';
}

export function parseVersionTuple(versionStr: string): [number, number, number] {
  const cleaned = (versionStr || '').trim().replace(/^v/i, '');
  const parts = cleaned.split('.').map((p) => {
    const num = Number.parseInt(p.replace(/[^\d]/g, ''), 10);
    return Number.isFinite(num) ? num : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

/**
 * Returns 1 if `a > b`, -1 if `a < b`, 0 if equal.
 */
export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const ta = parseVersionTuple(a);
  const tb = parseVersionTuple(b);
  for (let i = 0; i < 3; i += 1) {
    if (ta[i] > tb[i]) return 1;
    if (ta[i] < tb[i]) return -1;
  }
  return 0;
}

export interface GitHubReleaseLike {
  tag_name?: string;
  name?: string;
  html_url?: string;
  published_at?: string;
  assets?: Array<{
    name?: string;
    browser_download_url?: string;
  }>;
}

export function extractApkDownloadUrl(release: GitHubReleaseLike, repo: string): string {
  const apkAsset = (release.assets || []).find(
    (a) => typeof a.browser_download_url === 'string' && /\.apk$/i.test(a.name || a.browser_download_url),
  );
  if (apkAsset?.browser_download_url) {
    return apkAsset.browser_download_url;
  }
  return `https://github.com/${repo}/releases/latest/download/aptechka-android.apk`;
}

export async function checkForAppUpdate(
  repoOverride?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<UpdateCheckResult> {
  const info = getAppVersionInfo();
  const repo = normalizeGithubRepo(repoOverride ?? info.githubRepo);

  if (!repo) {
    return {
      status: 'no_repo',
      currentVersion: info.version,
      message: 'Укажите адрес GitHub-репозитория (например, user/aptechka), чтобы проверять свежие APK.',
    };
  }

  try {
    const resp = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (resp.status === 404) {
      return {
        status: 'error',
        currentVersion: info.version,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: 'Релиз с APK пока не найден (или репозиторий закрытый). Скачайте первую сборку из вкладки Releases / Actions.',
      };
    }

    if (!resp.ok) {
      return {
        status: 'error',
        currentVersion: info.version,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: `Не удалось проверить обновления (код ${resp.status}). Проверьте подключение к интернету.`,
      };
    }

    const release = (await resp.json()) as GitHubReleaseLike;
    const latestTag = (release.tag_name || release.name || '').trim();
    const latestVersion = latestTag.replace(/^v/i, '') || info.version;
    const downloadUrl = extractApkDownloadUrl(release, repo);
    const releaseUrl = release.html_url || `https://github.com/${repo}/releases/latest`;

    if (compareVersions(latestVersion, info.version) > 0) {
      return {
        status: 'update_available',
        currentVersion: info.version,
        latestVersion,
        downloadUrl,
        releaseUrl,
        publishedAt: release.published_at,
        message: `Доступна новая версия ${latestVersion}. Нажмите, чтобы скачать и обновить поверх текущей без потери данных.`,
      };
    }

    return {
      status: 'up_to_date',
      currentVersion: info.version,
      latestVersion,
      downloadUrl,
      releaseUrl,
      publishedAt: release.published_at,
      message: `У вас установлена актуальная версия (${info.version}).`,
    };
  } catch {
    return {
      status: 'error',
      currentVersion: info.version,
      releaseUrl: `https://github.com/${repo}/releases`,
      message: 'Нет связи с GitHub. Проверьте интернет или обновите позже.',
    };
  }
}

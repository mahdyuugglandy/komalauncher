import type { ContentKind, DiscoveredProject, MinecraftVersionItem, VersionType } from '../types/launcher';
import { FALLBACK_VERSIONS, KOMA_CLIENT_VERSION } from '../data/defaults';

interface MojangManifestResponse {
  versions: Array<{
    id: string;
    type: string;
    releaseTime: string;
    url: string;
  }>;
}

interface ModrinthSearchResponse {
  hits: Array<{
    project_id: string;
    slug: string;
    title: string;
    author: string;
    description: string;
    downloads: number;
    follows: number;
    date_modified: string;
    categories: string[];
    icon_url?: string;
    versions?: string[];
    project_type: string;
  }>;
}

const FALLBACK_DISCOVERY: Record<ContentKind, DiscoveredProject[]> = {
  mod: [
    {
      id: 'mod-sodium',
      slug: 'sodium',
      title: 'Sodium',
      author: 'jellysquid3',
      description: 'The fastest and most compatible rendering optimization mod for Minecraft.',
      downloads: 48200000,
      follows: 92000,
      updated: '2025-01-12',
      categories: ['optimization', 'fabric'],
      versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
      loaders: ['fabric', 'neoforge', 'quilt'],
      projectType: 'mod',
    },
    {
      id: 'mod-fabric-api',
      slug: 'fabric-api',
      title: 'Fabric API',
      author: 'modmuss50',
      description: 'Essential lightweight hook layer required by most Fabric mods.',
      downloads: 72500000,
      follows: 84000,
      updated: '2025-02-01',
      categories: ['library', 'fabric'],
      versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
      loaders: ['fabric'],
      projectType: 'mod',
    },
    {
      id: 'mod-create',
      slug: 'create',
      title: 'Create',
      author: 'simibubi',
      description: 'Aesthetic mechanical engineering, contraptions, trains, and automation.',
      downloads: 29400000,
      follows: 63000,
      updated: '2024-12-22',
      categories: ['technology', 'forge', 'neoforge'],
      versions: ['1.21.1', '1.20.1', '1.19.2'],
      loaders: ['forge', 'neoforge'],
      projectType: 'mod',
    },
  ],
  modpack: [
    {
      id: 'mp-fo',
      slug: 'fabulously-optimized',
      title: 'Fabulously Optimized',
      author: 'robotkoer',
      description: 'Supercharged Fabric modpack with smooth FPS, shaders, and controller support.',
      downloads: 12900000,
      follows: 41000,
      updated: '2025-01-20',
      categories: ['optimization', 'lightweight'],
      versions: ['1.21.4', '1.21.1', '1.20.4'],
      loaders: ['fabric'],
      projectType: 'modpack',
    },
    {
      id: 'mp-prominence',
      slug: 'prominence-2-rpg',
      title: 'Prominence II: Hasturian Era',
      author: 'LunaPixelStudios',
      description: 'Action RPG campaign with custom bosses, talent trees, and quests.',
      downloads: 4800000,
      follows: 19200,
      updated: '2025-01-18',
      categories: ['adventure', 'rpg'],
      versions: ['1.20.1'],
      loaders: ['fabric'],
      projectType: 'modpack',
    },
  ],
  resourcepack: [
    {
      id: 'rp-fresh',
      slug: 'fresh-animations',
      title: 'Fresh Animations',
      author: 'FreshLX',
      description: 'Dynamic creature animations giving mobs expressive movement.',
      downloads: 18500000,
      follows: 38000,
      updated: '2025-01-10',
      categories: ['themed', 'realistic'],
      versions: ['1.21.4', '1.21.1', '1.20.4'],
      loaders: ['vanilla'],
      projectType: 'resourcepack',
    },
  ],
  shader: [
    {
      id: 'sh-bsl',
      slug: 'bsl-shaders',
      title: 'BSL Shaders',
      author: 'capttatsu',
      description: 'Clean real-time shadows, volumetric light, and customizable color grading.',
      downloads: 24700000,
      follows: 52000,
      updated: '2025-01-05',
      categories: ['atmosphere', 'realistic'],
      versions: ['1.21.4', '1.21.1', '1.20.4'],
      loaders: ['iris', 'optifine'],
      projectType: 'shader',
    },
    {
      id: 'sh-complementary',
      slug: 'complementary-reimagined',
      title: 'Complementary Reimagined',
      author: 'EminGT',
      description: 'Stunning lighting that keeps Minecraft’s iconic visual identity intact.',
      downloads: 29100000,
      follows: 61000,
      updated: '2025-01-14',
      categories: ['vanilla-like', 'atmosphere'],
      versions: ['1.21.4', '1.21.1', '1.20.4'],
      loaders: ['iris', 'optifine'],
      projectType: 'shader',
    },
  ],
};

function mapVersionType(raw: string): VersionType {
  if (raw === 'release') return 'release';
  if (raw === 'snapshot') return 'snapshot';
  if (raw === 'old_beta') return 'old_beta';
  if (raw === 'old_alpha') return 'old_alpha';
  return 'rc';
}

export async function fetchMinecraftVersions(): Promise<{
  versions: MinecraftVersionItem[];
  source: 'live' | 'cached';
}> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as MojangManifestResponse;
    const versions: MinecraftVersionItem[] = [
      KOMA_CLIENT_VERSION,
      ...data.versions
        .filter((v) => v.id !== KOMA_CLIENT_VERSION.id)
        .map((v) => ({
          id: v.id,
          type: mapVersionType(v.type),
          releaseTime: v.releaseTime.slice(0, 10),
          url: v.url,
          installed: false,
        })),
    ];
    return { versions, source: 'live' };
  } catch {
    return {
      versions: [
        KOMA_CLIENT_VERSION,
        ...FALLBACK_VERSIONS.filter((v) => v.id !== KOMA_CLIENT_VERSION.id),
      ],
      source: 'cached',
    };
  }
}

export async function searchModrinthProjects(
  kind: ContentKind,
  query: string,
  sort: 'relevance' | 'downloads' | 'follows' | 'updated',
  filter?: { mcVersion?: string; loader?: string }
): Promise<{
  items: DiscoveredProject[];
  source: 'live' | 'cached';
  error?: string;
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8500);
  try {
    const facetGroups: string[][] = [[`project_type:${kind}`]];
    const mcVer = filter?.mcVersion?.trim();
    if (mcVer && mcVer.toLowerCase() !== 'any') {
      // KOMA Client 1.8.9 is based on Minecraft 1.8.9
      const normalizedMc = mcVer.toLowerCase().includes('1.8.9') && mcVer.toLowerCase().includes('koma')
        ? '1.8.9'
        : mcVer;
      facetGroups.push([`versions:${normalizedMc}`]);
    }
    const ldr = filter?.loader?.trim().toLowerCase();
    if ((kind === 'mod' || kind === 'modpack') && ldr && ldr !== 'vanilla' && ldr !== 'any') {
      facetGroups.push([`categories:${ldr}`]);
    }
    const facets = JSON.stringify(facetGroups);
    const url = new URL('https://api.modrinth.com/v2/search');
    url.searchParams.set('query', query.trim());
    url.searchParams.set('facets', facets);
    url.searchParams.set('index', sort);
    url.searchParams.set('limit', '18');

    const res = await fetch(url.toString(), {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ModrinthSearchResponse;

    const items: DiscoveredProject[] = (data.hits || []).map((hit) => ({
      id: hit.project_id,
      slug: hit.slug,
      title: hit.title,
      author: hit.author,
      description: hit.description,
      downloads: hit.downloads,
      follows: hit.follows,
      updated: hit.date_modified.slice(0, 10),
      categories: hit.categories.slice(0, 3),
      iconUrl: hit.icon_url,
      versions: (hit.versions || []).slice(-5),
      loaders: hit.categories.filter((c) =>
        ['fabric', 'forge', 'neoforge', 'quilt', 'iris', 'optifine'].includes(c)
      ),
      projectType: kind,
    }));

    return { items, source: 'live' };
  } catch (err) {
    const base = FALLBACK_DISCOVERY[kind];
    const q = query.trim().toLowerCase();
    const filtered = q
      ? base.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.description.toLowerCase().includes(q) ||
            item.author.toLowerCase().includes(q)
        )
      : base;
    return {
      items: filtered,
      source: 'cached',
      error: err instanceof Error ? err.message : 'Network error',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export function recommendJavaForVersion(mcVersion: string): { major: number; label: string } {
  const clean = (mcVersion || '').trim().toLowerCase();
  if (
    (clean.includes('koma-client') && clean.includes('1.8.9')) ||
    clean.startsWith('a1.') ||
    clean.startsWith('b1.') ||
    clean.startsWith('c0.') ||
    clean.startsWith('rd-') ||
    clean.startsWith('inf-') ||
    clean.startsWith('in-')
  ) {
    return { major: 8, label: 'Java 8' };
  }
  const yearMatch = clean.match(/^(\d{2,})\./);
  if (yearMatch && Number(yearMatch[1]) >= 26) {
    return { major: 25, label: 'Java 25' };
  }
  const match = clean.match(/^1\.(\d+)(?:\.(\d+))?/);
  if (!match) return { major: 25, label: 'Java 25' };
  const minor = Number(match[1]);
  const patch = Number(match[2] || 0);
  if (minor > 20 || (minor === 20 && patch >= 5)) {
    return { major: 21, label: 'Java 21 LTS' };
  }
  if (minor >= 17) {
    return { major: 17, label: 'Java 17 LTS' };
  }
  return { major: 8, label: 'Java 8' };
}

export function formatDownloads(count?: number): string {
  if (!count) return '—';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export interface ResolvedModrinthFile {
  projectId: string;
  versionId: string;
  versionNumber: string;
  fileName: string;
  url: string;
  sizeBytes: number;
  sha1: string;
  sha512: string;
  loaders: string[];
  gameVersions: string[];
}

export interface ModrinthVersionOption {
  id: string;
  versionNumber: string;
  versionType: 'release' | 'beta' | 'alpha' | string;
  gameVersions: string[];
  loaders: string[];
  fileName: string;
  sizeBytes: number;
  datePublished: string;
  compatible: boolean;
}

interface ModrinthRawVersion {
  id: string;
  project_id?: string;
  version_number: string;
  version_type?: string;
  date_published?: string;
  loaders?: string[];
  game_versions?: string[];
  files?: Array<{
    primary?: boolean;
    filename: string;
    url: string;
    size?: number;
    hashes?: { sha1?: string; sha512?: string };
  }>;
}

function normalizeMcFilter(mcVersion?: string): string {
  const clean = (mcVersion || '').trim();
  if (clean.toLowerCase().includes('koma') && clean.toLowerCase().includes('1.8.9')) {
    return '1.8.9';
  }
  return clean;
}

/**
 * Fetches available Modrinth versions for a project, sorting compatible latest releases first.
 */
export async function fetchModrinthProjectVersions(
  projectId: string,
  kind: ContentKind,
  mcVersion?: string,
  loader?: string
): Promise<ModrinthVersionOption[]> {
  try {
    const base = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version`;
    const normMc = normalizeMcFilter(mcVersion);
    const normLoader = (loader || '').trim().toLowerCase();
    const filterLoader =
      (kind === 'mod' || kind === 'modpack') && normLoader && normLoader !== 'vanilla' && normLoader !== 'any'
        ? normLoader
        : '';

    const res = await fetch(base, { cache: 'no-store' });
    if (!res.ok) return [];
    const raw = (await res.json()) as ModrinthRawVersion[];
    if (!Array.isArray(raw)) return [];

    const options: ModrinthVersionOption[] = raw
      .filter((v) => Array.isArray(v.files) && v.files.length > 0)
      .map((v) => {
        const files = v.files || [];
        const primary = files.find((f) => f.primary) || files[0];
        const gvs = v.game_versions || [];
        const ldrs = (v.loaders || []).map((l) => l.toLowerCase());
        const mcOk = !normMc || gvs.includes(normMc);
        const ldrOk = !filterLoader || ldrs.includes(filterLoader);
        return {
          id: v.id,
          versionNumber: v.version_number,
          versionType: v.version_type || 'release',
          gameVersions: gvs,
          loaders: v.loaders || [],
          fileName: primary.filename,
          sizeBytes: Number(primary.size || 0),
          datePublished: (v.date_published || '').slice(0, 10),
          compatible: mcOk && ldrOk,
        };
      });

    const typeRank = (t: string) => (t === 'release' ? 0 : t === 'beta' ? 1 : 2);
    options.sort((a, b) => {
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
      const tr = typeRank(a.versionType) - typeRank(b.versionType);
      if (tr !== 0) return tr;
      return b.datePublished.localeCompare(a.datePublished);
    });
    return options.slice(0, 40);
  } catch {
    return [];
  }
}

export async function resolveModrinthVersion(
  projectId: string,
  kind: ContentKind,
  mcVersion: string,
  loader: string,
  preferredVersionId?: string
): Promise<ResolvedModrinthFile | null> {
  try {
    let chosen: ModrinthRawVersion | null = null;
    if (preferredVersionId && preferredVersionId.trim()) {
      const vRes = await fetch(
        `https://api.modrinth.com/v2/version/${encodeURIComponent(preferredVersionId.trim())}`,
        { cache: 'no-store' }
      );
      if (vRes.ok) {
        const candidate = (await vRes.json()) as ModrinthRawVersion;
        if (candidate && Array.isArray(candidate.files) && candidate.files.length > 0) {
          chosen = candidate;
        }
      }
    }

    if (!chosen) {
      const base = `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version`;
      const url = new URL(base);
      const normMc = normalizeMcFilter(mcVersion);
      if (normMc) {
        url.searchParams.set('game_versions', JSON.stringify([normMc]));
      }
      if ((kind === 'mod' || kind === 'modpack') && loader && loader.toLowerCase() !== 'vanilla') {
        url.searchParams.set('loaders', JSON.stringify([loader.toLowerCase()]));
      }
      let res = await fetch(url.toString());
      let versions = res.ok ? ((await res.json()) as ModrinthRawVersion[]) : [];
      if (!Array.isArray(versions) || versions.length === 0) {
        res = await fetch(base);
        if (!res.ok) return null;
        versions = (await res.json()) as ModrinthRawVersion[];
      }
      if (!Array.isArray(versions) || versions.length === 0) return null;
      chosen =
        versions.find((v) => v.version_type === 'release') || versions[0];
    }

    const files = Array.isArray(chosen.files) ? chosen.files : [];
    if (!files.length) return null;
    const primary = files.find((f) => f.primary) || files[0];
    return {
      projectId: chosen.project_id || projectId,
      versionId: chosen.id,
      versionNumber: chosen.version_number,
      fileName: primary.filename,
      url: primary.url,
      sizeBytes: Number(primary.size || 0),
      sha1: primary.hashes?.sha1 || '',
      sha512: primary.hashes?.sha512 || '',
      loaders: chosen.loaders || [],
      gameVersions: chosen.game_versions || [],
    };
  } catch {
    return null;
  }
}

export interface AdoptiumReleaseInfo {
  major: number;
  version: string;
  fileName: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string;
}

export async function fetchAdoptiumJavaMeta(major: number): Promise<AdoptiumReleaseInfo | null> {
  try {
    const apiUrl = `https://api.adoptium.net/v3/assets/latest/${major}/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse`;
    const res = await fetch(apiUrl);
    if (!res.ok) return null;
    const arr = await res.json();
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const entry = arr[0];
    const pkg = entry.binary?.package;
    if (!pkg?.link) return null;
    return {
      major,
      version: entry.version?.semver || entry.version?.openjdk_version || String(major),
      fileName: pkg.name || `temurin-${major}-jre.zip`,
      downloadUrl: pkg.link,
      sizeBytes: Number(pkg.size || 0),
      sha256: pkg.checksum || '',
    };
  } catch {
    return null;
  }
}

export async function fetchLoaderVersionsLive(loader: string, mcVersion: string): Promise<string[]> {
  try {
    const l = loader.toLowerCase();
    if (l === 'fabric') {
      const res = await fetch(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`);
      if (!res.ok) return [];
      const arr = (await res.json()) as Array<{ loader?: { version?: string } }>;
      return arr.map((x) => x.loader?.version || '').filter(Boolean).slice(0, 20);
    }
    if (l === 'quilt') {
      const res = await fetch(`https://meta.quiltmc.org/v3/versions/loader/${encodeURIComponent(mcVersion)}`);
      if (!res.ok) return [];
      const arr = (await res.json()) as Array<{ loader?: { version?: string } }>;
      return arr.map((x) => x.loader?.version || '').filter(Boolean).slice(0, 20);
    }
    return [];
  } catch {
    return [];
  }
}

export interface ServerPingResponse {
  online: boolean;
  playersOnline: number;
  playersMax: number;
  latencyMs: number | null;
  motd: string;
  serverVersion: string;
}

export async function pingMinecraftServerPublic(address: string): Promise<ServerPingResponse> {
  const started = performance.now();
  try {
    const res = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(address.trim())}`);
    const elapsed = Math.round(performance.now() - started);
    if (!res.ok) {
      return { online: false, playersOnline: 0, playersMax: 0, latencyMs: null, motd: '', serverVersion: '' };
    }
    const data = await res.json();
    if (!data.online) {
      return { online: false, playersOnline: 0, playersMax: 0, latencyMs: null, motd: '', serverVersion: '' };
    }
    const motd = Array.isArray(data.motd?.clean) ? data.motd.clean.join(' ').trim() : '';
    return {
      online: true,
      playersOnline: Number(data.players?.online || 0),
      playersMax: Number(data.players?.max || 0),
      latencyMs: elapsed,
      motd,
      serverVersion: String(data.version || ''),
    };
  } catch {
    return { online: false, playersOnline: 0, playersMax: 0, latencyMs: null, motd: '', serverVersion: '' };
  }
}


import { sampleSettings } from "../data/sampleData";
import { PageContent, SiteSettings, Work } from "../types";
import { isWorkDetail } from "./workDetail";

const CACHE_VERSION = "v5";
const SETTINGS_KEY = `yvanlouise:public:site-settings:${CACHE_VERSION}`;
const WORKS_KEY = `yvanlouise:public:works:${CACHE_VERSION}`;
const PAGES_KEY = `yvanlouise:public:pages:${CACHE_VERSION}`;
const LEGACY_KEYS = [
  "yvanlouise:public:site-settings",
  "yvanlouise:public:works",
  "yvanlouise:public:pages",
  "yvanlouise:public:site-settings:v2",
  "yvanlouise:public:works:v2",
  "yvanlouise:public:pages:v2"
];
let clearedStorage: Storage | undefined;
const storageCache = new Map<string, { raw: string; value: unknown }>();

function canUseStorage(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

function matchesShape(value: unknown, template: unknown): boolean {
  if (Array.isArray(template)) return Array.isArray(value) && (template.length === 0 || value.every((item) => matchesShape(item, template[0])));
  if (template && typeof template === "object") {
    return !!value && typeof value === "object" && !Array.isArray(value) && Object.entries(template).every(([key, child]) => matchesShape((value as Record<string, unknown>)[key], child));
  }
  return typeof value === typeof template;
}

function clearLegacyCache(): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    const storage = window.localStorage;
    if (clearedStorage === storage) return;
    storageCache.clear();
    LEGACY_KEYS.forEach((key) => storage.removeItem(key));
    clearedStorage = storage;
  } catch {
    // Ignore storage failures in privacy mode.
  }
}

function readJson<T>(key: string): T | null {
  if (!canUseStorage()) {
    return null;
  }

  try {
    clearLegacyCache();
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const entry = storageCache.get(key);
    if (entry?.raw === raw) return entry.value as T;
    const value = JSON.parse(raw) as T;
    storageCache.set(key, { raw, value });
    return value;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  if (!canUseStorage()) {
    return;
  }

  try {
    clearLegacyCache();
    const entry = storageCache.get(key);
    if (entry && entry.value === value && window.localStorage.getItem(key) === entry.raw) return;
    const raw = JSON.stringify(value);
    window.localStorage.setItem(key, raw);
    storageCache.set(key, { raw, value });
  } catch {
    // Ignore storage quota and privacy-mode failures.
  }
}

export function createHydrationSafeSiteSettings(): SiteSettings {
  return {
    ...sampleSettings,
    bannerImageUrl: "",
    avatarImageUrl: ""
  };
}

export function readCachedSiteSettings(): SiteSettings | null {
  const value = readJson<SiteSettings>(SETTINGS_KEY);
  return matchesShape(value, sampleSettings) ? value : null;
}

export function writeCachedSiteSettings(settings: SiteSettings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function readCachedWorks(): Work[] | null {
  const value = readJson<Work[]>(WORKS_KEY);
  return Array.isArray(value) && value.every(isWorkDetail) ? value : null;
}

export function writeCachedWorks(works: Work[]): void {
  writeJson(WORKS_KEY, works);
}

export function readCachedWorkById(workId: string | undefined): Work | null {
  if (!workId) {
    return null;
  }

  return readCachedWorks()?.find((work) => work.id === workId) ?? null;
}

export function mergeCachedWork(work: Work): void {
  const current = readCachedWorks() ?? [];
  const exists = current.some((item) => item.id === work.id);
  const next = exists ? current.map((item) => (item.id === work.id ? work : item)) : [...current, work];
  writeCachedWorks(next);
}

function readCachedPageMap(): Record<string, PageContent> {
  const value = readJson<Record<string, PageContent>>(PAGES_KEY);
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

export function readCachedPage(slug: string): PageContent | null {
  const pages = readCachedPageMap();
  const page = Object.prototype.hasOwnProperty.call(pages, slug) ? pages[slug] : null;
  return page && matchesShape(page, { slug: "", title: "", hero: "", body: "", highlights: [""] }) ? page : null;
}

export function writeCachedPage(page: PageContent): void {
  writeJson(PAGES_KEY, { ...readCachedPageMap(), [page.slug]: page });
}

export function writeCachedPages(pages: PageContent[]): void {
  writeJson(PAGES_KEY, Object.fromEntries(pages.map(page => [page.slug, page])));
}



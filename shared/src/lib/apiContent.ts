import type { SiteContentFile, SiteContentSnapshot } from "../types";
import { cloneSiteContent, normalizeSiteContent, toSiteContentFile } from "./contentSnapshot";
import { PUBLIC_CONTENT_BASE, STATIC_CONTENT_URL, STATIC_PUBLIC_SITE_MODE } from "./apiEnvironment";
import { requestJson } from "./requestJson";
import { adminFunctionRequest } from "./apiRequests";
import { writeCachedPages, writeCachedSiteSettings, writeCachedWorks } from "./siteCache";
import { createSharedRequest } from "./sharedRequest";
import { isWorkDetail } from "./workDetail";

let adminContentCache: SiteContentSnapshot | null = null;
let normalizedFile: { source: SiteContentFile; snapshot: SiteContentSnapshot } | undefined;
let bundledSnapshot: Promise<SiteContentSnapshot> | undefined;

function nowIso(): string {
  return new Date().toISOString();
}

function syncSnapshotCaches(snapshot: SiteContentSnapshot): void {
  writeCachedWorks(snapshot.works);
  writeCachedSiteSettings(snapshot.siteSettings);
  writeCachedPages(snapshot.pages);
}

function updateAdminContentCache(snapshot: SiteContentSnapshot): SiteContentSnapshot {
  const next = cloneSiteContent(snapshot);
  adminContentCache = next;
  syncSnapshotCaches(next);
  return cloneSiteContent(next);
}

// The shell and lazy route can mount at different times on a direct visit.
// Work navigation and explicit retries can request revalidation.
export const loadPublicFile = createSharedRequest(async (): Promise<SiteContentFile> => {
  const options: RequestInit = { cache: "no-cache" };
  const file = STATIC_PUBLIC_SITE_MODE
    ? await requestJson<SiteContentFile>(STATIC_CONTENT_URL, options)
    : (await requestJson<{ content?: SiteContentFile }>(`${PUBLIC_CONTENT_BASE}/public-content`, options)).content;
  if (!file || typeof file !== "object" || Array.isArray(file)) throw new Error("网站内容格式异常，请稍后重试。");
  return file;
}, STATIC_PUBLIC_SITE_MODE ? 30_000 : 0);

export async function loadPublicContent(): Promise<SiteContentSnapshot> {
  try {
    const file = await loadPublicFile();
    if (normalizedFile?.source !== file) {
      const snapshot = normalizeSiteContent(file);
      if (Array.isArray(file.works) && file.works.every(isWorkDetail)) writeCachedWorks(file.works);
      else snapshot.works = snapshot.works.filter(isWorkDetail);
      writeCachedSiteSettings(snapshot.siteSettings);
      writeCachedPages(snapshot.pages);
      normalizedFile = { source: file, snapshot };
    }
    return normalizedFile.snapshot;
  } catch {
    if (normalizedFile) return normalizedFile.snapshot;
    return bundledSnapshot ??= import("@content/site-content.json").then(module => normalizeSiteContent(module.default as SiteContentFile));
  }
}

export async function loadAdminContent(force = false): Promise<SiteContentSnapshot> {
  if (adminContentCache && !force) {
    return cloneSiteContent(adminContentCache);
  }

  const response = await adminFunctionRequest<{ content: unknown }>("/admin-content");
  const snapshot = normalizeSiteContent(response.content as ReturnType<typeof toSiteContentFile>);
  return updateAdminContentCache(snapshot);
}

export async function saveAdminContent(snapshot: SiteContentSnapshot, message: string): Promise<SiteContentSnapshot> {
  const payload = {
    content: {
      ...toSiteContentFile(snapshot),
      generatedAt: nowIso()
    },
    message
  };

  const response = await adminFunctionRequest<{ content: unknown }>("/admin-content", {
    method: "PUT",
    body: JSON.stringify(payload)
  });

  const savedSnapshot = normalizeSiteContent(response.content as ReturnType<typeof toSiteContentFile>);
  return updateAdminContentCache(savedSnapshot);
}

export function clearAdminContentCache(): void {
  adminContentCache = null;
}

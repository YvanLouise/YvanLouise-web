import { LEGACY_API_BASE, LEGACY_BACKEND_MODE } from "@shared/lib/apiEnvironment";
import { loadPublicFile } from "@shared/lib/apiContent";
import { ApiError } from "@shared/lib/apiError";
import { isWorkDetail, workDetailCollection } from "@shared/lib/workDetail";
import { requestJson } from "@shared/lib/requestJson";
import { readSharedRequest } from "@shared/lib/sharedRequest";
import { writeCachedWorks } from "@shared/lib/siteCache";
import type { SiteContentFile, Work } from "@shared/types";

let navigation: { key: string; request: Promise<SiteContentFile> } | undefined;

export function preloadWorkCollection(key: string): void {
  if (LEGACY_BACKEND_MODE) return;
  const request = loadPublicFile(true);
  navigation = { key, request };
  void request.catch(() => undefined);
}

function requestForVisit(key: string, refresh: boolean): Promise<SiteContentFile> {
  if (!refresh && navigation?.key === key) return navigation.request;
  return loadPublicFile(refresh);
}

// A detail uses the current navigation's response, with no fallback content.
async function fetchWorkCollection(signal: AbortSignal, refresh: boolean, key: string): Promise<Work[]> {
  if (signal.aborted) throw signal.reason;
  const works = LEGACY_BACKEND_MODE
    ? await requestJson<Work[]>(`${LEGACY_API_BASE}/api/works`, { signal, cache: "no-cache" })
    : (await readSharedRequest(requestForVisit(key, refresh), signal)).works;
  if (!Array.isArray(works)) throw new Error("作品数据格式异常，请稍后重试。");
  return works;
}

export async function loadWorkCatalog(signal: AbortSignal, refresh: boolean, key: string): Promise<Work[]> {
  const works = await fetchWorkCollection(signal, refresh, key);
  if (!works.every(isWorkDetail)) throw new Error("作品列表数据不完整，请稍后重试。");
  writeCachedWorks(works);
  return works;
}

export async function loadWorkDetail(workId: string, signal: AbortSignal, refresh: boolean, key: string): Promise<{ work: Work; works: Work[] }> {
  const works = await fetchWorkCollection(signal, refresh, key);
  const { work, works: validWorks } = workDetailCollection(works, workId);
  writeCachedWorks(validWorks.length === works.length ? works : validWorks);
  if (!work) throw new ApiError("该作品可能已下架，或链接已失效。", 404);
  return { work, works: validWorks };
}

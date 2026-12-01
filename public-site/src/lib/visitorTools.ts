import type { Work } from "../../../shared/src/types";
import { safeWorkLink, workTextParts } from "../../../shared/src/lib/workDetail";

export function parseSavedWorks(raw: string | null): string[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200))].slice(0, 500) : [];
  } catch { return []; }
}

export function paginateWorks<T>(items: T[], value: string | null, size = 12): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const requested = Number(value);
  const page = Math.min(pages, Number.isSafeInteger(requested) && requested > 0 ? requested : 1);
  return { items: items.slice((page - 1) * size, page * size), page, pages };
}

export function workListeningUrl(work: Work): string | undefined {
  if (work.type !== "music") return undefined;
  const parts = [work.demoUrl ?? "", work.detailIntro, ...work.detailSections.map(section => section.body)];
  for (const text of parts) {
    for (const part of workTextParts(text)) {
      const safe = safeWorkLink(part.href);
      if (!safe) continue;
      const url = new URL(safe);
      if (url.hostname !== "music.163.com") continue;
      const song = url.hash.startsWith("#/song?") ? new URL(url.hash.slice(1), url.origin) : url;
      const id = song.searchParams.get("id");
      if (song.pathname === "/song" && id && /^\d+$/.test(id)) return `https://music.163.com/#/song?id=${id}`;
    }
  }
  return undefined;
}

export interface InquiryDraft { subject: string; kind: string; body: string; budget: string; deadline: string }
export const emptyInquiry: InquiryDraft = { subject: "", kind: "作品交流", body: "", budget: "", deadline: "" };

export function parseInquiry(raw: string | null): InquiryDraft {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || typeof value !== "object") return { ...emptyInquiry };
    return Object.fromEntries(Object.entries(emptyInquiry).map(([key, fallback]) => [key,
      typeof value[key] === "string" ? value[key].slice(0, key === "body" ? 3000 : 200) : fallback])) as unknown as InquiryDraft;
  } catch { return { ...emptyInquiry }; }
}

export function inquiryMessage(draft: InquiryDraft): string {
  return [`交流类型：${draft.kind}`, `主题：${draft.subject.trim()}`, "", draft.body.trim(),
    ...(draft.budget.trim() ? ["", `预算范围：${draft.budget.trim()}`] : []),
    ...(draft.deadline.trim() ? [`期望时间：${draft.deadline.trim()}`] : [])].join("\n");
}

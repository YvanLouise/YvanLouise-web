import type { Work, WorkType } from "../types";

export const workTypes: WorkType[] = ["music", "software", "game", "animation"];
export type WorkFilter = "all" | WorkType;
export type WorkSort = "newest" | "oldest" | "title";

const searchText = new WeakMap<Work, string>();
let titleCollator: Intl.Collator | undefined;

function searchableText(work: Work): string {
  const cached = searchText.get(work);
  if (cached !== undefined) return cached;
  const text = [work.title, work.summary, work.detailIntro, work.platform, work.status, ...work.featureList,
    ...work.detailSections.map(section => `${section.title} ${section.body}`)].join(" ").normalize("NFKC").toLocaleLowerCase();
  searchText.set(work, text);
  return text;
}

export function parseWorkFilter(value: string | null): WorkFilter {
  return workTypes.includes(value as WorkType) ? value as WorkType : "all";
}
export function filterWorks(works: Work[], filter: WorkFilter, query: string, sort: WorkSort): Work[] {
  const terms = query.normalize("NFKC").trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const results = works.filter(work => {
    if (filter !== "all" && work.type !== filter) return false;
    if (!terms.length) return true;
    const searchable = searchableText(work);
    return terms.every(term => searchable.includes(term));
  });
  if (sort === "title") {
    const collator = titleCollator ??= new Intl.Collator("zh-CN");
    return results.sort((a, b) => collator.compare(a.title, b.title));
  }
  return results.sort((a, b) => sort === "oldest" ? a.publishedAt.localeCompare(b.publishedAt) : b.publishedAt.localeCompare(a.publishedAt));
}

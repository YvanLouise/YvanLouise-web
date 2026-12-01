import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { filterWorks, parseWorkFilter, workTypes, WorkSort } from "@shared/lib/workSearch";
import { MusicPreviewPanel } from "@shared/components/shared/MusicPreviewPanel";
import { useSiteSettings } from "@shared/context/SiteSettingsContext";
import { loadWorkCatalog } from "../lib/workDetailData";
import { paginateWorks, workListeningUrl } from "../lib/visitorTools";
import { SaveWorkButton, useSavedWorks } from "../components/SavedWorks";
import { readCachedWorks } from "@shared/lib/siteCache";
import { DEFAULT_WORK_COVER, hasText } from "@shared/lib/workMedia";
import { PublicImage, usePublicMedia } from "../components/PublicImage";
import { safeWorkLink } from "@shared/lib/workDetail";
import { getWorkTypeLabel } from "@shared/lib/workLabels";
import { Work, WorkType } from "@shared/types";
import { InterfaceIcon } from "@shared/components/shared/InterfaceIcon";

export function WorksPage(): JSX.Element {
  const settings = useSiteSettings();
  const media = usePublicMedia();
  const [works, setWorks] = useState<Work[]>(() => readCachedWorks() ?? []);
  const [searchParams, setSearchParams] = useSearchParams();
  const visitKey = useRef(useLocation().key).current;
  const saved = useSavedWorks();
  const savedOnly = searchParams.get("saved") === "1";
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const filter = parseWorkFilter(searchParams.get("type"));
  const query = searchParams.get("q") ?? "";
  const sort: WorkSort = searchParams.get("sort") === "title" ? "title" : searchParams.get("sort") === "oldest" ? "oldest" : "newest";
  function updateSearch(key: string, value: string, replace = false): void {
    setSearchParams((previous) => {
      const next = new URLSearchParams(previous);
      if (key !== "page") next.delete("page");
      if (!value || value === "all" || value === "newest") next.delete(key);
      else next.set(key, value);
      return next;
    }, { replace });
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    void loadWorkCatalog(controller.signal, retry > 0, visitKey)
      .then((response) => {
        if (controller.signal.aborted) return;
        setWorks(response);
      })
      .catch(reason => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "作品加载失败，请重试。");
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry, visitKey]);

  const copy = settings.uiText.works;
  const filters: Array<{ id: "all" | WorkType; label: string; summary: string }> = useMemo(
    () => [
      { id: "all", label: copy.allLabel, summary: copy.allSummary },
      { id: "music", label: copy.musicLabel, summary: copy.musicSummary },
      { id: "software", label: copy.softwareLabel, summary: copy.softwareSummary },
      { id: "game", label: copy.gameLabel, summary: copy.gameSummary },
      { id: "animation", label: copy.animationLabel, summary: copy.animationSummary }
    ],
    [copy]
  );

  const categoryCopy: Record<WorkType, { title: string; summary: string }> = useMemo(
    () => ({
      music: { title: copy.musicTitle, summary: copy.musicSummary },
      software: { title: copy.softwareTitle, summary: copy.softwareSummary },
      game: { title: copy.gameTitle, summary: copy.gameSummary },
      animation: { title: copy.animationTitle, summary: copy.animationSummary }
    }),
    [copy]
  );

  const visibleTypes = useMemo(
    () => (filter === "all" ? workTypes : [filter]),
    [filter]
  );

  const savedWorks = useMemo(() => {
    const savedIds = new Set(saved.ids);
    return works.filter(work => savedIds.has(work.id));
  }, [works, saved.ids]);
  const catalog = savedOnly ? savedWorks : works;
  const counts = useMemo(() => {
    const result = { all: catalog.length, music: 0, software: 0, game: 0, animation: 0 };
    for (const work of catalog) result[work.type]++;
    return result;
  }, [catalog]);
  const matchingWorks = useMemo(() => filterWorks(catalog, filter, query, sort), [catalog, filter, query, sort]);
  const pageParam = searchParams.get("page");
  const page = useMemo(() => paginateWorks(matchingWorks, pageParam), [matchingWorks, pageParam]);
  const groups = useMemo(() => {
    const result: Record<WorkType, Work[]> = { music: [], software: [], game: [], animation: [] };
    for (const work of page.items) result[work.type].push(work);
    return result;
  }, [page.items]);
  const hasVisibleWorks = matchingWorks.length > 0;
  const returnTo = `/works${searchParams.size ? `?${searchParams}` : ""}`;

  return (
    <div className="works-page">
      <section className="hero">
        <span className="badge">{settings.uiText.pageBadges.works}</span>
        <h1>{copy.heroTitle.split("、").map((part, index, parts) => <span className="works-title-part" key={index}>{part}{index < parts.length - 1 ? "、" : ""}</span>)}</h1>
        <p>{copy.heroDescription}</p>
      </section>

      <section className="section panel works-summary-panel">
        <div className="tag-filter" role="group" aria-label="作品分类筛选">
          {filters.map((item) => (
            <button key={item.id} className={filter === item.id ? "active" : ""} type="button" aria-pressed={filter === item.id} onClick={() => updateSearch("type", item.id)}>
              {item.label} <span className="filter-count">{counts[item.id]}</span>
            </button>
          ))}
        </div>
        <div className="works-tools">
          <label className="stack" htmlFor="work-search">搜索作品
            <span className="work-search-field">
              <InterfaceIcon name="search" />
              <input id="work-search" type="search" placeholder="标题、关键词、平台…" value={query} maxLength={200} onChange={(event) => updateSearch("q", event.target.value, true)} />
            </span>
          </label>
          <label className="stack" htmlFor="work-sort">排序
            <select id="work-sort" value={sort} onChange={(event) => updateSearch("sort", event.target.value)}>
              <option value="newest">最新发布</option><option value="oldest">最早发布</option><option value="title">作品名称</option>
            </select>
          </label>
          {query || filter !== "all" || savedOnly || sort !== "newest" ? <button type="button" className="btn btn-secondary" onClick={() => setSearchParams({})}>重置筛选</button> : null}
        </div>
        <div className="saved-filter-row"><label className="saved-filter"><input type="checkbox" checked={savedOnly} onChange={event => updateSearch("saved", event.target.checked ? "1" : "")} />只看收藏（{savedWorks.length}）</label><span className="meta">收藏保存在当前浏览器，无需登录。</span></div>
        <p className="meta" role="status">{saved.status}</p>
        <div className="works-summary-status">
          <p className="meta" role="status">{loading ? "正在加载作品…" : error ? "最新作品暂时无法读取" : `找到 ${matchingWorks.length} 个作品 · 第 ${page.page} / ${page.pages} 页`}</p>
          <p className="meta">{filters.find((item) => item.id === filter)?.summary}</p>
        </div>
      </section>

      <section id="work-results" tabIndex={-1} className="section works-board">
        {error ? <section className="panel stack" role="alert"><h2>作品列表暂时无法更新</h2><p>{error}</p>{works.length ? <p className="meta">下面显示的是上次保存的内容，可能不是最新版本。</p> : null}<button className="btn btn-primary" type="button" disabled={loading} onClick={() => setRetry(value => value + 1)}>{loading ? "正在重试…" : "重新加载作品"}</button></section> : null}
        {loading && works.length === 0 ? (
          <section className="panel status-card" aria-live="polite">
            作品加载中...
          </section>
        ) : null}

        {!hasVisibleWorks && !error && !loading ? (
          <section className="panel stack">
            <h2 style={{ margin: 0 }}>{savedOnly ? "没有符合条件的收藏" : query ? "没有匹配的作品" : copy.emptyTitle}</h2>
            <p className="meta" style={{ margin: 0 }}>{savedOnly ? "在作品卡片或详情页点击“收藏作品”，即可在这里继续浏览。也可重置筛选查看所有作品。" : query ? "试试更短的关键词，或重置筛选查看全部作品。" : copy.emptyDescription}</p>
            <button className="btn btn-secondary" type="button" onClick={() => setSearchParams({})}>查看全部作品</button>
          </section>
        ) : null}

        {visibleTypes.map((type) => {
          const groupWorks = groups[type];
          const currentCategory = categoryCopy[type];

          if (groupWorks.length === 0) {
            return null;
          }

          return (
            <section className="category-section" key={type}>
              {type === "music" ? <MusicPreviewPanel clips={settings.musicPreviewClips} previews={media?.audio} /> : null}

              <header className="category-header">
                <div>
                  <span className="badge">{getWorkTypeLabel(type, settings.uiText)}</span>
                  <h2>{currentCategory.title}</h2>
                  <p className="meta" style={{ marginBottom: 0 }}>{currentCategory.summary}</p>
                </div>
                <strong className="category-count">{groupWorks.length} {copy.categoryCountSuffix}</strong>
              </header>

              <div className="category-list">
                {groupWorks.map((work) => {
                  const demoUrl = safeWorkLink(work.demoUrl);
                  const listeningUrl = workListeningUrl(work);
                  const detailTo = `/works/${encodeURIComponent(work.id)}`;
                  return <article className="work-list-item panel" key={work.id}>
                    <Link className="work-list-media" to={detailTo} state={{ returnTo }} aria-label={`查看《${work.title}》详情`}>
                      <PublicImage className="work-list-cover" src={work.coverUrl || DEFAULT_WORK_COVER} sizes="(max-width: 860px) calc(100vw - 4rem), (max-width: 1200px) 43vw, 500px" alt={`${work.title} 封面图`} loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }} />
                      <span className="work-cover-fallback">{work.title}</span>
                    </Link>

                    <div className="work-list-content">
                      <div className="work-list-head">
                        <div>
                          <h3 style={{ margin: 0 }}>{work.title}</h3>
                          <p className="meta work-list-date">
                            {getWorkTypeLabel(work.type, settings.uiText)} · 发布于 {work.publishedAt}
                          </p>
                        </div>
                      </div>

                      {hasText(work.summary) ? <p className="work-list-summary">{work.summary}</p> : null}

                      <div className="work-list-meta">
                        {work.platform ? <span>{work.platform}</span> : null}
                        {work.status ? <span>{work.status}</span> : null}
                      </div>

                      <div className="work-list-actions">
                        <Link className="btn btn-primary" to={detailTo} state={{ returnTo }}>
                          {copy.detailButtonLabel}
                        </Link>
                        {demoUrl ? (
                          <a className="btn btn-secondary" href={demoUrl} target="_blank" rel="noopener noreferrer">
                            {work.type === "music" ? "观看歌曲视频" : work.type === "animation" ? "观看正片" : copy.demoButtonLabel}
                            <InterfaceIcon name="arrow-up-right" />
                          </a>
                        ) : null}
                        {listeningUrl && listeningUrl !== demoUrl ? <a className="btn btn-secondary" href={listeningUrl} target="_blank" rel="noopener noreferrer">网易云收听 ↗</a> : null}
                        <SaveWorkButton id={work.id} title={work.title} />
                      </div>
                    </div>
                  </article>;
                })}
              </div>
            </section>
          );
        })}
        {page.pages > 1 ? <nav className="works-pagination" aria-label="作品分页">
          {Array.from({ length: page.pages }, (_, index) => index + 1).map(number => <button key={number} type="button" className={`btn ${number === page.page ? "btn-primary" : "btn-secondary"}`} aria-label={`第 ${number} 页`} aria-current={number === page.page ? "page" : undefined} onClick={() => {
            updateSearch("page", String(number));
            const results = document.getElementById("work-results");
            results?.scrollIntoView({ block: "start" });
            results?.focus({ preventScroll: true });
          }}>{number}</button>)}
        </nav> : null}
      </section>
    </div>
  );
}

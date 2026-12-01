import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { InterfaceIcon } from "@shared/components/shared/InterfaceIcon";
import { WorkCard } from "../components/WorkCard";
import { PublicImage } from "../components/PublicImage";
import { useSiteSettings } from "@shared/context/SiteSettingsContext";
import { getSamplePage } from "@shared/data/sampleData";
import { getPage, getWorks } from "@shared/lib/api";
import { resolveFeaturedWorks } from "@shared/lib/featuredWorks";
import { readCachedPage, readCachedWorks } from "@shared/lib/siteCache";
import { PageContent, Work } from "@shared/types";

export function HomePage(): JSX.Element {
  const settings = useSiteSettings();
  const [homeContent, setHomeContent] = useState<PageContent>(() => readCachedPage("home") ?? getSamplePage("home"));
  const [allWorks, setAllWorks] = useState<Work[]>(() => readCachedWorks() ?? []);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    void getPage("home").then(setHomeContent).catch(() => undefined);
    void getWorks().then(setAllWorks).catch(() => undefined);
  }, []);

  useEffect(() => {
    setBannerFailed(false);
  }, [settings.bannerImageUrl]);

  useEffect(() => {
    setAvatarFailed(false);
  }, [settings.avatarImageUrl]);

  const featured = useMemo(() => resolveFeaturedWorks(allWorks, settings.featuredWorkIds), [allWorks, settings.featuredWorkIds]);
  const uiText = settings.uiText.home;
  const bannerImageUrl = settings.bannerImageUrl.trim();
  const avatarImageUrl = settings.avatarImageUrl.trim();
  const showBannerImage = Boolean(bannerImageUrl) && !bannerFailed;
  const showAvatarImage = Boolean(avatarImageUrl) && !avatarFailed;
  const titleLines = homeContent.title === "从零开始的独立创作之旅"
    ? ["从零开始的", "独立创作之旅"]
    : [homeContent.title];

  return (
    <div className="home-page">
      <section className="hero hero-split home-hero">
        <div className="stack hero-main">
          <span className="home-tagline">{settings.tagline}</span>
          <h1>{titleLines.map((line) => <span className="home-title-line" key={line}>{line}</span>)}</h1>
          <p>{homeContent.hero.split("，").map((part, index, parts) => <span className="home-intro-part" key={index}>{part}{index < parts.length - 1 ? "，" : ""}</span>)}</p>

          <div className="cta-row">
            <Link to={settings.primaryCtaHref} className="btn btn-primary">{settings.primaryCtaLabel}<InterfaceIcon name="arrow-right" /></Link>
            <Link to={settings.secondaryCtaHref} className="btn btn-secondary">{settings.secondaryCtaLabel}</Link>
          </div>
        </div>

        <aside className="profile-card panel compact-profile-card">
          <div className="profile-banner-surface">
            {showBannerImage ? (
              <PublicImage className="profile-banner-image" src={bannerImageUrl} sizes="(max-width: 860px) calc(100vw - 2rem), (max-width: 1120px) 340px, 460px" alt="个人名片横幅图" fetchPriority="high" decoding="async" onError={() => setBannerFailed(true)} />
            ) : (
              <div className="editable-image-placeholder" aria-hidden="true" />
            )}
            <span className="badge profile-banner-badge">{uiText.profileBadge}</span>
          </div>

          <div className={`profile-avatar ${showAvatarImage ? "profile-avatar-has-image" : ""}`}>
            {showAvatarImage ? (
              <PublicImage className="profile-avatar-image" src={avatarImageUrl} sizes="100px" alt={`${settings.siteTitle} 的头像`} decoding="async" onError={() => setAvatarFailed(true)} />
            ) : (
              <span className="profile-avatar-fallback" aria-hidden="true" />
            )}
          </div>

          <div className="stack compact-stack-gap">
            <strong className="profile-name">{settings.siteTitle}</strong>
            <p className="meta" style={{ margin: 0 }}>{uiText.profileDescription}</p>
            <div className="profile-stat-row">
              <span>{uiText.profileStatOne}</span>
              <span>{uiText.profileStatTwo}</span>
            </div>
          </div>
        </aside>
      </section>

      <section className="home-announcement panel" aria-label={settings.bannerBadge}>
        <div className="stack">
          <span className="home-tagline">{settings.bannerBadge}</span>
          <strong>{settings.bannerHeadline}</strong>
          <p className="meta">{settings.bannerDescription}</p>
        </div>
        <div className="cta-row">
          <Link to="/support" className="btn btn-primary">{uiText.bannerPrimaryLabel}</Link>
          <Link to="/works" className="btn btn-secondary">{uiText.bannerSecondaryLabel}</Link>
        </div>
      </section>

      <section className="section home-featured">
        <div className="section-heading">
          <div className="stack compact-stack-gap">
            <h2 style={{ marginBottom: 0 }}>{uiText.featuredTitle}</h2>
            <p className="meta" style={{ margin: 0 }}>{uiText.featuredDescription}</p>
          </div>
          <Link to="/works" className="text-link">{uiText.featuredBrowseLabel}<InterfaceIcon name="arrow-right" /></Link>
        </div>

        <div className="card-grid home-work-grid">
          {featured.map((work) => (
            <WorkCard key={work.id} work={work} />
          ))}
        </div>
      </section>

      <section className="section panel stack home-support">
        <div className="section-heading">
          <h2 style={{ margin: 0 }}>{uiText.supportTitle}</h2>
          <Link to="/support" className="text-link">前往支持页<InterfaceIcon name="arrow-right" /></Link>
        </div>

        <p style={{ margin: 0 }}>{homeContent.body}</p>

        <div className="cta-row">
          <Link to="/commission" className="btn btn-primary">{uiText.supportPrimaryLabel}</Link>
          <Link to="/contact" className="btn btn-secondary">查看联系入口</Link>
        </div>
      </section>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSiteSettings } from "@shared/context/SiteSettingsContext";
import { getSamplePage } from "@shared/data/sampleData";
import { getPage } from "@shared/lib/api";
import { readCachedPage } from "@shared/lib/siteCache";
import { PageContent } from "@shared/types";
import { safeWorkLink } from "@shared/lib/workDetail";

export function SupportPage(): JSX.Element {
  const [content, setContent] = useState<PageContent>(() => readCachedPage("support") ?? getSamplePage("support"));
  const { uiText, afdianUrl } = useSiteSettings();
  const supportUrl = safeWorkLink(afdianUrl);
  const [shareMessage, setShareMessage] = useState("");
  const [shareLink, setShareLink] = useState("");
  const copy = uiText.support;

  useEffect(() => {
    void getPage("support").then(setContent).catch(() => undefined);
  }, []);

  return (
    <>
      <section className="hero">
        <span className="badge">{uiText.pageBadges.support}</span>
        <h1>{content.title}</h1>
        <p>{content.hero}</p>
      </section>

      <section className="section support-grid">
        {content.highlights.map((item, index) => (
          <article className="support-card panel" key={item}>
            <span className="badge">{copy.methodBadgePrefix} {index + 1}</span>
            <h3>{item}</h3>
            <p style={{ marginBottom: 0 }}>{copy.methodNotes[index] ?? copy.methodNotes[copy.methodNotes.length - 1] ?? ""}</p>
            {index === 0 && supportUrl ? <a className="btn btn-primary" href={supportUrl} target="_blank" rel="noopener noreferrer">在爱发电支持 ↗</a> : null}
            {index === 1 ? <button className="btn btn-secondary" type="button" onClick={async () => {
              const url = new URL(document.baseURI).href;
              try { await navigator.clipboard.writeText(url); setShareMessage("网站链接已复制，感谢你的分享。"); setShareLink(""); }
              catch { setShareMessage("自动复制不可用，请选中下方链接复制。"); setShareLink(url); }
            }}>复制网站链接</button> : null}
            {index === 2 ? <Link className="btn btn-secondary" to="/commission">了解委托合作</Link> : null}
          </article>
        ))}
      </section>

      <p className="meta" role="status">{shareMessage}</p>
      {shareLink ? <label>网站链接<input readOnly value={shareLink} onFocus={event => event.currentTarget.select()} /></label> : null}

      <section className="section panel stack">
        <h2 style={{ margin: 0 }}>{copy.usageTitle}</h2>
        <p style={{ margin: 0 }}>{content.body}</p>
        <div className="cta-row">
          <Link to="/contact" className="btn btn-primary">{copy.primaryLabel}</Link>
          <Link to="/works" className="btn btn-secondary">{copy.secondaryLabel}</Link>
        </div>
      </section>
    </>
  );
}

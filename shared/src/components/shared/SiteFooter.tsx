import { SiteSettings } from "../../types";

import { safeWorkLink } from "../../lib/workDetail";

interface SiteFooterProps {
  settings?: SiteSettings;
}

export function SiteFooter({ settings }: SiteFooterProps): JSX.Element {
  const currentYear = new Date().getFullYear();
  const footerText = settings?.uiText.footer;
  const supportUrl = safeWorkLink(settings?.afdianUrl);
  const links = (settings?.socialLinks ?? []).flatMap(link => {
    const url = safeWorkLink(link.url);
    return url && link.label.trim() ? [{ ...link, url }] : [];
  });

  return (
    <footer className="footer">
      <div className="footer-inner">
        <div className="stack" style={{ gap: "0.35rem" }}>
          <span>
            {settings?.siteTitle ?? "Yvan Louise"} · {currentYear}
          </span>
          <span className="meta">{footerText?.copyrightPrefix ?? "保留所有作品与展示权利"}</span>
          {supportUrl ? (
            <a href={supportUrl} target="_blank" rel="noopener noreferrer" className="nav-link">
              {footerText?.afdianLabel ?? "爱发电"}
            </a>
          ) : null}
          {supportUrl ? <span className="meta">{footerText?.afdianHint ?? "如果你愿意，也可以在爱发电支持我的持续创作。"}</span> : null}
        </div>
        <div className="row" aria-label="Social links">
          {links.map((link) => (
            <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="nav-link">
              {link.label}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}

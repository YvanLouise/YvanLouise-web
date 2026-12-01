import { PropsWithChildren, useEffect, useState } from "react";
import { SiteFooter } from "@shared/components/shared/SiteFooter";
import { SiteSettingsProvider } from "@shared/context/SiteSettingsContext";
import { getSiteSettings } from "@shared/lib/api";
import { loadPublicContent } from "@shared/lib/apiContent";
import { LEGACY_BACKEND_MODE } from "@shared/lib/apiEnvironment";
import { createHydrationSafeSiteSettings, readCachedSiteSettings } from "@shared/lib/siteCache";
import type { PublicMedia, SiteSettings } from "@shared/types";
import { PublicSiteNav } from "../components/PublicSiteNav";
import { useLocation } from "react-router-dom";
import { SavedWorksProvider } from "../components/SavedWorks";
import { PublicMediaProvider } from "../components/PublicImage";

interface PublicSiteLayoutProps extends PropsWithChildren {
  embedded?: boolean;
}

export function PublicSiteLayout({ children, embedded = false }: PublicSiteLayoutProps): JSX.Element {
  const [settings, setSettings] = useState<SiteSettings>(() => readCachedSiteSettings() ?? createHydrationSafeSiteSettings());
  const [media, setMedia] = useState<PublicMedia>();
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname.startsWith("/works/")) return;
    const names: Record<string, string> = { "/": "首页", "/about": "关于", "/works": "作品", "/commission": "委托", "/support": "支持", "/contact": "联系" };
    document.title = `${names[pathname] ?? (pathname.startsWith("/works/") ? "作品详情" : "页面")} | ${settings.siteTitle}`;
  }, [pathname, settings.siteTitle]);

  useEffect(() => {
    let mounted = true;

    if (LEGACY_BACKEND_MODE) {
      void getSiteSettings().then(response => { if (mounted) setSettings(response); }).catch(() => undefined);
    } else {
      void loadPublicContent().then(snapshot => {
        if (!mounted) return;
        setSettings(snapshot.siteSettings);
        setMedia(snapshot.publicMedia);
      }).catch(() => undefined);
    }

    return () => {
      mounted = false;
    };
  }, []);

  return (
    <SiteSettingsProvider value={settings}><PublicMediaProvider value={media}><SavedWorksProvider>
      <div className="page-shell public-site">
        <a href={`${window.location.pathname}${window.location.search}#main-content`} className="skip-link" onClick={event => {
          event.preventDefault();
          const main = document.getElementById("main-content");
          main?.scrollIntoView({ block: "start" });
          main?.focus({ preventScroll: true });
        }}>
          {settings.uiText.nav.skipToContent}
        </a>

        {embedded ? null : <PublicSiteNav settings={settings} />}

        <main id="main-content" className="page-main" tabIndex={-1}>{children}</main>

        {embedded ? null : <SiteFooter settings={settings} />}
      </div>
    </SavedWorksProvider></PublicMediaProvider></SiteSettingsProvider>
  );
}

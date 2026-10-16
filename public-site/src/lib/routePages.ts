import { createElement, lazy, useRef, type ComponentType } from "react";
import { routePage } from "./routeMotion";

export function lazyPage(load: () => Promise<{ default: ComponentType }>) {
  let promise: ReturnType<typeof load> | undefined;
  let resolved: ComponentType | undefined;
  const preload = () => promise ??= load().then(module => { resolved = module.default; return module; });
  const LazyPage = lazy(preload);
  function Page(): JSX.Element {
    // A preloaded route renders synchronously; direct visits retain Suspense.
    const Component = useRef(resolved ?? LazyPage).current;
    return createElement(Component);
  }
  return { Page, preload };
}

export const routePages = {
  about: lazyPage(() => import("../pages/AboutPage").then(module => ({ default: module.AboutPage }))),
  works: lazyPage(() => import("../pages/WorksPage").then(module => ({ default: module.WorksPage }))),
  workDetail: lazyPage(() => import("../pages/WorkDetailPage").then(module => ({ default: module.WorkDetailPage }))),
  commission: lazyPage(() => import("../pages/CommissionPage").then(module => ({ default: module.CommissionPage }))),
  support: lazyPage(() => import("../pages/SupportPage").then(module => ({ default: module.SupportPage }))),
  contact: lazyPage(() => import("../pages/ContactPage").then(module => ({ default: module.ContactPage }))),
  notFound: lazyPage(() => import("../pages/NotFoundPage").then(module => ({ default: module.NotFoundPage }))),
  legacyAdmin: lazyPage(() => import("../pages/LegacyAdminRedirectPage").then(module => ({ default: module.LegacyAdminRedirectPage })))
};

export function preloadRoute(pathname: string): Promise<unknown> {
  const page = routePage(pathname);
  return page === "home" ? Promise.resolve() : routePages[page].preload();
}

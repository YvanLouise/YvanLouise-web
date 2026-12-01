export type RoutePage = "home" | "about" | "works" | "workDetail" | "commission" | "support" | "contact" | "legacyAdmin" | "notFound";
export type RouteDirection = -1 | 0 | 1;

const routeOrder: RoutePage[] = ["home", "about", "works", "workDetail", "commission", "support", "contact"];

export function routePage(pathname: string): RoutePage {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return "home";
  if (/^\/works\/[^/]+$/.test(path)) return "workDetail";
  if (["/admin", "/admin/login", "/dashboard"].includes(path)) return "legacyAdmin";
  const page = path.startsWith("/preview/") ? path.slice(9) : path.slice(1);
  if (["about", "works", "commission", "support", "contact"].includes(page)) return page as RoutePage;
  return /^\/preview\/[^/]+$/.test(path) ? "home" : "notFound";
}

export function routeDirection(from: string, to: string, historyDelta?: number): RouteDirection {
  if (from === to) return 0;
  if (historyDelta) return historyDelta > 0 ? 1 : -1;
  const previous = routeOrder.indexOf(routePage(from));
  const next = routeOrder.indexOf(routePage(to));
  return previous >= 0 && next >= 0 && previous !== next ? (next > previous ? 1 : -1) : 1;
}

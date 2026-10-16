export type RoutePage = "home" | "about" | "works" | "workDetail" | "commission" | "support" | "contact" | "legacyAdmin" | "notFound";
export type RouteDirection = -1 | 0 | 1;

export interface RouteMotion {
  direction: RouteDirection;
  reduced: boolean;
}

export const routeEase: [number, number, number, number] = [0.22, 1, 0.36, 1];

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
  const order: RoutePage[] = ["home", "about", "works", "workDetail", "commission", "support", "contact"];
  const previous = order.indexOf(routePage(from));
  const next = order.indexOf(routePage(to));
  return previous >= 0 && next >= 0 && previous !== next ? (next > previous ? 1 : -1) : 1;
}

export const routeVariants = {
  // Keep movement inside the smallest (16px) mobile page gutter.
  enter: ({ direction, reduced }: RouteMotion) => ({ opacity: reduced ? 1 : 0, x: reduced ? 0 : direction * 14 }),
  visible: ({ reduced }: RouteMotion) => ({ opacity: 1, x: 0, transition: { duration: reduced ? 0 : 0.32, ease: routeEase } }),
  exit: ({ direction, reduced }: RouteMotion) => ({
    opacity: reduced ? 1 : 0,
    x: reduced ? 0 : direction * -10,
    transition: { duration: reduced ? 0 : 0.12, ease: [0.4, 0, 1, 1] as [number, number, number, number] }
  })
};

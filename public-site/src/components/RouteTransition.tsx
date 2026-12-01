import { Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigationType, type Location } from "react-router-dom";
import { PageErrorBoundary } from "@shared/components/shared/PageErrorBoundary";
import { routeDirection, routePage, type RouteDirection } from "../lib/routeMotion";
import { preloadRoute } from "../lib/routePages";
import { preloadWorkCollection } from "../lib/workDetailData";

interface RouteFrame {
  location: Location;
  direction: RouteDirection;
  scroll?: { x: number; y: number };
}

export function RouteTransition({ children, embedded }: { children: (location: Location) => ReactNode; embedded: boolean }): JSX.Element {
  const location = useLocation();
  const navigationType = useNavigationType();
  const [frame, setFrame] = useState<RouteFrame>(() => ({ location, direction: 0 }));
  const [pending, setPending] = useState(false);
  const committed = useRef(location);
  const previousIndex = useRef<number | undefined>(window.history.state?.idx);
  const scrollPositions = useRef(new Map<string, { x: number; y: number }>());

  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previous; };
  }, []);

  useEffect(() => {
    let active = true;
    const current = committed.current;
    const index: number | undefined = window.history.state?.idx;
    const delta = navigationType === "POP" && index !== undefined && previousIndex.current !== undefined ? index - previousIndex.current : undefined;
    previousIndex.current = index;
    if (current === location) {
      setPending(false);
      return;
    }
    scrollPositions.current.set(current.key, { x: window.scrollX, y: window.scrollY });
    if (scrollPositions.current.size > 50) scrollPositions.current.delete(scrollPositions.current.keys().next().value!);

    if (current.pathname === location.pathname) {
      committed.current = location;
      setFrame(previous => ({ ...previous, location }));
      setPending(false);
      return;
    }

    const showPending = window.setTimeout(() => { if (active) setPending(true); }, 180);
    const page = routePage(location.pathname);
    if (page === "works" || page === "workDetail") preloadWorkCollection(location.key);
    // Keep the current page mounted until its replacement's code is ready.
    void preloadRoute(location.pathname).catch(() => undefined).then(() => {
      if (!active) return;
      clearTimeout(showPending);
      setPending(false);
      setFrame({
        location,
        direction: routeDirection(current.pathname, location.pathname, delta),
        scroll: navigationType === "POP" ? scrollPositions.current.get(location.key) : undefined
      });
    });
    return () => { active = false; clearTimeout(showPending); };
  }, [location, navigationType]);

  useLayoutEffect(() => {
    if (committed.current.pathname === frame.location.pathname) return;
    committed.current = frame.location;
    window.scrollTo({ left: frame.scroll?.x ?? 0, top: frame.scroll?.y ?? 0, behavior: "auto" });
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [frame.location, frame.scroll]);

  useLayoutEffect(() => {
    document.getElementById("main-content")?.setAttribute("aria-busy", String(pending));
  }, [pending]);

  return <>
    {pending ? <div className="route-pending" role="status"><span className="sr-only">页面加载中…</span><span className="route-pending-line" aria-hidden="true" /></div> : null}
    <div key={frame.location.pathname} className="route-page" data-route-path={frame.location.pathname} data-route-direction={embedded ? 0 : frame.direction}>
      <PageErrorBoundary>
        <Suspense fallback={<section className="status-card route-fallback" role="status">页面加载中...</section>}>
          {children(frame.location)}
        </Suspense>
      </PageErrorBoundary>
    </div>
  </>;
}

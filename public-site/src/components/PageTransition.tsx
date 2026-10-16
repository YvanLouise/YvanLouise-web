import { motion, useIsPresent } from "framer-motion";
import { useLayoutEffect, useRef, type PropsWithChildren } from "react";
import { routeVariants, type RouteMotion } from "../lib/routeMotion";

interface PageTransitionProps extends PropsWithChildren {
  motion: RouteMotion;
  path: string;
  onReady: () => void;
}

export function PageTransition({ children, motion: settings, path, onReady }: PageTransitionProps): JSX.Element {
  const present = useIsPresent();
  const element = useRef<HTMLDivElement>(null);
  useLayoutEffect(onReady, [onReady]);
  useLayoutEffect(() => { if (element.current) element.current.inert = !present; }, [present]);

  return <motion.div
    ref={element}
    className="route-page"
    data-route-path={path}
    data-route-presence={present ? "present" : "exiting"}
    aria-hidden={present ? undefined : true}
    custom={settings}
    variants={routeVariants}
    initial="enter"
    animate="visible"
    exit="exit"
  >{children}</motion.div>;
}

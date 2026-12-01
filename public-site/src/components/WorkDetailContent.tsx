import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { workTextParts } from "@shared/lib/workDetail";
import { PublicImage } from "./PublicImage";

export function WorkDetailText({ text }: { text: string }): JSX.Element {
  return <div className="detail-prose">
    {text.trim().split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={index}>
      {workTextParts(paragraph).map((part, number) => part.href
        ? <a key={number} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}<span className="sr-only">（在新窗口打开）</span></a>
        : part.text)}
    </p>)}
  </div>;
}

export function WorkDetailOutline({ items }: { items: { id: string; label: string }[] }): JSX.Element {
  const location = useLocation();
  const [active, setActive] = useState(items[0]?.id);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 981px)");
    const sections = items.map(item => document.getElementById(item.id)).filter((node): node is HTMLElement => node !== null);
    let frame = 0;
    const update = (): void => {
      frame = 0;
      let current = sections[0]?.id;
      for (let i = sections.length - 1; i >= 0; i--) {
        if (sections[i].getBoundingClientRect().top <= 180) {
          current = sections[i].id;
          break;
        }
      }
      setActive(current);
    };
    const schedule = (): void => {
      if (desktop.matches && !frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    desktop.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      desktop.removeEventListener("change", schedule);
    };
  }, [items]);

  return <nav className="panel detail-outline stack" aria-label="本页目录">
    <div className="gallery-toolbar"><h2>本页目录</h2><span className="detail-eyebrow">CONTENTS</span></div>
    <ol>{items.map((item, index) => <li key={item.id}>
      <Link to={`${location.pathname}${location.search}#${item.id}`} state={location.state} replace
        aria-current={active === item.id ? "location" : undefined}
        onClick={() => {
          const target = document.getElementById(item.id);
          target?.scrollIntoView({ behavior: "auto", block: "start" });
          target?.focus({ preventScroll: true });
        }}><span aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>{item.label}</Link>
    </li>)}</ol>
  </nav>;
}

export function WorkCover({ src, title, primary = false }: { src?: string; title: string; primary?: boolean }): JSX.Element {
  const [failed, setFailed] = useState(false);
  return <div className="detail-related-cover">{src && !failed
    ? <PublicImage src={src} alt={`${title} 封面`} sizes={primary ? "(max-width: 980px) calc(100vw - 5rem), 520px" : "(max-width: 600px) 30vw, (max-width: 980px) 48vw, 360px"} loading={primary ? "eager" : "lazy"} fetchPriority={primary ? "high" : undefined} decoding="async" onError={() => setFailed(true)} />
    : <span aria-label="暂无封面">{title.slice(0, 1)}</span>}</div>;
}

export function WorkDetailJump({ items }: { items: { id: string; label: string }[] }): JSX.Element {
  const location = useLocation();
  const navigate = useNavigate();
  return <label className="detail-mobile-jump">本页目录
    <select value="" onChange={event => {
      const id = event.currentTarget.value;
      if (!id) return;
      navigate(`${location.pathname}${location.search}#${id}`, { replace: true, state: location.state });
      const target = document.getElementById(id);
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    }}><option value="">跳转到作品内容…</option>{items.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
  </label>;
}

import { createContext, PropsWithChildren, useContext, useEffect, useState } from "react";
import { parseSavedWorks } from "../lib/visitorTools";

const key = "yvanlouise.saved-works.v1";
const SavedContext = createContext({ ids: [] as string[], toggle: (_id: string): void => {}, status: "" });
export function SavedWorksProvider({ children }: PropsWithChildren): JSX.Element {
  const [ids, setIds] = useState<string[]>(() => {
    try { return parseSavedWorks(localStorage.getItem(key)); } catch { return []; }
  });
  const [status, setStatus] = useState("");
  useEffect(() => {
    const sync = (event: StorageEvent): void => {
      if (event.key === key || event.key === null) setIds(parseSavedWorks(event.newValue));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function toggle(id: string): void {
    const saved = ids.includes(id);
    const next = saved ? ids.filter(item => item !== id) : [...ids, id].slice(-500);
    setIds(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setStatus(saved ? "已取消收藏。" : "已收藏，可在作品页的“只看收藏”中查看。");
    } catch { setStatus("浏览器无法保存收藏，本次打开期间仍可使用。"); }
  }
  return <SavedContext.Provider value={{ ids, toggle, status }}>{children}</SavedContext.Provider>;
}
export const useSavedWorks = () => useContext(SavedContext);
export function SaveWorkButton({ id, title }: { id: string; title: string }): JSX.Element {
  const { ids, toggle } = useSavedWorks();
  const saved = ids.includes(id);
  return <button type="button" className="btn btn-secondary save-work" aria-pressed={saved}
    aria-label={`${saved ? "取消收藏" : "收藏作品"}：${title}`} onClick={() => toggle(id)}>{saved ? "已收藏 ✓" : "收藏作品 +"}</button>;
}

import { FormEvent, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { emptyInquiry, inquiryMessage, parseInquiry, type InquiryDraft } from "../lib/visitorTools";

const draftKey = "yvanlouise.inquiry.v1";
export function InquiryComposer(): JSX.Element {
  const [params] = useSearchParams();
  const [draft, setDraft] = useState<InquiryDraft>(() => {
    let initial = { ...emptyInquiry };
    try { initial = parseInquiry(sessionStorage.getItem(draftKey)); } catch { /* Drafts still work without storage. */ }
    const work = params.get("work")?.slice(0, 180);
    return { ...initial, ...(work ? { subject: `关于作品：${work}`, kind: "作品交流" } : {}),
      ...(params.get("kind") === "commission" ? { kind: "委托合作" } : {}) };
  });
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [message, setMessage] = useState("");
  const [generated, setGenerated] = useState(false);
  const [copying, setCopying] = useState(false);
  const output = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try { sessionStorage.setItem(draftKey, JSON.stringify(draft)); setStorageAvailable(true); }
    catch { setStorageAvailable(false); }
  }, [draft]);
  function update(key: keyof InquiryDraft, value: string): void {
    setDraft(previous => ({ ...previous, [key]: value })); setGenerated(false); setMessage("");
  }
  function generate(event: FormEvent): void {
    event.preventDefault();
    if (!draft.subject.trim() || !draft.body.trim()) { setMessage("请填写主题和具体需求，不能只输入空格。"); return; }
    setGenerated(true); setMessage("联系内容已生成。复制后，选择下方公开联系入口发送给我。");
  }
  async function copy(): Promise<void> {
    setCopying(true);
    try { await navigator.clipboard.writeText(inquiryMessage(draft)); setMessage("已复制，请打开联系入口并粘贴发送。"); }
    catch { output.current?.focus(); output.current?.select(); setMessage("自动复制不可用，已选中联系内容，可手动复制。"); }
    finally { setCopying(false); }
  }
  return <section className="section panel stack inquiry-composer" aria-labelledby="inquiry-title">
    <div><span className="badge">开始交流</span><h2 id="inquiry-title">整理你的想法与需求</h2>
      <p className="meta">填写内容仅保存在本次浏览器会话。生成后复制到你选择的联系平台，不会自动发送。</p></div>
    <form className="inquiry-fields" onSubmit={generate}>
      <div><label htmlFor="inquiry-kind">交流类型</label><select id="inquiry-kind" value={draft.kind} onChange={event => update("kind", event.target.value)}>
        {["作品交流", "委托合作", "问题反馈", "其他"].map(kind => <option key={kind}>{kind}</option>)}
      </select></div>
      <label>主题<input required maxLength={200} value={draft.subject} placeholder="想交流的作品或项目" onChange={event => update("subject", event.target.value)} /></label>
      <div className="inquiry-wide"><label htmlFor="inquiry-body">具体需求</label><textarea id="inquiry-body" required maxLength={3000} rows={6} value={draft.body} placeholder="希望完成什么、使用场景、交付形式，以及可参考的作品链接。问题反馈请写明出现问题的页面和操作步骤。" onChange={event => update("body", event.target.value)} /></div>
      <label>预算范围（选填）<input maxLength={200} value={draft.budget} placeholder="例如：待沟通 / 预算上限" onChange={event => update("budget", event.target.value)} /></label>
      <label>期望时间（选填）<input maxLength={200} value={draft.deadline} placeholder="例如：12 月中旬，时间可协商" onChange={event => update("deadline", event.target.value)} /></label>
      <div className="cta-row inquiry-wide"><button type="submit" className="btn btn-primary">生成联系内容</button><button className="btn btn-secondary" type="button" onClick={() => {
        setDraft({ ...emptyInquiry }); setGenerated(false); setMessage("草稿已清空。");
      }}>清空草稿</button></div>
    </form>
    {!storageAvailable ? <p className="meta">当前浏览器无法保存草稿，离开页面前请先复制内容。</p> : null}
    {generated ? <div className="stack"><label htmlFor="inquiry-output">可复制的联系内容</label><textarea id="inquiry-output" ref={output} readOnly rows={8} value={inquiryMessage(draft)} onFocus={event => event.currentTarget.select()} /><button type="button" className="btn btn-secondary" disabled={copying} onClick={() => void copy()}>{copying ? "复制中…" : "复制联系内容"}</button></div> : null}
    <p role="status" className="meta">{message}</p>
  </section>;
}

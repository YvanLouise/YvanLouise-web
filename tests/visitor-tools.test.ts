import test from "node:test";
import assert from "node:assert/strict";
import { emptyInquiry, inquiryMessage, paginateWorks, parseInquiry, parseSavedWorks, workListeningUrl } from "../public-site/src/lib/visitorTools";
import { sampleWorks } from "../shared/src/data/sampleData";
import { filterWorks } from "../shared/src/lib/workSearch";

test("saved works tolerate corrupted storage and retain only bounded unique ids", () => {
  for (const value of [null, "broken", "{}", "null"]) assert.deepEqual(parseSavedWorks(value), []);
  assert.deepEqual(parseSavedWorks(JSON.stringify(["a", null, 1, "a", "", "b", "x".repeat(201)])), ["a", "b"]);
  assert.equal(parseSavedWorks(JSON.stringify(Array.from({ length: 600 }, (_, index) => String(index)))).length, 500);
});

test("pagination clamps invalid URLs and shrinking results without mutating input", () => {
  const items = Array.from({ length: 34 }, (_, index) => index);
  assert.deepEqual(paginateWorks(items, "2").items, items.slice(12, 24));
  assert.equal(paginateWorks(items, "999").page, 3);
  for (const value of [null, "-1", "NaN", "Infinity", "2.5"]) assert.equal(paginateWorks(items, value).page, 1);
  assert.deepEqual(paginateWorks([], "4"), { items: [], page: 1, pages: 1 });
  assert.equal(items.length, 34);
});

test("listening shortcuts accept only exact NetEase song destinations", () => {
  const work = { ...sampleWorks[0], type: "music" as const, demoUrl: "https://www.bilibili.com/video/test", detailIntro: "" };
  const withUrl = (url: string) => ({ ...work, detailSections: [{ title: "收听", body: `网易云：${url}` }] });
  assert.equal(workListeningUrl(withUrl("https://music.163.com/#/song?id=3345245310")), "https://music.163.com/#/song?id=3345245310");
  assert.equal(workListeningUrl(withUrl("https://music.163.com/song?id=123&tracking=1")), "https://music.163.com/#/song?id=123");
  for (const url of ["https://music.163.com.evil.test/song?id=123", "https://music.163.com/artist?id=123", "https://music.163.com/song?id=bad", "https://user:password@music.163.com/song?id=123"]) assert.equal(workListeningUrl(withUrl(url)), undefined);
  assert.equal(workListeningUrl({ ...withUrl("https://music.163.com/song?id=123"), type: "software" }), undefined);
});

test("inquiry drafts tolerate malformed storage, limit text and format optional details", () => {
  assert.deepEqual(parseInquiry("invalid"), emptyInquiry);
  assert.deepEqual(parseInquiry('{"subject":123,"body":null}'), emptyInquiry);
  assert.equal(parseInquiry(JSON.stringify({ body: "a".repeat(4000) })).body.length, 3000);
  const draft = { ...emptyInquiry, subject: " 中文填词 ", body: "第一行\n第二行", budget: " 待商议 ", deadline: "12月" };
  assert.equal(inquiryMessage(draft), "交流类型：作品交流\n主题：中文填词\n\n第一行\n第二行\n\n预算范围：待商议\n期望时间：12月");
  assert(!inquiryMessage(emptyInquiry).includes("预算"));
});

test("search finds full-width keywords and details without changing source order", () => {
  const works = [{ ...sampleWorks[0], title: "ＡＩ 工具", detailSections: [{ title: "用途", body: "透明背景素材" }] }];
  assert.equal(filterWorks(works, "all", "ai 透明", "newest").length, 1);
  assert.equal(filterWorks(works, "all", "不存在", "newest").length, 0);
});

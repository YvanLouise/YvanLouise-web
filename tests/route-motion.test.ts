import test from "node:test";
import assert from "node:assert/strict";
import { createElement, Suspense } from "react";
import { renderToString } from "react-dom/server";
import { routeDirection, routePage } from "../public-site/src/lib/routeMotion";
import { lazyPage } from "../public-site/src/lib/routePages";

test("preloaded routes deduplicate imports and render without a Suspense fallback frame", async () => {
  let loads = 0;
  const route = lazyPage(async () => { loads += 1; return { default: () => createElement("h1", null, "Ready") }; });
  const pending = route.preload();
  assert.equal(route.preload(), pending);
  await pending;
  const html = renderToString(createElement(Suspense, { fallback: createElement("p", null, "Loading") }, createElement(route.Page)));
  assert.match(html, /<h1>Ready<\/h1>/);
  assert.doesNotMatch(html, /Loading/);
  assert.equal(loads, 1);
});

test("route preloading matches public, detail, preview and legacy routes", () => {
  const paths = { "/": "home", "/about/": "about", "/works": "works", "/works/music-1": "workDetail", "/preview/works": "works", "/preview/home": "home", "/preview/unknown": "home", "/admin/login": "legacyAdmin", "/dashboard": "legacyAdmin", "/unknown": "notFound", "/works/one/two": "notFound" };
  for (const [path, expected] of Object.entries(paths)) assert.equal(routePage(path), expected, path);
});

test("route direction follows navigation order and the work detail hierarchy", () => {
  assert.equal(routeDirection("/", "/works"), 1);
  assert.equal(routeDirection("/contact", "/about"), -1);
  assert.equal(routeDirection("/works", "/works/music-1"), 1);
  assert.equal(routeDirection("/works/music-1", "/works"), -1);
  assert.equal(routeDirection("/works/music-1", "/works/music-2"), 1);
  assert.equal(routeDirection("/missing", "/"), 1);
});

test("browser history direction overrides route order without animating same-page updates", () => {
  assert.equal(routeDirection("/contact", "/", 1), 1);
  assert.equal(routeDirection("/", "/contact", -1), -1);
  assert.equal(routeDirection("/works", "/works", -1), 0);
});

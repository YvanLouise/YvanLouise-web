import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import launcher from "../scripts/local-launcher.cjs";

const workspace = path.resolve(".");

async function server(t: TestContext, body: () => unknown): Promise<number> {
  const instance = http.createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(body()));
  });
  await new Promise<void>((resolve, reject) => {
    instance.once("error", reject);
    instance.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    instance.closeAllConnections();
    await new Promise<void>(resolve => instance.close(() => resolve()));
  });
  return (instance.address() as { port: number }).port;
}

async function freePort(): Promise<number> {
  const instance = http.createServer();
  await new Promise<void>(resolve => instance.listen(0, "127.0.0.1", resolve));
  const port = (instance.address() as { port: number }).port;
  await new Promise<void>(resolve => instance.close(() => resolve()));
  return port;
}

test("public site skips a foreign service without stopping it", async t => {
  const foreign = await server(t, () => ({ application: "another-project" }));
  const available = await freePort();
  assert.equal(await launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", { ports: [foreign, available] }), available);
  assert.equal((await (await fetch(`http://127.0.0.1:${foreign}/`)).json()).application, "another-project");
});

test("public site reuses its compatible instance before choosing an earlier free port", async t => {
  const existing = await server(t, () => ({ service: "public-site", workspace, apiBase: "http://localhost:4000/", localAdmin: true, protocol: 1 }));
  const available = await freePort();
  assert.equal(await launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", { ports: [available, existing] }), existing);
});

test("public site does not reuse a different workspace or API connection", async t => {
  let identity = { service: "public-site", workspace: `${workspace}-other`, apiBase: "http://127.0.0.1:4000", localAdmin: true, protocol: 1 };
  const incompatible = await server(t, () => identity);
  const available = await freePort();
  const options = { ports: [incompatible, available] };
  assert.equal(await launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", options), available);
  identity = { ...identity, workspace, apiBase: "http://127.0.0.1:4999" };
  assert.equal(await launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", options), available);
});

test("public port selection respects cancellation and reports exhaustion", async t => {
  const foreign = await server(t, () => ({ application: "another-project" }));
  await assert.rejects(launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", { ports: [foreign] }), /No available public-site port/);
  await assert.rejects(launcher.selectPublicPort(workspace, "http://127.0.0.1:4000", { signal: AbortSignal.abort(), ports: [foreign] }), { name: "AbortError" });
  await assert.rejects(launcher.selectPublicPort(workspace, `http://127.0.0.1:${foreign}`, { ports: [foreign] }), /No available/);
});

test("selected public port is shared by Vite, API CORS and admin preview without widening admin access", t => {
  const previous = process.env.CORS_ORIGIN;
  process.env.CORS_ORIGIN = "https://existing.example.test";
  t.after(() => { if (previous === undefined) delete process.env.CORS_ORIGIN; else process.env.CORS_ORIGIN = previous; });
  const baseline = launcher.createServices(workspace, true);
  const selected = 5188;
  const services = launcher.createServices(workspace, true, "admin", { publicPort: selected });
  const publicSite = services.find(service => service.name === "public-site");
  assert.equal(publicSite.port, selected);
  assert.deepEqual(publicSite.args.slice(1), ["--host", "127.0.0.1", "--port", String(selected), "--strictPort"]);
  for (const service of services) {
    assert.equal(service.env.VITE_PUBLIC_SITE_URL, `http://127.0.0.1:${selected}`);
    assert(service.env.CORS_ORIGIN.split(",").includes(`http://127.0.0.1:${selected}`));
    assert(service.env.CORS_ORIGIN.split(",").includes("https://existing.example.test"));
    assert.equal(service.env.LOCAL_ADMIN_ORIGINS, baseline[0].env.LOCAL_ADMIN_ORIGINS);
  }
  for (const publicPort of [0, 5174, services[0].port, 65536]) assert.throws(() => launcher.createServices(workspace, true, "admin", { publicPort }), /Invalid public-site port/);
});

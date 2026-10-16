import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { EventEmitter } from "node:events";
import { execFile, type ExecFileException } from "node:child_process";
import launcher from "../scripts/local-launcher.cjs";

const workspace = path.resolve(".");
const installFixture = path.resolve("tests/fixtures/launcher-install.cjs");

function temp(t: TestContext): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "launcher resilience ! "));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function backendEnv(root: string, content: string): void {
  fs.mkdirSync(path.join(root, "backend"), { recursive: true });
  fs.writeFileSync(path.join(root, "backend", ".env"), content);
}

async function listen(t: TestContext, server: http.Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  return (server.address() as { port: number }).port;
}

async function eventually(check: () => boolean, message: string, timeoutMs = 6000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  assert.fail(message);
}

async function bounded<T>(promise: Promise<T>, timeoutMs = 8000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Owned command did not finish after cancellation.")), timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function processAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

test("startup lock release is idempotent and cannot release a later generation", t => {
  const root = temp(t);
  const first = launcher.acquireLock(root);
  first();
  const second = launcher.acquireLock(root);
  try {
    first();
    assert.equal(launcher.acquireLock(root), null);
  } finally { second(); }
  second();
  assert.equal(fs.existsSync(path.join(root, ".local-admin", "startup.lock")), false);
});

test("readiness errors include only a bounded tail of the failing service log", async t => {
  const root = temp(t);
  const logPath = path.join(root, "service.log");
  fs.writeFileSync(logPath, "old diagnostic\n".repeat(2000) + "Error: dedicated fixture could not start\n");
  const failed = { exitCode: 7, signalCode: null };
  await assert.rejects(launcher.waitForReady({ name: "log-fixture", port: 4000, logPath }, failed), (error: Error) => {
    assert.match(error.message, /exited before becoming ready \(7\)/);
    assert.match(error.message, /Error: dedicated fixture could not start/);
    assert(error.message.length < 2500);
    return true;
  });
});

test("owned command handles success and nonzero exit without a shell", async () => {
  await launcher.runOwnedCommand(process.execPath, ["-e", "process.exit(0)"], { stdio: "ignore" });
  await assert.rejects(launcher.runOwnedCommand(process.execPath, ["-e", "process.exit(7)"], { stdio: "ignore" }), /exited \(7\)/);
});

test("a pre-cancelled owned command cannot start an installer", async t => {
  const root = temp(t);
  await assert.rejects(launcher.runOwnedCommand(process.execPath, [installFixture], { cwd: root, signal: AbortSignal.abort(), stdio: "ignore" }), { name: "AbortError" });
  assert.equal(fs.existsSync(path.join(root, "owned-process.json")), false);
});

test("stopping a startup session shares the same cleanup promise", async t => {
  const root = temp(t);
  const session = await launcher.startServices([], { logDir: path.join(root, "logs"), log() {} });
  const stopping = session.stop();
  assert.equal(session.stop(), stopping);
  await stopping;
});

test("a pre-cancelled startup cannot reuse or stop an existing ready service", async t => {
  const root = temp(t);
  const server = http.createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ service: "owned-ready-fixture", workspace: root, localAdmin: true, protocol: 1 }));
  });
  const port = await listen(t, server);
  const service = { name: "owned-ready-fixture", workspace: root, port, healthPath: "/health" };
  assert.equal(await launcher.probeService(service), "ready");
  await assert.rejects(launcher.startServices([service], {
    signal: AbortSignal.abort(),
    logDir: path.join(root, "logs"),
    log() {}
  }), /cancel|abort/i);
  assert.equal(await launcher.probeService(service), "ready");
});

test("backend port resolution works before dependencies or env files are installed", t => {
  const root = temp(t);
  assert.equal(launcher.resolveBackendPort(root, {}), 4000);
  assert.equal(launcher.resolveBackendPort(root, { PORT: "4567" }), 4567);
  assert.equal(fs.existsSync(path.join(root, "backend")), false);
});

test("backend port resolution supports dotenv quotes, comments and last assignment", t => {
  const root = temp(t);
  for (const source of [
    "PORT=4567\n",
    "PORT=4567 # local API\n",
    "PORT = '4567' # local API\n",
    'export PORT = "4567" # local API\n',
    "# PORT=5173\nOTHER=ignored\nPORT=4567\n",
    "\uFEFFPORT=4321\r\nPORT='4567' # final assignment wins\r\n"
  ]) {
    backendEnv(root, source);
    assert.equal(launcher.resolveBackendPort(root, {}), 4567, source);
    assert.equal(launcher.resolveBackendPort(root, { PORT: "5678" }), 5678, source);
  }
});

test("backend port resolution rejects invalid and reserved ports in files and environment", t => {
  const root = temp(t);
  for (const value of ["0", "-1", "65536", "4000.5", "not-a-port", "5173", "5174", '"4567"invalid']) {
    backendEnv(root, `PORT=${value}\n`);
    assert.throws(() => launcher.resolveBackendPort(root, {}), /PORT|port/i, value);
    backendEnv(root, "PORT=4567\n");
    assert.throws(() => launcher.resolveBackendPort(root, { PORT: value }), /PORT|port/i, value);
  }
  backendEnv(root, "PORT=invalid\n");
  assert.equal(launcher.resolveBackendPort(root, { PORT: "4567" }), 4567);
});

test("dependency installation is blocked by the configured API port without stopping its owner", async t => {
  const root = temp(t);
  const server = http.createServer((_req, res) => res.end("owned fixture"));
  const port = await listen(t, server);
  backendEnv(root, `PORT='${port}' # custom local API\n`);
  await assert.rejects(launcher.assertSafeToInstall(root, {}), new RegExp(String(port)));
  backendEnv(root, "PORT=4000\n");
  await assert.rejects(launcher.assertSafeToInstall(root, { PORT: String(port) }), new RegExp(String(port)));
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), "owned fixture");
});

test("cancelling an owned command removes its own node descendant before rejecting", { timeout: 20000 }, async t => {
  const root = temp(t);
  fs.copyFileSync(installFixture, path.join(root, "launcher-install.cjs"));
  const pidFile = path.join(root, "owned-process.json");
  const controller = new AbortController();
  const command = process.platform === "win32" ? process.env.ComSpec || "cmd.exe" : process.execPath;
  const args = process.platform === "win32"
    ? ["/d", "/s", "/c", "node.exe launcher-install.cjs"]
    : ["launcher-install.cjs"];
  const outcome: Promise<{ error: Error | null }> = launcher.runOwnedCommand(command, args, { cwd: root, signal: controller.signal, stdio: "ignore" })
    .then(() => ({ error: null }), (error: Error) => ({ error }));
  let ownedPid: number | undefined;
  try {
    let record: { pid: number; parentPid: number } | undefined;
    await eventually(() => {
      try {
        record = JSON.parse(fs.readFileSync(pidFile, "utf8"));
        return Number.isSafeInteger(record?.pid) && Number.isSafeInteger(record?.parentPid);
      } catch {
        return false;
      }
    }, "The dedicated command fixture did not become ready.");
    assert.ok(record);
    assert.ok(Number.isSafeInteger(record.pid) && record.pid > 0 && record.pid !== process.pid);
    ownedPid = record.pid;
    assert.equal(processAlive(ownedPid), true);
    if (process.platform === "win32") assert.notEqual(record.parentPid, process.pid, "The Windows fixture must run below cmd.exe.");
    controller.abort();
    const { error } = await bounded(outcome);
    assert.ok(error, "Cancellation must not report a successful command.");
    assert.match(error.message, /cancel|abort/i);
    assert.equal(error.name, "AbortError");
    await eventually(() => !processAlive(ownedPid!), "The owned node descendant survived cancellation.");
  } finally {
    controller.abort();
    // Only this fixture's freshly recorded process may need cleanup on a failed assertion.
    if (ownedPid && processAlive(ownedPid)) process.kill(ownedPid);
    await bounded(outcome).catch(() => {});
  }
});

test("waiting for a session accepts cancellation and removes exit listeners", async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null });
  const controller = new AbortController();
  const waiting = launcher.waitForSession({ children: [child] }, controller.signal);
  controller.abort();
  await waiting;
  assert.equal(child.listenerCount("exit"), 0);
  await launcher.waitForSession({ children: [child] }, AbortSignal.abort());
});

test("waiting for a session reports unexpected service exit and removes listeners", async () => {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null });
  const waiting = launcher.waitForSession({ children: [child] }, new AbortController().signal);
  child.emit("exit", 7, null);
  await assert.rejects(waiting, /service|stopped|exit/i);
  assert.equal(child.listenerCount("exit"), 0);
});

function runBatch(entry: string, args: string[], cwd: string): Promise<{ error: ExecFileException | null; stdout: string; stderr: string }> {
  return new Promise(resolve => {
    execFile(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `""${entry}" ${args.join(" ")}"`], {
      cwd,
      encoding: "utf8",
      windowsHide: true,
      windowsVerbatimArguments: true,
      timeout: 5000
    }, (error, stdout, stderr) => resolve({ error, stdout, stderr }));
  });
}

test("Windows batch entry points preserve help, failure codes and noninteractive options", { skip: process.platform !== "win32", timeout: 60000 }, async t => {
  const root = temp(t);
  for (const name of ["start-admin-site.bat", "start-public-site.bat"]) {
    const entry = path.join(workspace, name);
    const help = await runBatch(entry, ["--help"], root);
    assert.equal(help.error, null, help.stdout + help.stderr);
    assert.match(help.stdout, /--check/);
    for (const args of [
      ["--help", "--invalid-launcher-option"],
      ["--no-pause", "--invalid-launcher-option"],
      ["--invalid-launcher-option", "--check"]
    ]) {
      const result = await runBatch(entry, args, root);
      const output = result.stdout + result.stderr;
      assert.equal(result.error?.code, 1, `${name} ${args.join(" ")}\n${output}`);
      assert.notEqual(result.error?.killed, true, output);
      assert.match(output, /Unknown option: --invalid-launcher-option/);
      assert.doesNotMatch(output, /Press any key|请按任意键/i);
    }
  }
});

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { randomUUID } = require('node:crypto');
const execFileAsync = promisify(execFile);
const workspace = path.resolve(__dirname, '..');
const publicPorts = [5173, 5175, 5176, 5177, 5178, 5179];

function parseOptions(args, mode = 'admin') {
  const known = new Set(['--check', '--no-open', '--no-pause', '--help', ...(mode === 'admin' ? ['--with-preview'] : [])]);
  for (const arg of args) if (!known.has(arg)) throw new Error(`Unknown option: ${arg}. Use --help.`);
  return { check: args.includes('--check'), open: !args.includes('--no-open'), preview: args.includes('--with-preview'), help: args.includes('--help') };
}

function sameWorkspace(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const normalize = value => path.resolve(value).replace(/\\/g, '/').toLowerCase();
  return normalize(a) === normalize(b);
}

function sameApi(a, b) {
  return String(a).replace('://localhost:', '://127.0.0.1:').replace(/\/$/, '') === String(b).replace('://localhost:', '://127.0.0.1:').replace(/\/$/, '');
}

function cancellationError() {
  const error = new Error('Startup cancelled.');
  error.name = 'AbortError';
  return error;
}

function assertNotCancelled(signal) {
  if (signal?.aborted) throw cancellationError();
}

function delay(ms, signal) {
  assertNotCancelled(signal);
  return new Promise((resolve, reject) => {
    const finish = error => { clearTimeout(timer); signal?.removeEventListener('abort', cancel); error ? reject(error) : resolve(); };
    const cancel = () => finish(cancellationError());
    const timer = setTimeout(() => finish(), ms);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

function portOpen(port, signal) {
  assertNotCancelled(signal);
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let settled = false;
    const finish = (open, error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      signal?.removeEventListener('abort', cancel);
      error ? reject(error) : resolve(open);
    };
    const cancel = () => finish(false, cancellationError());
    signal?.addEventListener('abort', cancel, { once: true });
    socket.setTimeout(700, () => finish(true));
    socket.once('connect', () => finish(true));
    socket.once('error', error => finish(error.code !== 'ECONNREFUSED'));
  });
}

async function probeService(service, signal) {
  assertNotCancelled(signal);
  if (!await portOpen(service.port, signal)) return 'free';
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timer = setTimeout(cancel, 1000);
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    assertNotCancelled(signal);
    const response = await fetch(`http://127.0.0.1:${service.port}${service.healthPath}`, { signal: controller.signal, redirect: 'error' });
    const data = await response.json();
    assertNotCancelled(signal);
    return response.ok && data.protocol === 1 && data.service === service.name && data.localAdmin === true &&
      sameWorkspace(data.workspace, service.workspace) && (service.apiBase === undefined || sameApi(data.apiBase, service.apiBase)) ? 'ready' : 'conflict';
  } catch { assertNotCancelled(signal); return 'conflict'; }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
}

function serviceError(service, message) {
  let tail = '';
  if (service?.logPath) {
    let fd;
    try {
      fd = fs.openSync(service.logPath, 'r');
      const size = fs.fstatSync(fd).size;
      const buffer = Buffer.alloc(Math.min(size, 8192));
      const bytes = fs.readSync(fd, buffer, 0, buffer.length, Math.max(0, size - buffer.length));
      tail = buffer.subarray(0, bytes).toString('utf8').trim().split(/\r?\n/).slice(-10).join('\n').slice(-2000);
    } catch { /* The service may fail before creating its log. */ }
    finally { if (fd !== undefined) fs.closeSync(fd); }
  }
  return new Error(`${service?.name || 'Service'} ${message}. Log: ${service?.logPath || '(existing service)'}${tail ? `\nRecent output:\n${tail}` : ''}`);
}

async function waitForReady(service, child, timeoutMs = 30000, signal) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    assertNotCancelled(signal);
    if (child && (child.exitCode !== null || child.signalCode !== null || child.spawnFailure)) throw serviceError(service, `exited before becoming ready (${child.spawnFailure?.message || child.signalCode || child.exitCode})`);
    const state = await probeService(service, signal);
    assertNotCancelled(signal);
    if (state === 'ready') return;
    await delay(250, signal);
  }
  throw serviceError(service, `did not become ready within ${timeoutMs / 1000}s; check port ${service.port}`);
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = error => { clearTimeout(timer); child.removeListener('exit', onExit); error ? reject(error) : resolve(); };
    const onExit = () => finish();
    const timer = setTimeout(() => finish(new Error(`Process ${child.pid} did not exit within ${timeoutMs / 1000}s.`)), timeoutMs);
    child.once('exit', onExit);
  });
}

async function stopChild(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    // Only kill a still-owned child tree; never kill processes by port or image name.
    try { await execFileAsync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 5000, maxBuffer: 256 * 1024 }); }
    catch (error) {
      if (child.exitCode === null && child.signalCode === null) throw new Error(`Could not stop owned process tree ${child.pid}: ${error.message}. Check its permissions; no unrelated process was stopped.`);
    }
    await waitForExit(child, 2000);
  } else {
    child.kill('SIGTERM');
    try { await waitForExit(child, 2000); }
    catch { child.kill('SIGKILL'); await waitForExit(child, 2000); }
  }
}

async function startServices(services, { logDir, timeoutMs = 30000, signal, log = console.log } = {}) {
  const children = [];
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  let stopping;
  const stop = () => stopping ??= (async () => {
    controller.abort();
    signal?.removeEventListener('abort', cancel);
    const results = await Promise.allSettled(children.map(stopChild));
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) throw new Error(failures.map(result => result.reason.message).join('\n'));
  })();
  try {
    assertNotCancelled(signal);
    const states = await Promise.all(services.map(service => probeService(service, controller.signal)));
    assertNotCancelled(signal);
    const conflict = services.find((_, index) => states[index] === 'conflict');
    if (conflict) throw new Error(`Port ${conflict.port} is occupied by an unrecognized or incompatible service. Close its original window, then retry. No existing process was stopped.`);
    fs.mkdirSync(logDir, { recursive: true });
    const pending = services.map((service, index) => {
      assertNotCancelled(controller.signal);
      if (states[index] === 'ready') { log(`[reuse] ${service.name} :${service.port}`); return Promise.resolve(); }
      service.logPath = path.join(logDir, `${Date.now()}-${service.name}.log`);
      const fd = fs.openSync(service.logPath, 'a');
      let child;
      try {
        child = spawn(process.execPath, service.args, { cwd: service.cwd, env: service.env, windowsHide: true, stdio: ['ignore', fd, fd] });
      } finally { fs.closeSync(fd); }
      child.once('error', error => { child.spawnFailure = error; });
      child.launcherService = service;
      children.push(child);
      log(`[start] ${service.name} :${service.port} -> ${service.logPath}`);
      return waitForReady(service, child, timeoutMs, controller.signal);
    });
    await Promise.all(pending);
    assertNotCancelled(controller.signal);
    return { children, stop };
  } catch (error) {
    try { await stop(); }
    catch (cleanup) { throw new Error(`${error.message}\nCleanup failed: ${cleanup.message}`); }
    throw error;
  }
}

function runOwnedCommand(command, args, { cwd, signal, stdio = 'inherit' } = {}) {
  return new Promise((resolve, reject) => {
    assertNotCancelled(signal);
    // AbortSignal on spawn only kills the shell, leaving npm descendants alive.
    const child = spawn(command, args, { cwd, windowsHide: true, stdio });
    let settled = false;
    let stopping;
    const finish = error => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', cancel);
      error ? reject(error) : resolve();
    };
    const cancel = () => {
      stopping ??= stopChild(child).then(() => finish(cancellationError()), finish);
    };
    child.once('error', finish);
    child.once('close', (code, stoppedBy) => {
      if (stopping) return;
      finish(code === 0 ? undefined : new Error(`${path.basename(command)} exited (${stoppedBy || code}). Check the output above.`));
    });
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
  });
}

function waitForSession(session, signal) {
  if (signal?.aborted || !session.children.length) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const listeners = new Map();
    const finish = error => {
      signal?.removeEventListener('abort', cancel);
      for (const [child, listener] of listeners) child.removeListener('exit', listener);
      error ? reject(error) : resolve();
    };
    const cancel = () => finish();
    signal?.addEventListener('abort', cancel, { once: true });
    for (const child of session.children) {
      const onExit = (code, stoppedBy) => finish(signal?.aborted ? undefined : serviceError(child.launcherService, `stopped (${stoppedBy || code}); restart this launcher`));
      if (child.exitCode !== null || child.signalCode !== null) { onExit(child.exitCode, child.signalCode); return; }
      listeners.set(child, onExit);
      child.once('exit', onExit);
    }
  });
}

function acquireLock(root) {
  const dir = path.join(root, '.local-admin');
  fs.mkdirSync(dir, { recursive: true });
  // Older launchers hold launcher.lock for their lifetime; leave that lock intact.
  const file = path.join(dir, 'startup.lock');
  const owner = { pid: process.pid, token: randomUUID() };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(file, 'wx');
      try { fs.writeFileSync(fd, JSON.stringify(owner)); } finally { fs.closeSync(fd); }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        try {
          const current = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (current.pid === owner.pid && current.token === owner.token) fs.unlinkSync(file);
        } catch (error) { if (error.code !== 'ENOENT') throw error; }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let current;
      try { current = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (failure) {
        if (failure.code === 'ENOENT') continue;
        if (failure instanceof SyntaxError) {
          try { if (Date.now() - fs.statSync(file).mtimeMs < 2000) return null; }
          catch (missing) { if (missing.code === 'ENOENT') continue; throw missing; }
        }
        throw new Error(`Launcher lock is incomplete. Inspect ${file} before retrying.`);
      }
      if (!Number.isSafeInteger(current.pid) || current.pid <= 0) throw new Error(`Invalid launcher lock: ${file}`);
      try { process.kill(current.pid, 0); return null; }
      catch (failure) { if (failure.code === 'EPERM') return null; if (failure.code !== 'ESRCH') throw failure; }
      try {
        const latest = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (latest.pid !== current.pid || latest.token !== current.token) continue;
        fs.unlinkSync(file);
      } catch (missing) { if (missing.code !== 'ENOENT') throw missing; }
    }
  }
  throw new Error('Another launcher is starting. Retry shortly.');
}

function missingDependencies(root) {
  const modules = ['tsx/cli', 'vite/package.json', 'dotenv', 'express', 'react', 'react-dom', 'react-router-dom', '@vitejs/plugin-react', 'zod', 'pg', 'bcryptjs', 'cookie-parser', 'cors', 'helmet', 'jsonwebtoken'];
  return modules.filter(name => { try { require.resolve(name, { paths: [root] }); return false; } catch { return true; } });
}

async function waitForLock(root, signal, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    assertNotCancelled(signal);
    const release = acquireLock(root);
    if (release) return release;
    await delay(250, signal);
  }
  throw new Error('Another launcher is still starting. Retry when it is ready.');
}

function ensureEnvFiles(root, preview, mode = 'admin') {
  for (const folder of ['backend', `${mode}-site`, ...(preview && mode === 'admin' ? ['public-site'] : [])]) {
    const target = path.join(root, folder, '.env');
    if (fs.existsSync(target)) continue;
    fs.copyFileSync(path.join(root, folder, '.env.example'), target, fs.constants.COPYFILE_EXCL);
    console.log(`[config] Created ${folder}/.env from template; existing configurations are never overwritten.`);
  }
}

function resolveBackendPort(root, environment = process.env) {
  let configured = '';
  const envFile = path.join(root, 'backend', '.env');
  if (fs.existsSync(envFile)) {
    // This check must work before dotenv or any project dependency is installed.
    for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?PORT\s*(?:=|:\s+)\s*(.*)$/);
      if (!match) continue;
      const quoted = match[1].match(/^(["'`])(.*?)\1\s*(?:#.*)?$/);
      configured = quoted ? quoted[2].trim() : match[1].split('#')[0].trim();
    }
  }
  const port = Number(environment.PORT?.trim() || configured || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535 || [5173, 5174].includes(port)) throw new Error('Invalid backend PORT; choose 1-65535, excluding 5173 and 5174.');
  return port;
}

async function selectPublicPort(root, apiBase, { signal, ports = publicPorts } = {}) {
  const apiPort = Number(new URL(apiBase).port || 80);
  let available;
  for (const port of ports) {
    if (port === apiPort || port === 5174) continue;
    const state = await probeService({ name: 'public-site', workspace: root, port, healthPath: '/__local-launcher', apiBase }, signal);
    // Prefer an existing instance even if an earlier port has become free.
    if (state === 'ready') return port;
    if (state === 'free' && available === undefined) available = port;
  }
  assertNotCancelled(signal);
  if (available !== undefined) return available;
  throw new Error(`No available public-site port among ${ports.join(', ')}. Existing services were left running.`);
}

async function assertSafeToInstall(root, environment = process.env, signal, publicPort = 5173) {
  const ports = [...new Set([resolveBackendPort(root, environment), publicPort, 5174])];
  const occupied = (await Promise.all(ports.map(async port => await portOpen(port, signal) ? port : null))).filter(Boolean);
  // A fallback instance may still use this workspace's node_modules.
  for (const port of publicPorts.filter(port => !ports.includes(port))) {
    const state = await probeService({ name: 'public-site', workspace: root, port, healthPath: '/__local-launcher' }, signal);
    if (state === 'ready') occupied.push(port);
  }
  assertNotCancelled(signal);
  if (occupied.length) throw new Error(`Dependencies are incomplete. Ports ${occupied.join(', ')} are in use; stop their services before running npm ci. No installation was started.`);
}

function createServices(root, preview, mode = 'admin', { publicPort = 5173 } = {}) {
  const dotenv = require(require.resolve('dotenv', { paths: [root] }));
  const backendEnvFile = path.join(root, 'backend', '.env');
  const fileEnv = fs.existsSync(backendEnvFile) ? dotenv.parse(fs.readFileSync(backendEnvFile)) : {};
  const port = resolveBackendPort(root);
  if (!Number.isInteger(publicPort) || publicPort < 1 || publicPort > 65535 || [port, 5174].includes(publicPort)) throw new Error('Invalid public-site port. It must differ from the API and admin ports.');
  const apiBase = `http://127.0.0.1:${port}`;
  const vite = path.join(path.dirname(require.resolve('vite/package.json', { paths: [root] })), 'bin', 'vite.js');
  const publicUrl = `http://127.0.0.1:${publicPort}`;
  const env = { ...process.env, NODE_ENV: 'development', PORT: String(port), VITE_API_BASE_URL: apiBase, VITE_BASE_PATH: '/', VITE_PUBLIC_SITE_URL: publicUrl };
  const publicOrigins = [...new Set([...publicPorts, publicPort])].filter(candidate => candidate !== port).flatMap(candidate => [`http://127.0.0.1:${candidate}`, `http://localhost:${candidate}`]);
  env.CORS_ORIGIN = [...new Set([...(process.env.CORS_ORIGIN || fileEnv.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174').split(',').map(origin => origin.trim()).filter(Boolean), ...publicOrigins])].join(',');
  env.LOCAL_ADMIN_ORIGINS = [...new Set([...(process.env.LOCAL_ADMIN_ORIGINS || fileEnv.LOCAL_ADMIN_ORIGINS || '').split(','), 'http://127.0.0.1:5174', 'http://localhost:5174', 'http://127.0.0.1:4174', 'http://localhost:4174'].filter(Boolean))].join(',');
  const services = [
    { name: 'backend', port, healthPath: '/api/health', args: [require.resolve('tsx/cli', { paths: [root] }), 'watch', 'src/index.ts'] }
  ];
  if (mode === 'admin') services.push({ name: 'admin-site', port: 5174, healthPath: '/__local-launcher', apiBase, args: [vite, '--host', '127.0.0.1', '--port', '5174', '--strictPort'] });
  if (mode === 'public' || preview) services.push({ name: 'public-site', port: publicPort, healthPath: '/__local-launcher', apiBase, args: [vite, '--host', '127.0.0.1', '--port', String(publicPort), '--strictPort'] });
  return services.map(service => ({ ...service, workspace: root, cwd: path.join(root, service.name), env: { ...env, VITE_SITE_RUNTIME: service.name === 'admin-site' ? 'admin' : 'public' } }));
}

async function prepareServices(root, preview, mode, { signal, log = console.log } = {}) {
  const apiBase = `http://127.0.0.1:${resolveBackendPort(root)}`;
  const publicPort = await selectPublicPort(root, apiBase, { signal });
  if (publicPort !== 5173) log(`[port] Public site will use ${publicPort}; services on other ports were left running.`);
  return createServices(root, preview, mode, { publicPort });
}

function openBrowser(url, signal) {
  // Cancel only the helper, never a browser window the user may already use.
  return execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process '${url}'`], { windowsHide: true, timeout: 5000, signal });
}

async function main(args = process.argv.slice(2), mode = 'admin') {
  if (!['admin', 'public'].includes(mode)) throw new Error('Invalid launcher mode.');
  const options = parseOptions(args, mode);
  if (options.help) {
    console.log(`start-${mode}-site.bat ${mode === 'admin' ? '[--with-preview] ' : ''}[--no-open] [--check] [--no-pause]\nDefault: API + ${mode}, one console. Ctrl+C stops only services started here.\n${mode === 'admin' ? '--with-preview: also start the public-site used by mobile preview\n' : ''}--no-open: start without opening a browser\n--check: read-only dependency/config/service checks; no install, launch or browser\n--no-pause: return immediately after an error when called through the .bat entry`);
    return;
  }
  if (Number(process.versions.node.split('.')[0]) < 20) throw new Error('Node.js 20 or later is required.');
  const missing = missingDependencies(workspace);
  if (options.check) {
    if (missing.length) throw new Error(`Missing dependencies: ${missing.join(', ')}. Run npm ci.`);
    let conflict = false;
    for (const service of await prepareServices(workspace, options.preview, mode)) {
      const state = await probeService(service);
      console.log(`[check] ${service.name} :${service.port} ${state}`);
      conflict ||= state === 'conflict';
    }
    if (conflict) throw new Error('A port is occupied by an incompatible service. Close its original window before starting this launcher.');
    return;
  }
  let releaseLock;
  let session;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    releaseLock = acquireLock(workspace);
    if (!releaseLock) {
      console.log('[wait] Another launcher is starting. Waiting for the shared startup lock...');
      releaseLock = await waitForLock(workspace, controller.signal);
    }
    assertNotCancelled(controller.signal);
    const publicPort = await selectPublicPort(workspace, `http://127.0.0.1:${resolveBackendPort(workspace)}`, { signal: controller.signal });
    if (missingDependencies(workspace).length) {
      // Never replace node_modules while a site may still be using it.
      await assertSafeToInstall(workspace, process.env, controller.signal, publicPort);
      console.log('[install] Installing locked dependencies with npm ci...');
      const command = process.platform === 'win32' ? process.env.ComSpec || process.env.COMSPEC || 'cmd.exe' : 'npm';
      const installArgs = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm.cmd ci --no-audit --no-fund'] : ['ci', '--no-audit', '--no-fund'];
      await runOwnedCommand(command, installArgs, { cwd: workspace, signal: controller.signal });
    }
    assertNotCancelled(controller.signal);
    ensureEnvFiles(workspace, options.preview, mode);
    const services = createServices(workspace, options.preview, mode, { publicPort });
    if (publicPort !== 5173) console.log(`[port] Public site will use ${publicPort}; services on other ports were left running.`);
    session = await startServices(services, { logDir: path.join(workspace, '.local-admin', 'logs'), signal: controller.signal });
    // Serialize startup, not the entire lifetime: another launcher may add a site.
    releaseLock();
    releaseLock = undefined;
    assertNotCancelled(controller.signal);
    const url = mode === 'public' ? `http://127.0.0.1:${publicPort}/` : 'http://127.0.0.1:5174/dashboard';
    console.log(`[ready] ${url}\nAPI: http://127.0.0.1:${services[0].port}${mode === 'admin' ? '\nNo account or password required.' : ''}`);
    console.log('Shared services stay owned by their original window. Keep that window open while either site uses them.');
    if (options.open) await openBrowser(url, controller.signal).catch(() => {
      if (!controller.signal.aborted) console.warn(`[browser] Could not open the browser. Open ${url} manually.`);
    });
    assertNotCancelled(controller.signal);
    if (session?.children.length) {
      console.log('Keep this window open. Press Ctrl+C to stop services started in this window. Logs: .local-admin/logs');
      await waitForSession(session, controller.signal);
    }
  } catch (error) {
    if (!controller.signal.aborted || error.name !== 'AbortError') throw error;
    console.log('[stop] Startup cancelled.');
  } finally {
    try {
      await session?.stop();
      if (session && controller.signal.aborted) console.log('[stop] Stopped services owned by this window; reused services were left running.');
    }
    finally {
      releaseLock?.();
      process.removeListener('SIGINT', cancel);
      process.removeListener('SIGTERM', cancel);
    }
  }
}

module.exports = { parseOptions, sameWorkspace, sameApi, probeService, waitForReady, startServices, acquireLock, waitForLock, missingDependencies, ensureEnvFiles, resolveBackendPort, selectPublicPort, assertSafeToInstall, createServices, prepareServices, runOwnedCommand, waitForSession, main };
if (require.main === module) main().catch(error => { console.error(`[ERROR] ${error.message}`); process.exitCode = 1; });

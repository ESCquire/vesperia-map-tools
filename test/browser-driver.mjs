// Minimal driver for a headless Edge or Chrome over the DevTools protocol, no dependencies.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function launch() {
  const executable = CANDIDATES.find((p) => p && existsSync(p));
  if (!executable) throw Error('No Edge or Chrome found, set BROWSER_PATH.');
  const profile = mkdtempSync(join(tmpdir(), 'vesperia-test-'));
  const child = spawn(executable, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1400,900', '--enable-unsafe-swiftshader', '--no-first-run', 'about:blank']);
  let log = '';
  child.stderr.on('data', (d) => { log += d; });
  let port;
  for (let i = 0; i < 300 && !port; i++) { await sleep(100); port = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/)?.[1]; }
  if (!port) { child.kill(); throw Error('The browser did not start.'); }

  async function openPage(file) {
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((ok) => { socket.onopen = ok; });
    const pending = new Map();
    const errors = [];
    let id = 0;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.id) pending.get(message.id)(message);
      else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    };
    const send = (method, params = {}) => new Promise((ok) => { pending.set(++id, ok); socket.send(JSON.stringify({ id, method, params })); });
    const page = {
      errors,
      async evaluate(expression) {
        const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? 'evaluation failed');
        return result.result.value;
      },
      async setFiles(selector, files) {
        const { result: { root } } = await send('DOM.getDocument');
        const { result: { nodeId } } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
        await send('DOM.setFileInputFiles', { nodeId, files: files.map((f) => resolve(f)) });
      },
      async waitFor(expression, ms = 20000) {
        for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (await page.evaluate(expression)) return;
        throw Error(`timeout: ${expression}`);
      },
      async reload() { await send('Page.reload'); await sleep(300); await page.waitFor("document.readyState === 'complete'"); },
      async screenshot() { return Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'); },
      bringToFront: () => send('Page.bringToFront'),
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: pathToFileURL(resolve(file)).href });
    await sleep(300);
    await page.waitFor("document.readyState === 'complete'");
    return page;
  }
  const close = async () => {
    child.kill();
    await new Promise((ok) => { child.exitCode === null && child.signalCode === null ? child.once('exit', ok) : ok(); });
    for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); return; } catch { await sleep(200); } }
  };
  return { openPage, close };
}

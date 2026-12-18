// Headless Chromium over the DevTools protocol, for the UI test (uitest.mjs) and the demo (tools/demo.mjs).
//   const B = await chromium({ port, profile, onEvent });  B.send(method, params), B.js(expr), B.until(expr, ms, every), B.close()
// onEvent sees every message from the browser (console output, screencast frames …). The browser goes with the process.
import { spawn } from 'node:child_process';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function chromium({ port, profile, onEvent }) {
  const chrome = spawn(process.env.CHROME || 'chromium', ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill());
  let url = null;
  for (let i = 0; i < 50 && !url; i++) {
    try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch (_) {}
    if (!url) await sleep(200);
  }
  if (!url) throw new Error('chromium did not start');
  const ws = new WebSocket(url);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); }
    if (onEvent) onEvent(d);
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; waiting.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(expr + ' -> ' + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  // wait for a condition in the page rather than for a fixed time; false when it has not come within ms
  const until = async (expr, ms = 20000, every = 30) => { const t0 = Date.now(); for (;;) { try { if (await js(expr)) return true; } catch (_) {} if (Date.now() - t0 > ms) return false; await sleep(every); } };
  // the browser gone: before its profile folder may be deleted
  const close = () => new Promise((r) => { if (chrome.exitCode !== null || chrome.signalCode) return r(); chrome.once('exit', r); chrome.kill(); });
  return { chrome, send, js, until, close };
}

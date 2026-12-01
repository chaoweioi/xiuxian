import fs from 'node:fs';

const targetUrl = process.argv[2] || 'http://127.0.0.1:8080/';
const outFile = process.argv[3] || 'shot.png';
const waitMs = Number(process.argv[4] || 6000);
const width = Number(process.argv[5] || 450);
const height = Number(process.argv[6] || 800);

async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const target = list.find(t => t.type === 'page' && t.id !== undefined && t.url === 'about:blank') || list.find(t => t.type === 'page');
  if (!target) throw new Error('no page target');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method) events.push(msg);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, (msg) => msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: targetUrl });
  await new Promise(r => setTimeout(r, waitMs));

  const evalResult = await send('Runtime.evaluate', {
    expression: `JSON.stringify({title: document.title, body: document.body.innerText, canvas: [...document.querySelectorAll('canvas')].map(c=>({w:c.width,h:c.height,css:[c.style.width,c.style.height]})), url: location.href})`,
    returnByValue: true,
  });
  console.log('PAGE', evalResult.result.value);

  const logs = events.filter(e => e.method === 'Runtime.consoleAPICalled' || e.method === 'Log.entryAdded');
  for (const log of logs) {
    if (log.method === 'Runtime.consoleAPICalled') {
      console.log('CONSOLE', log.params.type, log.params.args.map(a => a.value ?? a.description).join(' '));
    } else {
      console.log('LOG', log.params.entry.level, log.params.entry.text);
    }
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
  console.log('WROTE', outFile);
  ws.close();
}

main().catch(err => { console.error(err); process.exit(1); });

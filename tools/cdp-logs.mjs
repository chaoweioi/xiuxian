const url = process.argv[2] || 'http://127.0.0.1:8080/';
const wait = Number(process.argv[3] || 15000);

async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const target = list.find(t => t.url === 'about:blank') || list.find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method) {
      if (msg.method === 'Runtime.consoleAPICalled') {
        logs.push(['console', msg.params.type, msg.params.args.map(a => a.value ?? a.description).join(' ')]);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        logs.push(['EXCEPTION', msg.params.exceptionDetails.text, msg.params.exceptionDetails.exception?.description]);
      } else if (msg.method === 'Log.entryAdded') {
        logs.push(['log', msg.params.entry.level, msg.params.entry.text, msg.params.entry.url || '']);
      }
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, (msg) => msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 450, height: 800, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, wait));
  for (const [kind, a, b, c] of logs) console.log(kind, a, b || '', c || '');
  const expr = `JSON.stringify({init:cc.game._inited,scene:cc.director.getScene()?.name||null,loading:cc.assetManager?cc.assetManager.mainBundle?true:false:null})`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log('STATE', r.result.value);
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });

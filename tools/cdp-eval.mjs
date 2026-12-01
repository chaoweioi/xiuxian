async function main() {
  const list = await (await fetch('http://127.0.0.1:9222/json/list')).json();
  const target = list.find(t => t.url.includes('127.0.0.1:8080')) || list.find(t => t.url === 'about:blank');
  if (!target) throw new Error('no page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, (msg) => msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result));
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  await send('Runtime.enable');
  const expr = `JSON.stringify({
    title: document.title,
    href: location.href,
    bodyText: document.body.innerText,
    canvases: [...document.querySelectorAll('canvas')].map(c=>({w:c.width,h:c.height,rect:c.getBoundingClientRect().toJSON()})),
    cocos: typeof cc,
    gameInited: window.cc && cc.game ? cc.game._inited : null,
    scene: window.cc && cc.director ? (cc.director.getScene() ? cc.director.getScene().name : null) : null,
    boot: window.cc && cc.director && cc.director.getScene() ? cc.director.getScene().getChildByName('Canvas')?.components.map(c=>c.constructor.name) : null,
    errors: window.__errors || null
  })`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(r.result.value);
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });

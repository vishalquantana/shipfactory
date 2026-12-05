import { chromium } from 'playwright';
const [,, id, out] = process.argv;
const b = await chromium.launch(); const p = await b.newPage({ viewport:{width:320,height:180}, deviceScaleFactor:2 });
const shots=[];
for (const t of [1.5,5.5,9.5]) {
  await p.goto(`http://localhost:8765/stories/${id}.svg`); await p.waitForTimeout(200);
  await p.evaluate(t=>document.getAnimations().forEach(a=>{a.pause();a.currentTime=t*1000;}), t);
  shots.push(await p.screenshot());
}
await p.goto("about:blank"); await p.setViewportSize({width:980,height:180});
await p.setContent(`<body style="margin:0;display:flex;gap:10px;background:#ccc">${shots.map(s=>`<img width=320 height=180 src="data:image/png;base64,${s.toString('base64')}">`).join('')}</body>`);
await p.screenshot({ path: out }); await b.close();

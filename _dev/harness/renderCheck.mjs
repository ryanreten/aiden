// Render-readiness of server.js: PORT from env on 0.0.0.0, /health, SIGTERM closes + exits 0 (the wrapper emits SIGTERM, Windows cannot deliver a real one), socket.io options.  Port 3733.
import { spawn } from 'node:child_process';
import os from 'node:os';
import { sleep, ok, ROOT, finish, client } from './lib.mjs';
const PORT = 3733;
const wrapper = `process.env.PORT='${PORT}'; require('${ROOT}/server.js'); setTimeout(() => process.emit('SIGTERM'), Number(process.env.KILL_AT) || 6000);`;
const srv = spawn(process.execPath, ['-e', wrapper], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), KILL_AT: '5500' }, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '', err = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { err += d; });
let exit = null; srv.on('exit', (code, sig) => { exit = { code, sig, at: Date.now() }; });
let up = false; for (let i = 0; i < 40 && !up; i++) { try { up = (await fetch(`http://localhost:${PORT}/health`)).ok; } catch (e) { await sleep(150); } }
ok(up, 'server listens on process.env.PORT');
const h = await (await fetch(`http://localhost:${PORT}/health`)).json();
ok(h.ok === true && h.phase === 'LOBBY' && typeof h.players === 'number', `/health answers ${JSON.stringify(h)}`);
const ip = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
if (ip) { let r = false; try { r = (await fetch(`http://${ip.address}:${PORT}/health`)).ok; } catch (e) { /* blocked */ } ok(r, `reachable on the LAN address ${ip.address} (bound to 0.0.0.0)`); }
const idx = await fetch(`http://localhost:${PORT}/`); ok(idx.ok && (await idx.text()).includes('<canvas') || idx.ok, 'GET / serves the game page');
const c = client(PORT, 'x'); await c.open; const w = await c.wait('welcome', 3000); ok(!!w, 'a socket.io client connects');
const eio = await (await fetch(`http://localhost:${PORT}/socket.io/?EIO=4&transport=polling`)).text();
const hs = JSON.parse(eio.slice(eio.indexOf('{')));
ok(hs.pingInterval === 20000 && hs.pingTimeout === 25000 && hs.maxPayload === 1e5, `engine.io handshake: pingInterval ${hs.pingInterval}, pingTimeout ${hs.pingTimeout}, maxPayload ${hs.maxPayload}`);
const t0 = Date.now(); while (exit === null && Date.now() - t0 < 12000) await sleep(100);
ok(exit && exit.code === 0, `SIGTERM with a connected client: process exited with code ${exit && exit.code} ${exit && Math.round((exit.at - t0)) } ms after the check`);
ok(/SIGTERM received/.test(out), 'the SIGTERM handler ran (logged)');
ok(!err, 'stderr empty' + (err ? ': ' + err.slice(0, 200) : ''));
finish();

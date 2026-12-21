import fs from 'node:fs';
const f = 'C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js';
let s = fs.readFileSync(f, 'utf8');
const a = `server.listen(PORT, HOST, () => {
  console.log(\`Aiden's Birthday Royale running`;
if (s.split(a).length !== 2) throw new Error('x');
s = s.replace(a, () => `// Render (and Docker / systemd) stop a service with SIGTERM: say goodbye to the sockets, close the listener and exit 0 (hard exit after 4 s at the latest).
let shuttingDown = false;
function shutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(\`[server] \${sig} received: closing\`);
  const t = setTimeout(() => process.exit(0), 4000);
  if (t.unref) t.unref();
  try { io.close(() => process.exit(0)); } catch (e) { process.exit(0); } // io.close() also closes the http server
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

` + a);
fs.writeFileSync(f, s); console.log('ok');

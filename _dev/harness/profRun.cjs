// CPU-profile wrapper: node profRun.cjs  (env PROF_OUT, PROF_MS); requires the real server.js
const inspector = require('inspector'), fs = require('fs');
const s = new inspector.Session(); s.connect(); s.post('Profiler.enable'); s.post('Profiler.setSamplingInterval', { interval: 1000 }); s.post('Profiler.start');
require('C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale/server.js');
setTimeout(() => { s.post('Profiler.stop', (e, r) => { fs.writeFileSync(process.env.PROF_OUT || 'prof.cpuprofile', JSON.stringify(r.profile)); process.exit(0); }); }, Number(process.env.PROF_MS) || 70000);

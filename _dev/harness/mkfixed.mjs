import fs from 'node:fs';
let s = fs.readFileSync('jitterProbe.mjs', 'utf8');
s = s.replace("let rafCb = null;", "let rafCb = null; let fakeTs = performance.now();");
const n = (s.match(/cb\(performance\.now\(\)\)/g) || []).length;
s = s.replaceAll('cb(performance.now())', 'cb(fakeTs += 16.667)');
fs.writeFileSync('jitterFixed.mjs', s);
let c = s.replace("await import('file:///' + PROJECT + '/public/game.js');", "await import('file:///C:/Users/thisi/.claude/jobs/9fc45d8a/tmp/cmp/aidens-birthday-royale/public/game.js');");
fs.writeFileSync('jitterFixedCmp.mjs', c);
console.log('replaced', n, c.includes('tmp/cmp') ? 'cmp ok' : 'cmp MISSING');

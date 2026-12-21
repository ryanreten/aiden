const t0 = Date.now();
const X = await import('./clientEnv.mjs');
console.log('imported after', Date.now() - t0, 'ms view', X.A.S.view);
X.finish();

// style6 N1: a sessionStorage for the Node client tests (the browser has one per tab). Import this BEFORE clientEnv.mjs.
const store = new Map();
globalThis.sessionStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), _store: store };
// Under heavy machine load the game's 4 s "websocket not connected yet -> switch to long-polling" timer can fire while game.js is still being evaluated (the connection cannot progress
// during the synchronous import); Node has no XHR, so the polling switch would leave the test client offline for good. These tests are about the websocket path: skip that one timer.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = function (fn, ms, ...rest) { if (ms === 4000 && typeof fn === 'function' && fn.name === 'netFallback') return 0; return realSetTimeout.call(this, fn, ms, ...rest); };

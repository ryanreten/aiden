// The live connection to the game server: the small part of the socket.io client that game.js uses,
// over a plain WebSocket. Frames are JSON text: ["event", payload, ackId?].

export function io(opts = {}) {
  const handlers = new Map();
  const managerHandlers = new Map();
  const acks = new Map();
  const queue = [];
  const any = [];
  let ws = null;
  let timer = null;
  let beat = null;
  let attempts = 0;
  let nextAck = 1;
  let wanted = true;

  const fire = (map, event, ...args) => {
    for (const fn of (map.get(event) || []).slice()) {
      try { fn(...args); } catch (e) { console.error('handler for ' + event + ' failed', e); }
    }
  };
  const add = (map) => (event, fn) => {
    if (!map.has(event)) map.set(event, []);
    map.get(event).push(fn);
  };
  const raw = (data) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(data); };

  function send(event, args, volatile) {
    let payload = null;
    let ackId;
    for (const a of args) {
      if (typeof a === 'function') { ackId = nextAck++; acks.set(ackId, a); }
      else if (a !== undefined) payload = a;
    }
    const data = JSON.stringify(ackId === undefined ? [event, payload] : [event, payload, ackId]);
    if (socket.connected) raw(data);
    else if (!volatile && ackId === undefined && queue.length < 20) queue.push(data);
  }

  function later() {
    if (!wanted || timer) return;
    const base = opts.reconnectionDelay || 500;
    const max = opts.reconnectionDelayMax || 3000;
    const delay = Math.min(max, base * Math.pow(2, Math.min(attempts, 6))) * (0.8 + Math.random() * 0.4);
    timer = setTimeout(() => {
      timer = null;
      attempts++;
      fire(managerHandlers, 'reconnect_attempt', attempts);
      open();
    }, delay);
  }

  function lost(reason) {
    const was = socket.connected;
    socket.connected = false;
    ws = null;
    clearInterval(beat);
    acks.clear();
    if (was) fire(handlers, 'disconnect', reason);
    else fire(handlers, 'connect_error', new Error('cannot connect'));
    later();
  }

  function open() {
    if (ws) return;
    let sock;
    try {
      sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    } catch (e) {
      later();
      return;
    }
    ws = sock;
    const giveUp = setTimeout(() => { if (ws === sock && sock.readyState !== WebSocket.OPEN) drop('timeout'); }, 12000);

    sock.onopen = () => {
      clearTimeout(giveUp);
      if (ws !== sock) return;
      attempts = 0;
      socket.connected = true;
      const hello = (auth) => raw(JSON.stringify(['$hello', auth || { v: 1 }]));
      if (typeof opts.auth === 'function') opts.auth(hello); else hello(opts.auth);
      for (const data of queue.splice(0)) raw(data);
      beat = setInterval(() => raw('["$hb",null]'), 5000);
      fire(handlers, 'connect');
    };
    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      let m;
      try { m = JSON.parse(ev.data); } catch (e) { return; }
      const [event, payload] = m;
      if (event === '$ack') {
        const fn = acks.get(payload);
        acks.delete(payload);
        if (fn) fn();
        return;
      }
      for (const fn of any) fn(event, payload);
      fire(handlers, event, payload);
    };
    sock.onclose = () => {
      clearTimeout(giveUp);
      if (ws === sock) lost('transport close');
    };
  }

  // Abandon the current socket at once: a dead link can take minutes to report its own close.
  function drop(reason) {
    const sock = ws;
    if (!sock) return;
    ws = null;
    sock.onopen = sock.onmessage = sock.onclose = null;
    try { sock.close(); } catch (e) { /* already closing */ }
    lost(reason);
  }

  const socket = {
    connected: false,
    on: add(handlers),
    onAny: (fn) => { any.push(fn); },
    off: (event, fn) => { handlers.set(event, (handlers.get(event) || []).filter((f) => f !== fn)); },
    listeners: (event) => (handlers.get(event) || []).slice(),
    emit: (event, ...args) => send(event, args, false),
    volatile: {
      // dropped rather than queued when the link is down or badly backed up
      emit: (event, ...args) => { if (!ws || ws.bufferedAmount < 65536) send(event, args, true); },
    },
    connect: () => {
      wanted = true;
      clearTimeout(timer);
      timer = null;
      open();
    },
    // leaving on purpose: tell the server, so it does not hold the seat
    disconnect: () => {
      wanted = false;
      clearTimeout(timer);
      timer = null;
      queue.length = 0;
      if (!ws) return;
      raw('["$bye",null]');
      drop('io client disconnect');
    },
    io: {
      opts: { transports: ['websocket'] },
      on: add(managerHandlers),
      engine: { close: () => drop('transport close') },
    },
  };

  // after the caller has attached its handlers
  setTimeout(open, 0);
  return socket;
}

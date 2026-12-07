// Talks to the on-phone model provided by the Android app (window.TourLLMNative).
// In an ordinary browser there is no model: available() is false and the app explains how to get it.
const native = () => (typeof window !== 'undefined' ? window.TourLLMNative : null);
const statusListeners = new Set();
const pending = new Map();
let seq = 0;

if (typeof window !== 'undefined') {
  window.TourLLM = {
    _event(e) {
      if (e.type === 'status') { statusListeners.forEach(f => f(e.status)); return; }
      const p = pending.get(e.id);
      if (!p) return;
      if (e.type === 'token') { p.text += e.text; p.onToken?.(p.text, e.text); }
      else if (e.type === 'done') { pending.delete(e.id); p.resolve({ text: p.text, firstMs: e.firstMs, totalMs: e.totalMs, backend: e.backend }); }
      else if (e.type === 'error') { pending.delete(e.id); p.reject(new Error(e.message || 'Error')); }
    },
  };
}

export const llm = {
  available: () => !!native(),
  appVersion: () => native()?.appVersion?.() || null,
  status() {
    const n = native();
    if (!n) return { state: 'unavailable' };
    try { return JSON.parse(n.status()); } catch (e) { return { state: 'error', error: e.message }; }
  },
  onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); },
  download: () => native()?.download(),
  importModel: () => native()?.importModel(),
  deleteModel: () => native()?.deleteModel(),
  load: () => native()?.load(),
  // Streams the answer: onToken(fullTextSoFar, newPiece). Resolves with { text, firstMs, totalMs, backend }.
  ask(prompt, { onToken, maxTokens = 320 } = {}) {
    const n = native();
    if (!n) return { id: null, done: Promise.reject(new Error('The offline assistant needs the Android app.')) };
    const id = `q${Date.now()}-${++seq}`;
    const done = new Promise((resolve, reject) => pending.set(id, { onToken, resolve, reject, text: '' }));
    n.ask(id, prompt, maxTokens);
    return { id, done };
  },
  cancel: (id) => native()?.cancel(id),
  saveText: (name, mime, text) => native()?.saveText?.(name, mime, text) ?? false,
};

// Optional online helper (Google Gemini, lightweight model). It is used only when the user has pasted an API key
// into the app, which is kept in this phone's own storage and never leaves it except in requests to Google.
// Any failure (offline, slow, error, daily cap reached) simply falls back to the model on the phone.
const CK = { key: 'tg:gemini-key', model: 'tg:gemini-model', on: 'tg:gemini-on', day: 'tg:gemini-day', wait: 'tg:gemini-wait' };
export const DEFAULT_CLOUD_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_WAIT_S = 60;     // how long to leave Gemini alone after Google says we are over a limit
const CLOUD_TIMEOUT_MS = 12000;
const ls = () => { try { return window.localStorage; } catch (e) { return null; } };
const today = () => new Date().toISOString().slice(0, 10);
const readDay = () => { try { const d = JSON.parse(ls()?.getItem(CK.day) || 'null'); return d && d.day === today() ? d : { day: today(), n: 0 }; } catch (e) { return { day: today(), n: 0 }; } };
export const cloud = {
  hasKey: () => !!ls()?.getItem(CK.key),
  setKey(k) { const l = ls(); if (!l) return; if (k) l.setItem(CK.key, k.trim()); else l.removeItem(CK.key); },
  model: () => ls()?.getItem(CK.model) || DEFAULT_CLOUD_MODEL,
  setModel(m) { const l = ls(); if (l) m ? l.setItem(CK.model, m.trim()) : l.removeItem(CK.model); },
  // On by default once a key exists; the user can switch it off.
  enabled: () => cloud.hasKey() && ls()?.getItem(CK.on) !== '0',
  setEnabled(v) { ls()?.setItem(CK.on, v ? '1' : '0'); },
  usedToday: () => readDay().n,
  // After a rate-limit reply we stop asking until this time. A daily limit lasts until the next day.
  waitingUntil: () => Number(ls()?.getItem(CK.wait) || 0),
  waitSeconds: () => Math.max(0, Math.ceil((cloud.waitingUntil() - Date.now()) / 1000)),
  canUse: () => cloud.enabled() && (typeof navigator === 'undefined' || navigator.onLine !== false) && Date.now() >= cloud.waitingUntil(),
  // Resolves { text, totalMs }. Rejects on any problem so the caller can fall back.
  async ask(prompt, { maxTokens = 320 } = {}) {
    const key = ls()?.getItem(CK.key);
    if (!key) throw new Error('No key');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), CLOUD_TIMEOUT_MS);
    const t0 = performance.now();
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cloud.model())}:generateContent`;
      const r = await fetch(url, {
        method: 'POST', signal: ctl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: maxTokens, temperature: 0.3 } }),
      });
      if (!r.ok) {
        let info = null; try { info = await r.json(); } catch (e) { /* no body */ }
        const status = info?.error?.status || '';
        const limited = r.status === 429 || status === 'RESOURCE_EXHAUSTED';
        if (limited) {
          // Use Google's own retry hint when it gives one; a daily quota message means wait much longer.
          const hdr = Number(r.headers?.get?.('retry-after')) || 0;
          const delay = (info?.error?.details || []).map(d => d?.retryDelay).find(Boolean);
          const secs = hdr || (delay ? parseFloat(delay) : 0) || DEFAULT_WAIT_S;
          const daily = /per ?day|daily|PerDay/i.test(JSON.stringify(info || {}));
          const wait = daily ? 6 * 3600 : Math.min(Math.max(secs, 10), 3600);
          ls()?.setItem(CK.wait, String(Date.now() + wait * 1000));
          const err = new Error(daily ? 'Gemini daily limit reached' : `Gemini limit reached, retry in ${Math.round(wait)} s`);
          err.rateLimited = true; err.waitSeconds = wait; throw err;
        }
        if ([400, 401, 403].includes(r.status)) ls()?.setItem(CK.wait, String(Date.now() + 300000)); // a bad key or blocked call: do not retry every question
        throw new Error(`Gemini said ${r.status}${info?.error?.message ? `: ${String(info.error.message).slice(0, 120)}` : ''}`);
      }
      const j = await r.json();
      const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
      if (!text) throw new Error('Empty answer');
      const d = readDay(); d.n += 1; ls()?.setItem(CK.day, JSON.stringify(d));
      return { text, totalMs: performance.now() - t0 };
    } finally { clearTimeout(timer); }
  },
};

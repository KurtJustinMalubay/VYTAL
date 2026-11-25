(function () {
  const KEY_BASE = 'vytal_base_url';
  const KEY_TOKEN = 'vytal_token';

  function getBaseUrl() {
    return localStorage.getItem(KEY_BASE) || '';
  }
  function setBaseUrl(v) {
    const val = (v || '').trim().replace(/\/$/, '');
    if (val) localStorage.setItem(KEY_BASE, val); else localStorage.removeItem(KEY_BASE);
  }
  function getToken() {
    return localStorage.getItem(KEY_TOKEN) || '';
  }
  function setToken(v) {
    if (v) localStorage.setItem(KEY_TOKEN, v); else localStorage.removeItem(KEY_TOKEN);
  }

  function buildQuery(query) {
    if (!query) return '';
    const params = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '') return;
      params.append(k, String(v));
    });
    const s = params.toString();
    return s ? `?${s}` : '';
  }

  function buildUrl(path, query) {
    const base = getBaseUrl();
    const p = path.startsWith('/') ? path : `/${path}`;
    return `${base}${p}${buildQuery(query)}`;
  }

  function normalizeError(status, body, statusText) {
    if (body && body.error && typeof body.error === 'object') {
      return { status, ...body.error, raw: body };
    }
    if (body && typeof body === 'object') {
      return { status, code: body.code || 'HTTP_ERROR', message: body.message || body.detail || statusText || 'Request failed', details: body.details || body, raw: body };
    }
    return { status, code: 'HTTP_ERROR', message: (typeof body === 'string' && body) || statusText || 'Request failed', details: null, raw: body };
  }

  async function request(path, opts = {}) {
    const { method = 'GET', body, query, auth = true, headers = {} } = opts;
    const url = buildUrl(path, query);
    const h = { ...headers };
    const token = getToken();
    if (auth && token) h['Authorization'] = `Bearer ${token}`;
    let payload = undefined;
    if (body !== undefined) {
      h['Content-Type'] = h['Content-Type'] || 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    let res;
    try {
      res = await fetch(url, { method, headers: h, body: payload });
    } catch (e) {
      throw { status: 0, code: 'NETWORK_ERROR', message: e.message || 'Network error', details: null };
    }
    const ct = res.headers.get('content-type') || '';
    let data = null;
    if (ct.includes('application/json')) {
      try { data = await res.json(); } catch (_) { data = null; }
    } else {
      try { data = await res.text(); } catch (_) { data = null; }
    }
    if (!res.ok) {
      throw normalizeError(res.status, data, res.statusText);
    }
    return data;
  }

  async function streamChat(message, handlers = {}, formSubmission = null) {
    const { onToken, onDraft, onForm, onDone, onError, onStart } = handlers;
    const url = buildUrl('/chat');
    const token = getToken();
    const headers = { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    let payload = { message };
    if (formSubmission) payload.form_submission = formSubmission;
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) });
    } catch (e) {
      if (onError) onError({ status: 0, code: 'NETWORK_ERROR', message: e.message || 'Network error', details: null });
      return;
    }
    const ct = res.headers.get('content-type') || '';
    if (!res.ok) {
      let data = null;
      if (ct.includes('application/json')) {
        try { data = await res.json(); } catch (_) {}
      } else {
        try { data = await res.text(); } catch (_) {}
      }
      if (onError) onError(normalizeError(res.status, data, res.statusText));
      return;
    }
    if (onStart) onStart();
    if (!res.body) {
      if (onError) onError({ status: 0, code: 'STREAM_ERROR', message: 'No response body for SSE stream', details: null });
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, '\n');
        let idx;
        while ((idx = buffer.indexOf('\n\n')) !== -1) {
          const block = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);
          const evt = parseSseBlock(block);
          if (evt) dispatchSse(evt, { onToken, onDraft, onForm, onDone });
        }
      }
      buffer += decoder.decode();
      buffer = buffer.replace(/\r\n/g, '\n');
      if (buffer.trim()) {
        const evt = parseSseBlock(buffer);
        if (evt) dispatchSse(evt, { onToken, onDraft, onForm, onDone });
      }
    } catch (e) {
      if (onError) onError({ status: 0, code: 'STREAM_ERROR', message: e.message || 'Stream read error', details: null });
      return;
    }
  }

  function parseSseBlock(block) {
    if (!block) return null;
    let event = 'message';
    const dataLines = [];
    const lines = block.split('\n');
    for (const line of lines) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        let d = line.slice(5);
        if (d.startsWith(' ')) d = d.slice(1);
        dataLines.push(d);
      }
    }
    if (dataLines.length === 0) return { event, data: '' };
    return { event, data: dataLines.join('\n') };
  }

  function dispatchSse(evt, handlers) {
    const { onToken, onDraft, onForm, onDone } = handlers;
    if (evt.event === 'token') {
      if (onToken) onToken(evt.data);
    } else if (evt.event === 'draft') {
      let payload = evt.data;
      try { payload = JSON.parse(evt.data); } catch (_) {}
      if (onDraft) onDraft(payload);
    } else if (evt.event === 'form') {
      let payload = evt.data;
      try { payload = JSON.parse(evt.data); } catch (_) {}
      if (onForm) onForm(payload);
    } else if (evt.event === 'done') {
      let payload = evt.data;
      try { payload = JSON.parse(evt.data || '{}'); } catch (_) { payload = {}; }
      if (onDone) onDone(payload);
    }
  }

  window.Api = { getBaseUrl, setBaseUrl, getToken, setToken, request, streamChat, buildUrl };
})();
(function (root, factory) {
  const model =
    typeof module === 'object' && module.exports
      ? require('./model.js')
      : root.WDM && root.WDM.model;
  const api = factory(model);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.WDM = root.WDM || {};
  root.WDM.codec = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (model) {
  'use strict';

  const HASH_PREFIX = '#v1=';

  function bytesToBase64Url(bytes) {
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode.apply(null, slice);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlToBytes(b64url) {
    if (typeof b64url !== 'string' || !/^[A-Za-z0-9\-_]+$/.test(b64url)) {
      throw new Error('Invalid base64url characters');
    }
    let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (b64.length % 4)) % 4;
    b64 += '='.repeat(padLen);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function encodeStateToHash(state) {
    const clean = model.cloneState(state);
    const compact = {
      t: clean.title,
      o: clean.options.map((opt) => opt.name),
      c: clean.criteria.map((cri) => [cri.name, model.clampWeight(cri.weight)]),
      s: clean.criteria.map((cri) =>
        clean.options.map((opt) => model.clampScore(clean.scores[cri.id]?.[opt.id]))
      ),
    };
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    return HASH_PREFIX + bytesToBase64Url(bytes);
  }

  function decodeHashToState(rawHash) {
    if (typeof rawHash !== 'string' || rawHash.trim().length === 0) {
      return { ok: false, error: 'Empty hash' };
    }
    const normalized = rawHash.startsWith('#') ? rawHash : `#${rawHash}`;
    if (!normalized.startsWith(HASH_PREFIX)) {
      return { ok: false, error: 'Unsupported hash version' };
    }
    const payload = normalized.slice(HASH_PREFIX.length);
    if (!payload) {
      return { ok: false, error: 'Missing hash payload' };
    }

    try {
      const bytes = base64UrlToBytes(payload);
      const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const parsed = JSON.parse(json);

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !Array.isArray(parsed.o) ||
        !Array.isArray(parsed.c) ||
        parsed.o.length === 0 ||
        parsed.c.length === 0 ||
        parsed.o.length > model.MAX_OPTIONS ||
        parsed.c.length > model.MAX_CRITERIA
      ) {
        return { ok: false, error: 'Invalid decision schema' };
      }

      const options = parsed.o.map((name, idx) => ({
        id: `opt_${idx + 1}`,
        name: String(name ?? `选项 ${idx + 1}`),
        color: model.getPaletteColor(idx),
      }));

      const criteria = parsed.c.map((entry, idx) => {
        if (!Array.isArray(entry) || entry.length < 2) {
          throw new Error('Malformed criterion entry');
        }
        return {
          id: `cri_${idx + 1}`,
          name: String(entry[0] ?? `维度 ${idx + 1}`),
          weight: model.clampWeight(entry[1]),
        };
      });

      const scoreMatrix = Array.isArray(parsed.s) ? parsed.s : [];
      const scores = {};
      criteria.forEach((cri, ci) => {
        scores[cri.id] = {};
        const row = Array.isArray(scoreMatrix[ci]) ? scoreMatrix[ci] : [];
        options.forEach((opt, oi) => {
          scores[cri.id][opt.id] = model.clampScore(row[oi]);
        });
      });

      return {
        ok: true,
        state: {
          title: typeof parsed.t === 'string' && parsed.t.trim() ? parsed.t : '分享的决策对比',
          options,
          criteria,
          scores,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : 'Decode failed',
      };
    }
  }

  return {
    HASH_PREFIX,
    encodeStateToHash,
    decodeHashToState,
  };
});

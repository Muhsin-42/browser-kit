// Browser Kit: page-context helper for ig-block.js. The Followers / Following
// / Likes lists Instagram's page loads already carry each person's account id
// next to their username. This keeps those pairs and hands an id to
// ig-block.js on request, so blocking needs no extra lookup.

(() => {
  const ids = new Map(); // username -> user id
  const MAX = 5000;

  function walk(o, depth) {
    if (!o || typeof o !== 'object' || depth > 40) return;
    if (Array.isArray(o)) {
      for (const x of o) walk(x, depth + 1);
      return;
    }
    if (typeof o.username === 'string') {
      const id = String(o.pk ?? o.pk_id ?? o.id ?? '');
      if (/^\d+$/.test(id)) {
        ids.set(o.username.toLowerCase(), id);
        if (ids.size > MAX) ids.delete(ids.keys().next().value);
      }
    }
    for (const k in o) walk(o[k], depth + 1);
  }

  const parse = JSON.parse;
  JSON.parse = function (text) {
    const out = parse.apply(this, arguments);
    try {
      if (typeof text === 'string' && text.includes('"username"')) walk(out, 0);
    } catch {}
    return out;
  };
  const json = Response.prototype.json;
  Response.prototype.json = function () {
    return json.apply(this, arguments).then((out) => {
      try { walk(out, 0); } catch {}
      return out;
    });
  };

  // ig-block.js asks with a username; the answer is the id (or '').
  document.addEventListener('bk-ig-block-ask', (e) => {
    const id = ids.get(String(e.detail || '').toLowerCase()) || '';
    document.dispatchEvent(new CustomEvent('bk-ig-block-answer', { detail: id }));
  });
})();

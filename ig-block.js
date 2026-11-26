// Browser Kit: one-click Block button on every person in Instagram's people
// lists (Followers, Following, Likes and similar dialogs). It sits next to the
// Follow / Following button; one click blocks that person through
// Instagram's own web API (with your login cookies, like ig-button.js), and a
// second click on "Blocked" unblocks them again.

(() => {
  if (window !== top) return;

  const APP_ID = '936619743392459'; // instagram.com's own web app id
  const ROW_BUTTON = /^(follow|following|follow back|requested|remove|message)$/i;
  const PROFILE = /^\/([\w.]{1,30})\/?$/;
  const NOT_USERS = new Set(['explore', 'reels', 'reel', 'direct', 'accounts', 'p', 'stories', 'tv', 'about', 'legal']);

  // Firefox content scripts fetch as the extension unless they use content.fetch.
  const pageFetch = typeof content !== 'undefined' && content?.fetch
    ? content.fetch.bind(content) : fetch;

  let on = true;
  const ids = new Map(); // username -> user id
  const state = new Map(); // username -> 'blocked'

  // --- Instagram's web API ---

  const csrf = () => document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] || '';
  const headers = () => ({
    'X-IG-App-ID': APP_ID,
    'X-CSRFToken': csrf(),
    'X-Requested-With': 'XMLHttpRequest',
    'Content-Type': 'application/x-www-form-urlencoded',
  });

  // The id from the list Instagram's page already loaded (ig-block-capture.js).
  function capturedId(username) {
    let answer = '';
    const listen = (e) => { answer = e.detail; };
    document.addEventListener('bk-ig-block-answer', listen);
    document.dispatchEvent(new CustomEvent('bk-ig-block-ask', { detail: username }));
    document.removeEventListener('bk-ig-block-answer', listen);
    return answer;
  }

  async function getJson(path) {
    const res = await pageFetch(location.origin + path, {
      credentials: 'include',
      headers: { 'X-IG-App-ID': APP_ID, 'X-CSRFToken': csrf(), 'X-Requested-With': 'XMLHttpRequest' },
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  async function userId(username) {
    let id = ids.get(username) || capturedId(username);
    const tried = [];
    if (!id) {
      const r = await getJson(`/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`);
      id = r.body?.data?.user?.id;
      if (!id) tried.push('profile lookup HTTP ' + r.status);
    }
    if (!id) {
      const r = await getJson(`/api/v1/web/search/topsearch/?context=user&query=${encodeURIComponent(username)}`);
      const users = (r.body?.users || []).map((u) => u.user || u);
      const u = users.find((x) => x?.username?.toLowerCase() === username.toLowerCase());
      id = u?.pk || u?.pk_id || u?.id;
      if (!id) tried.push('search HTTP ' + r.status);
    }
    if (!id) throw new Error(`Couldn't find @${username}'s account id (${tried.join(', ')}). Scroll the list a little and try again.`);
    id = String(id);
    ids.set(username, id);
    return id;
  }

  async function post(url, body) {
    const res = await pageFetch(url, { method: 'POST', credentials: 'include', headers: headers(), body });
    const json = await res.json().catch(() => null);
    return { ok: res.ok && json?.status === 'ok', status: res.status, json };
  }

  // The web endpoint first; the app one as a fallback (both take your cookies).
  async function setBlocked(username, block) {
    const id = await userId(username);
    const verb = block ? 'block' : 'unblock';
    let r = await post(`${location.origin}/api/v1/web/friendships/${id}/${verb}/`, '');
    if (!r.ok) r = await post(`${location.origin}/api/v1/friendships/${verb}/${id}/`, `user_id=${id}`);
    if (!r.ok) throw new Error('Instagram said: ' + (r.json?.message || 'HTTP ' + r.status));
  }

  // --- The button ---

  const CSS = `
    :host { all: initial; display: inline-flex; align-items: center; margin-right: 8px; }
    button {
      height: 32px; padding: 0 14px; border: 0; border-radius: 8px; cursor: pointer;
      font: 600 14px/1 system-ui, -apple-system, Roboto, Arial, sans-serif;
      background: rgba(237, 73, 86, 0.16); color: #ed4956; white-space: nowrap;
    }
    button:hover { background: rgba(237, 73, 86, 0.28); }
    button.blocked { background: #ed4956; color: #fff; }
    button:disabled { opacity: 0.6; cursor: progress; }
  `;

  function makeButton(username) {
    const host = document.createElement('bk-ig-block');
    host.dataset.user = username;
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><button type="button"></button>`;
    const btn = root.querySelector('button');
    const paint = () => {
      const blocked = state.get(username) === 'blocked';
      btn.textContent = blocked ? 'Blocked' : 'Block';
      btn.className = blocked ? 'blocked' : '';
      btn.title = blocked ? `Unblock @${username}` : `Block @${username}`;
    };
    paint();
    host.paint = paint;

    btn.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      const block = state.get(username) !== 'blocked';
      btn.disabled = true;
      btn.textContent = block ? 'Blocking…' : 'Unblocking…';
      try {
        await setBlocked(username, block);
        if (block) state.set(username, 'blocked'); else state.delete(username);
      } catch (err) {
        alert(`Browser Kit couldn't ${block ? 'block' : 'unblock'} @${username}.\n${err.message}`);
      }
      btn.disabled = false;
      for (const b of document.querySelectorAll('bk-ig-block')) if (b.dataset.user === username) b.paint?.();
    });
    // Keep clicks from opening the profile the row links to.
    for (const type of ['mousedown', 'pointerdown', 'pointerup', 'mouseup']) host.addEventListener(type, (ev) => ev.stopPropagation());
    return host;
  }

  // --- Finding the rows ---

  function usernameOf(a) {
    const m = a.getAttribute('href')?.match(PROFILE);
    return m && !NOT_USERS.has(m[1]) ? m[1] : null;
  }

  // Walk up from a Follow / Following button until the row holds a link to
  // exactly one profile.
  function rowUser(button) {
    for (let el = button.parentElement, depth = 0; el && depth < 10; el = el.parentElement, depth++) {
      const names = new Set();
      for (const a of el.querySelectorAll('a[href]')) {
        const u = usernameOf(a);
        if (u) names.add(u);
      }
      if (names.size === 1) return [...names][0];
      if (names.size > 1) return null;
    }
    return null;
  }

  // A people list, not a post opened in a dialog: posts have a video or photo
  // article, a comment box and hidden Follow buttons, which would otherwise
  // get Block buttons floating over the post.
  const POST_PARTS = 'article, video, textarea';
  const isPeopleList = (dialog) => !dialog.querySelector(POST_PARTS);

  // Only buttons the person can actually see (Instagram keeps some hidden).
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };

  function scan() {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')].filter(isPeopleList);
    for (const old of document.querySelectorAll('bk-ig-block')) {
      const dialog = old.closest('[role="dialog"]');
      if (!on || !dialog || !isPeopleList(dialog)) old.remove();
    }
    if (!on) return;
    for (const dialog of dialogs) {
      const pick = new Map(); // username -> the button to put Block before
      for (const b of dialog.querySelectorAll('button, [role="button"]')) {
        if (b.closest('bk-ig-block') || !ROW_BUTTON.test(b.textContent.trim())) continue;
        // Skip buttons in a post dialog nested inside this one.
        if (b.closest('[role="dialog"]') !== dialog || !visible(b)) continue;
        const user = rowUser(b);
        if (user) pick.set(user, b); // the last (rightmost) one wins
      }
      // One Block per person, before the row's rightmost button. In your own
      // Followers list a row has both a small "Follow" by the name and
      // "Remove", so it goes before "Remove".
      for (const [user, b] of pick) {
        const mine = [...dialog.querySelectorAll('bk-ig-block')].filter((h) => h.dataset.user === user);
        if (mine.length === 1 && b.previousElementSibling === mine[0]) continue;
        for (const h of mine) h.remove();
        b.insertAdjacentElement('beforebegin', makeButton(user));
      }
    }
  }

  let queued = false;
  new MutationObserver((records) => {
    if (queued) return;
    if (records.every((r) => [...r.addedNodes, ...r.removedNodes].every((n) => n.nodeName === 'BK-IG-BLOCK'))) return;
    queued = true;
    setTimeout(() => { queued = false; scan(); }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });

  function applySettings(s) {
    on = !!(s.enabled && s['ig-block']);
    scan();
  }
  const KEYS = { enabled: true, 'ig-block': true };
  chrome.storage.sync.get(KEYS, applySettings);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && ('enabled' in changes || 'ig-block' in changes)) chrome.storage.sync.get(KEYS, applySettings);
  });
})();

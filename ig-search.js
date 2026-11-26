// Browser Kit: search Instagram for posts and reels, like the phone app does.
// The website's search box only lists accounts, but instagram.com has a
// keyword results page (/explore/search/keyword/?q=...) with matching posts
// and reels. While you type in a search box, a chip under it offers
// "Posts and reels for ...", and Enter goes there too.
// Switched by ig-search-posts in the popup's Insta tab.

(() => {
  if (window !== top) return;

  let on = true;
  let input = null; // the search box being typed in

  const isSearch = (el) => el instanceof HTMLInputElement
    && /search/i.test(`${el.getAttribute('aria-label') || ''} ${el.placeholder || ''} ${el.type}`);

  const go = (q) => {
    q = q.trim();
    if (q) location.assign('/explore/search/keyword/?q=' + encodeURIComponent(q));
  };

  // The chip lives in a shadow root of our own so Instagram's styles don't reach it.
  const host = document.createElement('div');
  host.style.cssText = 'position: fixed; z-index: 2147483646; display: none;';
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `
    <style>
      button {
        all: initial; display: flex; align-items: center; gap: 8px; max-width: 100%;
        box-sizing: border-box; padding: 8px 14px; border-radius: 999px; cursor: pointer;
        background: rgb(0, 149, 246); color: #fff;
        font: 600 14px/1.2 system-ui, -apple-system, sans-serif;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
      }
      button:hover { background: rgb(24, 119, 242); }
      span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      kbd { opacity: 0.75; font: inherit; font-weight: 400; }
    </style>
    <button type="button">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="m10 8.5 5 3.5-5 3.5z" fill="currentColor"/></svg>
      <span></span><kbd>↵</kbd>
    </button>`;
  const chip = shadow.querySelector('button');
  const label = shadow.querySelector('span');
  // mousedown would blur the search box and close Instagram's results first.
  chip.addEventListener('mousedown', (e) => e.preventDefault());
  chip.addEventListener('click', () => input && go(input.value));

  function place() {
    if (!on || !input || !input.isConnected || !input.value.trim() || document.activeElement !== input) {
      host.style.display = 'none';
      return;
    }
    if (!host.isConnected) document.documentElement.appendChild(host);
    const r = input.getBoundingClientRect();
    label.textContent = `Posts and reels for "${input.value.trim()}"`;
    host.style.display = 'block';
    host.style.left = `${Math.max(8, r.left)}px`;
    host.style.top = `${r.bottom + 8}px`;
    host.style.maxWidth = `${Math.max(200, r.width)}px`;
  }

  document.addEventListener('focusin', (e) => {
    if (isSearch(e.target)) { input = e.target; place(); }
  }, true);
  document.addEventListener('focusout', () => setTimeout(place, 0), true);
  document.addEventListener('input', (e) => { if (e.target === input) place(); }, true);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);

  // Enter in a search box goes to the keyword results. Instagram does nothing
  // with Enter there, so nothing is lost; while picking a suggestion with the
  // arrow keys, Enter is left to Instagram.
  document.addEventListener('keydown', (e) => {
    if (!on || e.key !== 'Enter' || e.isComposing || !isSearch(e.target)) return;
    if (e.target.getAttribute('aria-activedescendant')) return;
    e.preventDefault();
    e.stopPropagation();
    go(e.target.value);
  }, true);

  chrome.storage.sync.get({ 'ig-search-posts': true }, (s) => { on = s['ig-search-posts']; place(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && 'ig-search-posts' in changes) {
      on = changes['ig-search-posts'].newValue !== false;
      place();
    }
  });
})();

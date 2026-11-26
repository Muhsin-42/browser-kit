// Browser Kit: hides the distracting parts of instagram.com, each switched on
// its own from the popup's Insta tab:
//   ig-hide-home     the posts feed on the home page
//   ig-hide-reels    the Reels link in the side bar (and the bottom bar on
//                    narrow windows). Reels still open from saved posts, DMs
//                    and shared links; only the endless Reels tab is hidden.
//   ig-hide-stories  the stories bar at the top of the home page
//   ig-hide-explore  the suggested posts grid on the Explore page. Search
//                    there still works, and so do keyword results pages.
//
// Instagram's class names are generated and change often, so this finds
// things by what they are: links by their href, feed posts as <article>s, and
// the stories bar as the block that sits just before the feed.

(() => {
  if (window !== top) return;

  const KEYS = { 'ig-hide-home': false, 'ig-hide-reels': false, 'ig-hide-stories': false, 'ig-hide-explore': false };
  const MARK = 'data-bk-ig-hide';
  const root = document.documentElement;
  let settings = { ...KEYS };

  // CSS goes in at document_start so the feed doesn't flash in before the JS
  // below has found its container. The [data-bk-ig-*] flags on <html> carry
  // the current settings and page.
  const style = document.createElement('style');
  style.textContent = `
    [${MARK}] { display: none !important; }
    html[data-bk-ig-home][data-bk-ig-path="/"] main article { display: none !important; }
    html[data-bk-ig-reels] a[href="/reels/"] { display: none !important; }
    html[data-bk-ig-explore][data-bk-ig-path="/explore/"] main a:is([href*="/p/"], [href*="/reel/"]) { display: none !important; }
    .bk-ig-feed-note {
      margin: 40px auto; max-width: 320px; text-align: center;
      font: 14px/1.4 system-ui, sans-serif; color: rgb(115, 115, 115);
    }
  `;
  (document.head || root).appendChild(style);

  const isHome = () => location.pathname === '/';

  // Climb from el while the parent wraps nothing else, so hiding the result
  // leaves no empty gap where a nav item used to be.
  function wrapper(el, stop) {
    while (el.parentElement && el.parentElement !== stop
      && el.parentElement.childElementCount === 1
      && el.parentElement.tagName !== 'NAV') el = el.parentElement;
    return el;
  }

  // The feed is the outermost block that holds the posts but not the stories
  // bar; the stories bar is the sibling just before it, holding story rings
  // (canvas or pictures) and no posts.
  const prevOf = (el) => {
    let p = el.previousElementSibling;
    while (p?.classList.contains('bk-ig-feed-note')) p = p.previousElementSibling;
    return p;
  };
  const looksLikeStories = (el) => !el.querySelector('article')
    && (el.querySelector('canvas, [role="menu"], a[href^="/stories/"]')
      || el.querySelectorAll('img, [role="button"], button').length >= 3);

  function commonBlock(nodes) {
    const main = document.querySelector('main');
    const list = [...nodes];
    if (!main || !list.length) return null;
    let el = list[0];
    while (el.parentElement && el.parentElement !== main && !list.every((n) => el.contains(n))) el = el.parentElement;
    // Never hide something that holds the search box.
    return el.querySelector('input') ? null : el;
  }

  function findFeed() {
    const main = document.querySelector('main');
    const posts = main ? [...main.querySelectorAll('article')] : [];
    if (!posts.length) return null;
    // Fallback feed: the smallest block holding every post.
    let feed = posts[0];
    while (feed.parentElement && feed.parentElement !== main
      && !posts.every((p) => feed.contains(p))) feed = feed.parentElement;
    for (let el = posts[0]; el && el !== main; el = el.parentElement) {
      const prev = prevOf(el);
      if (prev && looksLikeStories(prev)) return { feed: el, stories: prev };
    }
    return { feed, stories: null };
  }

  let note = null;

  function apply() {
    const home = isHome();
    root.setAttribute('data-bk-ig-path', location.pathname);
    root.toggleAttribute('data-bk-ig-home', settings['ig-hide-home']);
    root.toggleAttribute('data-bk-ig-reels', settings['ig-hide-reels']);
    root.toggleAttribute('data-bk-ig-explore', settings['ig-hide-explore']);

    const want = new Set();

    for (const a of document.querySelectorAll('a[href="/reels/"]')) {
      if (settings['ig-hide-reels']) want.add(wrapper(a));
    }

    if (home && (settings['ig-hide-home'] || settings['ig-hide-stories'])) {
      const found = findFeed();
      if (found) {
        if (settings['ig-hide-home']) want.add(found.feed);
        if (settings['ig-hide-stories'] && found.stories) want.add(found.stories);
        // A short line where the feed was, so an empty page doesn't look broken.
        if (settings['ig-hide-home']) {
          if (!note) {
            note = document.createElement('div');
            note.className = 'bk-ig-feed-note';
            note.textContent = 'Feed hidden by Browser Kit.';
          }
          if (found.feed.previousElementSibling !== note) found.feed.before(note);
        }
      }
    }
    // The Explore grid: the smallest block holding every post tile. Hiding the
    // whole block (not just the tiles) also stops it loading more as you scroll.
    if (settings['ig-hide-explore'] && location.pathname === '/explore/') {
      const grid = commonBlock(document.querySelectorAll('main a[href*="/p/"], main a[href*="/reel/"]'));
      if (grid) want.add(grid);
    }

    if (note && (!home || !settings['ig-hide-home'])) { note.remove(); note = null; }

    for (const el of document.querySelectorAll(`[${MARK}]`)) {
      if (!want.has(el)) el.removeAttribute(MARK);
    }
    for (const el of want) el.setAttribute(MARK, '');
  }

  // Instagram is a single-page app: rerun on page changes and new content,
  // at most once per frame.
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; apply(); });
  };

  function start() {
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true });
    schedule();
  }

  chrome.storage.sync.get(KEYS, (s) => {
    settings = s;
    apply();
    start();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !Object.keys(changes).some((k) => k in KEYS)) return;
    for (const k of Object.keys(KEYS)) if (k in changes) settings[k] = changes[k].newValue ?? KEYS[k];
    schedule();
  });
})();

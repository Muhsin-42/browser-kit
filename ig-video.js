// Browser Kit: one shared answer to "should this Instagram video get our
// controls?", used by the download button (ig-button.js), the seek bar
// (ig-seek.js) and the speed badge (speed.js). Those controls float in a
// layer above the page, so without this they'd show on every small preview
// in a grid and leak through a post opened on top of that grid.
//
// A video gets controls when:
//   - it's big enough and on screen,
//   - it isn't a grid preview (a video inside a link to a post or reel:
//     Explore, search results, profiles), and
//   - nothing else covers it: what's under its middle and under its bottom
//     edge belongs to its own player, not a post, dialog or bar on top.

(() => {
  if (window !== top || globalThis.bkIgVideo) return;

  const TILE = 'a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"], a[href*="/tv/"]';
  const PLAYER_DEPTH = 8; // how far up from the video its own player's overlays can sit

  const isPreview = (video) => !!video.closest(TILE);

  // Is the element at (x, y) part of this video's own player?
  function ownsPoint(video, x, y) {
    x = Math.min(Math.max(x, 0), innerWidth - 1);
    y = Math.min(Math.max(y, 0), innerHeight - 1);
    // Skip our own floating controls (bk-* elements).
    const hit = document.elementsFromPoint(x, y).find((el) => !el.closest('[class^="bk-"], bk-ig-layer, bk-ig-seek-layer')
      && !el.tagName.startsWith('BK-'));
    if (!hit) return false;
    if (hit === video || video.contains(hit)) return true;
    let up = video;
    for (let i = 0; i < PLAYER_DEPTH && up.parentElement; i++) {
      up = up.parentElement;
      if (up.contains(hit)) return true;
    }
    return false;
  }

  function showControls(video, r = video.getBoundingClientRect()) {
    if (r.width < 120 || r.height < 120 || r.bottom < 40 || r.top > innerHeight - 40 ||
      r.right < 40 || r.left > innerWidth) return false;
    if (isPreview(video)) return false;
    const x = r.left + r.width / 2;
    return ownsPoint(video, x, r.top + r.height / 2)
      && ownsPoint(video, x, Math.min(r.bottom, innerHeight) - 10);
  }

  globalThis.bkIgVideo = { showControls, isPreview };
})();

// Browser Kit: stops YouTube video ads before they start, the way Brave and
// uBlock Origin do: YouTube tells its player which ads to show inside the
// "player response" data, so we remove the ad entries from that data before
// the player reads it. Runs in the page's context at document_start.
//
// settings.js still mutes and fast-forwards any ad that gets through (YouTube
// changes this data from time to time).

(() => {
  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];

  // settings.js mirrors the popup's settings into page storage. Until it has
  // (first run), the defaults apply: on.
  function enabled() {
    try {
      const s = JSON.parse(localStorage.getItem('ytqh-settings') || '{}');
      return s.enabled !== false && s['skip-ads'] !== false;
    } catch {
      return true;
    }
  }

  function strip(o) {
    if (!o || typeof o !== 'object') return;
    let on;
    for (const key of AD_KEYS) {
      if (!(key in o)) continue;
      on ??= enabled();
      if (!on) return;
      delete o[key];
    }
    // The "Ad blockers are not allowed" popup is sent alongside the ads, in
    // auxiliaryUi.messageRenderers. Drop it so the player never shows it.
    const msgs = o.auxiliaryUi?.messageRenderers;
    if (msgs && typeof msgs === 'object' && 'enforcementMessageViewModel' in msgs) {
      on ??= enabled();
      if (on) delete msgs.enforcementMessageViewModel;
    }
  }

  // The player response arrives bare, wrapped as { playerResponse }, or (on
  // in-site navigation) as an array of such objects.
  function prune(data) {
    try {
      for (const o of Array.isArray(data) ? data : [data]) {
        strip(o);
        strip(o?.playerResponse);
      }
    } catch {}
    return data;
  }

  // 1. The response embedded in the watch page's HTML.
  let initial = window.ytInitialPlayerResponse;
  prune(initial);
  try {
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      get: () => initial,
      set: (value) => { initial = prune(value); },
    });
  } catch {}

  // 2. Responses fetched later (next video, embeds), however they're decoded.
  const parse = JSON.parse;
  JSON.parse = function () {
    return prune(parse.apply(this, arguments));
  };
  const json = Response.prototype.json;
  Response.prototype.json = function () {
    return json.apply(this, arguments).then(prune);
  };

  // 3. Anti-adblock detection, the same switches uBlock Origin flips: the
  // player records what it found in these properties, so pin them to the
  // "no ad blocker" values. Defined on Object.prototype so any object the
  // player writes them to reads back the pinned value.
  if (!enabled()) return;
  const pin = (name, value) => {
    try {
      Object.defineProperty(Object.prototype, name, {
        configurable: true,
        get: () => value,
        set: () => {},
      });
    } catch {}
  };
  pin('adBlocksFound', 0);
  pin('hasAllowedInstreamAd', true);

  // 4. Fallback if the popup still appears (YouTube changes its data often):
  // turn the popup type off in the page config, remove the dialog and its
  // dimmed backdrop, and resume the video it paused.
  // A live collection, so checking it on every DOM change costs almost nothing.
  const found = document.getElementsByTagName('ytd-enforcement-message-view-model');
  let configDone = false;
  const resume = () => {
    const video = document.querySelector('#movie_player video');
    if (video?.paused) video.play().catch(() => {});
  };
  function dismiss() {
    if (!configDone) {
      try {
        const popups = window.yt?.config_?.openPopupConfig?.supportedPopups;
        if (popups) {
          popups.adBlockMessageViewModel = false;
          configDone = true;
        }
      } catch {}
    }

    if (!found.length) return;
    for (const msg of [...found]) (msg.closest('tp-yt-paper-dialog') || msg).remove();
    document.querySelectorAll('tp-yt-iron-overlay-backdrop').forEach((b) => b.remove());
    document.body?.style.removeProperty('overflow');
    // The popup pauses the video, sometimes just after it opens.
    resume();
    setTimeout(resume, 500);
  }
  new MutationObserver(dismiss).observe(document, { childList: true, subtree: true });
})();

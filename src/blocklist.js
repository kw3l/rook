// Ad and tracker hosts blocked in the chess.com views (Settings → "Block ads
// and trackers"). Deliberately excludes anything sign-in needs, such as
// connect.facebook.net and Google's accounts/gstatic hosts.
const HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'google-analytics.com',
  'adnxs.com', 'amazon-adsystem.com', 'pubmatic.com', 'rubiconproject.com', 'openx.net',
  'criteo.com', 'criteo.net', 'casalemedia.com', 'indexww.com', 'adsrvr.org', 'taboola.com',
  'outbrain.com', 'moatads.com', 'scorecardresearch.com', 'quantserve.com', 'quantcount.com',
  '3lift.com', 'sharethrough.com', 'media.net', 'bidswitch.net', 'yieldmo.com', 'teads.tv',
  'adsafeprotected.com', 'doubleverify.com', '33across.com', 'smartadserver.com', 'lijit.com',
  'sonobi.com', 'gumgum.com', 'kargo.com', 'contextweb.com', 'adform.net', 'hotjar.com',
  'onetag-sys.com', 'seedtag.com', 'id5-sync.com', 'crwdcntrl.net', 'rlcdn.com', 'adlightning.com',
];

const AD_PATTERNS = HOSTS.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]);

module.exports = { AD_PATTERNS };

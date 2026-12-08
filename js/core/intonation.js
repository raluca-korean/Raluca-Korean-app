// Marks the SENTENCE-level intonation contour of a Korean sentence —
// rising (↗) for a yes/no question, falling (↘) for a statement or
// exclamation — read off the sentence's own final punctuation.
//
// Standard (Seoul) Korean has no lexical/word tone the way Mandarin
// does, so this deliberately never guesses a per-syllable pitch; it
// only marks the well-documented, teachable sentence-final contour.
// Self-injects its own small stylesheet so any page can just include
// this file and call RKIntonation.mark()/.contourFor().
//
// Exposes window.RKIntonation = { mark, arrowHTML, contourFor }
(function (global) {
  'use strict';

  var STYLE =
    '.rk-intonation{display:inline-block;margin-left:3px;font-weight:900;font-size:.92em;' +
      'line-height:1;vertical-align:middle;-webkit-text-fill-color:initial}' +
    '.rk-intonation-rise{color:#1CB0F6}' +
    '.rk-intonation-fall{color:#8B95A6;opacity:.75}' +
    'body.dark-mode .rk-intonation-fall{color:#9AA4B8}';

  function injectStyle() {
    if (document.getElementById('rkIntonationStyle')) return;
    var el = document.createElement('style');
    el.id = 'rkIntonationStyle';
    el.textContent = STYLE;
    document.head.appendChild(el);
  }

  // Returns 'rising' | 'falling' | null (null = no sentence-final
  // punctuation to read a contour from — e.g. a bare word/phrase).
  function contourFor(text) {
    if (!text) return null;
    var trimmed = ('' + text).trim();
    var last = trimmed.slice(-1);
    if (last === '?' || last === '？') return 'rising';
    if (last === '.' || last === '!' || last === '！' || last === '。') return 'falling';
    return null;
  }

  function esc(s) {
    return ('' + s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // Returns just the trailing arrow span's HTML (or '' if no contour
  // applies) — for callers that already build/escape the sentence's own
  // HTML elsewhere (e.g. GrammarColor.colorize output) and only need to
  // append the mark, without re-escaping or duplicating that HTML.
  function arrowHTML(text) {
    var contour = contourFor(text);
    if (!contour) return '';
    injectStyle();
    var cls = contour === 'rising' ? 'rk-intonation-rise' : 'rk-intonation-fall';
    var arrow = contour === 'rising' ? '↗' : '↘';
    return '<span class="rk-intonation ' + cls + '" aria-hidden="true">' + arrow + '</span>';
  }

  // Returns escaped HTML for `text` with a trailing contour arrow span
  // appended when one applies; otherwise just the escaped text.
  function mark(text) {
    if (!text) return '';
    return esc(text) + arrowHTML(text);
  }

  injectStyle();
  global.RKIntonation = { mark: mark, arrowHTML: arrowHTML, contourFor: contourFor };
})(window);

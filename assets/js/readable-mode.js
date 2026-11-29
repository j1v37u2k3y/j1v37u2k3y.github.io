/*
 * Readable mode — a reader-controlled, opt-in accessibility layer for the blog.
 *
 * Ported from the SecFeed implementation (security-news-aggregator PR #31) and
 * kept deliberately framework-free to match this site's other scripts
 * (copy-code.js, external-links.js). Every setting is off/neutral by default,
 * so a first-time visitor sees the blog exactly as it is today — nothing is
 * forced on.
 *
 * Responsibilities:
 *   1. Load/save the "rm:v1" state object (try/catch; absent/garbage => defaults).
 *   2. Mirror state onto data-rm-* attributes on <html> (the SCSS keys off them).
 *      The pre-paint inline script in custom-head.html does this before first
 *      paint to avoid a flash; this file keeps it in sync on runtime changes.
 *   3. Wire the "Reading settings" disclosure panel (keyboard, focus, Escape).
 *   4. Apply/remove the bionic DOM transform over prose in the reading region,
 *      losslessly and reversibly, never touching code, links' hrefs, or nav.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "rm:v1";

  var FONT_VALUES = ["default", "atkinson", "opendyslexic"];
  var SIZE_VALUES = [100, 112, 125, 150];
  var SPACING_VALUES = ["normal", "relaxed", "loose"];

  var DEFAULT_STATE = {
    font: "default",
    size: 100,
    spacing: "normal",
    contrast: false,
    bionic: false
  };

  // -------------------------------------------------------------------------
  // State: load / normalize / save
  // -------------------------------------------------------------------------

  function inList(list, value) {
    return list.indexOf(value) !== -1;
  }

  /** Validate an untrusted parsed value field-by-field; fall back per field. */
  function normalize(raw) {
    if (!raw || typeof raw !== "object") return clone(DEFAULT_STATE);
    return {
      font: inList(FONT_VALUES, raw.font) ? raw.font : DEFAULT_STATE.font,
      size: inList(SIZE_VALUES, raw.size) ? raw.size : DEFAULT_STATE.size,
      spacing: inList(SPACING_VALUES, raw.spacing) ? raw.spacing : DEFAULT_STATE.spacing,
      contrast: typeof raw.contrast === "boolean" ? raw.contrast : DEFAULT_STATE.contrast,
      bionic: typeof raw.bionic === "boolean" ? raw.bionic : DEFAULT_STATE.bionic
    };
  }

  function clone(state) {
    return {
      font: state.font,
      size: state.size,
      spacing: state.spacing,
      contrast: state.contrast,
      bionic: state.bionic
    };
  }

  function load() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return clone(DEFAULT_STATE);
      return normalize(JSON.parse(raw));
    } catch (e) {
      return clone(DEFAULT_STATE);
    }
  }

  function save(state) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* storage unavailable (private mode / quota / disabled): no-op */
    }
  }

  // -------------------------------------------------------------------------
  // Attributes: mirror of the pre-paint script in custom-head.html
  // -------------------------------------------------------------------------

  function isActive(state) {
    return (
      state.font !== "default" ||
      state.size !== 100 ||
      state.spacing !== "normal" ||
      state.contrast ||
      state.bionic
    );
  }

  function setOrRemove(el, name, value) {
    if (value === null) el.removeAttribute(name);
    else el.setAttribute(name, value);
  }

  function applyAttributes(state) {
    var el = document.documentElement;
    setOrRemove(el, "data-rm", isActive(state) ? "on" : null);
    setOrRemove(el, "data-rm-font", state.font !== "default" ? state.font : null);
    setOrRemove(el, "data-rm-size", state.size !== 100 ? String(state.size) : null);
    setOrRemove(el, "data-rm-spacing", state.spacing !== "normal" ? state.spacing : null);
    setOrRemove(el, "data-rm-contrast", state.contrast ? "on" : null);
  }

  // -------------------------------------------------------------------------
  // Bionic transform (DOM walk, lossless + reversible)
  // -------------------------------------------------------------------------

  var BIONIC_FRACTION = 0.4;
  // Letters, plus apostrophes/hyphens between letters, form one word; non-word
  // runs (spaces, punctuation, digits) are captured whole and passed through.
  var TOKEN_RE = /\p{L}+(?:['’\-]\p{L}+)*|[^\p{L}]+/gu;

  // Ancestors whose text must never be transformed: code, UI chrome, controls.
  var SKIP_SELECTOR =
    "pre, code, kbd, samp, .highlight, script, style, noscript, svg, button, " +
    "textarea, input, select, [data-toggle='toc'], .copy-code-button, .rm-control";

  function leadLength(wordLength) {
    if (wordLength <= 1) return wordLength;
    return Math.ceil(wordLength * BIONIC_FRACTION);
  }

  function isWord(token) {
    return /\p{L}/u.test(token.charAt(0));
  }

  function hasSkippedAncestor(node) {
    var el = node.parentElement;
    while (el) {
      if (el.matches && el.matches(SKIP_SELECTOR)) return true;
      el = el.parentElement;
    }
    return false;
  }

  /**
   * Build a wrapper span for one text node's content, with each word's lead
   * letters wrapped in <b class="rm-bionic">. The original text is stored on a
   * data attribute so toggling off restores it exactly, touching only the
   * spans this function created (never sibling nodes or their listeners).
   * Nodes are built with the DOM API + textContent — no innerHTML, so page
   * text is never reinterpreted as markup.
   */
  function buildWrapper(text) {
    var span = document.createElement("span");
    span.className = "rm-bionic-wrap";
    span.setAttribute("data-rm-orig", text);

    var matches = text.match(TOKEN_RE);
    if (!matches) {
      span.appendChild(document.createTextNode(text));
      return span;
    }

    for (var i = 0; i < matches.length; i++) {
      var token = matches[i];
      if (isWord(token)) {
        var cut = leadLength(token.length);
        var b = document.createElement("b");
        b.className = "rm-bionic";
        b.textContent = token.slice(0, cut);
        span.appendChild(b);
        var rest = token.slice(cut);
        if (rest) span.appendChild(document.createTextNode(rest));
      } else {
        span.appendChild(document.createTextNode(token));
      }
    }
    return span;
  }

  function applyBionic(scope) {
    if (scope.getAttribute("data-rm-bionic-on") === "1") return;

    var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !/\p{L}/u.test(node.nodeValue)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (hasSkippedAncestor(node)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    var targets = [];
    var current;
    while ((current = walker.nextNode())) targets.push(current);

    for (var i = 0; i < targets.length; i++) {
      var textNode = targets[i];
      if (!textNode.parentNode) continue;
      var wrapper = buildWrapper(textNode.nodeValue);
      textNode.parentNode.replaceChild(wrapper, textNode);
    }

    scope.setAttribute("data-rm-bionic-on", "1");
  }

  function removeBionic(scope) {
    if (scope.getAttribute("data-rm-bionic-on") !== "1") return;

    var wraps = scope.querySelectorAll("span.rm-bionic-wrap");
    for (var i = 0; i < wraps.length; i++) {
      var wrap = wraps[i];
      var original = wrap.getAttribute("data-rm-orig") || wrap.textContent || "";
      wrap.parentNode.replaceChild(document.createTextNode(original), wrap);
    }
    // Re-merge the text nodes we split so the DOM returns to its exact shape.
    if (scope.normalize) scope.normalize();

    scope.removeAttribute("data-rm-bionic-on");
  }

  function syncBionic(state) {
    var scopes = document.querySelectorAll(".rm-scope");
    for (var i = 0; i < scopes.length; i++) {
      if (state.bionic) applyBionic(scopes[i]);
      else removeBionic(scopes[i]);
    }
  }

  // -------------------------------------------------------------------------
  // Control panel wiring
  // -------------------------------------------------------------------------

  function announce(liveRegion, message) {
    if (liveRegion) liveRegion.textContent = message;
  }

  /** Reflect current state into the panel's radios and switches. */
  function syncControls(control, state) {
    var radios = control.querySelectorAll("input[type='radio'][data-rm-key]");
    for (var i = 0; i < radios.length; i++) {
      var radio = radios[i];
      var key = radio.getAttribute("data-rm-key");
      var value = radio.getAttribute("data-rm-value");
      var stateValue = String(state[key]);
      radio.checked = stateValue === value;
    }
    var switches = control.querySelectorAll("button.rm-switch[data-rm-key]");
    for (var j = 0; j < switches.length; j++) {
      var sw = switches[j];
      var swKey = sw.getAttribute("data-rm-key");
      sw.setAttribute("aria-checked", state[swKey] ? "true" : "false");
    }
  }

  function initControl(control, getState, setState) {
    var trigger = control.querySelector(".rm-trigger");
    var panel = control.querySelector(".rm-panel");
    var liveRegion = control.querySelector(".rm-live");
    if (!trigger || !panel) return;

    function openPanel() {
      panel.hidden = false;
      trigger.setAttribute("aria-expanded", "true");
      var first = panel.querySelector("input, button");
      if (first) first.focus();
    }

    function closePanel(returnFocus) {
      panel.hidden = true;
      trigger.setAttribute("aria-expanded", "false");
      if (returnFocus) trigger.focus();
    }

    trigger.addEventListener("click", function () {
      if (panel.hidden) openPanel();
      else closePanel(false);
    });

    // Escape closes and returns focus to the trigger; an outside click closes
    // without moving focus. The panel is a disclosure, not a modal.
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !panel.hidden) {
        event.stopPropagation();
        closePanel(true);
      }
    });
    document.addEventListener("pointerdown", function (event) {
      if (panel.hidden) return;
      if (!panel.contains(event.target) && !trigger.contains(event.target)) {
        closePanel(false);
      }
    });

    // Radio groups: font / size / spacing.
    var radios = control.querySelectorAll("input[type='radio'][data-rm-key]");
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener("change", function (event) {
        var input = event.currentTarget;
        var key = input.getAttribute("data-rm-key");
        var raw = input.getAttribute("data-rm-value");
        var value = key === "size" ? parseInt(raw, 10) : raw;
        var label = input.getAttribute("data-rm-label") || raw;
        var next = clone(getState());
        next[key] = value;
        setState(next);
        announce(liveRegion, label);
      });
    }

    // Toggle switches: contrast / bionic.
    var switches = control.querySelectorAll("button.rm-switch[data-rm-key]");
    for (var s = 0; s < switches.length; s++) {
      switches[s].addEventListener("click", function (event) {
        var btn = event.currentTarget;
        var key = btn.getAttribute("data-rm-key");
        var label = btn.getAttribute("data-rm-label") || key;
        var next = clone(getState());
        next[key] = !next[key];
        setState(next);
        announce(liveRegion, label + " " + (next[key] ? "on" : "off"));
      });
    }

    // Reset.
    var resetBtn = control.querySelector(".rm-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        setState(clone(DEFAULT_STATE));
        announce(liveRegion, "Reading settings reset to defaults");
      });
    }

    syncControls(control, getState());
  }

  // -------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------

  function init() {
    var state = load();
    // Attributes are already set by the pre-paint script; re-assert in case
    // this page was served without it (defensive) and to cover bionic.
    applyAttributes(state);
    syncBionic(state);

    function getState() {
      return state;
    }
    function setState(next) {
      state = next;
      save(state);
      applyAttributes(state);
      syncBionic(state);
      var controls = document.querySelectorAll(".rm-control");
      for (var i = 0; i < controls.length; i++) syncControls(controls[i], state);
    }

    var controls = document.querySelectorAll(".rm-control");
    for (var i = 0; i < controls.length; i++) {
      initControl(controls[i], getState, setState);
    }

    // Cross-tab sync: another tab changing the setting updates this page.
    window.addEventListener("storage", function (event) {
      if (event.key !== STORAGE_KEY) return;
      state = load();
      applyAttributes(state);
      syncBionic(state);
      var all = document.querySelectorAll(".rm-control");
      for (var j = 0; j < all.length; j++) syncControls(all[j], state);
    });
  }

  if (document.readyState !== "loading") init();
  else document.addEventListener("DOMContentLoaded", init);
})();

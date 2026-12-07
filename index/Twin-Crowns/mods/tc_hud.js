/* ====================================================================== *
 * THE GOLDEN COURT — tc_hud.js v3.0.0                                    *
 * The Quiet Court's shape, cut to fit and dressed in golden brown.       *
 *                                                                        *
 *   THE PURSE (top left)     the realm and the date on a plaque, the     *
 *                            menu on a second plaque beside it; under    *
 *                            them every material in its own chip (two    *
 *                            rows) and the speed. The bar ends with      *
 *                            its last control: nothing stretches to      *
 *                            the right edge of the screen                *
 *   THE BENCH (bottom left)  the build tabs, road / cut / remove, the    *
 *                            camera: one row, ending with its last       *
 *                            control                                     *
 *   THE SHELF (on the Bench) the works of the chosen trade in twelve     *
 *                            fixed bays, the empty ones drawn as dashed  *
 *                            slots. A tab pressed again folds it away;   *
 *                            with no open trade there is no Shelf        *
 *   THE DOCK  (by the Bench) the game's own panels, one column no        *
 *                            further right than the Bench                *
 *   THE LANE  (free part of  the game's own hint, then the toasts        *
 *              the screen)                                               *
 *   THE OPTION MENU and THE FUTURE UPDATES SCROLL as before              *
 * Every control is a mirror: it clicks the game's own button, so the     *
 * game's rules are never second-guessed. The rest of the old interface   *
 * is hidden; Ctrl+Shift+U brings it back.                                *
 * ====================================================================== */
(function () {
  'use strict';
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return;
  if (window.__tcHud) return;

  var VERSION = '3.1.1';
  var TICK = 220;            /* ms between syncs                 */
  var SWEEP = 900;           /* ms between hide sweeps           */
  var EDGE = 10;             /* the frame's margin from the window edges */
  var BAR_H = 40;            /* the Bench's base row */
  var PANEL_W = 264;         /* the dock's width */
  var BAYS = 12;             /* the Shelf: four columns, three rows; the empty bays are drawn */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var S = {
    on: false, off: false, tickNo: 0, root: null, bar: null, layer: null, purse: null, bench: null, fold: '', toastSeen: [],
    shelf: null, grid: null, toolsBox: null, tabsBox: null, camSep: null, tabSep: null, note: null,
    speedBox: null, menuBox: null, toastBox: null, win: null, scrim: null,
    sig: null, cards: [], mirrors: {}, hiddenPrev: [], carved: [], panelNodes: [], howtoHosts: [], dockList: [], hintNode: null,
    suppress: null, sweptOnce: false, sweepAt: 0, have: null, ro: null, mo: null
  };
  var ICONS = {};            /* lucide icon name -> svg, harvested from the game's own interface */

  function safe(fn, fallback) { try { return fn(); } catch (e) { try { console.warn('[tc_hud]', e && e.message); } catch (x) { /* nothing */ } return fallback; } }
  function $(sel, scope) { return (scope || document).querySelector(sel); }
  function $$(sel, scope) { return [].slice.call((scope || document).querySelectorAll(sel)); }
  function el(tag, className, parent) { var n = document.createElement(tag); if (className) n.className = className; if (parent) parent.appendChild(n); return n; }
  function txt(node) { return ((node && node.textContent) || '').replace(/\s+/g, ' ').trim(); }
  function cls(node) { var c = node && node.className; return String(c && c.baseVal !== undefined ? c.baseVal : c || ''); }
  function shown(node) { if (!node || !node.isConnected) return false; var r = node.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
  /* a mirror has just pressed the game's own button: read the game again at once, not at the next tick */
  function resync() { requestAnimationFrame(function () { safe(tick); }); setTimeout(function () { safe(tick); }, 90); }
  function gp() { try { return window.__engine && window.__engine.gameplay; } catch (e) { return null; } }
  function player() { var g = gp(); try { return (g && g.sim && g.sim.kingdoms && g.sim.kingdoms[0]) || null; } catch (e) { return null; } }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function f(x) { return String(Math.round(x * 10) / 10); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function nativeSet(input, value) {
    var proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var set = Object.getOwnPropertyDescriptor(proto, 'value').set;
    set.call(input, value);
  }

  /* ---- icons: harvested from the game, with hand-drawn stand-ins ---- */
  var FALLBACK = {
    wood: '<path d="M12 3 5.5 11.5H9L4.5 18h15L15 11.5h3.5z"/><path d="M12 18v3"/>',
    stone: '<path d="M8 4h8l4 6-3 9H7l-4-9z"/><path d="M3 10h18"/>',
    food: '<path d="M12 21V8"/><path d="M12 13c-3.2 0-5-1.8-5-5 3.2 0 5 1.8 5 5z"/><path d="M12 13c3.2 0 5-1.8 5-5-3.2 0-5 1.8-5 5z"/><path d="M12 8c-2.4 0-3.8-1.4-3.8-3.8C10.6 4.2 12 5.6 12 8z"/><path d="M12 8c2.4 0 3.8-1.4 3.8-3.8C13.4 4.2 12 5.6 12 8z"/>',
    gold: '<circle cx="9" cy="9" r="5.5"/><path d="M13.6 4.6a5.5 5.5 0 1 1-5 9.4"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M17.5 14.2A5.5 5.5 0 0 1 21 19.4"/>',
    planks: '<path d="M12 4 3 9l9 5 9-5z"/><path d="m3 14 9 5 9-5"/>',
    cutstone: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 12h18M9.5 5v7M14.5 12v7"/>',
    tools: '<path d="M14.9 6.1a4.2 4.2 0 0 0-5.6 5.6L4 17l3 3 5.3-5.3a4.2 4.2 0 0 0 5.6-5.6l-2.9 2.9-2-2z"/>',
    coal: '<path d="M8 4h7l5 6-3 9H7l-4-8z"/><path d="M3 11h13"/>',
    iron: '<path d="M4 8h14a5 5 0 0 1-4 6l4 3H7l2-3.5A6 6 0 0 1 4 8z"/>',
    bread: '<path d="M4 11a8 4.5 0 0 1 16 0v8H4z"/><path d="M8 9.5v6M12 9v7M16 9.5v6"/>',
    gem: '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18M12 20 8.5 9l3.5-5 3.5 5z"/>',
    scroll: '<path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
    book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    dice: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><path d="M16 8h.01"/><path d="M8 8h.01"/><path d="M8 16h.01"/><path d="M16 16h.01"/><path d="M12 12h.01"/>',
    volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
    sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    chevron: '<path d="m15 18-6-6 6-6"/>'
  };
  /* mirrors that wear my icon instead of the game's: the Option menu is sliders, the watch is an eye */
  var ICON_OF = { options: 'sliders', watch: 'eye' };
  var MAT_ICON = { wood: 'tree-pine', stone: 'mountain', planks: 'layers', cutstone: 'brick-wall', tools: 'wrench', coal: 'flame', iron: 'anvil', gold: 'coins', food: 'wheat', bread: 'croissant', people: 'users' };
  var MAT_KEY = { 'cut stone': 'cutstone', 'cut-stone': 'cutstone', cutstone: 'cutstone', souls: 'people', people: 'people', population: 'people' };
  var MAT_LABEL = { wood: 'Wood', stone: 'Stone', food: 'Food', gold: 'Gold', people: 'People', planks: 'Planks', cutstone: 'Cut stone', tools: 'Tools', coal: 'Coal', iron: 'Iron', bread: 'Bread' };
  var PURSE_ALWAYS = ['wood', 'stone', 'food', 'gold', 'people'];
  var PURSE_EXTRA = ['planks', 'cutstone', 'tools', 'coal', 'iron', 'bread'];
  var PURSE_ALL = PURSE_ALWAYS.concat(PURSE_EXTRA);

  function lucideName(svg) { return (svg && (/\blucide-([a-z0-9-]+)/.exec(cls(svg)) || [])[1]) || ''; }
  function harvest() {
    $$('body svg.lucide').forEach(function (s) {
      var name = lucideName(s);
      if (!name || ICONS[name]) return;
      var c = s.cloneNode(true);
      c.removeAttribute('class'); c.removeAttribute('style');
      ICONS[name] = c;
    });
  }
  function svgFor(name, key) {
    var s = ICONS[name];
    if (s) s = s.cloneNode(true);
    else {
      s = document.createElementNS(SVG_NS, 'svg');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
      s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
      s.innerHTML = FALLBACK[key] || FALLBACK.gem;
    }
    s.removeAttribute('width'); s.removeAttribute('height');
    s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
    return s;
  }
  function iconBox(name, key) { var i = el('i', 'tch-ico'); i.appendChild(svgFor(name, key)); return i; }
  /* a click must not park the keyboard focus on my button: the game's hotkeys live on the window */
  function noFocus(b) { b.addEventListener('mousedown', function (e) { e.preventDefault(); }); return b; }
  var X_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
  var DICE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + FALLBACK.dice + '</svg>';

  /* ---- the palette: parchment, ink and bronze (also read by the parchment theme) ---- */
  var CSS = `
:root{--pq-panel:rgba(90,61,32,.95);--pq-panel2:rgba(255,222,160,.11);--pq-deep:rgba(46,30,13,.98);--pq-ink:#f6ead0;--pq-ink2:#e6d3b0;--pq-ink3:#c2ab88;--pq-line:rgba(242,197,101,.46);--pq-line2:rgba(242,197,101,.22);--pq-accent:#f2c565;--pq-honey:rgba(242,197,101,.14);--pq-honey2:rgba(242,197,101,.30);--pq-hi:rgba(255,226,170,.08);--pq-lo:rgba(30,19,8,.22);--pq-bad:#ffa582;--pq-badbg:rgba(214,86,54,.38);--pq-badchip:#9c3a22;--pq-dash:rgba(242,197,101,.62);--pq-ok:#a9d68c;--pq-sh:0 8px 20px rgba(20,14,6,.45)}
html.tch-on [data-tch-off]{visibility:hidden !important}
html.tch-on [data-tch-path]{visibility:visible !important}
html.tch-on [data-tch-path]:not([data-tch-panel]) > *{visibility:hidden !important}
html.tch-on [data-tch-path] > [data-tch-path],html.tch-on [data-tch-path] > [data-tch-panel]{visibility:visible !important}
html.tch-on [data-tch-panel]{visibility:visible !important}
#tc-hud{position:fixed;inset:0;z-index:45;pointer-events:none;color:var(--pq-ink);font-family:Alegreya,Georgia,"Times New Roman",serif;line-height:1.25}
#tc-hud[hidden],#tc-win[hidden],#tc-hud [hidden],#tc-win [hidden]{display:none !important}
#tc-hud *,#tc-win *{box-sizing:border-box}
#tc-hud button,#tc-win button{font:inherit;color:inherit;letter-spacing:inherit;margin:0}
#tc-hud .tch-ico,#tc-win .tch-ico{display:inline-block;flex:none;width:17px;height:17px}
#tc-hud .tch-ico svg,#tc-win .tch-ico svg{display:block;width:100%;height:100%}
.tch-sec{position:fixed;pointer-events:none;z-index:1}
.tch-shape{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.tch-shape path{fill:var(--pq-panel);fill:url(#tch-wood);stroke:var(--pq-line);stroke-width:1.2;filter:drop-shadow(0 8px 18px rgba(20,14,6,.42))}
.tch-shape .tch-gem{fill:var(--pq-panel);stroke:var(--pq-accent);stroke-width:1.2;filter:none}
.tch-tops{position:relative;display:flex;align-items:flex-end;gap:12px;height:26px;margin-bottom:6px}
#tch-bench.is-flat .tch-tops{margin-bottom:0}
.tch-base{position:relative}
/* ---- THE PURSE: top left, ending with its last speed control ---- */
#tch-purse{left:10px;top:10px;max-width:calc(100vw - 20px)}
/* the plaque row takes the base's width (width 0, then at least 100%): it never makes the bar wider than its chips */
#tch-purse .tch-tops{justify-content:space-between;width:0;min-width:100%}
#tch-purse .tch-base{display:flex;align-items:center;padding:2px 7px 2px 9px}
.tch-plaque{display:flex;align-items:center;gap:12px;height:26px;padding:0 14px;white-space:nowrap;min-width:0}
#tch-purse .tch-plaque{flex:0 1 auto}
.tch-realm{flex:0 1 auto;min-width:0;font-family:Cinzel,Alegreya,Georgia,serif;font-size:11.5px;font-weight:700;letter-spacing:.18em;color:var(--pq-accent);overflow:hidden;text-overflow:ellipsis}
.tch-date{flex:0 1 auto;min-width:0;font-size:12.5px;color:var(--pq-ink2);font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis}
.tch-era{flex:none;font-size:9.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;padding:1px 7px;border-radius:5px;border:1px solid var(--pq-line);background:var(--pq-honey);color:var(--pq-accent)}
/* every material in its own chip: what the realm always holds on the first row, the rest (dashed while empty) on the second */
.tch-chips{display:flex;flex-direction:column;align-items:flex-start;gap:3px;flex:none}
.tch-chip-row{display:flex;align-items:center;gap:3px}
.tch-chip{display:inline-flex;align-items:center;gap:5px;width:60px;height:24px;padding:0 5px 0 7px;border-radius:999px;background:var(--pq-panel2);font-size:13.5px;font-variant-numeric:tabular-nums;color:var(--pq-ink)}
.tch-chip b{min-width:0;overflow:hidden;white-space:nowrap;font-weight:700}
.tch-chip .tch-ico{width:15px;height:15px;color:var(--pq-accent)}
.tch-chip.is-extra{background:transparent;border:1px dashed var(--pq-dash)}
.tch-chip.is-empty{opacity:.6}
.tch-sep{width:1px;height:22px;background:var(--pq-line);margin:0 6px;flex:none}
.tch-ctl{display:flex;align-items:center;gap:2px;flex:none}
.tch-menup{display:flex;align-items:center;justify-content:flex-end;gap:2px;height:26px;padding:0 6px;flex:none}
.tch-menup .tch-btn{height:24px;min-width:28px}
/* ---- the controls (every one of them a mirror) ---- */
.tch-btn,.tch-tool,.tch-tab,.tch-card,.tch-x,.tch-link,.tch-slot,.tch-mute{pointer-events:auto;border:0;background:transparent;cursor:pointer;-webkit-appearance:none;appearance:none}
.tch-btn{display:inline-flex;align-items:center;justify-content:center;min-width:30px;height:28px;padding:0 6px;border-radius:8px;color:var(--pq-ink2);font-size:13px;font-weight:700;white-space:nowrap}
.tch-btn:hover,.tch-tool:hover,.tch-tab:hover{background:var(--pq-honey);color:var(--pq-ink)}
.tch-btn.is-on,.tch-tool.is-on,.tch-tab.is-on{background:var(--pq-honey2);color:var(--pq-accent)}
.tch-btn.is-on:hover,.tch-tool.is-on:hover,.tch-tab.is-on:hover{background:var(--pq-honey2);color:var(--pq-ink)}
.tch-btn:focus-visible,.tch-tool:focus-visible,.tch-tab:focus-visible,.tch-card:focus-visible,.tch-x:focus-visible,.tch-link:focus-visible,.tch-slot:focus-visible,.tch-primary:focus-visible{outline:2px solid var(--pq-accent);outline-offset:1px}
.tch-btn:disabled,.tch-tool:disabled,.tch-tab:disabled{pointer-events:none;cursor:default;opacity:.45}
.tch-btn.is-gone,.tch-tool.is-gone,.tch-tab.is-gone{opacity:.3;background:transparent !important;color:var(--pq-ink2)}
/* a control the game has never shown takes no room */
.tch-btn.is-blank,.tch-tool.is-blank{display:none}
/* ---- THE BENCH: bottom left, ending with its last control ---- */
#tch-bench{left:10px;bottom:10px;max-width:calc(100vw - 20px)}
#tch-bench .tch-tops{height:auto;justify-content:flex-start}
#tch-bench .tch-base{display:flex;align-items:center;height:40px;padding:0 7px 0 9px}
.tch-shelf{position:relative;width:484px;height:306px;flex:none;pointer-events:none}
.tch-grid{position:absolute;inset:0;display:grid;grid-template-columns:repeat(4,112px);grid-auto-rows:92px;gap:6px;padding:9px;overflow:visible}
.tch-grid.is-overflow{overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--pq-line) transparent}
.tch-bay{border:1px dashed var(--pq-dash);border-radius:10px;background:var(--pq-hi)}
.tch-tabs{display:flex;flex-wrap:nowrap;gap:2px;flex:none}
.tch-tab{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 8px;border-radius:9px;color:var(--pq-ink2);font-size:13px;white-space:nowrap}
.tch-tab .tch-ico{width:16px;height:16px}
.tch-tools{display:flex;align-items:center;gap:2px;flex:none}
.tch-tool{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:32px;height:30px;padding:0 7px;border-radius:9px;color:var(--pq-ink2)}
.tch-tool .tch-ico{width:18px;height:18px}
.tch-tool em{position:absolute;right:2px;top:-1px;font-style:normal;font-size:9px;line-height:10px;min-width:11px;text-align:center;padding:0 2px;border-radius:4px;border:1px solid var(--pq-line2);background:var(--pq-lo);color:var(--pq-accent);font-weight:700;pointer-events:none}
.tch-tcost{display:inline-flex;align-items:center;gap:2px;font-size:12px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--pq-ink);margin-top:4px}
.tch-tcost .tch-ico{width:12px;height:12px}
.tch-tcost.is-bad,.tch-tcost.is-bad .tch-ico{color:var(--pq-bad)}
.tch-vsep{width:1px;height:22px;background:var(--pq-line);margin:0 6px;flex:none}
/* ---- THE SHELF's cards ---- */
.tch-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;width:112px;height:92px;padding:6px 4px;border-radius:10px;background:var(--pq-hi);color:var(--pq-ink);text-align:center}
.tch-card:hover{background:var(--pq-honey)}
.tch-card.is-on{box-shadow:inset 0 0 0 1.5px var(--pq-accent);background:var(--pq-honey2)}
.tch-card.is-locked{opacity:.55}
.tch-card-ico{width:24px;height:24px;color:var(--pq-accent)}
.tch-card.is-locked .tch-card-ico{color:var(--pq-ink3)}
.tch-card-name{font-size:12.5px;line-height:1.15;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tch-costs{display:flex;flex-wrap:wrap;justify-content:center;gap:1px 2px;min-height:18px;margin-top:auto}
.tch-cost{display:inline-flex;align-items:center;gap:2px;padding:1px 4px 1px 3px;border-radius:999px;background:var(--pq-lo);font-size:11.5px;font-weight:700;line-height:1.15;font-variant-numeric:tabular-nums;color:var(--pq-ink)}
.tch-cost .tch-ico{width:12px;height:12px;color:var(--pq-accent)}
.tch-cost.is-bad{color:#fff6e8;background:var(--pq-badchip)}
.tch-cost.is-bad .tch-ico{color:var(--pq-bad)}
.tch-tip{position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);display:none;flex-direction:column;gap:4px;min-width:150px;max-width:min(320px,calc(100vw - 24px));padding:9px 12px;border-radius:10px;background:var(--pq-deep);border:1px solid var(--pq-line);box-shadow:var(--pq-sh);pointer-events:none;z-index:6;text-align:left;white-space:nowrap;color:var(--pq-ink)}
.tch-card:nth-child(4n+1) .tch-tip{left:0;transform:none}
.tch-card:nth-child(4n) .tch-tip{left:auto;right:0;transform:none}
.tch-card:hover .tch-tip,.tch-card:focus-visible .tch-tip{display:flex}
.tch-tip b{font-family:Cinzel,Alegreya,Georgia,serif;font-size:12px;letter-spacing:.08em;color:var(--pq-accent);margin-bottom:2px}
.tch-tip-row{display:flex;align-items:center;gap:6px;font-size:13.5px}
.tch-tip-row .tch-ico{width:14px;height:14px;color:var(--pq-accent)}
.tch-tip-row em{font-style:normal;font-weight:700}
.tch-tip-row small{margin-left:auto;padding-left:12px;font-size:12px;color:var(--pq-ink2)}
.tch-tip-row.is-bad small{color:var(--pq-bad)}
.tch-tip-lock{font-size:12px;color:var(--pq-ink2);max-width:220px;white-space:normal}
/* ---- THE LANE: the game's own hint, then the toasts, in the free part of the screen (placed by the script) ---- */
#tch-toast{position:fixed;left:50%;top:105px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none;z-index:3;max-width:calc(100vw - 40px)}
.tch-note{max-width:100%;padding:5px 14px;border-radius:999px;background:var(--pq-deep);border:1px solid var(--pq-line2);color:var(--pq-ink2);font-size:13px;font-style:italic;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:var(--pq-sh)}
.tch-toast{padding:6px 15px;border-radius:999px;background:var(--pq-deep);border:1px solid var(--pq-line);color:var(--pq-ink);font-size:13.5px;box-shadow:var(--pq-sh);animation:tch-in .18s ease-out;transition:opacity .4s ease;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.tch-toast.out{opacity:0}
@keyframes tch-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
#tch-toast .tch-toast{animation-name:tch-toast-in}
@keyframes tch-toast-in{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
/* ---- THE DOCK: the game's own panels, one column placed by the script, no further right than the Bench ---- */
html.tch-on [data-tch-panel="ledger"],html.tch-on [data-tch-panel="engine"]{position:fixed !important;right:auto !important;bottom:auto !important;transform:none !important;width:264px !important;max-width:calc(100vw - 20px) !important;margin:0 !important;padding:12px !important;border-radius:14px !important;border:1px solid var(--pq-line) !important;background:var(--pq-panel) !important;box-shadow:var(--pq-sh) !important;overflow-y:auto !important;overflow-x:hidden !important;z-index:44 !important;scrollbar-width:thin;scrollbar-color:var(--pq-line) transparent;color:var(--pq-ink) !important;backdrop-filter:none !important}
html.tch-on [data-tch-panel="ledger"] p{display:none !important}
html.tch-on [data-tch-panel="ledger"] .font-display{font-size:16px !important;letter-spacing:.12em !important}
html.tch-on [data-tch-panel="ledger"] > div:nth-child(2){font-size:13px !important;line-height:1.5 !important}
html.tch-on [data-tch-panel="ledger"] span[title*="you need"]{display:inline-flex !important;align-items:center;gap:4px !important;padding:2px 7px 2px 5px !important;border-radius:999px !important;background:var(--pq-panel2) !important;font-size:13px !important;font-weight:700 !important;color:var(--pq-ink) !important}
html.tch-on [data-tch-panel="ledger"] span[title*="you need"] svg{width:14px !important;height:14px !important}
html.tch-on [data-tch-panel="ledger"] button{min-height:28px !important;min-width:28px !important}
html.tch-on [data-tch-panel="modal"]{z-index:50 !important}
/* the game's own sheet has no rule for the close button's "right-1.5" class, so the button falls onto the panel's
 * heading; in a panel I dock it sits where the game meant it: the top right corner */
html.tch-on [data-tch-panel="engine"] > button.absolute{left:auto !important;right:6px !important;top:6px !important}
/* …and a strip of its own above the first row, so it covers no heading and no counter */
html.tch-on [data-tch-panel="engine"]:has(> button.absolute){padding-top:34px !important}
/* the game's own "How to play" guide is drawn inside whatever card asked for it (the settings card,
 * the pause card) and takes that card for its frame. Here it is let out to the whole window,
 * centred over the interface but under my own windows */
html.tch-on [data-tch-howto-host]{backdrop-filter:none !important;filter:none !important;overflow:visible !important;z-index:55 !important}
html.tch-on [data-tch-panel="howto"]{position:fixed !important;inset:0 !important;left:0 !important;top:0 !important;right:0 !important;bottom:0 !important;width:auto !important;height:auto !important;max-width:none !important;margin:0 !important;padding:16px !important;z-index:55 !important;display:flex !important;align-items:center !important;justify-content:center !important;background:rgba(20,14,6,.5) !important;backdrop-filter:none !important;border:0 !important;border-radius:0 !important}
/* the game's own rule for the card's width class never matches; the card would grow as wide as its longest line */
html.tch-on [data-tch-panel="howto"] > div{width:min(560px,92vw) !important;min-width:0 !important}
html.tch-on [role="dialog"][aria-label="Game paused"]{background:rgba(20,14,6,.5) !important}
/* ---- THE WINDOWS: the Option menu and the Future updates scroll ---- */
#tc-win{position:fixed;inset:0;z-index:60;pointer-events:none;color:var(--pq-ink);font-family:Alegreya,Georgia,"Times New Roman",serif;line-height:1.25}
#tch-scrim{position:fixed;inset:0;background:rgba(20,14,6,.5);pointer-events:auto;animation:none}
.tch-win{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);pointer-events:auto;display:flex;flex-direction:column;animation:none}
.tch-win-in{position:relative;padding:18px 22px 16px;display:flex;flex-direction:column;min-height:0;max-height:calc(100vh - 24px)}
.tch-win-head{display:flex;align-items:baseline;gap:12px;padding-bottom:10px;border-bottom:1px solid var(--pq-line2);margin-bottom:12px}
.tch-win-head h2{margin:0;font-family:Cinzel,Alegreya,Georgia,serif;font-size:18px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--pq-accent);white-space:nowrap}
.tch-win-sub{font-size:13px;color:var(--pq-ink2);font-style:italic;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tch-x{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;padding:0;border-radius:8px;color:var(--pq-ink2)}
.tch-x svg{width:16px;height:16px}
.tch-x:hover{background:var(--pq-honey);color:var(--pq-accent)}
#tc-win .tch-win-head .tch-x{margin-left:auto;flex:none;align-self:center}
.tch-cols{display:grid;grid-template-columns:1fr 1fr;gap:0 26px;min-height:0}
.tch-col{min-width:0}
.tch-h{margin:0 0 6px;font-family:Cinzel,Alegreya,Georgia,serif;font-size:11.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--pq-ink2)}
.tch-seg{display:grid;grid-template-columns:repeat(5,1fr);gap:3px}
.tch-seg .tch-btn{height:30px;min-width:0;padding:0 4px;border:1px solid var(--pq-line2);border-radius:8px;font-size:12px}
.tch-seg .tch-btn:hover{border-color:var(--pq-line)}
.tch-seg .tch-btn.is-on{background:var(--pq-honey2);border-color:var(--pq-accent);color:var(--pq-ink)}
.tch-desc{font-size:12.5px;color:var(--pq-ink2);margin:6px 0 14px;min-height:17px;font-style:italic}
.tch-slider{display:grid;grid-template-columns:92px 1fr 30px;align-items:center;gap:8px;height:26px;font-size:13px}
.tch-slider input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:18px;margin:0;background:transparent;cursor:pointer;border-radius:6px}
.tch-slider input[type=range]::-webkit-slider-runnable-track{height:5px;border-radius:999px;background:linear-gradient(to right,var(--pq-accent) 0 var(--fill,0%),rgba(255,222,160,.18) var(--fill,0%) 100%)}
.tch-slider input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:15px;height:15px;margin-top:-5px;border-radius:50%;background:var(--pq-ink);border:2px solid var(--pq-accent);box-shadow:0 1px 3px rgba(0,0,0,.45)}
.tch-slider input[type=range]::-moz-range-track{height:5px;border-radius:999px;background:rgba(255,222,160,.18)}
.tch-slider input[type=range]::-moz-range-progress{height:5px;border-radius:999px;background:var(--pq-accent)}
.tch-slider input[type=range]::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:var(--pq-ink);border:2px solid var(--pq-accent)}
.tch-slider input[type=range]:focus-visible{outline:2px solid var(--pq-accent);outline-offset:1px}
.tch-slider b{text-align:right;font-variant-numeric:tabular-nums;font-size:12.5px;color:var(--pq-ink2)}
.tch-mute-row{display:flex;align-items:center;gap:10px;margin-top:6px}
.tch-mute{height:28px;padding:0 11px;border:1px solid var(--pq-line2);border-radius:8px;font-size:12px;font-weight:700;letter-spacing:.06em}
.tch-mute:hover{border-color:var(--pq-line);background:var(--pq-honey);color:var(--pq-ink)}
.tch-mute.is-on{background:var(--pq-honey2);border-color:var(--pq-accent);color:var(--pq-ink)}
.tch-mute-row small{font-size:12px;color:var(--pq-ink2)}
.tch-slots{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.tch-slot{height:38px;border:1px solid var(--pq-line2);border-radius:8px;background:var(--pq-hi);text-align:left;padding:4px 9px;display:flex;flex-direction:column;justify-content:center;min-width:0}
.tch-slot b{font-size:11.5px;color:var(--pq-ink2);font-weight:700;letter-spacing:.06em;line-height:1.2}
.tch-slot span{font-size:12.5px;color:var(--pq-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.2}
.tch-slot.is-empty span{color:var(--pq-ink3);font-style:italic}
.tch-slot:hover{background:var(--pq-honey);border-color:var(--pq-line)}
.tch-auto{display:flex;align-items:center;gap:6px;margin-top:6px}
.tch-link{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--pq-line2);color:var(--pq-accent);font-size:13px;font-weight:700;white-space:nowrap;text-decoration:none}
.tch-link .tch-ico{width:15px;height:15px}
.tch-link:hover{border-color:var(--pq-line);background:var(--pq-honey);color:var(--pq-accent)}
.tch-x-sm{width:26px;height:26px;border:1px solid var(--pq-line2)}
.tch-p{font-size:12.5px;color:var(--pq-ink2);margin:8px 0 14px;line-height:1.4}
.tch-seed{display:flex;gap:4px}
.tch-seed input{flex:1;min-width:0;height:32px;border:1px solid var(--pq-line);border-radius:8px;background:var(--pq-lo);color:var(--pq-ink);padding:0 10px;font:inherit;font-size:13.5px}
.tch-seed input::placeholder{color:var(--pq-ink3);font-style:italic}
.tch-seed .tch-btn{height:32px;min-width:34px;border:1px solid var(--pq-line2)}
.tch-seed .tch-btn svg{width:16px;height:16px}
.tch-primary{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 14px;border-radius:8px;border:1px solid var(--pq-accent);background:var(--pq-honey2);color:var(--pq-ink);font-size:13px;font-weight:700;letter-spacing:.04em;pointer-events:auto;cursor:pointer;white-space:nowrap}
.tch-primary:hover{background:var(--pq-honey)}
.tch-fill{flex:1;min-width:0}
.tch-win-foot{display:flex;align-items:center;gap:6px;margin-top:14px;padding-top:12px;border-top:1px solid var(--pq-line2)}
#tch-opt{width:min(720px,calc(100vw - 24px))}
#tch-future{width:min(540px,calc(100vw - 24px))}
.tch-scroll{position:relative;overflow-y:auto;padding:2px 6px 2px 0;scrollbar-width:thin;scrollbar-color:var(--pq-line) transparent}
.tch-upd{display:grid;grid-template-columns:116px 1fr;gap:14px;padding:13px 2px;border-bottom:1px solid var(--pq-line2);align-items:start}
.tch-upd:last-child{border-bottom:0}
.tch-tag{display:inline-flex;align-items:center;justify-content:center;min-height:26px;padding:0 8px;border:1px solid var(--pq-line);border-radius:6px;background:var(--pq-honey);font-family:Cinzel,Alegreya,Georgia,serif;font-size:10.5px;font-weight:700;letter-spacing:.14em;color:var(--pq-accent);text-align:center;line-height:1.2}
.tch-upd p{margin:0;font-size:15px;line-height:1.5;color:var(--pq-ink)}
.tch-win-foot small{font-size:12.5px;color:var(--pq-ink2);min-width:0}
.tch-right{margin-left:auto}
.tch-scroll{max-height:calc(100vh - 230px)}
@media (max-width:1180px){.tch-chip{width:56px;font-size:13px;padding:0 4px 0 6px;gap:4px}.tch-tab{padding:0 6px;font-size:12.5px;gap:5px}.tch-tool{padding:0 5px}}
@media (max-width:760px){.tch-cols{grid-template-columns:1fr}.tch-upd{grid-template-columns:1fr;gap:6px}.tch-tag{justify-self:start}}
@media (prefers-reduced-motion:reduce){#tch-scrim,.tch-win,.tch-toast{animation:none}}
`;

  /* ---- which game buttons the Purse mirrors (title / aria-label) ---- */
  var SPEEDS = [['pause', 'Pause (Space)'], ['s1', 'Normal speed'], ['s2', 'Fast ('], ['s4', 'Fastest ('], ['s8', 'Blazing ('], ['watch', 'Watch the realm']];
  /* The Kingdom Chronicle takes the old ledger’s place in the toolbar. */
  var MENU = [['happy', /^Happiness/], ['options', /^Options/], ['trades', /trades/i], ['council', /war council/i], ['mute', /^Mute/]];
  var CAMS = [['home', /^Home$/], ['overview', /^Overview$|Frame both islands/]];
  var ALLOW = { 'tc-works': 1, 'tc-works-pill': 1, 'tc-dist': 1, 'tc-dist-pill': 1, 'tc-dist-hint': 1, 'tc-dist-panel': 1, 'tc-folk': 1, 'tc-folk-pill': 1, 'tc-prosper': 1, 'tc-prosper-legend': 1, 'tc-prosper-pill': 1, 'tc-story': 1, 'tcs-pop': 1, 'tc-cursor-ripple': 1, 'tc-menu-scrim': 1, 'tc-boot-fail': 1, 'tc-lang-pause': 1, 'tc-online': 1, 'tc-villager': 1, 'tc-tutorial-card': 1, 'tc-tutorials': 1, 'tc-campaign-tracker': 1, 'tc-campaign': 1 };
  var DENY = { 'tc-guide': 1, 'tc-trials': 1, 'tc-trials-panel': 1, 'tc-triumphs': 1, 'tc-needs': 1, 'tc-rail': 1, 'tc-rail-left': 1, 'tc-armies': 1, 'tc-army-box': 1, 'tc-seasons': 1, 'tc-goals': 1, 'tc-watch-pill': 1, 'tc-watch-note': 1, 'tc-court-card': 1, 'tc-ui': 1, 'tc-info-card': 1 };
  S.chips = {};

  /* the known old panels are hidden by rule too, so a re-created one never flashes */
  CSS += '\n' + Object.keys(DENY).map(function (id) { return 'html.tch-on #' + id; }).join(',') + '{visibility:hidden !important}\n';
  /* the lobby's pill for the Future updates scroll */
  CSS += `
.tci-upill{display:flex;align-items:center;gap:7px;padding:6px 12px;border-radius:8px;cursor:pointer;font-family:Alegreya,"TC Naskh",Georgia,"Times New Roman",serif;border:1px solid var(--pq-line);background:var(--pq-panel);box-shadow:0 6px 24px rgba(0,0,0,.35);color:var(--pq-ink);font-size:12px;font-weight:700;letter-spacing:.04em;white-space:nowrap}
.tci-upill .tch-ico{width:14px;height:14px;color:var(--pq-accent)}
.tci-upill:hover{border-color:var(--pq-accent);background:var(--pq-honey)}
.tci-upill:focus-visible{outline:2px solid var(--pq-accent);outline-offset:2px}
`;

  function findBtn(list, test) { for (var i = 0; i < list.length; i++) { if (test(list[i])) return list[i]; } return null; }
  function watching() { return /watch/i.test(cls(document.body) + ' ' + cls(document.documentElement)); }
  function inWorld() { try { if (window.__tcUI && typeof window.__tcUI.zone === 'function' && window.__tcUI.zone() !== 'world') return false; } catch (e) { /* no gate: carry on */ } return true; }
  function findRoot() {
    var bar = $('body [role="toolbar"][aria-label="Build menu"]');
    if (!bar) return null;
    return bar.closest('.pointer-events-none.absolute') || bar.parentElement || null;
  }
  function rows() {
    var top = null, bot = null;
    if (!S.root) return { top: null, bot: null };
    for (var i = 0; i < S.root.children.length; i++) {
      var k = cls(S.root.children[i]);
      if (!top && /\bitems-start\b/.test(k)) top = S.root.children[i];
      else if (!bot && /\bitems-end\b/.test(k)) bot = S.root.children[i];
    }
    return { top: top, bot: bot };
  }

  /* ---- the layer ---- */
  function shape(sec, gems) {
    var s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('class', 'tch-shape'); s.setAttribute('preserveAspectRatio', 'none'); s.setAttribute('overflow', 'visible'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVG_NS, 'path');
    s.appendChild(p); sec.appendChild(s); sec._shape = p;
    if (gems) {
      sec._gems = [0, 1, 2, 3].map(function () { var g = document.createElementNS(SVG_NS, 'path'); g.setAttribute('class', 'tch-gem'); s.appendChild(g); return g; });
    }
  }
  /* the wood the plaques are cut from: a soft sheen, lighter at the top, kept in one small always-rendered sheet */
  var DEFS_SVG = '<svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" focusable="false" aria-hidden="true"><defs><linearGradient id="tch-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#72502c" stop-opacity=".96"/><stop offset="1" stop-color="#52381b" stop-opacity=".96"/></linearGradient></defs></svg>';
  /* the sheet and the wood go in at once, so the title screen's pill already knows the colours */
  function ensureStyle() {
    if (!document.getElementById('tc-hud-style')) {
      var st = el('style'); st.id = 'tc-hud-style'; st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    if (!document.getElementById('tc-hud-defs') && document.body) {
      var d = el('div'); d.id = 'tc-hud-defs'; d.setAttribute('aria-hidden', 'true'); d.innerHTML = DEFS_SVG; document.body.appendChild(d);
    }
  }
  function ensure() {
    if (S.layer && S.layer.isConnected) return true;
    ensureStyle();
    var L = S.layer = el('div'); L.id = 'tc-hud'; L.hidden = true; document.body.appendChild(L);

    var P = S.purse = el('section', 'tch-sec', L); P.id = 'tch-purse'; P.setAttribute('aria-label', 'The Purse'); P._rad = 14;
    shape(P);
    var pt = el('div', 'tch-tops', P), plaque = el('div', 'tch-plaque tch-top', pt);
    el('span', 'tch-realm', plaque).id = 'tch-realm';
    el('span', 'tch-date', plaque).id = 'tch-date';
    el('span', 'tch-era', plaque).id = 'tch-era';
    S.menuBox = el('div', 'tch-menup tch-top', pt);
    var pb = el('div', 'tch-base', P), chips = el('div', 'tch-chips', pb); chips.id = 'tch-chips';
    S.chipMain = el('div', 'tch-chip-row', chips); S.chipExtra = el('div', 'tch-chip-row', chips);
    el('span', 'tch-sep', pb);
    S.speedBox = el('div', 'tch-ctl', pb);
    if (window.__tcChronicle) {
      var book = el('button', 'tch-btn', S.menuBox);
      book.type = 'button';
      book.id = 'tch-book';
      book.title = 'Kingdom Chronicle';
      book.setAttribute('aria-label', 'Kingdom Chronicle');
      book.appendChild(iconBox('book-open', 'book'));
      el('span', 'tch-book-label', book).textContent = 'Chronicle';
      window.__tcChronicle.mount(book);
    }

    if (window.__tcTutorials) {
      var tutorials = el('button', 'tch-btn', S.menuBox);
      tutorials.type = 'button';
      tutorials.id = 'tch-tutorials';
      tutorials.title = 'Tutorials';
      tutorials.setAttribute('aria-label', 'Tutorials');
      tutorials.setAttribute('aria-haspopup', 'dialog');
      tutorials.appendChild(iconBox('scroll-text', 'scroll'));
      tutorials.addEventListener('click', window.__tcTutorials.open);
    }

    var B = S.bench = el('section', 'tch-sec', L); B.id = 'tch-bench'; B.setAttribute('aria-label', 'The Bench'); B._rad = 14;
    shape(B);
    S.shelf = el('div', 'tch-shelf tch-top', el('div', 'tch-tops', B));
    S.shelf.hidden = true; B.classList.add('is-flat');   /* no trade open yet: no Shelf */
    S.grid = el('div', 'tch-grid', S.shelf);
    var bb = el('div', 'tch-base', B);
    S.tabsBox = el('div', 'tch-tabs', bb);
    S.tabSep = el('span', 'tch-vsep', bb);
    S.toolsBox = el('div', 'tch-tools', bb);
    S.camSep = el('span', 'tch-vsep', S.toolsBox);

    /* the lane in the free part of the screen: the game's own hint first, then the toasts */
    S.toastBox = el('div'); S.toastBox.id = 'tch-toast'; L.appendChild(S.toastBox);
    S.note = el('div', 'tch-note', S.toastBox); S.note.id = 'tch-note'; S.note.hidden = true;

    if (!S.ro && window.ResizeObserver) {
      S.ro = new ResizeObserver(function () { paint(); });
      S.ro.observe(P); S.ro.observe(B);
    }
    return true;
  }

  /* one outline for a whole panel: the base, the necks, the blocks on top */
  function outline(sec) {
    var path = sec && sec._shape;
    if (!path || sec.hidden) return;
    var R = sec.getBoundingClientRect(), base = $('.tch-base', sec) || sec, B = base.getBoundingClientRect(), rad = sec._rad || 14;
    if (R.width < 8 || R.height < 8) return;
    var bx = B.left - R.left, by = B.top - R.top, bw = B.width, bh = B.height;
    var tops = base === sec ? [] : $$('.tch-top', sec).map(function (t) { var b = t.getBoundingClientRect(); return { x: b.left - R.left, y: b.top - R.top, w: b.width, h: b.height }; })
      .filter(function (t) { return t.w > 4 && t.h > 4 && t.x >= -1 && t.x + t.w <= bx + bw + 1; })
      .sort(function (a, b) { return a.x - b.x; });
    var V = [[bx, by, rad]];
    tops.forEach(function (t) {
      var nw = Math.min(t.w - 2 * rad, Math.max(54, t.w * 0.18)), nx = t.x + t.w / 2, yb = Math.min(t.y + t.h, by);
      V.push([nx - nw / 2, by, 0], [nx - nw / 2, yb, 0], [t.x, yb, rad], [t.x, t.y, rad], [t.x + t.w, t.y, rad], [t.x + t.w, yb, rad], [nx + nw / 2, yb, 0], [nx + nw / 2, by, 0]);
    });
    V.push([bx + bw, by, rad], [bx + bw, by + bh, rad], [bx, by + bh, rad]);
    var d = '', n = V.length, i;
    for (i = 0; i < n; i++) {
      var v = V[i], p = V[(i + n - 1) % n], q = V[(i + 1) % n];
      var ix = v[0] - p[0], iy = v[1] - p[1], il = Math.sqrt(ix * ix + iy * iy) || 1;
      var ox = q[0] - v[0], oy = q[1] - v[1], ol = Math.sqrt(ox * ox + oy * oy) || 1;
      var r = Math.min(v[2], il / 2, ol / 2);
      d += (i ? 'L' : 'M') + f(v[0] - ix / il * r) + ' ' + f(v[1] - iy / il * r);
      if (r > 0) d += 'Q' + f(v[0]) + ' ' + f(v[1]) + ' ' + f(v[0] + ox / ol * r) + ' ' + f(v[1] + oy / ol * r);
    }
    path.parentNode.setAttribute('viewBox', '0 0 ' + f(R.width) + ' ' + f(R.height));
    path.setAttribute('d', d + 'Z');
    if (sec._gems) {
      var a = rad * 0.293, g = 4, pts = [[a, a], [R.width - a, a], [a, R.height - a], [R.width - a, R.height - a]];
      sec._gems.forEach(function (p2, k) { var q2 = pts[k]; p2.setAttribute('d', 'M' + f(q2[0]) + ' ' + f(q2[1] - g) + 'L' + f(q2[0] + g) + ' ' + f(q2[1]) + 'L' + f(q2[0]) + ' ' + f(q2[1] + g) + 'L' + f(q2[0] - g) + ' ' + f(q2[1]) + 'Z'); });
    }
  }
  function paint() {
    safe(function () { outline(S.purse); outline(S.bench); if (S.win && !S.win.hidden) { outline(OPT.el); outline(S.fut); } lane(); });
  }
  /* the lane — the game's own hint, then the toasts — stands in the middle of the screen's free part,
   * right of everything else I draw, and keeps its place */
  function lane() {
    if (!S.toastBox || !S.purse || !S.bench) return;
    var pr = S.purse.getBoundingClientRect(), br = S.bench.getBoundingClientRect(), right = Math.max(pr.right, br.right);
    S.toastBox.style.left = Math.round((right + innerWidth - EDGE) / 2) + 'px';
    S.toastBox.style.top = Math.round(pr.bottom + 8) + 'px';
    S.toastBox.style.maxWidth = Math.max(160, innerWidth - EDGE - right - 16) + 'px';
  }

  function toast(msg) {
    if (!S.toastBox || !S.on) return;
    var m = msg && typeof msg === 'object' ? (msg.text || msg.message || msg.title || '') : msg;
    m = String(m || '').replace(/\s+/g, ' ').trim();
    if (!m) return;
    var t = el('div', 'tch-toast', S.toastBox); t.textContent = m.slice(0, 160);
    setTimeout(function () { t.classList.add('out'); }, 3200);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3700);
    S.toastSeen.push({ t: m.slice(0, 160), at: Date.now() });   /* the same notice may surface as a hint: it is not one */
    var ts = $$('.tch-toast', S.toastBox);
    while (ts.length > 3) { var old = ts.shift(); if (old.parentNode) old.parentNode.removeChild(old); }
  }

  /* a mirror is my own button that clicks the game's hidden one.
   * A mirror whose game button has gone keeps its slot (dimmed): the frame never re-flows. */
  function mirror(key, kind, eng) {
    var m = S.mirrors[key];
    if (!m || !m.el.isConnected) {
      m = S.mirrors[key] = { el: el('button', kind === 'tool' ? 'tch-tool' : kind === 'tab' ? 'tch-tab' : 'tch-btn'), sig: null, seen: 0, eng: null, ever: false };
      m.el.type = 'button'; m.el.setAttribute('data-tch', key); noFocus(m.el);
      if (kind === 'tool') S.toolsBox.insertBefore(m.el, S.camSep);
      else if (kind === 'tab') S.tabsBox.appendChild(m.el);
      else if (kind === 'cam') S.toolsBox.appendChild(m.el);
      else (kind === 'speed' ? S.speedBox : S.menuBox).appendChild(m.el);
      m.el.addEventListener('click', function () {
        if (key === 'options') { if (OPT.open) optClose(); else optOpen(); return; }   /* the mirror of Options opens the Option menu */
        if (kind === 'tab') {
          if (m.eng && m.eng.isConnected && pressed(m.eng)) {
            /* a trade pressed while it is open folds its Shelf away (the game itself keeps the trade open);
             * pressed once more, it opens again */
            S.fold = S.fold === key ? '' : key; resync(); return;
          }
          S.fold = '';   /* another trade opens: whatever was folded shows again */
        }
        if (m.eng && m.eng.isConnected && !m.el.disabled) { m.eng.click(); resync(); }
      });
      m.el.classList.add('is-blank');
    }
    if (!eng) { m.el.disabled = true; m.el.classList.toggle('is-gone', m.ever); return m.el; }
    m.seen = S.tickNo; m.eng = eng; m.ever = true;
    m.el.disabled = eng.disabled === true;
    m.el.classList.remove('is-gone', 'is-blank');
    var a = eng.getAttribute('aria-label') || '', t = eng.getAttribute('title') || '', tx = txt(eng), sv = $('svg', eng);
    var costSpans = kind === 'tool' ? $$('span[title*="you need"]', eng) : [];
    var costSig = costSpans.map(function (s) { return s.getAttribute('title') + '=' + txt(s) + (shortOf(s) ? '!' : ''); }).join(';');
    var sig = (sv ? cls(sv) : '') + '|' + tx + '|' + a + '|' + t + '|' + costSig;
    if (sig !== m.sig) {
      m.sig = sig; m.el.textContent = '';
      var label = a || t || tx;
      m.el.title = label; m.el.setAttribute('aria-label', label);
      if (kind === 'tab') { if (sv) m.el.appendChild(iconBox(lucideName(sv), 'gem')); el('span', '', m.el).textContent = tx; }
      else if (sv && /^\d+(\.\d+)?%$|^\d×$/.test(tx)) { m.el.appendChild(iconBox(lucideName(sv), 'gem')); el('span', 'tch-lbl', m.el).textContent = tx; }
      else if (sv || ICON_OF[key]) { var own = ICON_OF[key]; m.el.appendChild(iconBox(own || lucideName(sv), own || 'gem')); }
      else { el('span', 'tch-lbl', m.el).textContent = tx.slice(0, 3); }
      if (kind === 'tool') {
        var hot = $('span[aria-hidden="true"]', eng);
        if (hot && txt(hot)) el('em', '', m.el).textContent = txt(hot);
        if (costSpans[0]) {
          var c = costSpans[0], cs = $('svg', c), bad = shortOf(c), tc = el('span', 'tch-tcost' + (bad ? ' is-bad' : ''), m.el);
          tc.appendChild(iconBox(lucideName(cs), 'wood')); el('b', '', tc).textContent = txt(c);
        }
      }
    }
    var on = pressed(eng);
    if (kind === 'tab') {
      if (on && S.fold === key) on = false;
      m.el.setAttribute('aria-pressed', String(on));
    }
    m.el.classList.toggle('is-on', on);
    return m.el;
  }
  function pressed(eng) { return eng.getAttribute('aria-pressed') === 'true' || eng.getAttribute('aria-expanded') === 'true'; }
  /* red only when the stock really is short (the game paints a whole unaffordable work red) */
  function shortOf(s) {
    var lbl = (s.getAttribute('title') || '').replace(/\s+—\s+you need.*$/, '').trim().toLowerCase(), k = MAT_KEY[lbl] || lbl, need = parseInt(txt(s), 10);
    return !!(S.have && Object.prototype.hasOwnProperty.call(S.have, k) && isFinite(need) && need > S.have[k]);
  }
  function prune() {
    Object.keys(S.mirrors).forEach(function (key) {
      var m = S.mirrors[key]; if (!m || !m.ever) return;
      var gone = m.seen !== S.tickNo;
      m.el.disabled = gone; m.el.classList.toggle('is-gone', gone);
    });
  }

  /* ---- THE PURSE ---- */
  /* a number that always fits its slot */
  function fmt(n) {
    n = Math.floor(n + 1e-6);
    if (n < 10000) return String(n);
    if (n < 1e6) { var k = Math.round(n / 100) / 10; return (k % 1 ? k : Math.round(k)) + 'k'; }
    var mm = Math.round(n / 1e5) / 10; return (mm % 1 ? mm : Math.round(mm)) + 'm';
  }
  function chip(key, val, box) {
    var c = S.chips[key];
    if (!c || !c.el.isConnected) {
      c = S.chips[key] = { el: el('span', 'tch-chip' + (PURSE_EXTRA.indexOf(key) >= 0 ? ' is-extra' : ''), PURSE_EXTRA.indexOf(key) >= 0 ? S.chipExtra : S.chipMain), sig: null };
    }
    var use = ICONS[MAT_ICON[key]] ? MAT_ICON[key] : '', sig = use + '|' + val;
    if (sig !== c.sig) {
      c.sig = sig; c.el.textContent = '';
      c.el.appendChild(iconBox(use, key)); el('b', '', c.el).textContent = fmt(val);
      c.el.title = MAT_LABEL[key] + ' ' + val; c.el.setAttribute('aria-label', MAT_LABEL[key] + ' ' + val);
      c.el.classList.toggle('is-empty', PURSE_EXTRA.indexOf(key) >= 0 && !(val > 0));
    }
  }
  function syncDate(top) {
    var realm = $('#tch-realm', S.layer), date = $('#tch-date', S.layer), era = $('#tch-era', S.layer);
    var hb = top && $('button[aria-label="Happiness breakdown"]', top), line = hb && hb.parentElement, nameEl = top && $('.font-display', top);
    var nm = nameEl ? txt(nameEl).toUpperCase() : '', moved = false;
    if (nm && realm.textContent !== nm) { realm.textContent = nm; moved = true; }
    var parts = [], er = '';
    if (line) {
      $$(':scope > span', line).forEach(function (s) {
        var t = txt(s), k = cls(s);
        if (!t || t === '·' || /\bitalic\b/.test(k)) return;
        if (/\brounded-sm\b|\bborder\b/.test(k)) { er = t; return; }
        if (parts.length < 3) parts.push(t);
      });
    }
    var d = parts.join(' · ');
    if (date.textContent !== d) { date.textContent = d; moved = true; }
    if (era.textContent !== er) { era.textContent = er; moved = true; }
    era.hidden = !er;
    if (moved) requestAnimationFrame(paint);   /* the plaque hugs its words: its neck follows */
  }
  function syncPurse(btns) {
    var k = player(), box = $('#tch-chips', S.layer);
    if (!k || !box) return;
    var res = k.resources || {}, have = {};
    PURSE_ALL.forEach(function (key) { have[key] = key === 'people' ? k.citizens.length : Math.floor(num(res[key]) + 1e-6); });
    PURSE_ALL.forEach(function (key) { chip(key, have[key], box); });
    S.have = have;
    syncDate(rows().top);
    SPEEDS.forEach(function (sp) { mirror(sp[0], 'speed', findBtn(btns, function (b) { return (b.getAttribute('title') || '').indexOf(sp[1]) === 0; })); });
    MENU.forEach(function (mn) {
      mirror(mn[0], 'menu', findBtn(btns, function (b) { return mn[1].test(b.getAttribute('aria-label') || '') || mn[1].test(b.getAttribute('title') || ''); }));
    });
  }

  /* ---- THE BENCH and THE SHELF ---- */
  function rebuild(cards) {
    S.grid.textContent = ''; S.cards = [];
    var frag = document.createDocumentFragment(), i;
    cards.forEach(function (eng) {
      var c = { eng: eng, name: null, icoSig: null, tipSig: null, costs: [], notes: [], tipRows: [] };
      c.el = noFocus(el('button', 'tch-card', frag)); c.el.type = 'button';
      c.ico = el('i', 'tch-card-ico tch-ico', c.el);
      c.nameEl = el('span', 'tch-card-name', c.el);
      c.costsBox = el('span', 'tch-costs', c.el);
      c.tip = el('span', 'tch-tip', c.el);
      c.el.addEventListener('pointerenter', function () { c.hovered = true; paintTip(c); });
      c.el.addEventListener('pointerleave', function () { c.hovered = false; });
      c.el.addEventListener('focus', function () { paintTip(c); });
      c.el.addEventListener('click', function () { if (eng.isConnected) eng.click(); });
      S.cards.push(c);
    });
    /* the bays that stay empty are drawn too: an open trade always shows the whole Shelf, twelve bays */
    for (i = cards.length; i < BAYS; i++) el('span', 'tch-bay', frag);
    S.grid.appendChild(frag);
    S.grid.classList.toggle('is-overflow', cards.length > BAYS);
    /* with no open trade there is no Shelf at all: the Bench is its one row */
    S.shelf.hidden = !cards.length;
    S.bench.classList.toggle('is-flat', !cards.length);
    requestAnimationFrame(paint);
  }
  function paintTip(c) {
    if (c.renderedTip === c.tipSig) return;
    c.renderedTip = c.tipSig;
    var t = c.tip, rowsIn = c.tipRows;
    t.textContent = '';
    el('b', '', t).textContent = c.name;
    rowsIn.forEach(function (r) {
      var row = el('span', 'tch-tip-row' + (r[4] ? ' is-bad' : ''), t);
      row.appendChild(iconBox(r[0], r[1]));
      el('span', '', row).textContent = cap(r[2]);
      el('em', '', row).textContent = ' ' + r[3];
      var need = parseInt(r[3], 10);
      el('small', '', row).textContent = r[5] == null ? '' : r[4] ? 'short by ' + Math.max(0, need - r[5]) : 'have ' + r[5];
    });
    if (c.notes.length) el('span', 'tch-tip-lock', t).textContent = c.notes.join(' · ');
  }
  function updateCard(c) {
    var eng = c.eng;
    if (!eng.isConnected) { c.el.hidden = true; return; }
    c.el.hidden = false;
    var nEl = $('span.font-semibold.tracking-wide', eng), nm = nEl ? txt(nEl) : '';
    var sv = $('svg', eng), ic = lucideName(sv), locked = !!$('svg.lucide-lock', eng);
    var spans = $$('span[title*="you need"]', eng), i;
    c.notes = $$('span[title]', eng).filter(function (s) { return !/you need/.test(s.getAttribute('title') || '') && !s.querySelector('svg.lucide-lock'); }).map(function (s) { return s.getAttribute('title'); }).filter(function (t) { return t && t.length > 2; });
    var tipSig = nm + '|' + locked + '|' + c.notes.join('/');
    if (c.name !== nm) { c.name = nm; c.nameEl.textContent = nm; }
    if (c.icoSig !== ic + '|' + locked) { c.icoSig = ic + '|' + locked; c.ico.textContent = ''; c.ico.appendChild(svgFor(locked ? 'lock' : ic, 'gem')); }
    c.el.classList.toggle('is-locked', locked);
    c.el.classList.toggle('is-on', eng.getAttribute('aria-pressed') === 'true');
    while (c.costs.length < spans.length) { var o = { el: el('span', 'tch-cost', c.costsBox), ico: el('i', 'tch-ico'), amt: el('b'), sig: null }; o.el.appendChild(o.ico); o.el.appendChild(o.amt); c.costs.push(o); }
    c.costs.forEach(function (o, j) { o.el.hidden = j >= spans.length; });
    c.tipRows = [];
    for (i = 0; i < spans.length; i++) {
      var s = spans[i], o = c.costs[i], title = s.getAttribute('title') || '';
      var label = title.replace(/\s+—\s+you need.*$/, '').trim(), amt = txt(s);
      var icn = lucideName($('svg', s)), key = MAT_KEY[label.toLowerCase()] || label.toLowerCase();
      var hv = S.have && Object.prototype.hasOwnProperty.call(S.have, key) ? S.have[key] : null, need = parseInt(amt, 10);
      var bad = hv !== null && isFinite(need) && need > hv, os = icn + '|' + bad + '|' + amt;
      if (o.sig !== os) {
        o.sig = os; o.ico.textContent = ''; o.ico.appendChild(svgFor(icn, key)); o.amt.textContent = amt;
        o.el.classList.toggle('is-bad', bad); o.el.title = cap(label) + ' ' + amt;
      }
      c.tipRows.push([icn, key, label, amt, bad, hv]);
      tipSig += '|' + [label, amt, bad, hv].join(',');
    }
    c.tipSig = tipSig;
    var accessibleName = c.name + (c.tipRows.length ? ', ' + c.tipRows.map(function (row) { return row[2] + ' ' + row[3]; }).join(', ') : '');
    if (c.accessibleName !== accessibleName) {
      c.accessibleName = accessibleName;
      c.el.setAttribute('aria-label', accessibleName);
    }
    if (c.hovered || document.activeElement === c.el) paintTip(c);
  }
  function syncBench(btns) {
    var bar = S.bar;
    if (!bar || !bar.isConnected || !S.root.contains(bar)) bar = S.bar = $('[role="toolbar"][aria-label="Build menu"]', S.root);
    if (!bar || bar.children.length < 3) return;
    var r = bar.children, tools = $$('button', r[0]), tabs = $$('button', r[1]), cards = $$('button', r[r.length - 1]);
    var nm = function (b) { var n = $('span.font-semibold.tracking-wide', b); return n ? txt(n) : txt(b).slice(0, 18); };
    tabs.forEach(function (b, i) { mirror('tab' + i, 'tab', b); });
    /* the fold holds only while the game still has that trade open */
    var fi = S.fold ? Number(S.fold.slice(3)) : -1, fb = fi >= 0 ? tabs[fi] : null;
    if (S.fold && !(fb && pressed(fb))) S.fold = '';
    var openCards = S.fold ? [] : cards;
    var sig = tabs.map(nm).join('|') + '#' + tools.map(nm).join('|') + '#' + S.fold + '#' + openCards.map(nm).join('|');
    if (sig !== S.sig || S.cards.some(function (card, index) { return card.eng !== openCards[index]; })) {
      S.sig = sig;
      rebuild(openCards);
    }
    tools.forEach(function (b, i) { mirror('tool' + i, 'tool', b); });
    var camSeen = false;
    CAMS.forEach(function (cm, i) {
      var e = findBtn(btns, function (b) {
        return cm[1].test((b.getAttribute('aria-label') || '').trim()) ||
          cm[1].test((b.getAttribute('title') || '').trim()) || cm[1].test(txt(b));
      });
      if (e) camSeen = true;
      mirror('cam' + i, 'cam', e);
    });
    S.camSep.hidden = !camSeen;
    S.cards.forEach(updateCard);
  }
  /* the game's own hint (what it asks of the player just now) is a small plaque in the lane;
   * when the game says nothing, the plaque is not there at all */
  function syncNote() {
    var h = S.hintNode, t = (h && h.isConnected && shown(h)) ? hintText(h) : '', now = Date.now();
    /* a notice the game has just toasted is not a hint: it already stands in the lane as a toast */
    S.toastSeen = S.toastSeen.filter(function (x) { return now - x.at < 4200; });
    if (t && S.toastSeen.some(function (x) { return x.t === t || (x.t.length >= 12 && (t.indexOf(x.t) >= 0 || x.t.indexOf(t) >= 0)); })) t = '';
    if (S.note.textContent !== t) { S.note.textContent = t; S.note.title = t; }
    S.note.hidden = !t;
  }
  /* the hint in the game's own words, its parts kept apart: the work, its price, the keys */
  function hintText(h) {
    var pill = h.firstElementChild, parts = [];
    if (!pill) return txt(h);
    [].slice.call(pill.childNodes).forEach(function (n) { if (n.nodeType === 3 && txt(n)) parts.push(txt(n)); });
    $$(':scope > span', pill).forEach(function (s) { if (txt(s)) parts.push(txt(s)); });
    return parts.length > 1 ? parts.join(' · ') : txt(h);
  }

  /* ---- what stays of the old interface: the chosen work, an open game panel, the pause card ---- */
  function clearPanel(node) {
    node.removeAttribute('data-tch-panel');
    node.style.left = '';
    node.style.top = '';
    node.style.maxHeight = '';
  }
  function uncarve() {
    S.carved.forEach(function (n) { n.removeAttribute('data-tch-path'); });
    S.panelNodes.forEach(clearPanel);
    S.howtoHosts.forEach(function (n) { n.removeAttribute('data-tch-howto-host'); });
    S.carved = []; S.panelNodes = []; S.howtoHosts = []; S.dockList = []; S.hintNode = null;
  }
  function carry(node, kind, panels, paths) {
    for (var n = node; n && n !== S.root; n = n.parentElement) {
      if (!n.hasAttribute('data-tch-off')) paths.add(n);
    }
    panels.set(node, kind);
  }
  function syncMarker(previous, next, attribute) {
    previous.forEach(function (node) { if (!next.has(node)) node.removeAttribute(attribute); });
    next.forEach(function (node) { if (!node.hasAttribute(attribute)) node.setAttribute(attribute, ''); });
    return Array.from(next);
  }
  function isModal(d) {
    var b = d.getBoundingClientRect();
    return d.getAttribute('aria-modal') === 'true' || (b.width >= innerWidth * 0.5 && b.height >= innerHeight * 0.5);
  }
  function optAside() { return S.root ? $('aside[aria-label="World settings"]', S.root) : null; }
  function carve() {
    var R = rows(), panels = new Map(), paths = new Set(), howto = new Set(), docked = [];
    var i, node, b, hint = null, aside = optAside();
    if (R.bot) {
      $$('aside', R.bot).forEach(function (a) { if (shown(a) && !/chronicle/i.test(a.getAttribute('aria-label') || '')) { carry(a, 'ledger', panels, paths); docked.push(a); } });
    }
    if (R.top) {
      var ns = $('button[title^="Normal speed"]', R.top), crown = ns ? ns.closest('aside') : null;
      $$(':scope > aside', R.top).forEach(function (a) { if (a !== crown && a !== aside && shown(a)) { carry(a, 'engine', panels, paths); docked.push(a); } });
    }
    $$('[role="dialog"],[aria-modal="true"]', S.root).forEach(function (d) {
      if (!shown(d) || panels.has(d)) return;
      var kind = d.getAttribute('aria-label') === 'How to play' ? 'howto' : isModal(d) ? 'modal' : 'engine';
      carry(d, kind, panels, paths);
      if (kind === 'howto') for (var h = d.parentElement; h && h !== S.root; h = h.parentElement) howto.add(h);
      if (kind === 'engine') docked.push(d);
    });
    for (i = 0; i < S.root.children.length; i++) {
      node = S.root.children[i];
      if (node === R.top || node === R.bot || panels.has(node)) continue;
      if (!shown(node) && !/\bleft-1\/2\b/.test(cls(node))) continue;   /* an empty hint banner still counts as the banner */
      if (/\bleft-1\/2\b/.test(cls(node))) {
        /* the first centred child of the game's root is its hint banner; the ones after it are its passing
         * notices, which are toasts and already stand in the lane */
        if (!hint) hint = node;
        continue;
      }
      b = node.getBoundingClientRect();
      if (b.width >= innerWidth * 0.5 && b.height >= innerHeight * 0.5) carry(node, 'modal', panels, paths);
    }
    var villager = $('#tc-villager');
    if (villager && !villager.hidden) { panels.set(villager, 'engine'); docked.unshift(villager); }
    S.panelNodes.forEach(function (panel) { if (!panels.has(panel)) clearPanel(panel); });
    S.panelNodes = Array.from(panels.keys());
    panels.forEach(function (kind, panel) {
      var previous = panel.getAttribute('data-tch-panel');
      if (previous !== kind) {
        if (previous !== null) clearPanel(panel);
        panel.setAttribute('data-tch-panel', kind);
      }
    });
    S.carved = syncMarker(S.carved, paths, 'data-tch-path');
    S.howtoHosts = syncMarker(S.howtoHosts, howto, 'data-tch-howto-host');
    S.dockList = docked;
    S.hintNode = hint;
    dock();
  }
  /* the dock: one column for the game's own panels, its right edge in line with the Bench's end and never
   * further right than what I draw; a panel too tall for what is left scrolls inside itself */
  function dock() {
    lane();   /* the lane keeps to the middle of what is free: it runs every tick, as the dock does */
    var i, n, room, br = S.bench && S.bench.getBoundingClientRect(), pr = S.purse && S.purse.getBoundingClientRect();
    if (!br || !pr || br.width < 8) return;
    var x = Math.max(EDGE, Math.min(br.right, innerWidth - EDGE) - PANEL_W);
    var y = x < pr.right + 8 ? pr.bottom + 8 : EDGE;
    /* where the column would stand over the Shelf's place it stops above it, elsewhere above the Bench's row */
    var floor = x < EDGE + 502 ? br.top - 8 : br.top + br.height - BAR_H - 8;
    for (i = 0; i < S.dockList.length; i++) {
      n = S.dockList[i]; room = floor - y;
      if (n.id === 'tc-villager') {
        var rightX = Math.max(EDGE, innerWidth - EDGE - PANEL_W);
        var villagerY = rightX < pr.right + 8 ? pr.bottom + 8 : EDGE;
        n.style.left = Math.round(rightX) + 'px';
        n.style.top = Math.round(villagerY) + 'px';
        n.style.maxHeight = Math.max(110, Math.round(br.top + (rightX < EDGE + 502 ? 0 : br.height - BAR_H) - 8 - villagerY)) + 'px';
        if (rightX === x || Math.abs(rightX - x) < PANEL_W) y = Math.max(y, villagerY + n.getBoundingClientRect().height + 8);
        continue;
      }
      n.style.left = Math.round(x) + 'px';
      n.style.top = Math.round(y) + 'px';
      n.style.maxHeight = Math.max(120, Math.round(room)) + 'px';
      y += n.getBoundingClientRect().height + 8;
    }
    window.__tcCampaignUI?.position(pr.bottom + 8);
    var lesson = $('#tc-tutorial-card');
    if (lesson && !lesson.hidden) {
      var lessonY = pr.bottom + 8;
      lesson.style.top = Math.round(lessonY) + 'px';
      lesson.style.maxHeight = Math.max(112, Math.round(br.top - lessonY - 8)) + 'px';
    }
  }

  /* ---- everything else is hidden ---- */
  function cand(node) {
    var cs = getComputedStyle(node);
    if (cs.position !== 'fixed' && cs.position !== 'absolute') return false;
    if (cs.display === 'none' || cs.visibility === 'collapse' || cs.opacity === '0') return false;
    if (cs.visibility === 'hidden' && !node.hasAttribute('data-tch-off')) return false;
    var r = node.getBoundingClientRect();
    return r.width >= 24 && r.height >= 16 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }
  function allow(node, cv) {
    var id = node.id || '';
    if (node === S.root || node.contains(S.root) || S.root.contains(node)) return true;
    if (cv && node.contains(cv)) return true;
    if (node === S.win || node.contains(S.win) || (S.win && S.win.contains(node))) return true;
    if (DENY[id]) return false;
    if (ALLOW[id]) return true;
    return $$('[role="dialog"],[aria-modal="true"],input,select,textarea', node).some(shown);
  }
  function sweep() {
    var cv = $('canvas'), now = [], stack = [document.body], guard = 0;
    while (stack.length && guard++ < 40000) {
      var kids = stack.pop().children;
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i], t = k.tagName;
        if (t === 'SCRIPT' || t === 'STYLE' || t === 'LINK' || t === 'META' || t === 'TITLE' || t === 'HEAD' || t === 'SVG' || t === 'CANVAS' || k === S.layer || k === S.win) continue;
        if (cand(k)) {
          if (!allow(k, cv)) {
            if (!k.hasAttribute('data-tch-off')) k.setAttribute('data-tch-off', '');
            now.push(k);
          }
          continue;
        }
        stack.push(k);
      }
    }
    S.hiddenPrev.forEach(function (n) { if (now.indexOf(n) < 0) n.removeAttribute('data-tch-off'); });
    S.hiddenPrev = now;
  }
  /* ====================================================================== *
   * THE WINDOWS                                                            *
   * ====================================================================== */
  var OPT = { open: false, el: null, built: false, asked: false, was: false, askedAt: 0, grace: 0, mine: false, gfx: [], desc: null, sliders: [], mute: null, slots: [], auto: null, autoDel: null, seed: null, dice: null, forge: null };
  var FUT = { open: false, built: false, from: '' };

  function ensureWin() {
    if (S.win && S.win.isConnected) return S.win;
    var W = S.win = el('div'); W.id = 'tc-win'; W.hidden = true; document.body.appendChild(W);
    S.scrim = el('div'); S.scrim.id = 'tch-scrim'; S.scrim.hidden = true; W.appendChild(S.scrim);
    S.scrim.addEventListener('mousedown', function (e) { e.preventDefault(); });
    S.scrim.addEventListener('click', function () { closeWins(); });
    if (!S.roWin && window.ResizeObserver) { S.roWin = new ResizeObserver(function () { paint(); }); S.roWin.observe(W); }
    return W;
  }
  function showWin(sec) {
    var W = ensureWin();
    W.hidden = false; S.scrim.hidden = false; sec.hidden = false;
    paint();
  }
  function hideWinsIfIdle() {
    if (!S.win) return;
    if ((OPT.el && !OPT.el.hidden) || (S.fut && !S.fut.hidden)) return;
    S.scrim.hidden = true; S.win.hidden = true;
  }
  function closeWins() { optClose(); futClose(); }

  /* ---- the Option menu: every control mirrors the game's own "World settings" card ---- */
  function optBuild() {
    if (OPT.built) return;
    OPT.built = true;
    ensureWin();
    safe(harvest);
    var sec = OPT.el = el('section', 'tch-win', S.win); sec.id = 'tch-opt'; sec._rad = 18; sec.hidden = true;
    sec.setAttribute('role', 'dialog'); sec.setAttribute('aria-modal', 'true'); sec.setAttribute('aria-label', 'Options');
    shape(sec, true);
    sec.insertAdjacentHTML('beforeend',
      '<div class="tch-win-in">'
      + '<div class="tch-win-head"><h2>Options</h2><span class="tch-win-sub">sound, graphics, the chronicle and the world</span><button type="button" class="tch-x" id="tch-opt-x" aria-label="Close">' + X_SVG + '</button></div>'
      + '<div class="tch-cols">'
      + '<div class="tch-col"><h3 class="tch-h" id="tch-opt-h-gfx">Graphics</h3><div class="tch-seg" id="tch-opt-gfx"></div><p class="tch-desc" id="tch-opt-desc"></p>'
      + '<h3 class="tch-h" id="tch-opt-h-snd"></h3><div id="tch-opt-sliders"></div>'
      + '<div class="tch-mute-row"><button type="button" class="tch-mute" id="tch-opt-mute"></button><small id="tch-opt-mute-note"></small></div></div>'
      + '<div class="tch-col"><h3 class="tch-h" id="tch-opt-h-chr"></h3><div class="tch-slots" id="tch-opt-slots"></div>'
      + '<div class="tch-auto" id="tch-opt-auto"><button type="button" class="tch-link" id="tch-opt-load"></button><button type="button" class="tch-x tch-x-sm" id="tch-opt-adel" aria-label="Delete autosave">' + X_SVG + '</button></div>'
      + '<p class="tch-p" id="tch-opt-n-auto"></p>'
      + '<h3 class="tch-h" id="tch-opt-h-world">The world</h3>'
      + '<form class="tch-seed" id="tch-opt-form"><input type="text" id="tch-opt-seed" aria-label="World seed" autocomplete="off" spellcheck="false">'
      + '<button type="button" class="tch-btn" id="tch-opt-dice" aria-label="Random world">' + DICE_SVG + '</button>'
      + '<button type="submit" class="tch-primary" id="tch-opt-forge"></button></form>'
      + '<p class="tch-p" id="tch-opt-n-forge"></p></div>'
      + '</div>'
      + '<div class="tch-win-foot"><button type="button" class="tch-link" id="tch-opt-howto"><span>How to play</span></button><button type="button" class="tch-link" id="tch-opt-fut"><i class="tch-ico"></i><span>Look for future updates</span></button>'
      + '<span class="tch-fill"></span><button type="button" class="tch-primary" id="tch-opt-back">Back</button></div>'
      + '</div>');
    ['#tch-opt-x', '#tch-opt-back'].forEach(function (s) { noFocus($(s, sec)).addEventListener('click', function () { optClose(); }); });
    $('#tch-opt-fut', sec).insertBefore(svgNode('scroll-text', 'scroll'), $('#tch-opt-fut span', sec));
    noFocus($('#tch-opt-fut', sec)).addEventListener('click', function () { futOpen(); });
    noFocus($('#tch-opt-howto', sec)).insertBefore(svgNode('book-open', 'book'), $('#tch-opt-howto span', sec));
    $('#tch-opt-howto', sec).addEventListener('click', function () {
      /* the game's button must be pressed while its card is alive: the guide is drawn inside that card,
       * so my menu steps aside (OPT.open off) and optSync keeps the game's card open until the guide closes */
      var a = optAside(), b = a && $('button[title="How to play"]', a);
      if (!b) return;
      OPT.grace = Date.now();
      b.click();
      OPT.open = false; OPT.el.hidden = true; hideWinsIfIdle();
      setTimeout(function () { safe(optSync); }, 60);
    });
    OPT.gfxBox = $('#tch-opt-gfx', sec); OPT.desc = $('#tch-opt-desc', sec); OPT.sliderBox = $('#tch-opt-sliders', sec);
    OPT.muteEl = noFocus($('#tch-opt-mute', sec)); OPT.slotBox = $('#tch-opt-slots', sec); OPT.autoBox = $('#tch-opt-auto', sec);
    OPT.loadEl = noFocus($('#tch-opt-load', sec)); OPT.autoDelEl = noFocus($('#tch-opt-adel', sec));
    OPT.seed = $('#tch-opt-seed', sec); OPT.dice = noFocus($('#tch-opt-dice', sec)); OPT.forge = $('#tch-opt-forge', sec);
    OPT.muteEl.addEventListener('click', function () { if (OPT.mute && OPT.mute.isConnected) OPT.mute.click(); });
    OPT.loadEl.addEventListener('click', function () { if (OPT.auto && OPT.auto.isConnected) { OPT.auto.click(); optClose(); } });
    OPT.autoDelEl.addEventListener('click', function () { if (OPT.autoDel && OPT.autoDel.isConnected) OPT.autoDel.click(); });
    OPT.dice.addEventListener('click', function () { if (OPT.diceEng && OPT.diceEng.isConnected) OPT.diceEng.click(); });
    /* the seed flows into the game's own input as it is typed; Forge presses the game's own button */
    OPT.seed.addEventListener('input', function () {
      var e = OPT.seedEng; if (!e || !e.isConnected) return;
      nativeSet(e, OPT.seed.value); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    });
    $('#tch-opt-form', sec).addEventListener('submit', function (ev) {
      ev.preventDefault();
      var e = OPT.forgeEng; if (e && e.isConnected) e.click();
    });
    S.roWin && S.roWin.observe(sec);
  }
  function svgNode(name, key) { var i = el('i', 'tch-ico'); i.appendChild(svgFor(name, key)); return i; }
  /* the bronze part of a slider is the part that is filled */
  function fill(inp) { inp.style.setProperty('--fill', Math.round(Math.max(0, Math.min(1, num(inp.value))) * 100) + '%'); }
  function optMirror(a) {
    optBuild();
    if (window.__tcAudio) window.__tcAudio.ensureOptions();
    var snd = $('#tca-sound-section', a), i;
    /* graphics: the game's five levels */
    var gfx = $$('button[aria-pressed]', a).filter(function (b) { return !b.closest('#tca-sound-section'); });
    while (OPT.gfx.length < gfx.length) {
      var g = { el: noFocus(el('button', 'tch-btn', OPT.gfxBox)), eng: null, sig: null };
      g.el.type = 'button';
      g.el.addEventListener('click', (function (ref) { return function () { if (ref.eng && ref.eng.isConnected) { ref.eng.click(); resync(); } }; })(g));
      OPT.gfx.push(g);
    }
    OPT.gfx.forEach(function (g, k) {
      var b = gfx[k] || null; g.eng = b;
      g.el.hidden = !b; if (!b) return;
      var t = b.getAttribute('title') || '', x = txt(b);
      if (g.sig !== t + '|' + x) { g.sig = t + '|' + x; g.el.textContent = x || t; g.el.title = t; g.el.setAttribute('aria-label', t || x); }
      g.el.classList.toggle('is-on', b.getAttribute('aria-pressed') === 'true');
    });
    var onG = null;
    OPT.gfx.forEach(function (g) { if (g.el.classList.contains('is-on')) onG = g; });
    OPT.desc.textContent = onG ? onG.el.title : '';
    var gh = gfx[0] && gfx[0].parentElement && gfx[0].parentElement.parentElement;
    gh = gh && $('span', gh); if (gh && txt(gh)) $('#tch-opt-h-gfx', OPT.el).textContent = txt(gh);
    /* the chronicle: ten slots and the autosave */
    var slots = $$('button[title="Save the match here"]', a);
    while (OPT.slots.length < slots.length) {
      var s = { el: noFocus(el('button', 'tch-slot', OPT.slotBox)), b: el('b'), n: el('span'), eng: null, sig: null };
      s.el.type = 'button'; s.el.appendChild(s.b); s.el.appendChild(s.n);
      s.el.addEventListener('click', (function (ref) { return function () { if (ref.eng && ref.eng.isConnected) { ref.eng.click(); resync(); } }; })(s));
      OPT.slots.push(s);
    }
    OPT.slots.forEach(function (s, k) {
      var b = slots[k] || null; s.eng = b; s.el.hidden = !b; if (!b) return;
      var sp = $$(':scope > span', b), l1 = txt(sp[0]), l2 = txt(sp[1]) || txt(b), sig = l1 + '|' + l2 + '|' + (b.getAttribute('aria-label') || '');
      if (s.sig !== sig) { s.sig = sig; s.b.textContent = l1; s.n.textContent = l2; s.el.title = b.getAttribute('title') || ''; s.el.classList.toggle('is-empty', !sp[1] || /^empty$/i.test(l2)); }
    });
    var ch = slots[0] && slots[0].parentElement;
    ch = ch && ch.parentElement && ch.parentElement.firstElementChild;
    ch = ch && $('span', ch); if (ch && txt(ch)) $('#tch-opt-h-chr', OPT.el).textContent = txt(ch);
    OPT.auto = findBtn($$('button', a), function (b) { return /^Load\b/.test(b.getAttribute('aria-label') || ''); });
    OPT.autoDel = $('button[aria-label="Delete autosave"]', a);
    OPT.autoBox.hidden = !OPT.auto;
    if (OPT.auto) { var al = txt(OPT.auto).slice(0, 40), ttl = OPT.auto.getAttribute('aria-label') || ''; if (OPT.loadEl.textContent !== al) OPT.loadEl.textContent = al; OPT.loadEl.title = ttl; }
    OPT.autoDelEl.hidden = !OPT.autoDel;
    /* the world: seed, dice, forge */
    OPT.seedEng = $('input[aria-label="World seed"]', a); OPT.diceEng = $('button[aria-label="Random world"]', a);
    OPT.forgeEng = OPT.seedEng && OPT.seedEng.form ? $('button[type="submit"]', OPT.seedEng.form) : null;
    if (OPT.seedEng) {
      OPT.seed.placeholder = OPT.seedEng.getAttribute('placeholder') || '';
      if (document.activeElement !== OPT.seed) OPT.seed.value = OPT.seedEng.value;
    }
    if (OPT.forgeEng && OPT.forge.textContent !== txt(OPT.forgeEng)) OPT.forge.textContent = txt(OPT.forgeEng);
    /* the notes, in the game's own words */
    var ps = $$('p', a).filter(function (p) { return !p.closest('#tca-sound-section') && txt(p).length > 12; });
    if (ps[0] && $('#tch-opt-n-auto').textContent !== txt(ps[0])) $('#tch-opt-n-auto').textContent = txt(ps[0]);
    if (ps[1] && $('#tch-opt-n-forge').textContent !== txt(ps[1])) $('#tch-opt-n-forge').textContent = txt(ps[1]);
    /* sound: the section the audio mod sets inside the card */
    if (snd) {
      var sh = $('span', snd); if (sh && txt(sh)) $('#tch-opt-h-snd', OPT.el).textContent = txt(sh);
      ['master', 'music', 'ambience', 'sfx', 'ui'].forEach(function (k) {
        var r = $('input[id="tca-r-' + k + '"]', snd), v = $('span[id="tca-v-' + k + '"]', snd), lab = r && r.parentElement && $('label', r.parentElement);
        var sl = null;
        for (i = 0; i < OPT.sliders.length; i++) if (OPT.sliders[i].key === k) sl = OPT.sliders[i];
        if (!r || !lab) { if (sl) sl.row.hidden = true; return; }
        if (!sl) {
          var row = el('div', 'tch-slider', OPT.sliderBox), inp = el('input'); inp.type = 'range'; inp.min = '0'; inp.max = '1'; inp.step = '0.01';
          var lb = el('span', '', row); row.appendChild(inp); var val = el('b', '', row);
          row.insertBefore(lb, inp);
          sl = { key: k, row: row, inp: inp, lb: lb, val: val, eng: null };
          OPT.sliders.push(sl);
          inp.addEventListener('input', function () {
            fill(inp);
            if (!sl.eng || !sl.eng.isConnected) return;
            nativeSet(sl.eng, inp.value);
            sl.eng.dispatchEvent(new Event('input', { bubbles: true }));
          });
          inp.addEventListener('change', function () {
            if (sl.eng && sl.eng.isConnected) sl.eng.dispatchEvent(new Event('change', { bubbles: true }));
          });
        }
        sl.eng = r;
        sl.row.hidden = false;
        var lt = txt(lab);
        if (sl.lb.textContent !== lt) sl.lb.textContent = lt;
        sl.inp.setAttribute('aria-label', r.getAttribute('aria-label') || '');
        if (document.activeElement !== sl.inp) sl.inp.value = String(num(r.value));
        fill(sl.inp);
        var vt = v ? txt(v) : String(Math.round(num(r.value) * 100));
        if (sl.val.textContent !== vt) sl.val.textContent = vt;
      });
      OPT.mute = $('button#tca-mute', snd);
      OPT.muteEl.hidden = !OPT.mute;
      if (OPT.mute) {
        var mt = txt(OPT.mute); if (OPT.muteEl.textContent !== mt) OPT.muteEl.textContent = mt;
        OPT.muteEl.title = OPT.mute.getAttribute('title') || '';
        OPT.muteEl.classList.toggle('is-on', OPT.mute.getAttribute('aria-pressed') === 'true' || /^unmute/i.test(mt));
        var mn = $('span', OPT.mute.parentElement);
        mn = mn && txt(mn); $('#tch-opt-mute-note', OPT.el).textContent = mn || '';
      }
    }
  }
  function optOpen() {
    if (OPT.open) return;
    OPT.open = true; OPT.asked = false; OPT.askedAt = 0;
    optBuild();
    safe(optSync);
  }
  function optClose() {
    if (!OPT.open) return;
    OPT.open = false;
    var hadFocus = OPT.el && OPT.el.contains(document.activeElement);
    if (OPT.el) OPT.el.hidden = true;
    hideWinsIfIdle();
    safe(optSync);
    var options = S.mirrors.options && S.mirrors.options.el;
    if (hadFocus && options && S.on) options.focus();
  }
  function howtoShown() { var d = S.root && $('[role="dialog"][aria-label="How to play"]', S.root); return !!(d && shown(d)); }
  /* keeps my card and the game's own card in step: mine shows, the game's stays hidden but alive.
   * OPT.mine: the game's card is open because my menu asked for it.
   * OPT.grace: the guide was asked for this many ms ago; the game may still be drawing it */
  function optSync() {
    var a = optAside(), open = !!(a && shown(a)), real = !!(a && open && howtoShown());
    var ht = real || !!(open && OPT.grace && Date.now() - OPT.grace < 1500);
    if (real || !open) OPT.grace = 0;
    if (OPT.open) {
      if (!open && !OPT.asked) {
        var b = S.mirrors.options && S.mirrors.options.eng;
        if (b && b.isConnected) { OPT.asked = true; OPT.askedAt = Date.now(); OPT.mine = true; b.click(); }
        else { optClose(); OPT.mine = false; return; }
      } else if (!open && OPT.asked && Date.now() - OPT.askedAt > 2500) { optClose(); OPT.mine = false; return; }
      if (open) {
        OPT.asked = false;
        a.setAttribute('data-tch-off', ''); S.suppress = a;
        optMirror(a);
        if (OPT.el.hidden) showWin(OPT.el);
      }
    } else {
      OPT.asked = false;
      /* while the game's guide is up its card must stay alive: the guide is drawn inside it */
      if (open && OPT.mine && !ht) { var x = $('button[aria-label="Close settings"]', a); if (x) x.click(); }
      else if (open && !OPT.mine) { optOpen(); return; }
      if (S.suppress && !ht) { S.suppress.removeAttribute('data-tch-off'); S.suppress = null; }
    }
    OPT.was = open;
  }

  /* ---- the Future updates scroll ---- */
  function futBuild() {
    if (FUT.built) return;
    FUT.built = true;
    safe(harvest);
    var gi = (safe(function () { return window.__tcGameInfo; }, null)) || {}, rm = Array.isArray(gi.roadmap) ? gi.roadmap : [];
    var sec = S.fut = el('section', 'tch-win', S.win); sec.id = 'tch-future'; sec._rad = 18; sec.hidden = true;
    sec.setAttribute('role', 'dialog'); sec.setAttribute('aria-modal', 'true'); sec.setAttribute('aria-label', 'Future updates');
    shape(sec, true);
    var body = el('div', 'tch-win-in', sec);
    body.insertAdjacentHTML('beforeend',
      '<div class="tch-win-head"><h2>Future updates</h2><span class="tch-win-sub">what the crowns are forging next</span><button type="button" class="tch-x" id="tch-fut-x" aria-label="Close">' + X_SVG + '</button></div>');
    var sc = el('div', 'tch-scroll', body);
    if (rm.length) {
      rm.forEach(function (it) {
        var u = el('div', 'tch-upd', sc), tg = el('span', 'tch-tag', u), p = el('p', '', u);
        tg.textContent = String(it && it.tag || ''); p.textContent = String(it && it.text || '');
      });
    } else {
      el('p', '', sc).textContent = 'The roadmap is not written yet.';
    }
    var foot = el('div', 'tch-win-foot', body), small = el('small', '', foot);
    var ver = [gi.version, gi.codename].filter(Boolean).join(' · ');
    small.textContent = (ver ? 'You hold ' + ver + '. ' : '') + 'This scroll travels with the game — nothing is fetched and nothing is spent online.';
    el('span', 'tch-fill', foot);
    var back = noFocus(el('button', 'tch-link', foot)); back.type = 'button'; back.id = 'tch-fut-back'; back.hidden = true;
    back.appendChild(svgNode('chevron-left', 'chevron')); el('span', '', back).textContent = 'Back to options';
    back.addEventListener('click', function () { futClose(); if (FUT.from === 'opt') optOpen(); FUT.from = ''; });
    if (gi.discord) {
      var a = el('a', 'tch-link', foot); a.href = gi.discord; a.target = '_blank'; a.rel = 'noopener noreferrer';
      var di = el('i', 'tch-ico', a);
      di.innerHTML = '<svg viewBox="0 0 127.14 96.36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path fill="currentColor" d="M107.19,29.49C98.94,23.32,90.08,19.35,81.53,17.09c-0.3,0.56-0.6,1.12-0.88,1.7c-9.41-1.4-18.79-1.4-28.06,0c-0.27-0.58-0.57-1.15-0.88-1.7c-8.59,2.27-17.48,6.25-25.76,12.46C10.34,60.42,5.78,79.28,7.46,97.83c9.02,6.65,17.75,10.69,26.34,13.37c2.08-2.87,3.94-5.9,5.55-9.07c-3.05-1.16-5.97-2.58-8.73-4.22c0.73-0.54,1.45-1.11,2.14-1.7c17.18,8.04,35.79,8.04,52.78,0c0.7,0.61,1.41,1.18,2.14,1.7c-2.77,1.65-5.7,3.08-8.77,4.24c1.61,3.17,3.46,6.21,5.55,9.06c8.6-2.68,17.34-6.71,26.37-13.36c1.44-21.53-4.15-40.34-17.17-58.32L107.19,29.49z M42.12,86.32c-5.1,0-9.29-4.72-9.29-10.51c0-5.79,4.09-10.53,9.28-10.53c5.22,0,9.42,4.75,9.3,10.54C51.42,81.6,47.2,86.32,42.12,86.32z M85.07,86.32c-5.1,0-9.27-4.72-9.27-10.51c0-5.79,4.08-10.53,9.27-10.53c5.22,0,9.43,4.75,9.31,10.54C94.35,81.6,90.15,86.32,85.07,86.32z"/></svg>';
      el('span', '', a).textContent = 'Join the Discord';
      a.title = gi.discordNote || '';
    }
    noFocus($('#tch-fut-x', sec)).addEventListener('click', function () { futClose(); });
    if (S.roWin) S.roWin.observe(sec);
    paint();
  }
  function futOpen() {
    ensureWin(); futBuild();
    FUT.from = OPT.open ? 'opt' : '';
    if (OPT.open) optClose();                      /* the scroll takes the Options menu's place; Back returns there */
    var back = $('#tch-fut-back', S.fut); if (back) back.hidden = !FUT.from;
    FUT.open = true;
    showWin(S.fut);
  }
  function futClose() {
    if (!S.fut) return;
    FUT.open = false; S.fut.hidden = true;
    hideWinsIfIdle();
  }

  /* the lobby: one pill beside the version badge opens the scroll from the title screen */
  function lobbyTick() {
    var card = document.getElementById('tc-info-card');
    if (!card || !shown(card)) return;
    var row = $('.tci-row', card);
    if (!row) return;
    if ($('.tci-upill', row)) return;
    safe(harvest);
    var pill = noFocus(el('button', 'tci-upill')); pill.type = 'button'; pill.id = 'tch-future-pill';
    pill.appendChild(svgNode('scroll-text', 'scroll'));
    el('span', '', pill).textContent = 'Look for future updates';
    pill.addEventListener('click', function () { futOpen(); });
    var badge = $('.tci-badge', row);
    row.insertBefore(pill, badge ? badge.nextSibling : row.firstChild);
  }

  /* ---- on / off ---- */
  function setOn(on) {
    S.on = on;
    document.documentElement.classList.toggle('tch-on', on);
    if (S.layer) S.layer.hidden = !on;
    if (!on) {
      uncarve();
      if (S.suppress) { S.suppress.removeAttribute('data-tch-off'); S.suppress = null; }
      S.hiddenPrev.forEach(function (n) { n.removeAttribute('data-tch-off'); });
      S.hiddenPrev = [];
      if (S.root) S.root.removeAttribute('data-tch-off');
      if (S.toastBox) $$('.tch-toast', S.toastBox).forEach(function (t) { if (t.parentNode) t.parentNode.removeChild(t); });
      closeWins(); OPT.mine = false; OPT.was = false; OPT.asked = false; S.fold = '';
    } else {
      S.sweptOnce = false;
      safe(harvest);
    }
  }
  function hookToast() {
    var g = gp(), cb = g && g.callbacks;
    if (!cb || typeof cb.onToast !== 'function' || cb.onToast.__tch) return;
    var orig = cb.onToast, w = function (msg) { safe(function () { toast(msg); }); return orig.apply(this, arguments); };
    w.__tch = true;
    cb.onToast = w;
  }
  function tick() {
    S.tickNo++;
    S.root = findRoot();
    var worldActive = !!S.root && safe(inWorld, true);
    var world = worldActive && !S.off;
    var on = world && !watching();
    var changed = on !== S.on;
    var entered = on && changed;
    if (on && !safe(ensure)) return;
    /* the old interface stays switched off for as long as the match runs.
     * The hour (V) only lays MY panels down; the marks that keep the old
     * panels hidden stay where they are, so nothing of the old interface
     * flashes when the hour begins or ends. */
    document.documentElement.classList.toggle('tch-world', worldActive);
    document.documentElement.classList.toggle('tch-classic', S.off);
    document.documentElement.classList.toggle('tch-on', world);
    window.__tcVillagers?.refreshPanel();
    window.__tcTutorials?.refresh();
    window.__tcCampaignUI?.refresh();
    if (changed) {
      if (!on && watching()) { S.on = false; if (S.layer) S.layer.hidden = true; closeWins(); }
      else setOn(on);
    }
    if (!on) {
      if (changed && window.__tcChronicle) window.__tcChronicle.refresh();
      safe(lobbyTick);
      return;
    }
    if (!S.root.hasAttribute('data-tch-off')) S.root.setAttribute('data-tch-off', '');
    if (!S.sweptOnce || Date.now() - S.sweepAt > SWEEP) { safe(sweep); safe(harvest); S.sweepAt = Date.now(); S.sweptOnce = true; }
    var buttons = $$('button', S.root);
    safe(carve);
    safe(function () { syncPurse(buttons); syncBench(buttons); });
    safe(syncNote); safe(prune); safe(hookToast);
    if (changed && window.__tcChronicle) window.__tcChronicle.refresh();
    if (OPT.open || OPT.el) safe(optSync);
    if (OPT.open) safe(dock);
    if (entered) safe(paint);
  }

  /* Ctrl+Shift+U: the new interface off, the old one back */
  document.addEventListener('keydown', function (e) {
    if (!e.ctrlKey || !e.shiftKey || (e.key !== 'U' && e.key !== 'u')) return;
    e.preventDefault();
    S.off = !S.off;
    if (!S.off) setTimeout(function () { safe(function () { toast('The Quiet Court is back'); }); }, 400);
  }, true);
  /* Esc closes my windows first; the game only hears it once they are shut */
  window.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (window.__tcCampaignUI?.isOpen()) {
      e.preventDefault(); e.stopImmediatePropagation();
      window.__tcCampaignUI.close();
      return;
    }
    if (window.__tcTutorials?.isOpen()) {
      e.preventDefault(); e.stopImmediatePropagation();
      window.__tcTutorials.close();
      return;
    }
    if (window.__tcChronicle && window.__tcChronicle.isOpen()) {
      e.preventDefault(); e.stopImmediatePropagation();
      window.__tcChronicle.close();
      return;
    }
    if (!S.win || S.win.hidden) return;
    e.preventDefault(); e.stopImmediatePropagation();
    closeWins();
  }, true);

  function rect(node) {
    if (!node || !node.isConnected) return null;
    var b = node.getBoundingClientRect();
    return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)];
  }
  window.__tcHud = {
    version: VERSION,
    get on() { return S.on; },
    toggle: function () { S.off = !S.off; safe(tick); return !S.off; },
    sync: function () { safe(tick); return window.__tcHud.stats(); },
    options: function (open) { if (open === undefined) return OPT.open; if (open) safe(optOpen); else safe(optClose); return OPT.open; },
    future: function (open) { if (open === undefined) return FUT.open; if (open) safe(futOpen); else safe(futClose); return FUT.open; },
    stats: function () {
      var outside = [];
      $$('#tc-hud .tch-card, #tc-hud .tch-tab, #tc-hud .tch-tool, #tc-hud .tch-btn, #tc-win .tch-win').forEach(function (b) {
        if (b.hidden) return;
        var q = b.getBoundingClientRect();
        if (q.width > 0 && (q.left < 0 || q.right > innerWidth + 1 || q.top < 0 || q.bottom > innerHeight + 1)) outside.push((b.getAttribute('data-tch') || b.id || txt(b)) + '@' + Math.round(q.left) + ',' + Math.round(q.top));
      });
      return JSON.stringify({
        v: VERSION, on: S.on, hidden: S.hiddenPrev.length, view: innerWidth + 'x' + innerHeight,
        purse: rect(S.purse), plaque: rect($('.tch-plaque', S.purse)), menup: rect(S.menuBox), bench: rect(S.bench), shelf: S.shelf.hidden ? '(folded)' : rect(S.shelf), grid: rect(S.grid), tabs: rect(S.tabsBox), tools: rect(S.toolsBox), note: rect(S.note), lane: rect(S.toastBox), fold: S.fold,
        panels: S.panelNodes.map(function (n) { return n.getAttribute('data-tch-panel') + ':' + (n.getAttribute('aria-label') || '') + (shown(n) ? rect(n).join(',') : '(hidden)'); }),
        cards: S.cards.length, bays: $$('.tch-bay', S.grid).length, locked: S.cards.filter(function (c) { return c.el.classList.contains('is-locked'); }).length,
        bad: $$('#tc-hud .tch-cost.is-bad').length, outside: outside,
        names: S.cards.map(function (c) { return c.name; }).join('|'),
        mirror: Object.keys(S.mirrors).map(function (k) { var m = S.mirrors[k]; return k + (m.el.classList.contains('is-blank') ? '(0)' : m.el.classList.contains('is-gone') ? '(x)' : m.el.classList.contains('is-on') ? '(on)' : ''); }).join(' '),
        opt: OPT.open, fut: FUT.open
      });
    }
  };

  function syncMounted(records) {
    var markers = '[role="toolbar"][aria-label="Build menu"], aside[aria-label="World settings"], [role="dialog"], #tc-ol-hubwrap';
    var changed = records.some(function (record) {
      return Array.from(record.addedNodes).concat(Array.from(record.removedNodes)).some(function (node) {
        return node.nodeType === 1 && !node.closest('#tc-win, #tc-chronicle, #tc-tutorials, #tc-tutorial-card, #tc-campaign') &&
          (node.matches(markers) || node.querySelector(markers));
      });
    });
    if (changed) {
      if (window.__tcI18n) window.__tcI18n.seatPause();
      safe(tick);
    }
  }
  if (window.MutationObserver) {
    S.mo = new MutationObserver(syncMounted);
    S.mo.observe(document.body, { childList: true, subtree: true });
  }
  setInterval(function () { safe(tick); }, TICK);
  safe(ensureStyle);
  safe(tick);
})();

/* =========================================================================
 * TWIN CROWNS — tc_parchment.js — THE GOLDEN COURT  v1.1.0
 *
 * The Court (tc_hud.js) is golden brown, cream and antique gold. Every
 * panel the game itself still draws — the pause card, its "How to play"
 * guide, the title's kingdom wizard, the panels beside the Bench, the
 * toasts — kept the old steel-blue and umber. This layer repaints those
 * surfaces in the Court's own colours, read from the variables tc_hud.js
 * sets, and only them: lettering that stands straight on the 3D scene
 * (the great title, the world's own labels) keeps its light.
 *
 * HOW: the game paints its panels with a handful of utility classes. Each
 * surface class is re-declared here under html.tc-parchment (the class keeps
 * its old name); the lettering rules are scoped to "inside a surface", so
 * nothing outside one moves.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcParchment) return;
  var VERSION = '1.1.0';

  function A(list) { return list.map(function (c) { return '[class~="' + c + '"]'; }).join(','); }
  function series(bases, alphas) {
    var out = [];
    bases.forEach(function (b) { out.push(b); alphas.forEach(function (a) { out.push(b + a); }); });
    return out;
  }

  /* the surfaces: the game's cards, asides and wizard panels */
  var PANEL = A(series(['bg-stone-950', 'bg-[#231a0f]', 'bg-amber-950', 'bg-emerald-950', 'bg-slate-900'], ['/75', '/85', '/90', '/92', '/95']).concat(
    series(['bg-stone-900'], ['/90', '/92', '/95']), series(['bg-emerald-950', 'bg-amber-950'], ['/40', '/50', '/60', '/70'])));
  var SCRIM = A(['bg-stone-950/55', 'bg-stone-950/60', 'bg-stone-950/65', 'bg-stone-950/70', 'bg-stone-950/80', 'bg-black/50', 'bg-black/60']);
  var T_INK = A(['text-amber-100', 'text-amber-200', 'text-amber-200/80', 'text-amber-200/70', 'text-amber-50', 'text-stone-50', 'text-stone-100', 'text-stone-200', 'text-white', 'text-white/90', 'text-white/80', 'text-slate-200', 'text-slate-100']);
  var T_MID = A(['text-stone-300', 'text-stone-300/90', 'text-stone-300/80', 'text-stone-300/70', 'text-stone-300/60', 'text-stone-400', 'text-amber-200/50', 'text-amber-200/40', 'text-amber-100/60', 'text-amber-100/70', 'text-slate-300', 'text-slate-400', 'text-stone-200/70', 'text-stone-200/60']);
  var T_FAINT = A(['text-stone-500', 'text-stone-400/70', 'text-stone-400/60', 'text-stone-500/80', 'text-stone-500/70', 'text-slate-500', 'text-stone-600']);
  var T_ACC = A(['text-amber-300', 'text-amber-300/90', 'text-amber-300/80', 'text-amber-300/70', 'text-amber-400', 'text-amber-500', 'text-amber-600', 'text-amber-400/80']);
  var T_BAD = A(['text-red-300', 'text-red-400', 'text-red-400/80', 'text-red-500', 'text-rose-300', 'text-rose-400']);
  var T_OK = A(['text-emerald-300', 'text-emerald-400', 'text-emerald-500', 'text-green-400', 'text-green-300']);
  var T_SKY = A(['text-sky-300', 'text-sky-400', 'text-sky-200', 'text-sky-100']);
  var B_FLAT = A(series(['bg-stone-900', 'bg-stone-800', 'bg-stone-700'], ['/30', '/40', '/50', '/60', '/70', '/80']).concat(['bg-white/5', 'bg-white/10', 'bg-white/15']));
  var B_ACC = A(series(['bg-amber-600', 'bg-amber-700', 'bg-amber-500'], ['/20', '/25', '/30', '/40', '/45', '/50', '/60', '/70', '/80']).concat(['bg-amber-600', 'bg-amber-700', 'bg-amber-500']));
  var B_BAD = A(['bg-red-500/20', 'bg-red-900/40', 'bg-red-900/30', 'bg-red-700/30', 'bg-red-500/30', 'bg-red-900/60']);
  var B_OK = A(['bg-emerald-700/30', 'bg-emerald-600/30', 'bg-emerald-900/40', 'bg-emerald-800/40', 'bg-emerald-700/40', 'bg-emerald-900/30']);
  var B_SKY = A(['bg-sky-600/30', 'bg-sky-700/40', 'bg-sky-800/40', 'bg-sky-600/20']);
  var BD = A(series(['border-amber-800', 'border-amber-700', 'border-amber-600', 'border-stone-700', 'border-stone-600', 'border-stone-800'], ['/20', '/30', '/40', '/50', '/60', '/70']).concat(['border-stone-700', 'border-stone-600', 'border-white/10', 'border-white/20', 'border-white/15']));
  var BD_BAD = A(['border-red-900/50', 'border-red-700/60', 'border-red-500/40', 'border-red-800/40', 'border-red-700/40']);
  var BD_OK = A(['border-emerald-700/60', 'border-emerald-800', 'border-emerald-600/50', 'border-emerald-700', 'border-emerald-800/50']);

  var CSS = `
html.tc-parchment :is(${PANEL}){background-color:var(--pq-panel) !important;background-image:none !important;color:var(--pq-ink) !important;border-color:var(--pq-line) !important;box-shadow:0 10px 22px rgba(20,14,6,.45) !important;text-shadow:none !important}
html.tc-parchment :is(${SCRIM}){background-color:rgba(20,14,6,.5) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}):is(${T_INK}),html.tc-parchment :is(${PANEL}) :is(${T_INK}){color:var(--pq-ink) !important;text-shadow:none !important}
html.tc-parchment :is(${PANEL}):is(${T_MID}),html.tc-parchment :is(${PANEL}) :is(${T_MID}){color:var(--pq-ink2) !important;text-shadow:none !important}
html.tc-parchment :is(${PANEL}):is(${T_FAINT}),html.tc-parchment :is(${PANEL}) :is(${T_FAINT}){color:var(--pq-ink3) !important}
html.tc-parchment :is(${PANEL}):is(${T_ACC}),html.tc-parchment :is(${PANEL}) :is(${T_ACC}){color:var(--pq-accent) !important}
html.tc-parchment :is(${PANEL}):is(${T_BAD}),html.tc-parchment :is(${PANEL}) :is(${T_BAD}){color:var(--pq-bad) !important}
html.tc-parchment :is(${PANEL}):is(${T_OK}),html.tc-parchment :is(${PANEL}) :is(${T_OK}){color:var(--pq-ok) !important}
html.tc-parchment :is(${PANEL}):is(${T_SKY}),html.tc-parchment :is(${PANEL}) :is(${T_SKY}){color:#9cc9e6 !important}
html.tc-parchment :is(${PANEL}) :is(${B_FLAT}){background-color:rgba(255,222,160,.12) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}) :is(${B_ACC}){background-color:var(--pq-honey2) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}) :is(${B_BAD}){background-color:var(--pq-badbg) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}) :is(${B_OK}){background-color:rgba(110,170,100,.30) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}) :is(${B_SKY}){background-color:rgba(90,150,190,.32) !important;background-image:none !important}
html.tc-parchment :is(${PANEL}) :is(${BD}){border-color:var(--pq-line) !important}
html.tc-parchment :is(${PANEL}) :is(${BD_BAD}){border-color:var(--pq-badbg) !important}
html.tc-parchment :is(${PANEL}) :is(${BD_OK}){border-color:rgba(110,170,100,.60) !important}
html.tc-parchment :is(${PANEL}) [class*="hover:bg-"]:hover{background-color:var(--pq-honey2) !important}
html.tc-parchment :is(${PANEL}) [class*="hover:text-"]:hover{color:var(--pq-ink) !important}
html.tc-parchment :is(${PANEL}) :is(input,textarea,select){color:var(--pq-ink) !important;background-color:rgba(0,0,0,.22) !important;border-color:var(--pq-line) !important}
html.tc-parchment :is(${PANEL}) :is(input,textarea)::placeholder{color:var(--pq-ink3) !important}
/* the language row the language layer seats in the pause card and on the title */
html.tc-parchment [data-code]{color:var(--pq-ink2) !important;border-color:var(--pq-line) !important;text-shadow:none !important}
/* the game's toasts */
html.tc-parchment ol[class~="z-[100]"]>li,html.tc-parchment [class~="top-[124px]"]>div{background:var(--pq-deep) !important;color:var(--pq-ink) !important;border-color:var(--pq-line) !important;text-shadow:none !important}
html.tc-parchment ol[class~="z-[100]"]>li :is([class*="text-"]),html.tc-parchment [class~="top-[124px]"]>div :is([class*="text-"]){color:inherit !important}
/* the title's own card (the makers' note), its tongue pill, the lobby's mute */
html.tc-parchment #tc-info-card :is(.tci-badge,.tci-board,.tci-card){background:var(--pq-panel) !important;background-image:none !important;border-color:var(--pq-line) !important;color:var(--pq-ink) !important;box-shadow:0 10px 22px rgba(20,14,6,.45) !important}
/* everything inside the card is ink on parchment; its tiles keep only an outline */
html.tc-parchment #tc-info-card *{color:var(--pq-ink) !important;text-shadow:none !important}
html.tc-parchment #tc-info-card :is(div,section,aside,a,button){background-color:transparent !important;background-image:none !important}
html.tc-parchment #tc-info-card :is(.tci-badge,.tci-board,.tci-card){background-color:var(--pq-panel) !important}
html.tc-parchment #tc-info-card a[href*="discord"],html.tc-parchment #tc-info-card button{background-color:var(--pq-honey2) !important;border-color:var(--pq-line) !important}
html.tc-parchment #tc-info-card .tci-upill{background-color:var(--pq-panel) !important}
html.tc-parchment #tc-info-card a[href*="discord"]{background:var(--pq-honey2) !important;color:var(--pq-ink) !important;border-color:var(--pq-line) !important}
html.tc-parchment #tc-lang-sel,html.tc-parchment #tc-lang-pause,html.tc-parchment #tca-lobby-mute,html.tc-parchment #tct-open{background:var(--pq-panel) !important;color:var(--pq-ink) !important;border-color:var(--pq-line) !important;text-shadow:none !important}
html.tc-parchment #tc-lang-sel button,html.tc-parchment #tc-lang-pause button,html.tc-parchment #tca-lobby-mute button{color:var(--pq-ink2) !important;border-color:var(--pq-line) !important;text-shadow:none !important}
/* the old "The Realm Wants" rail on the title screen: parchment and ink like the rest */
html.tc-parchment #tc-rail{background:var(--pq-panel) !important;background-image:none !important;border-color:var(--pq-line) !important;box-shadow:0 10px 22px rgba(20,14,6,.45) !important;text-shadow:none !important}
html.tc-parchment #tc-rail *{color:var(--pq-ink) !important;text-shadow:none !important}
html.tc-parchment #tc-rail :is(div,section,aside,a,button){background-color:transparent !important;background-image:none !important}
`;

  function set(on) {
    document.documentElement.classList.toggle('tc-parchment', !!on);
    try { localStorage.setItem('twincrowns.theme', on ? 'parchment' : 'steel'); } catch (e) { /* private mode */ }
  }
  function boot() {
    var st = document.getElementById('tc-parchment-style');
    if (!st) { st = document.createElement('style'); st.id = 'tc-parchment-style'; st.textContent = CSS; (document.head || document.documentElement).appendChild(st); }
    var saved = 'parchment';
    try { saved = localStorage.getItem('twincrowns.theme') || 'parchment'; } catch (e) { /* private mode */ }
    set(saved !== 'steel');
  }
  if (document.head || document.documentElement) boot(); else document.addEventListener('DOMContentLoaded', boot);
  window.__tcParchment = { version: VERSION, set: set, get on() { return document.documentElement.classList.contains('tc-parchment'); } };
})();

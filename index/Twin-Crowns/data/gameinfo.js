/* =========================================================================
 * TWIN CROWNS — data/gameinfo.js — THE VERSION FILE  (v1.0.0)
 * =========================================================================
 *
 * THE ONE FILE YOU EDIT TO UPDATE THE LOBBY'S "ABOUT THE GAME" CARD.
 *
 * Everything the title screen's info panel says lives HERE, in plain
 * readable text — no engine files, no mod logic, nothing else to touch.
 * Change a line, bump the ?v= in index.html for this file, re-zip: the
 * lobby card now says the new thing. That is the whole workflow.
 *
 * HOW IT LOADS
 *   index.html loads this file as a plain <script defer> BEFORE the
 *   mods, so by the time mods/tc_info.js wakes up, window.__tcGameInfo
 *   is already here. Nothing is fetched, nothing is parsed by hand —
 *   it is just a JavaScript object literal.
 *
 * THE FIELDS (all optional — a missing field simply doesn't render)
 *   version        shown in the card header, e.g. "v5.9.22"
 *   codename       the build's name, shown next to the version
 *   released       the date line under the version
 *   about          a few short lines describing what the game IS.
 *                  Each string is one paragraph.
 *   status         the development-status line (e.g. "IN DEVELOPMENT").
 *   statusNote     one line under the status badge.
 *   roadmap        the FUTURE UPDATES list. Each item:
 *                    { tag:  'WARS',  text: '...' }
 *                  Keep each text to one or two sentences.
 *   farewell       the closing line ("But for now — we hope you
 *                  enjoy the game.")
 *   footer         small grey last line (links, credits, copyright).
 *   discord        your Discord invite URL (must start with https://).
 *                  Renders the DISCORD pill beside the version badge
 *                  (visible even when the board is folded) and the
 *                  JOIN THE DISCORD button on the board itself.
 *   discordNote    one italic line under the JOIN THE DISCORD button.
 *   terms          THE TERMS & CONDITIONS. An object with:
 *                    label    the pill's word (default "TERMS")
 *                    updated  the "last amended" line, e.g.
 *                             "Last amended: 17 November 2026"
 *                    intro    one short line under the title.
 *                    sections the articles. Each item:
 *                               { tag: 'I', text: '...' }
 *                    close    the CLOSE button's word (default "CLOSE")
 *                  Renders the small TERMS pill beside the version badge
 *                  (bottom-left of the title screen) and the scroll it
 *                  opens. A missing terms block renders NOTHING — no
 *                  dead pill, no error, the card plays exactly as before.
 * ========================================================================= */
(function () {
  'use strict';

  window.__tcGameInfo = {

    /* ---- THE VERSION BLOCK ------------------------------------------- */
    version: 'v7.8.0',
    codename: "Village Streets",
    released: 'Build of 28 November 2026',

    /* ---- WHAT THE GAME IS --------------------------------------------- */
    about: [
      'Twin Crowns is a 3D medieval kingdom builder, played entirely in ' +
      'your browser — no install, no account, no server. Found your keep ' +
      'on a hand-shaped island, fell trees, till fields and cut stone ' +
      'while a rival kingdom rises across the water.',

      'Choose a Harbor or Hearth Charter in single player. Grow your settlement, ' +
      'answer council dispatches and fulfill your charter to earn the crown. ' +
      'Creative lets you build freely with everything unlocked from day one.'
    ],

    /* ---- DEVELOPMENT STATUS --------------------------------------------
     * (v5.9.26: the IN DEVELOPMENT badge and its apology are gone — a
     * submission platform wants a game that presents as finished; the
     * honest state of things now lives in the roadmap alone.) */
    status: null,
    statusNote: null,

    /* ---- FUTURE UPDATES -------------------------------------------------- */
    roadmap: [
      {
        tag: 'WARS',
        text: 'A far better war system — real campaigns across the sea, ' +
          'sieges you can win or lose, and a rival that fights back with ' +
          'real intent.'
      },
      {
        tag: 'DEFENSES',
        text: 'Stronger defenses — gates, towers and watchtowers that ' +
          'actually hold the line, and walls that matter in battle.'
      },
      {
        tag: 'ARMIES',
        text: 'Better armies — fuller rosters, clearer orders, smarter ' +
          'formations and soldiers you can truly command.'
      },
      {
        tag: 'THE REALM',
        text: 'And more besides — deeper needs, richer economics and ' +
          'new ways for your kingdom to become itself.'
      }
    ],

    /* ---- THE GATE TO THE COURT (Discord invite) ------------------------ */
    discord: 'https://discord.gg/4cpyFwTQ26',
    discordNote: 'Talk with the makers, report what breaks, and hear ' +
      'news of each new build first.',

    /* ---- THE CROWN'S COVENANT (Terms & Conditions) ---------------------- */
    terms: {
      label: 'TERMS',
      updated: 'Last amended: 17 November 2026',

      intro: 'Twin Crowns is a self-contained medieval kingdom-building ' +
        'game. By playing, you accept the covenant below — a short one, ' +
        'in plain words.',

      sections: [
        {
          tag: 'I',
          text: 'THE GAME AS IT IS. Twin Crowns runs entirely in your ' +
            'browser, offline, with no account and no server. It is ' +
            'provided as is and as available, without warranty of any ' +
            'kind. Kingdoms may fall, saves may be lost, and the crown ' +
            'offers no promise of either.'
        },
        {
          tag: 'II',
          text: 'YOUR REALMS ARE YOURS. Everything you build is stored ' +
            'locally in your own browser (or, where the game is offered ' +
            'through a portal, by that portal\u2019s own save system). ' +
            'Clearing your browser data clears your realms; no copy is ' +
            'kept elsewhere by the makers.'
        },
        {
          tag: 'III',
          text: 'A FAIR COURT. No purchase is required to play, and ' +
            'nothing in the game asks for money. Where the game is ' +
            'offered through a portal (for example CrazyGames or ' +
            'itch.io), that portal\u2019s own terms and privacy policy ' +
            'govern your use of the portal, its accounts and its saves.'
        },
        {
          tag: 'IV',
          text: 'THE MAKERS\u2019 WORK. The game, its art, its words and ' +
            'its sounds are the work of the makers and their credited ' +
            'authors (see the audio credits). You may play and share it ' +
            'as offered; you may not sell it, or republish it as your own.'
        },
        {
          tag: 'V',
          text: 'THE CROWN\u2019S LEAVE. The game may be updated, paused ' +
            'or retired at the makers\u2019 pleasure. Questions, reports ' +
            'and counsel are welcome at the court\u2019s Discord gate.'
        }
      ],

      close: 'CLOSE'
    },

    /* ---- THE CLOSING LINE --------------------------------------------- */
    farewell: 'But for now — we hope you enjoy the game.',

    footer: 'Twin Crowns runs fully offline · your realms are saved in ' +
      'your own browser'
  };
})();

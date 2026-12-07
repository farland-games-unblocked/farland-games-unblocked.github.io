/* =========================================================================
 * TWIN CROWNS — tc_i18n.js — THE LANGUAGE LAYER (Round 7)
 *
 * Eight languages, live-switched, zero framework coupling:
 *   English, العربية (RTL), Español, Français, Deutsch, Português,
 *   Türkçe, Русский.
 *
 * HOW IT WORKS
 *   - A dictionary of exact English strings -> translations.
 *   - A MutationObserver walks the live DOM (React re-renders included),
 *     swaps matching text nodes, and remembers every original so switching
 *     back to English restores them cleanly.
 *   - Pattern rules translate dynamic strings ("Day {n}", "+{n} wood", ...).
 *   - Arabic flips the HUD dialogs to RTL; the 3D world never mirrors.
 *   - Unknown strings pass through untouched (English) — graceful partial
 *     localization that grows with every dictionary addition.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcI18n) return; // double-load guard

  var LANGS = ['en', 'ar', 'es', 'fr', 'de', 'pt', 'tr', 'ru'];
  var RTL = { ar: true };
  var LS_KEY = 'twincrowns.lang';

  // ---- dictionary: en -> { lang: text } ---------------------------------
  var D = {
    // ---- title & menus ----
    'NEW KINGDOM': { ar: 'مملكة جديدة', es: 'NUEVO REINO', fr: 'NOUVEAU ROYAUME', de: 'NEUES KÖNIGREICH', pt: 'NOVO REINO', tr: 'YENİ KRALLIK', ru: 'НОВОЕ КОРОЛЕВСТВО' },
    'Name your ruler, choose the world, take the crown': { ar: 'سمّ حاكمك، اختر العالم، واحصد التاج', es: 'Nombra a tu gobernante, elige el mundo y toma la corona', fr: 'Nommez votre souverain, choisissez le monde et prenez la couronne', de: 'Benenne deinen Herrscher, wähle die Welt und nimm die Krone', pt: 'Nomeie seu governante, escolha o mundo e tome a coroa', tr: 'Hükümdarınıza ad verin, dünyayı seçin ve tacı alın', ru: 'Назовите правителя, выберите мир и возьмите корону' },
    'HOW TO PLAY': { ar: 'كيفية اللعب', es: 'CÓMO JUGAR', fr: 'COMMENT JOUER', de: 'SO SPIELT MAN', pt: 'COMO JOGAR', tr: 'NASIL OYNANIR', ru: 'КАК ИГРАТЬ' },
    'CONTINUE': { ar: 'متابعة', es: 'CONTINUAR', fr: 'CONTINUER', de: 'FORTSETZEN', pt: 'CONTINUAR', tr: 'DEVAM ET', ru: 'ПРОДОЛЖИТЬ' },
    'a name the chronicle will remember': { ar: 'اسمٌ سيذكره التاريخ', es: 'un nombre que la crónica recordará', fr: 'un nom que la chronique retiendra', de: 'ein Name, den die Chronik behält', pt: 'um nome que a crônica lembrará', tr: 'tarihin hatırlayacağı bir ad', ru: 'имя, которое запомнит летопись' },
    'CHOOSE THE WORLD': { ar: 'اختر العالم', es: 'ELIGE EL MUNDO', fr: 'CHOISISSEZ LE MONDE', de: 'WELT WÄHLEN', pt: 'ESCOLHA O MUNDO', tr: 'DÜNYAYI SEÇ', ru: 'ВЫБЕРИТЕ МИР' },
    'TAKE THE CROWN': { ar: 'خُذ التاج', es: 'TOMA LA CORONA', fr: 'PRENEZ LA COURONNE', de: 'DIE KRONE NEHMEN', pt: 'TOME A COROA', tr: 'TACI AL', ru: 'ВОЗЬМИТЕ КОРОНУ' },
    'BACK': { ar: 'رجوع', es: 'ATRÁS', fr: 'RETOUR', de: 'ZURÜCK', pt: 'VOLTAR', tr: 'GERİ', ru: 'НАЗАД' },
    'TWIN CROWNS': { ar: 'التاجان', es: 'CORONAS GEMELAS', fr: 'COURONNES JUMELLES', de: 'ZWILLINGSKRONEN', pt: 'COROAS GÊMEAS', tr: 'İKİZ TAÇLAR', ru: 'ДВЕ КОРОНЫ' },

    // ---- world setup ----
    'Single Island': { ar: 'جزيرة واحدة', es: 'Isla única', fr: 'Île unique', de: 'Einzelinsel', pt: 'Ilha única', tr: 'Tek Ada', ru: 'Один остров' },
    '1v1 Duel': { ar: 'مبارزة ١ ضد ١', es: 'Duelo 1v1', fr: 'Duel 1v1', de: '1v1-Duell', pt: 'Duelo 1v1', tr: '1v1 Düello', ru: 'Дуэль 1 на 1' },
    'Kingdom': { ar: 'المملكة', es: 'Reino', fr: 'Royaume', de: 'Königreich', pt: 'Reino', tr: 'Krallık', ru: 'Королевство' },
    'Creative': { ar: 'الإبداعي', es: 'Creativo', fr: 'Créatif', de: 'Kreativ', pt: 'Criativo', tr: 'Yaratıcı', ru: 'Творческий' },

    // ---- HUD panels ----
    'Kingdom status': { ar: 'حالة المملكة', es: 'Estado del reino', fr: 'État du royaume', de: 'Königreich-Status', pt: 'Estado do reino', tr: 'Krallık durumu', ru: 'Состояние королевства' },
    'Happiness breakdown': { ar: 'تفاصيل السعادة', es: 'Detalle de felicidad', fr: 'Détail du bonheur', de: 'Zufriedenheit', pt: 'Detalhe de felicidade', tr: 'Mutluluk detayı', ru: 'Уровень счастья' },
    'The war council': { ar: 'مجلس الحرب', es: 'El consejo de guerra', fr: 'Le conseil de guerre', de: 'Der Kriegsrat', pt: 'O conselho de guerra', tr: 'Savaş meclisi', ru: 'Военный совет' },
    "Jobs — the realm's trades": { ar: 'المِهن — حِرف المملكة', es: 'Oficios — los oficios del reino', fr: 'Métiers — les corps de métier', de: 'Berufe — die Zünfte des Reichs', pt: 'Ofícios — os ofícios do reino', tr: 'İşler — krallığın zanaatları', ru: 'Работа — ремёсла королевства' },
    "The steward's ledger": { ar: 'سجل الوكيل', es: 'El libro del mayordomo', fr: 'Le registre de l’intendant', de: 'Das Haushaltsbuch', pt: 'O livro do mordomo', tr: 'Kâtibin defteri', ru: 'Книга казначея' },
    'World settings': { ar: 'إعدادات العالم', es: 'Ajustes del mundo', fr: 'Réglages du monde', de: 'Welteinstellungen', pt: 'Configurações do mundo', tr: 'Dünya ayarları', ru: 'Настройки мира' },
    'Mute sounds': { ar: 'كتم الأصوات', es: 'Silenciar sonidos', fr: 'Couper le son', de: 'Ton stummschalten', pt: 'Silenciar sons', tr: 'Sesleri kapat', ru: 'Выключить звук' },
    'Pause (Space)': { ar: 'إيقاف (مسافة)', es: 'Pausa (Espacio)', fr: 'Pause (Espace)', de: 'Pause (Leertaste)', pt: 'Pausa (Espaço)', tr: 'Duraklat (Boşluk)', ru: 'Пауза (Пробел)' },
    'Pause the realm': { ar: 'أوقف المملكة', es: 'Pausar el reino', fr: 'Mettre le royaume en pause', de: 'Das Reich pausieren', pt: 'Pausar o reino', tr: 'Krallığı duraklat', ru: 'Пауза королевства' },
    'Normal speed': { ar: 'سرعة عادية', es: 'Velocidad normal', fr: 'Vitesse normale', de: 'Normale Geschwindigkeit', pt: 'Velocidade normal', tr: 'Normal hız', ru: 'Обычная скорость' },
    'Fast (2×)': { ar: 'سريع (٢×)', es: 'Rápido (2×)', fr: 'Rapide (2×)', de: 'Schnell (2×)', pt: 'Rápido (2×)', tr: 'Hızlı (2×)', ru: 'Быстро (2×)' },
    '4×': { ar: '٤×', es: '4×', fr: '4×', de: '4×', pt: '4×', tr: '4×', ru: '4×' },
    'Overview': { ar: 'نظرة شاملة', es: 'Vista general', fr: "Vue d'ensemble", de: 'Übersicht', pt: 'Visão geral', tr: 'Genel bakış', ru: 'Обзор' },
    'Home': { ar: 'الوطن', es: 'Inicio', fr: 'Accueil', de: 'Zuhause', pt: 'Início', tr: 'Yuva', ru: 'Дом' },
    'Options (Esc) — world settings (the game keeps running)': { ar: 'الخيارات (Esc) — إعدادات العالم (تستمر اللعبة)', es: 'Opciones (Esc) — ajustes del mundo (el juego sigue)', fr: 'Options (Échap) — réglages (le jeu continue)', de: 'Optionen (Esc) — Welteinstellungen (das Spiel läuft weiter)', pt: 'Opções (Esc) — configurações (o jogo continua)', tr: 'Seçenekler (Esc) — dünya ayarları (oyun sürer)', ru: 'Опции (Esc) — настройки (игра продолжается)' },
    'Hide the chronicle': { ar: 'إخفاء السجل', es: 'Ocultar la crónica', fr: 'Masquer la chronique', de: 'Chronik ausblenden', pt: 'Ocultar a crônica', tr: 'Tarihi gizle', ru: 'Скрыть летопись' },

    // ---- build bar ----
    /* [TC v2.8.2] keys now match the engine's actual tab labels ("Housing",
       "War", "Defence"…) — the old ALL-CAPS keys (HOUSING/MILITARY/DEFENSE)
       could never match a text node, so the build bar stayed English in every
       language. The visual uppercasing is CSS; the text nodes are mixed-case. */
    'Housing': { ar: 'المساكن', es: 'Vivienda', fr: 'Logement', de: 'Wohnen', pt: 'Moradia', tr: 'Konut', ru: 'Жильё' },
    'Industry': { ar: 'الصناعة', es: 'Industria', fr: 'Industrie', de: 'Industrie', pt: 'Indústria', tr: 'Sanayi', ru: 'Промышленность' },
    'Town': { ar: 'المدينة', es: 'Ciudad', fr: 'Ville', de: 'Stadt', pt: 'Cidade', tr: 'Şehir', ru: 'Город' },
    'Culture': { ar: 'الثقافة', es: 'Cultura', fr: 'Culture', de: 'Kultur', pt: 'Cultura', tr: 'Kültür', ru: 'Культура' },
    'War': { ar: 'الحرب', es: 'Guerra', fr: 'Guerre', de: 'Krieg', pt: 'Guerra', tr: 'Savaş', ru: 'Война' },
    'Defence': { ar: 'الدفاع', es: 'Defensa', fr: 'Défense', de: 'Verteidigung', pt: 'Defesa', tr: 'Savunma', ru: 'Оборона' },
    'Navy': { ar: 'الأسطول', es: 'Armada', fr: 'Marine', de: 'Marine', pt: 'Marinha', tr: 'Donanma', ru: 'Флот' },
    'Road': { ar: 'طريق', es: 'Carretera', fr: 'Route', de: 'Straße', pt: 'Estrada', tr: 'Yol', ru: 'Дорога' },
    'Cut Trees': { ar: 'قطع الأشجار', es: 'Talar árboles', fr: "Couper les arbres", de: 'Bäume fällen', pt: 'Cortar árvores', tr: 'Ağaç kes', ru: 'Рубка деревьев' },
    'Remove': { ar: 'إزالة', es: 'Quitar', fr: 'Démolir', de: 'Abreißen', pt: 'Remover', tr: 'Kaldır', ru: 'Снос' },

    // ---- pause menu ----
    'RESUME': { ar: 'استئناف', es: 'REANUDAR', fr: 'REPRENDRE', de: 'WEITER', pt: 'RETOMAR', tr: 'SÜRDÜR', ru: 'ПРОДОЛЖИТЬ' },
    'SETTINGS': { ar: 'الإعدادات', es: 'AJUSTES', fr: 'RÉGLAGES', de: 'EINSTELLUNGEN', pt: 'AJUSTES', tr: 'AYARLAR', ru: 'НАСТРОЙКИ' },
    'LEAVE MATCH': { ar: 'مغادرة المباراة', es: 'ABANDONAR PARTIDA', fr: 'QUITTER LA PARTIE', de: 'SPIEL VERLASSEN', pt: 'SAIR DA PARTIDA', tr: 'MAÇTAN AYRIL', ru: 'ПОКИНУТЬ ИГРУ' },
    'The realm carries on while you rest': { ar: 'المملكة تمضي بينما تستريح', es: 'El reino sigue mientras descansas', fr: 'Le royaume continue pendant votre repos', de: 'Das Reich läuft weiter, während du ruhst', pt: 'O reino segue enquanto você descansa', tr: 'Sen dinlenirken krallık sürer', ru: 'Королевство живёт, пока вы отдыхаете' },
    'The realm is paused': { ar: 'المملكة متوقفة', es: 'El reino está en pausa', fr: 'Le royaume est en pause', de: 'Das Reich ist pausiert', pt: 'O reino está em pausa', tr: 'Krallık duraklatıldı', ru: 'Королевство на паузе' },
    'Language': { ar: 'اللغة', es: 'Idioma', fr: 'Langue', de: 'Sprache', pt: 'Idioma', tr: 'Dil', ru: 'Язык' },
    'English': { ar: 'English', es: 'English', fr: 'English', de: 'English', pt: 'English', tr: 'English', ru: 'English' },

    // ---- selections & common labels ----
    'Wood': { ar: 'خشب', es: 'Madera', fr: 'Bois', de: 'Holz', pt: 'Madeira', tr: 'Odun', ru: 'Дерево' },
    'Stone': { ar: 'حجر', es: 'Piedra', fr: 'Pierre', de: 'Stein', pt: 'Pedra', tr: 'Taş', ru: 'Камень' },
    'Food': { ar: 'طعام', es: 'Comida', fr: 'Nourriture', de: 'Nahrung', pt: 'Comida', tr: 'Gıda', ru: 'Еда' },
    'Gold': { ar: 'ذهب', es: 'Oro', fr: 'Or', de: 'Gold', pt: 'Ouro', tr: 'Altın', ru: 'Золото' },
    'Planks': { ar: 'ألواح', es: 'Tablones', fr: 'Planches', de: 'Bretter', pt: 'Tábuas', tr: 'Tahta', ru: 'Доски' },
    'Day': { ar: 'اليوم', es: 'Día', fr: 'Jour', de: 'Tag', pt: 'Dia', tr: 'Gün', ru: 'День' },
    'Era': { ar: 'العصر', es: 'Era', fr: 'Ère', de: 'Zeitalter', pt: 'Era', tr: 'Çağ', ru: 'Эпоха' },
    'Victory': { ar: 'النصر', es: 'Victoria', fr: 'Victoire', de: 'Sieg', pt: 'Vitória', tr: 'Zafer', ru: 'Победа' },
    'Defeat': { ar: 'الهزيمة', es: 'Derrota', fr: 'Défaite', de: 'Niederlage', pt: 'Derrota', tr: 'Yenilgi', ru: 'Поражение' },

    // ---- how-to steps (title screen) ----
    'HOW TO PLAY — the five steps of a monarch': { ar: 'كيفية اللعب — خطوات الحاكم الخمس', es: 'CÓMO JUGAR — los cinco pasos de un monarca', fr: 'COMMENT JOUER — les cinq étapes', de: 'SO SPIELT MAN — die fünf Schritte', pt: 'COMO JOGAR — os cinco passos', tr: 'NASIL OYNANIR — bir hükümdarın beş adımı', ru: 'КАК ИГРАТЬ — пять шагов правителя' },

    // ---- pause menu (Esc) ----
    'PAUSED': { ar: 'إيقاف مؤقت', es: 'PAUSA', fr: 'PAUSE', de: 'PAUSE', pt: 'PAUSADO', tr: 'DURAKLATILDI', ru: 'ПАУЗА' },
    'The realm holds its breath': { ar: 'المملكة تحبس أنفاسها', es: 'El reino contiene la respiración', fr: 'Le royaume retient son souffle', de: 'Das Reich hält den Atem an', pt: 'O reino prende a respiração', tr: 'Krallık nefesini tutuyor', ru: 'Королевство затаило дыхание' },
    'Save the realm': { ar: 'احفظ المملكة', es: 'Guardar el reino', fr: 'Sauvegarder le royaume', de: 'Das Reich speichern', pt: 'Salvar o reino', tr: 'Krallığı kaydet', ru: 'Сохранить королевство' },
    'Save': { ar: 'حفظ', es: 'Guardar', fr: 'Sauvegarder', de: 'Speichern', pt: 'Salvar', tr: 'Kaydet', ru: 'Сохранить' },
    'How to play': { ar: 'كيفية اللعب', es: 'Cómo jugar', fr: 'Comment jouer', de: 'So spielt man', pt: 'Como jogar', tr: 'Nasıl oynanır', ru: 'Как играть' },
    'Leave to title screen': { ar: 'الخروج إلى الشاشة الرئيسية', es: 'Salir a la pantalla de título', fr: 'Quitter vers l’écran-titre', de: 'Zum Titelbildschirm zurück', pt: 'Sair para a tela de título', tr: 'Başlık ekranına dön', ru: 'Выйти на титульный экран' },
    'Esc resumes · Space pauses in play · + fast-forwards': { ar: 'Esc للاستئناف · مسافة للإيقاف · + للتسريع', es: 'Esc reanuda · Espacio pausa · + acelera', fr: 'Échap reprend · Espace met en pause · + accélère', de: 'Esc setzt fort · Leertaste pausiert · + beschleunigt', pt: 'Esc retoma · Espaço pausa · + acelera', tr: 'Esc devam eder · Boşluk duraklatır · + hızlandırır', ru: 'Esc — продолжить · Пробел — пауза · + — ускорить' },

    // ---- chronicle load screen (title screen) ----
    'LOAD CHRONICLE': { ar: 'تحميل السجل', es: 'CARGAR CRÓNICA', fr: 'CHARGER LA CHRONIQUE', de: 'CHRONIK LADEN', pt: 'CARREGAR CRÔNICA', tr: 'KRONİĞİ YÜKLE', ru: 'ЗАГРУЗИТЬ ХРОНИКУ' },
    'THE CHRONICLE': { ar: 'السجل', es: 'LA CRÓNICA', fr: 'LA CHRONIQUE', de: 'DIE CHRONIK', pt: 'A CRÔNICA', tr: 'KRONİK', ru: 'ХРОНИКА' },
    'Ten slots plus the rolling autosave. The match also autosaves every minute of play.': { ar: 'عشرة خانات إضافة إلى الحفظ التلقائي المتجدد. تُحفظ المباراة تلقائيًا كل دقيقة لعب.', es: 'Diez espacios más el autoguardado continuo. La partida también se guarda automáticamente cada minuto de juego.', fr: 'Dix emplacements plus la sauvegarde automatique continue. La partie est aussi sauvegardée chaque minute de jeu.', de: 'Zehn Slots plus das laufende Autosave. Das Spiel wird zudem jede Spielminute automatisch gespeichert.', pt: 'Dez espaços mais o salvamento automático contínuo. A partida também é salva a cada minuto de jogo.', tr: 'On kayıt yuvası ve sürekli otomatik kayıt. Maç ayrıca her oyun dakikasında otomatik kaydedilir.', ru: 'Десять слотов плюс постоянный автосейв. Матч также автоматически сохраняется каждую минуту игры.' }
  };

  // ---- pattern rules (regex -> replacement with $1...) ------------------
  var PATTERNS = [
    [/^Day (\d+)$/, { ar: 'اليوم $1', es: 'Día $1', fr: 'Jour $1', de: 'Tag $1', pt: 'Dia $1', tr: 'Gün $1', ru: 'День $1' }],
    [/^Era (\d+)$/, { ar: 'العصر $1', es: 'Era $1', fr: 'Ère $1', de: 'Zeitalter $1', pt: 'Era $1', tr: 'Çağ $1', ru: 'Эпоха $1' }],
    [/^(\d+) souls$/, { ar: '$1 من الأرواح', es: '$1 almas', fr: '$1 âmes', de: '$1 Seelen', pt: '$1 almas', tr: '$1 can', ru: '$1 душ' }],
    [/^(\d+) subjects$/, { ar: '$1 من الرعايا', es: '$1 súbditos', fr: '$1 sujets', de: '$1 Untertanen', pt: '$1 súditos', tr: '$1 tebaa', ru: '$1 подданных' }]
  ];

  // ---- state --------------------------------------------------------------
  var lang = 'en';
  var originals = new WeakMap(); // text node -> { src: latest English source, out: what we rendered, lang: which language out is in }

  function translate(str) {
    var s = String(str);
    if (!s || !s.trim()) return s;
    if (lang === 'en') return null; // caller restores originals
    var hit = D[s];
    if (hit && hit[lang]) return hit[lang];
    for (var i = 0; i < PATTERNS.length; i++) {
      var m = s.match(PATTERNS[i][0]);
      if (m) {
        var rep = PATTERNS[i][1][lang];
        if (rep) return s.replace(PATTERNS[i][0], rep);
      }
    }
    return null;
  }

  function walk(root) {
    var doc = root || document.body;
    if (!doc) return;
    var it = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentElement;
        if (!p) return NodeFilter.FILTER_REJECT;
        var tag = p.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'CANVAS') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n;
    while ((n = it.nextNode())) {
      var cur = n.nodeValue;
      if (!cur || !cur.trim()) continue;
      var rec = originals.get(n);
      if (lang === 'en') {
        /* [TC v2.8.2] restore ONLY nodes still showing what we wrote. If React
           has since rewritten the node (day counters, stock numbers), the fresh
           English stands and the stale record is dropped — the old code restored
           values from turns past and the HUD lied until the next state change. */
        if (rec) {
          if (rec.out !== null && cur === rec.out && rec.out !== rec.src) n.nodeValue = rec.src;
          originals.delete(n);
        }
        continue;
      }
      /* a language is active */
      /* [v2.8.2] THE SECOND TONGUE: a node still showing a PREVIOUS
         language's writing (Español -> Français once left the whole UI
         Spanish forever) is re-translated from its remembered English
         source — `cur` is our own old output, not fresh English. */
      if (rec && cur === rec.out && rec.lang === lang) continue;   // still our translation — untouched
      var src = (rec && cur === rec.out) ? rec.src : cur;          // cur is fresh English source
      var t = translate(src);
      if (t === null || t === src) {
        if (rec && cur === rec.out && rec.lang !== lang) {
          /* the new tongue has no words for it — restore English rather
             than leave the old language standing */
          n.nodeValue = rec.src;
        }
        if (rec) originals.delete(n);                // React rewrote it with untranslated text
        continue;
      }
      if (rec) { rec.src = src; rec.out = t; rec.lang = lang; }
      else originals.set(n, { src: src, out: t, lang: lang });
      n.nodeValue = t;
    }
  }

  function applyRtl() {
    var rtl = !!RTL[lang];
    var targets = document.querySelectorAll('div[role="dialog"], #tc-online, .pointer-events-none.absolute.inset-0');
    for (var i = 0; i < targets.length; i++) {
      try { targets[i].dir = rtl ? 'rtl' : 'ltr'; } catch (e) {}
    }
  }

  /* [v2.8.3] THE QUIET TONGUE — the walk once ran on every mutation batch
   * (the HUD re-renders 2.5 times a second, so that meant ~6 whole-DOM
   * TreeWalker sweeps every second of play), and each sweep rode the same
   * tick as other panels' layout reads: on a weak machine the combined
   * forced reflows stacked into the multi-second "freezes every now and
   * then". Two courtesies, same translations, same behaviour when a
   * language is actually active:
   *   - in English (the default) there is nothing to translate — the walk
   *     only RESTORES stale records from a previous language, which cannot
   *     appear from thin air: one sweep after boot and after a language
   *     switch is enough, plus a slow heartbeat (every 5 s) as the net.
   *   - with a language active, sweeps stay responsive but are spaced at
   *     least 1.5 s apart — fresh English from React arrives on the next
   *     beat, never late enough to notice. */
  var lastWalkAt = 0;
  var MIN_GAP_EN = 5000;
  var MIN_GAP_LANG = 1500;
  var passQueued = false;
  function pass(force) {
    if (passQueued) return;
    var gap = lang === 'en' ? MIN_GAP_EN : MIN_GAP_LANG;
    if (!force) {
      var since = performance.now() - lastWalkAt;
      if (since < gap) {
        /* too soon — reschedule for the remainder, so a burst of mutations
         * collapses into one walk instead of a walk per batch */
        if (!passQueued) {
          passQueued = true;
          setTimeout(function () { passQueued = false; pass(true); }, gap - since);
        }
        return;
      }
    }
    passQueued = true;
    setTimeout(function () {
      passQueued = false;
      lastWalkAt = performance.now();
      try { walk(document.body); applyRtl(); } catch (e) {}
    }, 120);
  }

  function set(next) {
    lang = LANGS.indexOf(next) >= 0 ? next : 'en';
    try { localStorage.setItem(LS_KEY, lang); } catch (e) {}
    document.documentElement.dataset.tcLang = lang;
    pass(true); /* a switch of tongue answers at once */
  }

  // ---- boot ----------------------------------------------------------------
  try { lang = localStorage.getItem(LS_KEY) || 'en'; } catch (e) { lang = 'en'; }
  if (LANGS.indexOf(lang) < 0) lang = 'en';
  document.documentElement.dataset.tcLang = lang;

  var mo = new MutationObserver(pass);
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  pass();

  window.__tcI18n = {
    set: set,
    get: function () { return lang; },
    langs: LANGS.slice(),
    refresh: function () { pass(true); }
  };

  /* =====================================================================
   * [TC v2.8.2] THE LANGUAGE SWITCHER. The engine has no SETTINGS row of
   * its own, so __tcI18n.set() had zero callers: the whole translation
   * layer could never be activated by a player (only by hand-editing
   * localStorage).
   *
   * [v7.3] ONE HOME PER SCREEN:
   *   * THE TITLE — the floating pill row at the bottom-right corner,
   *     exactly as it always stood (the lobby keeps its own furniture).
   *   * THE PAUSE MENU — a LANGUAGE section rides INSIDE the engine's
   *     own paused card, under its buttons: the control lives where the
   *     menu lives, in the card's own stone-and-amber idiom, and the
   *     old floating row (which stood off to the side, wide as the
   *     minimap below it) no longer shadows the corner while paused.
   *     The section is re-seated by the poll if React re-renders the
   *     card out from under it — the same courtesy tc_audio pays the
   *     World-settings panel.
   * ===================================================================== */
  var selEl = null;          // the title screen's floating row
  var pauseSec = null;       // the pause card's injected section
  var LANG_LABELS = { en: 'English', ar: 'العربية', es: 'Español', fr: 'Français', de: 'Deutsch', pt: 'Português', tr: 'Türkçe', ru: 'Русский' };

  function langButtons(host) {
    LANGS.forEach(function (code) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-code', code);
      b.textContent = LANG_LABELS[code] || code;
      b.style.cssText = 'font-family:Alegreya,"TC Naskh",Georgia,"Times New Roman",serif;font-size:10px;font-weight:600;border-radius:6px;border:1px solid rgba(87,83,78,.55);padding:3px 8px;cursor:pointer;background:rgba(255,255,255,.03);color:#d6d3d1;transition:filter .12s ease,border-color .12s ease,color .12s ease';
      b.addEventListener('mouseenter', function () { b.style.filter = 'brightness(1.25)'; });
      b.addEventListener('mouseleave', function () { b.style.filter = 'none'; });
      b.addEventListener('click', function () { set(code); syncSelector(); });
      host.appendChild(b);
    });
  }

  function syncSelector() {
    var hosts = [];
    if (selEl) hosts.push(selEl);
    if (pauseSec) hosts.push(pauseSec);
    hosts.forEach(function (h) {
      var btns = h.querySelectorAll('button');
      for (var i = 0; i < btns.length; i++) {
        var active = btns[i].getAttribute('data-code') === lang;
        btns[i].style.background = active ? 'rgba(217,119,6,.25)' : 'rgba(255,255,255,.03)';
        btns[i].style.color = active ? '#fde68a' : '#c2d0df';
        btns[i].style.borderColor = active ? 'rgba(245,158,11,.55)' : 'rgba(87,83,78,.55)';
      }
    });
  }

  /* the title screen's floating row — unchanged furniture */
  function buildSelector() {
    selEl = document.createElement('div');
    selEl.id = 'tc-lang-sel';
    selEl.dir = 'ltr';
    selEl.style.cssText = 'position:fixed;right:16px;bottom:14px;z-index:52;display:flex;gap:6px;align-items:center;flex-wrap:wrap;max-width:min(680px,92vw);pointer-events:auto;font-family:Alegreya,"TC Naskh",Georgia,"Times New Roman",serif;background:#151f2ffa;border:1px solid #86a8ce52;border-radius:10px;padding:7px 10px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
    var label = document.createElement('span');
    label.style.cssText = 'font-size:9px;letter-spacing:.18em;text-transform:uppercase;color:#b09a6e;margin-right:2px';
    var L = D['Language'];
    label.textContent = L && L[lang] ? L[lang] : 'Language';
    selEl.appendChild(label);
    langButtons(selEl);
    document.body.appendChild(selEl);
    syncSelector();
  }

  /* the pause card's own section — the card's stone-and-amber idiom */
  function seatPauseSection() {
    var card = document.querySelector('[role="dialog"][aria-label="Game paused"] > div');
    if (!card) return false;
    if (pauseSec && pauseSec.parentNode === card) return true;
    var sec = document.createElement('div');
    sec.id = 'tc-lang-pause';
    sec.style.cssText = 'margin-top:14px;display:flex;flex-direction:column;gap:6px';
    var label = document.createElement('div');
    label.style.cssText = 'font-family:Geist,Inter,Arial,sans-serif;font-size:10px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#a8a29e';
    var L = D['Language'];
    label.textContent = L && L[lang] ? L[lang] : 'Language';
    sec.appendChild(label);
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px';
    langButtons(row);
    sec.appendChild(row);
    /* above the card's own footer line (the Esc hint), below its buttons */
    var foot = null;
    for (var i = card.children.length - 1; i >= 0; i--) {
      var c = card.children[i];
      if ((c.className || '').indexOf('border-t') >= 0) { foot = c; break; }
    }
    card.insertBefore(sec, foot || null);
    pauseSec = sec;
    syncSelector();
    return true;
  }

  window.__tcI18n = {
    seatPause: function () {
      if (!pauseSec || !pauseSec.isConnected) seatPauseSection();
    }
  };

  setInterval(function () {
    try {
      var pausedInMatch = !!window.__tcPauseMenu;
      var atTitle = !!document.querySelector('nav[aria-label="Main menu"]');
      /* the title keeps its floating row; a paused match carries the
       * section inside the pause card instead */
      if (atTitle && !pausedInMatch) {
        if (pauseSec) { pauseSec.remove(); pauseSec = null; }
        if (!selEl && document.body) buildSelector();
      } else if (pausedInMatch) {
        if (selEl) { selEl.remove(); selEl = null; }
        if (!pauseSec || !pauseSec.parentNode) seatPauseSection();
        else syncSelector();
      } else {
        if (selEl) { selEl.remove(); selEl = null; }
        if (pauseSec) { pauseSec.remove(); pauseSec = null; }
      }
    } catch (e) {}
  }, 400);
})();

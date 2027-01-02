(function () {
  'use strict';

  var setup = document.getElementById('practice-setup');
  var session = document.getElementById('practice-session');
  var languageNav = document.getElementById('practice-language');
  if (!setup || !session || !window.ChessPublica || !window.Chessboard || !window.Chess) return;

  var defaultSet = 'back-rank-2000-2200';
  var query = new URLSearchParams(window.location.search);
  var setSlug = query.get('set') || defaultSet;
  var requestedLanguage = String(query.get('lang') || '').toLowerCase();
  var browserLanguages = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'tr'];
  var language = requestedLanguage === 'en' || requestedLanguage === 'tr' ?
    requestedLanguage :
    browserLanguages.some(function (code) { return /^tr(?:-|$)/i.test(code); }) ? 'tr' : 'en';
  var english = language === 'en';
  var texts = english ? {
    backRankTitle: 'Back-rank mate',
    invalidSet: 'Invalid set link. Use only English letters, numbers and hyphens in the set name.',
    setLoadError: 'Could not load ',
    pgnMissing: 'No puzzles found in the PGN file.',
    noSolutions: 'Solution moves are missing.',
    badFen: 'Could not read the FEN.',
    badStartMove: 'Could not play the move after the starting position.',
    questionFallback: 'Question ',
    history: 'History',
    solved: 'Solved',
    gameFallback: 'Game ',
    question: 'Question ',
    sessionTitle: 'Session time',
    completedSet: 'Set completed. Session time: ',
    downloadResults: 'Download the results file.',
    endedIncomplete: 'Session ended. The unfinished puzzle was added to the results.',
    ended: 'Session ended. Download the results file.',
    correct: 'Correct! You solved this puzzle.',
    commentaryContinue: 'Continue',
    winningMove: 'Find the move for the winning side.',
    lastMove: 'Playing the last move…',
    previouslySolved: 'This puzzle was solved earlier.',
    yourMoveWin: 'Your turn. Find the winning move.',
    wrongMove: 'That move is not the solution. Try again.',
    badReply: 'Could not play the opponent move from the PGN solution.',
    yourMoveContinue: 'Your turn. Find the continuation.',
    historyLabel: 'Puzzle history',
    puzzleBoard: 'Chess board',
    chessTime: 'Elapsed active time',
    promotionTitle: 'Choose the promotion piece',
    queen: 'Queen',
    rook: 'Rook',
    bishop: 'Bishop',
    knight: 'Knight',
    setupInstruction: 'The position is on the board. It is your turn. Find the best continuation.',
    setupNote: 'Your moves and thinking time will be measured. At the end of the session, you can download the results as CSV. After refreshing, your current puzzle is restored.',
    start: 'Start practice',
    next: 'Next puzzle',
    end: 'End session',
    download: 'Download CSV results',
    loaded: ' puzzles loaded.',
    confirmEnd: 'End the session now and prepare the results file? Any unfinished puzzle will also be added to the CSV with its time and attempts.',
    setComplete: 'Set completed. Download the results file.',
    incompleteStatus: 'Incomplete',
    solvedStatus: 'Solved',
    csvQuestion: 'Question',
    csvPuzzle: 'Lichess ID',
    csvRating: 'Rating',
    csvThemes: 'Themes',
    csvAttempts: 'Attempt count',
    csvWrong: 'Wrong moves',
    csvCorrect: 'Solution moves',
    csvSeconds: 'Total thinking time (s)',
    csvStatus: 'Status',
    csvStarted: 'Session started (local)',
    csvEnded: 'Session ended (local)',
    csvSessionSeconds: 'Total active session time (s)'
  } : null;
  var t = function (key, turkish) { return english && texts[key] !== undefined ? texts[key] : turkish; };
  document.documentElement.lang = language;
  var site = document.querySelector('.site');
  if (site) site.lang = language;
  var studyMode = /(^|-)Etud/i.test(setSlug);
  var commentaryMode = /(^|-)Yorumlu(?:-|$)/i.test(setSlug);
  var userStartsMove = studyMode || commentaryMode;
  var startButton = document.getElementById('practice-start');
  var nextButton = document.getElementById('practice-next');
  var endButton = document.getElementById('practice-end');
  var downloadButton = document.getElementById('practice-download');
  var progress = document.getElementById('practice-progress');
  var timer = document.getElementById('practice-timer');
  var message = document.getElementById('practice-message');
  var error = document.getElementById('practice-error');
  var boardEl = document.getElementById('practice-board');
  var commentary = document.getElementById('practice-commentary');
  var commentaryContinue = document.getElementById('practice-commentary-continue');
  var commentaryContinueCallback = null;
  var title = document.getElementById('practice-title');
  var setupTitle = document.getElementById('practice-setup-title');
  var setTitle = query.get('title');
  var puzzles = [];
  var results = [];
  var solvedPuzzles = Object.create(null);
  var board = null;
  var chess = null;
  var expected = null;
  var puzzleIndex = -1;
  var thinkingStartedAt = null;
  var sessionElapsedMs = 0;
  var sessionStartedAt = null;
  var sessionStartDate = null;
  var sessionEndDate = null;
  var timerInterval = 0;
  var sessionActive = false;
  var sessionEnded = false;
  var partialThinkingSeconds = 0;
  var inputEnabled = false;
  var replyTimer = 0;
  var historySelect = document.getElementById('practice-history-select');
  var promotionDialog = document.getElementById('practice-promotion');
  var pendingPromotion = null;
  var storageKey = 'satranchess-practice-' + language + '-' + setSlug;
  var savedState = null;
  var questionElapsedMs = [];

  if (english) {
    var setupInstruction = document.querySelector('.practice-setup-instruction');
    var setupNote = document.querySelector('.practice-note');
    var setupStart = document.getElementById('practice-start');
    var setupEnd = document.getElementById('practice-end');
    var setupDownload = document.getElementById('practice-download');
    var setupNext = document.getElementById('practice-next');
    var continueButton = document.getElementById('practice-commentary-continue');
    var promotionTitle = document.getElementById('practice-promotion-title');
    var sessionTimerLabel = document.querySelector('.practice-timer');
    var historyLabel = document.querySelector('.practice-history label');
    var boardLabel = document.getElementById('practice-board');
    var themeToggle = document.getElementById('theme-toggle');
    if (setupInstruction) setupInstruction.textContent = t('setupInstruction', 'Tahtadaki konumda hamle sırası sizde. En iyi devamı bulun.');
    if (setupNote) setupNote.textContent = t('setupNote', 'Hamleleriniz ve düşünme süreniz ölçülür.');
    if (setupStart) setupStart.textContent = t('start', 'Alıştırmaya başla');
    if (setupEnd) setupEnd.textContent = t('end', 'Seansı bitir');
    if (setupDownload) setupDownload.textContent = t('download', 'Sonuçları CSV indir');
    if (setupNext) setupNext.textContent = t('next', 'Sonraki soru');
    if (continueButton) continueButton.textContent = t('commentaryContinue', 'Devam et');
    if (promotionTitle) promotionTitle.textContent = t('promotionTitle', 'Terfi taşını seçin');
    if (sessionTimerLabel) sessionTimerLabel.firstChild.textContent = t('sessionTitle', 'Seans süresi') + ' ';
    if (historyLabel) historyLabel.textContent = t('historyLabel', 'Soru geçmişi');
    if (boardLabel) boardLabel.setAttribute('aria-label', t('puzzleBoard', 'Satranç tahtası'));
    if (timer) timer.setAttribute('aria-label', t('chessTime', 'Geçen aktif süre'));
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', 'Switch light / dark view');
      themeToggle.setAttribute('title', 'Switch light / dark view');
    }
    var promotionNames = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
    document.querySelectorAll('[data-promotion]').forEach(function (button) {
      button.textContent = t(promotionNames[button.getAttribute('data-promotion')], button.textContent);
    });
  }
  document.querySelectorAll('[data-practice-language]').forEach(function (link) {
    link.setAttribute('aria-current', link.getAttribute('data-practice-language') === language ? 'true' : 'false');
    link.addEventListener('click', function (event) {
      event.preventDefault();
      var params = new URLSearchParams(window.location.search);
      params.set('lang', link.getAttribute('data-practice-language'));
      window.location.search = params.toString();
    });
  });

  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(setSlug)) {
    startButton.disabled = true;
    error.hidden = false;
    error.textContent = t('invalidSet', 'Set bağlantısı geçersiz. Set adında yalnızca İngilizce harfler, rakamlar ve tire kullanın.');
    return;
  }
  if (!setTitle || !setTitle.trim()) {
    setTitle = setSlug === defaultSet ? t('backRankTitle', 'Arka sıra matı') :
      setSlug.replace(/-/g, ' ').replace(/^[a-z]/, function (letter) { return letter.toLocaleUpperCase('tr-TR'); });
  } else {
    setTitle = setTitle.trim();
    if (english) {
      var englishTitles = {
        'Arka sıra matı': 'Back-rank mate'
      };
      if (englishTitles[setTitle]) setTitle = englishTitles[setTitle];
    }
  }
  title.textContent = setTitle;
  setupTitle.textContent = setTitle;
  document.title = setTitle + ' – ' + document.title.split(' – ').pop();

  function getPromotion(node) {
    if (!node) return 'q';
    var match = String(node.san || '').match(/=([qrbn])$/i);
    return match ? match[1].toLowerCase() : 'q';
  }

  function gameTexts(text) {
    return text.replace(/^\uFEFF/, '').split(/(?=^\[Event\s)/m).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function loadPuzzles() {
    return fetch('/assets/puzzles/' + setSlug + '.pgn').then(function (response) {
      if (!response.ok) throw new Error(english ?
        'Could not load ' + setSlug + '.pgn (HTTP ' + response.status + ').' :
        setSlug + '.pgn dosyası yüklenemedi (HTTP ' + response.status + ').');
      return response.text();
    }).then(function (text) {
      var games = gameTexts(text);
      if (!games.length) throw new Error(t('pgnMissing', 'PGN dosyasında soru bulunamadı.'));
      puzzles = games.map(function (game, index) {
        var headers = window.ChessPublica.parseHeaders(game);
        var tree = window.ChessPublica.buildMoveTree(game);
        var fallbackQuestion = english ? 'Question ' + (index + 1) : 'Soru ' + (index + 1);
        if (!tree || !tree.next) throw new Error((headers.Event || fallbackQuestion) + ': ' +
          t('noSolutions', 'Çözüm hamleleri eksik.'));
        var position = new window.Chess();
        var startingFen = headers.FEN || position.fen();
        if (!position.load(startingFen)) throw new Error((headers.Event || fallbackQuestion) + ': ' +
          t('badFen', 'FEN okunamadı.'));
        if (!position.move({ from: tree.from, to: tree.to, promotion: getPromotion(tree) })) {
          throw new Error((headers.Event || fallbackQuestion) + ': ' +
            t('badStartMove', 'Başlangıç konumundan sonraki hamle oynatılamadı.'));
        }
        return {
          id: (headers.Event || fallbackQuestion).replace(/^Lichess Puzzle\s+/i, ''),
          displayName: headers.ChapterName || headers.Event || '',
          rating: headers.LichessPuzzleRating || '',
          themes: (headers.LichessPuzzleTags || '').split(',').map(function (tag) { return tag.trim(); }).filter(Boolean),
          fen: startingFen,
          result: headers.Result || '',
          trigger: tree,
          solution: tree.next
        };
      });
      return puzzles.length;
    });
  }

  function loadSavedState() {
    try {
      var parsed = JSON.parse(localStorage.getItem(storageKey));
      if (!parsed || !Array.isArray(parsed.solved) || !Number.isInteger(parsed.currentIndex)) return;
      savedState = parsed;
      sessionElapsedMs = Math.max(0, Number(parsed.elapsedMs) || 0);
      puzzleIndex = Math.max(0, parsed.currentIndex);
      questionElapsedMs = Array.isArray(parsed.questionElapsedMs) ? parsed.questionElapsedMs : [];
      parsed.solved.forEach(function (id) { solvedPuzzles[id] = true; });
    } catch (error) {
      savedState = null;
    }
  }

  function saveState() {
    if (!puzzles.length) return;
    var solved = [];
    puzzles.forEach(function (puzzle) {
      if (solvedPuzzles[puzzle.id]) solved.push(puzzle.id);
    });
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        currentIndex: puzzleIndex,
        elapsedMs: getSessionElapsedMs(),
        questionElapsedMs: questionElapsedMs,
        solved: solved
      }));
    } catch (error) {
      // Storage may be unavailable in private browsing; the practice still works for this page.
    }
  }

  function updateHistory() {
    if (!historySelect) return;
    historySelect.textContent = '';
    var placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('history', 'Geçmiş');
    historySelect.appendChild(placeholder);
    puzzles.forEach(function (puzzle, index) {
      var option = document.createElement('option');
      option.value = String(index);
      var label = commentaryMode ?
        (index + 1) + '. ' + (puzzle.displayName || t('gameFallback', 'Oyun ') + (index + 1)) :
        t('question', 'Soru ') + (index + 1);
      option.textContent = label +
        (solvedPuzzles[puzzle.id] ? ' — ' + t('solved', 'Çözüldü') : '');
      historySelect.appendChild(option);
    });
    if (puzzleIndex >= 0) historySelect.value = String(puzzleIndex);
  }

  function updateProgress() {
    progress.textContent = t('question', 'Soru ') + (puzzleIndex + 1);
  }

  function getSessionElapsedMs() {
    return sessionElapsedMs + (sessionStartedAt === null ? 0 : performance.now() - sessionStartedAt);
  }

  function formatElapsedTime(milliseconds) {
    var seconds = Math.floor(milliseconds / 1000);
    var minutes = Math.floor(seconds / 60);
    var hours = Math.floor(minutes / 60);
    var pad = function (value) { return String(value).padStart(2, '0'); };
    return hours ? hours + ':' + pad(minutes % 60) + ':' + pad(seconds % 60) :
      pad(minutes) + ':' + pad(seconds % 60);
  }

  function updateTimer() {
    timer.textContent = formatElapsedTime(getSessionElapsedMs());
  }

  function resumeSessionTimer() {
    if (!sessionActive || sessionEnded || document.hidden || sessionStartedAt !== null) return;
    var currentPuzzle = puzzles[puzzleIndex];
    if (currentPuzzle && solvedPuzzles[currentPuzzle.id]) {
      updateTimer();
      return;
    }
    sessionStartedAt = performance.now();
    timerInterval = window.setInterval(updateTimer, 1000);
    updateTimer();
  }

  function pauseSessionTimer() {
    if (sessionStartedAt !== null) {
      sessionElapsedMs += performance.now() - sessionStartedAt;
      sessionStartedAt = null;
    }
    window.clearInterval(timerInterval);
    timerInterval = 0;
    updateTimer();
    saveState();
  }

  function finishSession(completed) {
    if (sessionEnded) return;
    var currentPuzzle = puzzles[puzzleIndex];
    var incomplete = currentPuzzle && !solvedPuzzles[currentPuzzle.id];
    if (incomplete && thinkingStartedAt !== null) {
      partialThinkingSeconds = Math.max(0, (getSessionElapsedMs() - thinkingStartedAt) / 1000);
    }
    sessionEndDate = new Date();
    sessionEnded = true;
    sessionActive = false;
    inputEnabled = false;
    thinkingStartedAt = null;
    window.clearTimeout(replyTimer);
    replyTimer = 0;
    pauseSessionTimer();
    nextButton.hidden = true;
    endButton.hidden = true;
    downloadButton.hidden = false;
    if (completed) {
      message.textContent = t('completedSet', 'Set tamamlandı. Seans süresi: ') + formatElapsedTime(sessionElapsedMs) +
        '. ' + t('downloadResults', 'Sonuç dosyasını indirebilirsiniz.');
    } else if (incomplete) {
      message.textContent = t('endedIncomplete', 'Seans bitirildi. Yarım kalan soru da sonuçlara eklendi.');
    } else {
      message.textContent = t('ended', 'Seans bitirildi. Sonuç dosyasını indirebilirsiniz.');
    }
    downloadButton.focus();
  }

  function record(move, correct) {
    var now = getSessionElapsedMs();
    var elapsed = thinkingStartedAt === null ? 0 : Math.max(0, (now - thinkingStartedAt) / 1000);
    var puzzle = puzzles[puzzleIndex];
    results.push({
      puzzle: puzzle.id,
      number: puzzleIndex + 1,
      rating: puzzle.rating,
      themes: puzzle.themes.join(', '),
      move: move,
      correct: correct,
      seconds: elapsed
    });
    thinkingStartedAt = inputEnabled && !document.hidden && sessionActive ? now : null;
    updateProgress();
  }

  function finishPuzzle() {
    inputEnabled = false;
    thinkingStartedAt = null;
    expected = null;
    solvedPuzzles[puzzles[puzzleIndex].id] = true;
    pauseSessionTimer();
    updateHistory();
    saveState();
    if (puzzleIndex + 1 === puzzles.length) {
      finishSession(true);
    } else {
      message.textContent = t('correct', 'Doğru! Bu soruyu çözdünüz.');
      nextButton.hidden = false;
      nextButton.focus();
    }
  }

  function showComment(node, onContinue) {
    if (!commentaryMode || !commentary || !node) {
      if (onContinue) onContinue();
      return;
    }
    var comments = [].concat(node.preComments || []);
    (node.parts || []).forEach(function (part) {
      if (part && part.type === 'text' && part.value) comments.push(part.value);
    });
    comments = comments.filter(Boolean);
    if (!comments.length) {
      commentary.hidden = true;
      if (commentaryContinue) commentaryContinue.hidden = true;
      commentaryContinueCallback = null;
      if (onContinue) onContinue();
      return;
    }
    commentary.textContent = comments.join(' ');
    commentary.hidden = false;
    commentaryContinueCallback = onContinue || null;
    if (commentaryContinue) {
      commentaryContinue.hidden = false;
      commentaryContinue.focus();
    }
  }

  if (commentaryContinue) {
    commentaryContinue.addEventListener('click', function () {
      var callback = commentaryContinueCallback;
      commentaryContinueCallback = null;
      commentaryContinue.hidden = true;
      commentary.hidden = true;
      if (callback) callback();
    });
  }

  function beginPuzzle(index) {
    window.clearTimeout(replyTimer);
    puzzleIndex = index;
    var puzzle = puzzles[index];
    if (commentary) commentary.hidden = true;
    if (commentaryContinue) commentaryContinue.hidden = true;
    chess = new window.Chess();
    if (!chess.load(puzzle.fen)) throw new Error(t('badFen', 'Başlangıç konumu yüklenemedi: ') + puzzle.id);
    expected = userStartsMove ? puzzle.trigger : puzzle.solution;
    var winningColor = puzzle.result === '1-0' ? 'w' : puzzle.result === '0-1' ? 'b' : expected.color;
    board.orientation(winningColor === 'b' ? 'black' : 'white');
    board.position(puzzle.fen, false);
    message.textContent = commentaryMode ?
      t('winningMove', 'Hamleyi kazanan taraf olarak bulun.') :
      t('lastMove', 'Son hamle oynatılıyor…');
    nextButton.hidden = true;
    inputEnabled = false;
    thinkingStartedAt = null;
    updateProgress();
    updateHistory();
    saveState();
    if (solvedPuzzles[puzzle.id]) {
      pauseSessionTimer();
      message.textContent = t('previouslySolved', 'Bu soru daha önce çözüldü.');
    } else {
      resumeSessionTimer();
    }

    if (!userStartsMove) {
      var trigger = chess.move({
        from: puzzle.trigger.from,
        to: puzzle.trigger.to,
        promotion: getPromotion(puzzle.trigger)
      });
      if (!trigger) throw new Error('Sorunun son hamlesi oynatılamadı: ' + puzzle.id);
      board.position(chess.fen(), true);
    }
    var enableInput = function () {
      if (sessionEnded) return;
      replyTimer = window.setTimeout(function () {
        if (sessionEnded) return;
        inputEnabled = true;
        thinkingStartedAt = getSessionElapsedMs();
        message.textContent = t('yourMoveWin', 'Sıra sizde. Kazandıran hamleyi bulun.');
      }, 300);
    };
    showComment(puzzle.trigger, enableInput);
  }

  function moveMatches(node, move) {
    return node && node.from === move.from && node.to === move.to &&
      (!move.promotion || node.san.indexOf('=' + move.promotion.toUpperCase()) !== -1);
  }

  function executeDrop(source, target, promotion) {
    var move = chess.move({ from: source, to: target, promotion: promotion });
    if (!move) return 'snapback';

    var candidates = [expected].concat(expected && expected.variations || []);
    var accepted = candidates.filter(function (node) { return moveMatches(node, move); })[0];
    record(move.san, !!accepted);
    if (!accepted) {
      chess.undo();
      message.textContent = t('wrongMove', 'Bu hamle çözüm değil. Yeniden deneyin.');
      return 'snapback';
    }

    inputEnabled = false;
    thinkingStartedAt = null;
    showComment(accepted, function () {
      expected = accepted.next;
      var reply = expected;
      if (!reply) {
        finishPuzzle();
        return;
      }
      replyTimer = window.setTimeout(function () {
        if (sessionEnded) return;
        var response = chess.move({ from: reply.from, to: reply.to, promotion: getPromotion(reply) });
        if (!response) {
          error.hidden = false;
          error.textContent = t('badReply', 'PGN çözümündeki rakip hamlesi oynatılamadı.');
          return;
        }
        expected = reply.next;
        board.position(chess.fen(), true);
        showComment(reply, function () {
          if (!expected) {
            finishPuzzle();
            return;
          }
          replyTimer = window.setTimeout(function () {
            if (sessionEnded) return;
            inputEnabled = true;
            thinkingStartedAt = getSessionElapsedMs();
            message.textContent = t('yourMoveContinue', 'Sıra sizde. Devam yolunu bulun.');
          }, 260);
        });
      }, 260);
    });
  }

  board = window.Chessboard(boardEl, {
    position: 'start',
    draggable: true,
    moveSpeed: 220,
    pieceTheme: (window.__pieceBase || '/assets/chesspublica/pieces/') + '{piece}.png',
    onDragStart: function (source, piece) {
      return inputEnabled && ((chess.turn() === 'w' && piece.charAt(0) === 'w') ||
        (chess.turn() === 'b' && piece.charAt(0) === 'b')) && chess.get(source);
    },
    onDrop: function (source, target) {
      if (!inputEnabled) return 'snapback';
      var piece = chess.get(source);
      var targetRank = target.charAt(1);
      if (piece && piece.type === 'p' && (targetRank === '1' || targetRank === '8')) {
        pendingPromotion = { source: source, target: target };
        promotionDialog.hidden = false;
        var firstButton = promotionDialog.querySelector('[data-promotion]');
        if (firstButton) firstButton.focus();
        return 'snapback';
      }
      return executeDrop(source, target, null);
    },
    onSnapEnd: function () {
      if (chess) board.position(chess.fen());
    }
  });
  if (window.ResizeObserver) new ResizeObserver(function () { board.resize(); }).observe(boardEl);
  else window.addEventListener('resize', function () { board.resize(); });

  if (promotionDialog) {
    promotionDialog.querySelectorAll('[data-promotion]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (!pendingPromotion) return;
        var promotion = button.getAttribute('data-promotion');
        var pending = pendingPromotion;
        pendingPromotion = null;
        promotionDialog.hidden = true;
        executeDrop(pending.source, pending.target, promotion);
        board.position(chess.fen(), true);
      });
    });
  }

  if (historySelect) {
    historySelect.addEventListener('change', function () {
      if (historySelect.value === '') return;
      var index = Number(historySelect.value);
      if (!Number.isInteger(index) || index < 0 || index >= puzzles.length) return;
      try { beginPuzzle(index); } catch (err) {
        error.hidden = false;
        error.textContent = err.message;
      }
    });
  }

  document.addEventListener('visibilitychange', function () {
    if (!sessionActive || sessionEnded) return;
    if (document.hidden) pauseSessionTimer();
    else resumeSessionTimer();
  });

  function downloadResults() {
    var columns = [
      [t('csvQuestion', 'Soru'), 'number'], [t('csvPuzzle', 'Lichess ID'), 'puzzle'], [t('csvRating', 'Reyting'), 'rating'], [t('csvThemes', 'Temalar'), 'themes'],
      [t('csvAttempts', 'Deneme sayısı'), 'attempts'], [t('csvWrong', 'Yanlış denemeler'), 'wrongMoves'], [t('csvCorrect', 'Çözüm hamleleri'), 'correctMoves'],
      [t('csvSeconds', 'Toplam düşünme süresi (sn)'), 'seconds'], [t('csvStatus', 'Durum'), 'status'],
      [t('csvStarted', 'Seans başlangıcı (yerel)'), 'sessionStarted'], [t('csvEnded', 'Seans bitişi (yerel)'), 'sessionEnded'],
      [t('csvSessionSeconds', 'Toplam aktif seans süresi (sn)'), 'sessionSeconds']
    ];
    var quote = function (value) { return '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"'; };
    var groups = Object.create(null), order = [];
    results.forEach(function (result) {
      if (!groups[result.puzzle]) {
        groups[result.puzzle] = {
          number: result.number, puzzle: result.puzzle, rating: result.rating, themes: result.themes,
          attempts: 0, wrongMoves: [], correctMoves: [], seconds: 0, solved: false
        };
        order.push(result.puzzle);
      }
      var group = groups[result.puzzle];
      group.attempts++;
      group.seconds += result.seconds;
      (result.correct ? group.correctMoves : group.wrongMoves).push(result.move + ' (' +
        result.seconds.toFixed(1) + (english ? ' s' : ' sn') + ')');
    });
    var currentPuzzle = puzzles[puzzleIndex];
    if (currentPuzzle && !groups[currentPuzzle.id]) {
      groups[currentPuzzle.id] = {
        number: puzzleIndex + 1, puzzle: currentPuzzle.id, rating: currentPuzzle.rating, themes: currentPuzzle.themes.join(', '),
        attempts: 0, wrongMoves: [], correctMoves: [], seconds: 0
      };
      order.push(currentPuzzle.id);
    }
    if (currentPuzzle && !solvedPuzzles[currentPuzzle.id]) groups[currentPuzzle.id].seconds += partialThinkingSeconds;
    var rows = order.map(function (id) {
      var group = groups[id];
      return {
        number: group.number,
        puzzle: group.puzzle,
        rating: group.rating,
        themes: group.themes,
        attempts: group.attempts,
        wrongMoves: group.wrongMoves.join(' → '),
        correctMoves: group.correctMoves.join(' → '),
        seconds: group.seconds.toFixed(1),
        status: solvedPuzzles[id] ? t('solvedStatus', 'Çözüldü') : t('incompleteStatus', 'Yarım kaldı'),
        sessionStarted: sessionStartDate ? sessionStartDate.toLocaleString(english ? 'en-US' : 'tr-TR') : '',
        sessionEnded: sessionEndDate ? sessionEndDate.toLocaleString(english ? 'en-US' : 'tr-TR') : '',
        sessionSeconds: (sessionElapsedMs / 1000).toFixed(1)
      };
    });
    var csv = [columns.map(function (c) { return quote(c[0]); }).join(';')].concat(
      rows.map(function (row) { return columns.map(function (c) { return quote(row[c[1]]); }).join(';'); })
    ).join('\r\n');
    var url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = (english ? 'satranchess-results-' : 'satranchess-sonuclar-') +
      new Date().toISOString().slice(0, 10) + '.csv';
    link.click();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  startButton.addEventListener('click', function () {
    startButton.disabled = true;
    error.hidden = true;
    loadPuzzles().then(function (count) {
      loadSavedState();
      setup.hidden = true;
      session.hidden = false;
      if (languageNav) languageNav.hidden = true;
      startButton.disabled = false;
      board.resize();
      if (!savedState) sessionElapsedMs = 0;
      sessionStartDate = sessionStartDate || new Date();
      sessionEndDate = null;
      sessionEnded = false;
      sessionActive = true;
      var startIndex = Number.isInteger(puzzleIndex) ? puzzleIndex : 0;
      startIndex = Math.max(0, Math.min(startIndex, puzzles.length - 1));
      message.textContent = english ? count + t('loaded', ' puzzles loaded.') : count + ' soru yüklendi.';
      updateHistory();
      beginPuzzle(startIndex);
    }).catch(function (err) {
      startButton.disabled = false;
      error.hidden = false;
      error.textContent = err.message;
    });
  });

  nextButton.addEventListener('click', function () {
    if (puzzleIndex + 1 >= puzzles.length) {
      nextButton.hidden = true;
      message.textContent = t('setComplete', 'Set tamamlandı. Sonuç dosyasını indirebilirsiniz.');
      return;
    }
    try { beginPuzzle(puzzleIndex + 1); } catch (err) {
      error.hidden = false;
      error.textContent = err.message;
    }
  });
  endButton.addEventListener('click', function () {
    if (!window.confirm(t('confirmEnd', 'Seansı şimdi bitirip sonuç dosyasını hazırlamak istiyor musunuz? Varsa yarım kalan sorunun süre ve denemeleri CSV’ye eklenir.'))) return;
    finishSession(false);
  });
  downloadButton.addEventListener('click', downloadResults);

  loadSavedState();
  if (savedState) {
    window.setTimeout(function () { startButton.click(); }, 0);
  }
})();

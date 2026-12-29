(function () {
  'use strict';

  var setup = document.getElementById('practice-setup');
  var session = document.getElementById('practice-session');
  if (!setup || !session || !window.ChessPublica || !window.Chessboard || !window.Chess) return;

  var defaultSet = 'back-rank-2000-2200';
  var query = new URLSearchParams(window.location.search);
  var setSlug = query.get('set') || defaultSet;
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

  if (!/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(setSlug)) {
    startButton.disabled = true;
    error.hidden = false;
    error.textContent = 'Set bağlantısı geçersiz. Set adında yalnızca İngilizce harfler, rakamlar ve tire kullanın.';
    return;
  }
  if (!setTitle || !setTitle.trim()) {
    setTitle = setSlug === defaultSet ? 'Arka sıra matı' :
      setSlug.replace(/-/g, ' ').replace(/^[a-z]/, function (letter) { return letter.toLocaleUpperCase('tr-TR'); });
  } else {
    setTitle = setTitle.trim();
  }
  title.textContent = setTitle;
  setupTitle.textContent = setTitle;
  document.title = setTitle + ' – ' + document.title.split(' – ').pop();

  function gameTexts(text) {
    return text.replace(/^\uFEFF/, '').split(/(?=^\[Event\s)/m).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function loadPuzzles() {
    return fetch('/assets/puzzles/' + setSlug + '.pgn').then(function (response) {
      if (!response.ok) throw new Error(setSlug + '.pgn dosyası yüklenemedi (HTTP ' + response.status + ').');
      return response.text();
    }).then(function (text) {
      var games = gameTexts(text);
      if (!games.length) throw new Error('PGN dosyasında soru bulunamadı.');
      puzzles = games.map(function (game, index) {
        var headers = window.ChessPublica.parseHeaders(game);
        var tree = window.ChessPublica.buildMoveTree(game);
        if (!tree || !tree.next) throw new Error((headers.Event || ('Soru ' + (index + 1))) + ': Çözüm hamleleri eksik.');
        var position = new window.Chess();
        var startingFen = headers.FEN || position.fen();
        if (!position.load(startingFen)) throw new Error((headers.Event || ('Soru ' + (index + 1))) + ': FEN okunamadı.');
        if (!position.move({ from: tree.from, to: tree.to, promotion: 'q' })) {
          throw new Error((headers.Event || ('Soru ' + (index + 1))) + ': Başlangıç konumundan sonraki hamle oynatılamadı.');
        }
        return {
          id: (headers.Event || 'Soru ' + (index + 1)).replace(/^Lichess Puzzle\s+/i, ''),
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

  function updateProgress() {
    progress.textContent = 'Soru ' + (puzzleIndex + 1);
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
      message.textContent = 'Set tamamlandı. Seans süresi: ' + formatElapsedTime(sessionElapsedMs) +
        '. Sonuç dosyasını indirebilirsiniz.';
    } else if (incomplete) {
      message.textContent = 'Seans bitirildi. Yarım kalan soru da sonuçlara eklendi.';
    } else {
      message.textContent = 'Seans bitirildi. Sonuç dosyasını indirebilirsiniz.';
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
    if (puzzleIndex + 1 === puzzles.length) {
      finishSession(true);
    } else {
      message.textContent = 'Doğru! Bu soruyu çözdünüz.';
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
    if (!chess.load(puzzle.fen)) throw new Error('Başlangıç konumu yüklenemedi: ' + puzzle.id);
    expected = userStartsMove ? puzzle.trigger : puzzle.solution;
    var winningColor = puzzle.result === '1-0' ? 'w' : puzzle.result === '0-1' ? 'b' : expected.color;
    board.orientation(winningColor === 'b' ? 'black' : 'white');
    board.position(puzzle.fen, false);
    message.textContent = commentaryMode ? 'Hamleyi kazanan taraf olarak bulun.' : 'Son hamle oynatılıyor…';
    nextButton.hidden = true;
    inputEnabled = false;
    thinkingStartedAt = null;
    updateProgress();

    if (!userStartsMove) {
      var trigger = chess.move({ from: puzzle.trigger.from, to: puzzle.trigger.to, promotion: 'q' });
      if (!trigger) throw new Error('Sorunun son hamlesi oynatılamadı: ' + puzzle.id);
      board.position(chess.fen(), true);
    }
    var enableInput = function () {
      if (sessionEnded) return;
      replyTimer = window.setTimeout(function () {
        if (sessionEnded) return;
        inputEnabled = true;
        thinkingStartedAt = getSessionElapsedMs();
        message.textContent = 'Sıra sizde. Kazandıran hamleyi bulun.';
      }, 300);
    };
    showComment(puzzle.trigger, enableInput);
  }

  function moveMatches(node, move) {
    return node && node.from === move.from && node.to === move.to &&
      (!move.promotion || node.san.indexOf('=' + move.promotion.toUpperCase()) !== -1);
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
      var move = chess.move({ from: source, to: target, promotion: 'q' });
      if (!move) return 'snapback';

      var candidates = [expected].concat(expected && expected.variations || []);
      var accepted = candidates.filter(function (node) { return moveMatches(node, move); })[0];
      record(move.san, !!accepted);
      if (!accepted) {
        chess.undo();
        message.textContent = 'Bu hamle çözüm değil. Yeniden deneyin.';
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
          var response = chess.move({ from: reply.from, to: reply.to, promotion: 'q' });
          if (!response) {
            error.hidden = false;
            error.textContent = 'PGN çözümündeki rakip hamlesi oynatılamadı.';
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
              message.textContent = 'Sıra sizde. Devam yolunu bulun.';
            }, 260);
          });
        }, 260);
      });
    },
    onSnapEnd: function () {
      if (chess) board.position(chess.fen());
    }
  });
  if (window.ResizeObserver) new ResizeObserver(function () { board.resize(); }).observe(boardEl);
  else window.addEventListener('resize', function () { board.resize(); });

  document.addEventListener('visibilitychange', function () {
    if (!sessionActive || sessionEnded) return;
    if (document.hidden) pauseSessionTimer();
    else resumeSessionTimer();
  });

  function downloadResults() {
    var columns = [
      ['Soru', 'number'], ['Lichess ID', 'puzzle'], ['Reyting', 'rating'], ['Temalar', 'themes'],
      ['Deneme sayısı', 'attempts'], ['Yanlış denemeler', 'wrongMoves'], ['Çözüm hamleleri', 'correctMoves'],
      ['Toplam düşünme süresi (sn)', 'seconds'], ['Durum', 'status'],
      ['Seans başlangıcı (yerel)', 'sessionStarted'], ['Seans bitişi (yerel)', 'sessionEnded'],
      ['Toplam aktif seans süresi (sn)', 'sessionSeconds']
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
      (result.correct ? group.correctMoves : group.wrongMoves).push(result.move + ' (' + result.seconds.toFixed(1) + ' sn)');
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
        status: solvedPuzzles[id] ? 'Çözüldü' : 'Yarım kaldı',
        sessionStarted: sessionStartDate ? sessionStartDate.toLocaleString('tr-TR') : '',
        sessionEnded: sessionEndDate ? sessionEndDate.toLocaleString('tr-TR') : '',
        sessionSeconds: (sessionElapsedMs / 1000).toFixed(1)
      };
    });
    var csv = [columns.map(function (c) { return quote(c[0]); }).join(';')].concat(
      rows.map(function (row) { return columns.map(function (c) { return quote(row[c[1]]); }).join(';'); })
    ).join('\r\n');
    var url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
    var link = document.createElement('a');
    link.href = url;
    link.download = 'satranchess-sonuclar-' + new Date().toISOString().slice(0, 10) + '.csv';
    link.click();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  startButton.addEventListener('click', function () {
    startButton.disabled = true;
    error.hidden = true;
    loadPuzzles().then(function (count) {
      setup.hidden = true;
      session.hidden = false;
      startButton.disabled = false;
      board.resize();
      sessionElapsedMs = 0;
      sessionStartDate = new Date();
      sessionEndDate = null;
      sessionEnded = false;
      sessionActive = true;
      resumeSessionTimer();
      message.textContent = count + ' soru yüklendi.';
      beginPuzzle(0);
    }).catch(function (err) {
      startButton.disabled = false;
      error.hidden = false;
      error.textContent = err.message;
    });
  });

  nextButton.addEventListener('click', function () {
    if (puzzleIndex + 1 >= puzzles.length) {
      nextButton.hidden = true;
      message.textContent = 'Set tamamlandı. Sonuç dosyasını indirebilirsiniz.';
      return;
    }
    try { beginPuzzle(puzzleIndex + 1); } catch (err) {
      error.hidden = false;
      error.textContent = err.message;
    }
  });
  endButton.addEventListener('click', function () {
    if (!window.confirm('Seansı şimdi bitirip sonuç dosyasını hazırlamak istiyor musunuz? Varsa yarım kalan sorunun süre ve denemeleri CSV’ye eklenir.')) return;
    finishSession(false);
  });
  downloadButton.addEventListener('click', downloadResults);
})();

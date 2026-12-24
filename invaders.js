// Клон Space Invaders на чистом JavaScript (без эмуляции ROM).
// Наружу отдаёт window.SpaceInvaders.create(canvas) с методами:
// start, stop, reset, setKey, pressCoin, render.
(function () {
  'use strict';

  var W = 224;
  var H = 256;
  var SCALE = 4;

  // --- Звуки через Web Audio ---
  function Sound() {
    this.ctx = null;
    this.muted = false;
  }
  Sound.prototype.ensure = function () {
    if (this.ctx) return this.ctx;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { this.ctx = null; }
    return this.ctx;
  };
  Sound.prototype.beep = function (freq, dur, type, vol) {
    var ctx = this.ensure();
    if (!ctx || this.muted) return;
    try {
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'square';
      o.frequency.value = freq;
      g.gain.value = vol || 0.08;
      o.connect(g); g.connect(ctx.destination);
      var t = ctx.currentTime;
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.start(t); o.stop(t + dur);
    } catch (e) {}
  };
  Sound.prototype.noise = function (dur, vol) {
    var ctx = this.ensure();
    if (!ctx || this.muted) return;
    try {
      var bufSize = ctx.sampleRate * dur;
      var buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < bufSize; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var g = ctx.createGain();
      g.gain.value = vol || 0.1;
      src.connect(g); g.connect(ctx.destination);
      src.start();
    } catch (e) {}
  };
  Sound.prototype.march = function (step) {
    var notes = [110, 98, 87, 78];
    this.beep(notes[step % 4], 0.06, 'square', 0.06);
  };

  function create(canvas) {
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    var ctx = canvas.getContext('2d');
    var snd = new Sound();

    // Состояние
    var state = {
      mode: 'attract', // attract | playing | gameover
      credits: 0,
      score: 0,
      hi: (function () { try { return Number(localStorage.getItem('si.hi') || 0); } catch (e) { return 0; } })(),
      lives: 3,
      wave: 1,
      player: { x: W / 2, y: H - 8, w: 16, h: 8, speed: 2.2 },
      playerBullet: null,
      aliens: [],
      alienDir: 1,
      alienX: 0,
      alienY: 0,
      alienFrame: 0,
      alienStepTimer: 0,
      alienStepInterval: 900,
      alienBullets: [],
      shields: [],
      ufo: null,
      ufoTimer: 0,
      keys: { left: false, right: false, fire: false },
      fireCooldown: 0,
      alienFireTimer: 0,
      particles: []
    };

    var baseAlienCols = 11;
    var baseAlienRows = 5;

    function makeAliens(wave) {
      var arr = [];
      for (var r = 0; r < baseAlienRows; r++) {
        for (var c = 0; c < baseAlienCols; c++) {
          arr.push({ r: r, c: c, alive: true });
        }
      }
      state.aliens = arr;
      state.alienX = 16;
      state.alienY = 32;
      state.alienDir = 1;
      state.alienFrame = 0;
      state.alienStepInterval = Math.max(120, 900 - (wave - 1) * 120);
      state.alienStepTimer = state.alienStepInterval;
      state.alienBullets = [];
      state.playerBullet = null;
    }

    function makeShields() {
      var shields = [];
      var positions = [16, 64, 112, 160];
      for (var i = 0; i < positions.length; i++) {
        var sx = positions[i];
        var sy = H - 40;
        var grid = [];
        for (var y = 0; y < 16; y++) { var row = []; for (var x = 0; x < 22; x++) row.push(false); grid.push(row); }
        for (var r = 0; r < 22; r++) {
          var b0 = ROM_SHIELD[r*2];
          var b1 = ROM_SHIELD[r*2+1];
          var word = b0 | (b1 << 8);
          for (var c = 0; c < 16; c++) {
            if ((word >> c) & 1) grid[15 - c][r] = true;
          }
        }
        shields.push({ x: sx, y: sy, grid: grid, pw: 1, ph: 1 });
      }
      state.shields = shields;
    }

    function resetGame() {
      state.score = 0;
      state.lives = 3;
      state.wave = 1;
      state.player.x = W / 2;
      state.playerBullet = null;
      state.alienBullets = [];
      state.ufo = null;
      state.ufoTimer = 4000;
      state.particles = [];
      makeAliens(1);
      makeShields();
    }

    function startGame() {
      resetGame();
      state.mode = 'playing';
      snd.beep(440, 0.1, 'square', 0.1);
    }

    function tryFire() {
      if (state.mode !== 'playing') return;
      if (state.playerBullet) return;
      if (state.fireCooldown > 0) return;
      state.playerBullet = { x: state.player.x, y: state.player.y - 8, vy: -4 };
      state.fireCooldown = 12;
      snd.beep(880, 0.05, 'square', 0.06);
    }

    function alienAt(r, c) {
      return state.aliens.find(function (a) { return a.r === r && a.c === c; });
    }
    function aliveAliens() {
      return state.aliens.filter(function (a) { return a.alive; });
    }
    function alienPos(a) {
      return { x: state.alienX + a.c * 16, y: state.alienY + a.r * 16 };
    }

    function update(dt) {
      if (state.mode === 'attract') {
        // march aliens slowly
        state.alienStepTimer -= dt;
        if (state.alienStepTimer <= 0) {
          state.alienStepTimer = 1000;
          state.alienX += 4;
          if (state.alienX > 48) { state.alienX = 16; state.alienY += 2; if (state.alienY > 80) state.alienY = 32; }
          snd.march(0);
        }
        state.ufoTimer -= dt;
        if (state.ufoTimer <= 0) { state.ufoTimer = 6000; }
        return;
      }
      if (state.mode !== 'playing') return;

      // player movement
      if (state.keys.left) state.player.x -= state.player.speed;
      if (state.keys.right) state.player.x += state.player.speed;
      state.player.x = Math.max(8, Math.min(W - 8, state.player.x));
      if (state.keys.fire) tryFire();

      // fire cooldown
      if (state.fireCooldown > 0) state.fireCooldown--;

      // player bullet
      if (state.playerBullet) {
        state.playerBullet.y += state.playerBullet.vy;
        if (state.playerBullet.y < 0) state.playerBullet = null;
      }

      // alien step movement
      var alive = aliveAliens();
      if (alive.length === 0) {
        // next wave
        state.wave++;
        makeAliens(state.wave);
        makeShields();
        snd.beep(660, 0.2, 'square', 0.1);
        return;
      }
      state.alienStepInterval = Math.max(80, 900 - (baseAlienCols * baseAlienRows - alive.length) * 14 - (state.wave - 1) * 100);
      state.alienStepTimer -= dt;
      if (state.alienStepTimer <= 0) {
        state.alienStepTimer = state.alienStepInterval;
        state.alienFrame ^= 1;
        // check boundary
        var minX = Infinity, maxX = -Infinity;
        alive.forEach(function (a) {
          var p = alienPos(a);
          minX = Math.min(minX, p.x);
          maxX = Math.max(maxX, p.x + 16);
        });
        var nextX = state.alienX + state.alienDir * 4;
        if ((state.alienDir > 0 && maxX + 4 > W - 16) || (state.alienDir < 0 && minX - 4 < 16)) {
          state.alienDir *= -1;
          state.alienY += 8;
          // if reached bottom -> game over
          if (state.alienY + baseAlienRows * 16 > H - 40) {
            state.mode = 'gameover';
            snd.noise(0.4, 0.2);
            return;
          }
        } else {
          state.alienX = nextX;
        }
        snd.march(alive.length % 4);
      }

      // alien firing
      state.alienFireTimer -= dt;
      if (state.alienFireTimer <= 0 && alive.length > 0) {
        state.alienFireTimer = 600 + Math.random() * 900;
        // pick random bottom alien per column
        var cols = {};
        alive.forEach(function (a) { if (!cols[a.c] || cols[a.c].r < a.r) cols[a.c] = a; });
        var candidates = Object.keys(cols).map(function (k) { return cols[k]; });
        if (candidates.length) {
          var shooter = candidates[Math.floor(Math.random() * candidates.length)];
          var p = alienPos(shooter);
          if (state.alienBullets.length < 4) {
            state.alienBullets.push({ x: p.x + 4, y: p.y + 8, vy: 1.6 + Math.random() * 0.6, type: Math.floor(Math.random() * 3) });
          }
        }
      }

      // alien bullets move
      state.alienBullets = state.alienBullets.filter(function (b) {
        b.y += b.vy;
        return b.y < H;
      });

      // UFO
      state.ufoTimer -= dt;
      if (!state.ufo && state.ufoTimer <= 0) {
        state.ufo = { x: -24, y: 16, dir: 1, w: 24, h: 8 };
        state.ufoTimer = 15000 + Math.random() * 10000;
        snd.beep(200, 0.1, 'sawtooth', 0.05);
      }
      if (state.ufo) {
        state.ufo.x += 1.2;
        if (state.ufo.x > W + 24) state.ufo = null;
      }

      // collisions: player bullet vs aliens
      if (state.playerBullet) {
        var pb = state.playerBullet;
        var hit = null;
        alive.forEach(function (a) {
          var p = alienPos(a);
          // bullet rect vs alien rect (16x8)
          if (pb.x + 1 >= p.x && pb.x - 1 <= p.x + 16 && pb.y + 6 >= p.y && pb.y <= p.y + 8) hit = a;
        });
        if (hit) {
          hit.alive = false;
          var pts = hit.r === 0 ? 30 : (hit.r <= 2 ? 20 : 10);
          state.score += pts;
          state.playerBullet = null;
          snd.beep(220, 0.08, 'square', 0.08);
          spawnParticles(hit && alienPos(hit), 6);
        }
        // vs ufo
        if (state.playerBullet && state.ufo) {
          var u = state.ufo;
          var pb2 = state.playerBullet;
          if (pb2.x + 1 >= u.x && pb2.x - 1 <= u.x + u.w && pb2.y + 6 >= u.y && pb2.y <= u.y + u.h) {
            var uscore = [50, 100, 150, 300][Math.floor(Math.random() * 4)];
            state.score += uscore;
            state.ufo = null;
            state.playerBullet = null;
            snd.beep(999, 0.15, 'square', 0.1);
            spawnParticles({ x: u.x + u.w / 2, y: u.y + u.h / 2 }, 10);
          }
        }
        // vs shields
        if (state.playerBullet) {
          checkShieldHit(state.playerBullet, true);
          if (state.playerBullet.dead) state.playerBullet = null;
        }
      }

      // alien bullets vs shields
      state.alienBullets.forEach(function (b) { checkShieldHit(b, false); });
      // alien bullets vs player (одно попадание за кадр)
      var hitPlayer = false;
      state.alienBullets = state.alienBullets.filter(function (b) {
        if (b.dead) return false;
        if (hitPlayer) return b.y < H;
        // bullet rect vs player rect
        var pr = { x: state.player.x - 8, y: state.player.y - 8, w: 16, h: 8 };
        var br = bulletRect(b);
        if (br.x < pr.x + pr.w && br.x + br.w > pr.x && br.y < pr.y + pr.h && br.y + br.h > pr.y) {
          hitPlayer = true;
          return false;
        }
        return b.y < H;
      });
      if (hitPlayer) playerDeath();

      // particles
      state.particles = state.particles.filter(function (p) {
        p.x += p.vx; p.y += p.vy; p.life--;
        return p.life > 0;
      });

      // update hi
      if (state.score > state.hi) { state.hi = state.score; try { localStorage.setItem('si.hi', String(state.hi)); } catch (e) {} }
    }

    function spawnParticles(pos, n) {
      if (!pos) return;
      for (var i = 0; i < n; i++) {
        state.particles.push({
          x: pos.x, y: pos.y,
          vx: (Math.random() - 0.5) * 2,
          vy: (Math.random() - 0.5) * 2,
          life: 12 + Math.floor(Math.random() * 8)
        });
      }
    }

    function bulletRect(bullet) {
      if (bullet.type === undefined) return { x: bullet.x - 1, y: bullet.y, w: 2, h: 6 };
      if (bullet.type === 0) return { x: bullet.x - 1, y: bullet.y, w: 2, h: 4 };
      if (bullet.type === 1) return { x: bullet.x - 2, y: bullet.y, w: 4, h: 2 };
      return { x: bullet.x - 1, y: bullet.y, w: 2, h: 2 };
    }
    function checkShieldHit(bullet, isPlayer) {
      var r = bulletRect(bullet);
      state.shields.forEach(function (sh) {
        var x0 = Math.floor((r.x - sh.x) / sh.pw) - 1;
        var x1 = Math.floor((r.x + r.w - 1 - sh.x) / sh.pw) + 1;
        var y0 = Math.floor((r.y - sh.y) / sh.ph) - 1;
        var y1 = Math.floor((r.y + r.h - 1 - sh.y) / sh.ph) + 1;
        var hit = false;
        for (var gy = Math.max(0, y0); gy <= Math.min(sh.grid.length - 1, y1); gy++) {
          for (var gx = Math.max(0, x0); gx <= Math.min(sh.grid[0].length - 1, x1); gx++) {
            if (sh.grid[gy][gx]) { sh.grid[gy][gx] = false; hit = true; }
          }
        }
        if (hit) {
          bullet.dead = true;
          bullet.y = H + 10;
        }
      });
    }

    function playerDeath() {
      state.lives--;
      snd.noise(0.3, 0.2);
      state.particles = [];
      spawnParticles({ x: state.player.x, y: state.player.y }, 20);
      if (state.lives <= 0) {
        state.mode = 'gameover';
        return;
      }
      // reset positions
      state.player.x = W / 2;
      state.playerBullet = null;
      state.alienBullets = [];
      makeAliens(state.wave);
      makeShields();
    }

    function render() {
      ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
      // background
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);

      // shields
      ctx.fillStyle = '#0f0';
      state.shields.forEach(function (sh) {
        for (var y = 0; y < sh.grid.length; y++) {
          for (var x = 0; x < sh.grid[y].length; x++) {
            if (sh.grid[y][x]) {
              ctx.fillRect(sh.x + x * sh.pw, sh.y + y * sh.ph, sh.pw, sh.ph);
            }
          }
        }
      });

      // aliens
      ctx.fillStyle = '#fff';
      var alive = aliveAliens();
      alive.forEach(function (a) {
        var p = alienPos(a);
        drawAlien(p.x, p.y, a.r);
      });

      // ufo
      if (state.ufo) {
        var u = state.ufo;
        ctx.fillStyle = '#fff';
        // saucer 24x8
        var saucer = [
          '..............', // placeholder not used
        ];
        ctx.fillStyle = '#f00';
        var rows = [
          '------------------------',
          '---------XXXXXX--------',
          '-------XXXXXXXXXX------',
          '------XXXXXXXXXXXX-----',
          '-----XX-XX-XX-XX-XX----',
          '----XXXXXXXXXXXXXXXX---',
          '------XXX--XX--XXX-----',
          '-------X--------X------'
        ].map(function(s){return s.replace(/-/g,'.');});
        // ensure 24 wide
        for (var r = 0; r < rows.length; r++) {
          var line = rows[r];
          for (var c = 0; c < line.length; c++) {
            if (line.charAt(c) === 'X') ctx.fillRect(u.x + c, u.y + r, 1, 1);
          }
        }
      }

      // player
      if (state.mode === 'playing' || state.mode === 'attract') {
        ctx.fillStyle = '#0f0';
        var pl = state.player;
        drawRomSprite(ROM_PLAYER, pl.x - 8, pl.y - 8);
      }

      // bullets
      ctx.fillStyle = '#fff';
      if (state.playerBullet) {
        ctx.fillRect(state.playerBullet.x - 1, state.playerBullet.y, 2, 6);
      }
      ctx.fillStyle = '#0f0';
      state.alienBullets.forEach(function (b) {
        if (b.type === 0) ctx.fillRect(b.x - 1, b.y, 2, 4);
        else if (b.type === 1) { ctx.fillRect(b.x - 2, b.y, 4, 2); ctx.fillRect(b.x, b.y + 2, 1, 2); }
        else { ctx.fillRect(b.x - 1, b.y, 2, 2); ctx.fillRect(b.x - 1, b.y + 3, 2, 2); }
      });

      // particles
      ctx.fillStyle = '#ff0';
      state.particles.forEach(function (p) {
        ctx.fillRect(Math.floor(p.x), Math.floor(p.y), 2, 2);
      });

      // HUD
      ctx.fillStyle = '#fff';
      ctx.font = '8px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('SCORE ' + state.score, 4, 8);
      ctx.textAlign = 'right';
      ctx.fillText('HI ' + state.hi, W - 4, 8);
      ctx.textAlign = 'left';
      // lives
      for (var i = 0; i < state.lives; i++) {
        ctx.fillStyle = '#0f0';
        ctx.fillRect(4 + i * 14, H - 10, 10, 6);
        ctx.fillRect(4 + i * 14 + 3, H - 14, 4, 4);
      }
      // attract / gameover overlays
      if (state.mode === 'attract') {
        ctx.fillStyle = '#fff';
        ctx.font = '12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('SPACE INVADERS', W / 2, H / 2 - 20);
        ctx.font = '8px monospace';
        ctx.fillText('PRESS SPACE TO START', W / 2, H / 2 + 4);
      }
      if (state.mode === 'gameover') {
        ctx.fillStyle = '#f00';
        ctx.font = '12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('GAME OVER', W / 2, H / 2);
        ctx.fillStyle = '#fff';
        ctx.font = '8px monospace';
        ctx.fillText('PRESS SPACE TO PLAY', W / 2, H / 2 + 16);
      }
    }

    // ROM sprites (memory orientation: 8 wide x 16 tall). Drawn rotated 90 CCW -> 16 wide x 8 tall.
    var ROM_ALIEN = {
      0: [ // top type, frame 0
        [0x00,0x00,0x39,0x79,0x7A,0x6E,0xEC,0xFA,0xFA,0xEC,0x6E,0x7A,0x79,0x39,0x00,0x00],
        [0x00,0x00,0x38,0x7A,0x7F,0x6D,0xEC,0xFA,0xFA,0xEC,0x6D,0x7F,0x7A,0x38,0x00,0x00]
      ],
      1: [ // middle type, frame 0
        [0x00,0x00,0x00,0x78,0x1D,0xBE,0x6C,0x3C,0x3C,0x3C,0x6C,0xBE,0x1D,0x78,0x00,0x00],
        [0x00,0x00,0x00,0x0E,0x18,0xBE,0x6D,0x3D,0x3C,0x3D,0x6D,0xBE,0x18,0x0E,0x00,0x00]
      ],
      2: [ // bottom type, frame 0
        [0x00,0x00,0x00,0x00,0x19,0x3A,0x6D,0xFA,0xFA,0x6D,0x3A,0x19,0x00,0x00,0x00,0x00],
        [0x00,0x00,0x00,0x00,0x1A,0x3D,0x68,0xFC,0xFC,0x68,0x3D,0x1A,0x00,0x00,0x00,0x00]
      ]
    };
    var ROM_PLAYER = [0x00,0x00,0x0F,0x1F,0x1F,0x1F,0x1F,0x7F,0xFF,0x7F,0x1F,0x1F,0x1F,0x1F,0x0F,0x00];
    var ROM_SHIELD = [0xFF,0x0F,0xFF,0x1F,0xFF,0x3F,0xFF,0x7F,0xFF,0xFF,0xFC,0xFF,0xF8,0xFF,0xF0,0xFF,0xF0,0xFF,0xF0,0xFF,0xF0,0xFF,0xF0,0xFF,0xF0,0xFF,0xF0,0xFF,0xF8,0xFF,0xFC,0xFF,0xFF,0xFF,0xFF,0xFF,0xFF,0x7F,0xFF,0x3F,0xFF,0x1F,0xFF,0x0F];
    // shield memory: 22 rows x 2 bytes (16 bits). Flatten above as 22 rows of 2 bytes.
    function spriteType(row) { return row === 0 ? 0 : (row <= 2 ? 1 : 2); }
    function drawRomSprite(bytes, x, y) {
      var h = bytes.length;
      for (var r = 0; r < h; r++) {
        var byte = bytes[r];
        for (var c = 0; c < 8; c++) {
          if ((byte >> c) & 1) {
            ctx.fillRect(x + r, y + (7 - c), 1, 1);
          }
        }
      }
    }
    function drawAlien(x, y, row) {
      var frames = ROM_ALIEN[spriteType(row)];
      var bmp = frames[state.alienFrame];
      ctx.fillStyle = '#fff';
      drawRomSprite(bmp, x, y);
    }

    var raf = null;
    var running = false;
    var last = 0;
    var accum = 0;
    var STEP = 1000 / 60;

    function loop(ts) {
      if (!running) return;
      if (!last) last = ts;
      var dt = ts - last;
      last = ts;
      if (dt > 250) dt = 250;
      accum += dt;
      while (accum >= STEP) {
        update(STEP);
        accum -= STEP;
      }
      render();
      raf = requestAnimationFrame(loop);
    }

    function start() {
      if (running) return;
      var c = state.credits;
      reset();
      state.credits = c;
      running = true;
      last = 0; accum = 0;
      raf = requestAnimationFrame(loop);
    }
    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = null;
    }
    function reset() {
      state.mode = 'attract';
      state.credits = 0;
      state.score = 0;
      state.lives = 3;
      state.wave = 1;
      makeAliens(1);
      makeShields();
      state.player.x = W / 2;
      state.playerBullet = null;
      state.alienBullets = [];
      state.ufo = null;
      state.particles = [];
    }
    function setKey(name, down) {
      if (name === 'left') state.keys.left = down;
      else if (name === 'right') state.keys.right = down;
      else if (name === 'fire') { state.keys.fire = down; if (down) { if (state.mode !== 'playing') startGame(); else tryFire(); } }
      else if (name === 'start1' && down) startGame();
    }
    function pressCoin() {
      if (state.credits < 99) state.credits++;
      snd.ensure();
      snd.beep(330, 0.08, 'square', 0.1);
    }

    // initial
    makeAliens(1);
    makeShields();

    return {
      start: start,
      stop: stop,
      reset: reset,
      setKey: setKey,
      pressCoin: pressCoin,
      render: render,
      _machine: state
    };
  }

  window.SpaceInvaders = { create: create };
})();

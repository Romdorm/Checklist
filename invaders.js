// Space Invaders (Taito, 1978): эмулятор процессора Intel 8080 и железа автомата.
// Запускает оригинальный ROM в браузере. Наружу отдаёт window.SpaceInvaders.create(canvas).
(function (global) {
  'use strict';

  var ROM_B64 = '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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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';

  var ROM = (function () {
    var bin = atob(ROM_B64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  })();

  // Чётность числа единичных битов: 1 — чётное количество.
  var PARITY = new Uint8Array(256);
  for (var pi = 0; pi < 256; pi++) {
    var p = 1, v = pi;
    while (v) { p ^= v & 1; v >>= 1; }
    PARITY[pi] = p;
  }

  // ---------- Процессор Intel 8080 ----------

  function CPU(mem, io) {
    this.mem = mem;
    this.io = io;
    this.reset();
  }

  CPU.prototype.reset = function () {
    this.a = 0; this.b = 0; this.c = 0; this.d = 0; this.e = 0; this.h = 0; this.l = 0;
    this.sp = 0; this.pc = 0; this.flags = 0x02;
    this.intEnable = false;
    this.pending = -1;
    this.halted = false;
    this.ticks = 0;
  };

  CPU.prototype.rb = function (addr) {
    return this.mem[addr & 0x3fff];
  };
  CPU.prototype.wb = function (addr, val) {
    addr &= 0x3fff;
    if (addr >= 0x2000) this.mem[addr] = val & 0xff;
  };
  CPU.prototype.fetch = function () {
    var v = this.rb(this.pc);
    this.pc = (this.pc + 1) & 0xffff;
    return v;
  };
  CPU.prototype.fetch16 = function () {
    var lo = this.fetch();
    return lo | (this.fetch() << 8);
  };
  CPU.prototype.r16 = function (addr) {
    return this.rb(addr) | (this.rb(addr + 1) << 8);
  };
  CPU.prototype.w16 = function (addr, val) {
    this.wb(addr, val);
    this.wb(addr + 1, val >> 8);
  };
  CPU.prototype.hl = function () { return (this.h << 8) | this.l; };
  CPU.prototype.setHL = function (v) { this.h = (v >> 8) & 0xff; this.l = v & 0xff; };
  CPU.prototype.push = function (v) {
    this.sp = (this.sp - 2) & 0xffff;
    this.w16(this.sp, v);
  };
  CPU.prototype.pop = function () {
    var v = this.r16(this.sp);
    this.sp = (this.sp + 2) & 0xffff;
    return v;
  };

  // Флаги: S=0x80, Z=0x40, AC=0x10, P=0x04, CY=0x01; бит 1 всегда 1.
  CPU.prototype.szp = function (v) {
    this.flags = (this.flags & ~0xc4) | (v & 0x80) | (v === 0 ? 0x40 : 0) | (PARITY[v] << 2) | 0x02;
  };
  CPU.prototype.setAc = function (on) { this.flags = on ? (this.flags | 0x10) : (this.flags & ~0x10); };
  CPU.prototype.setCy = function (on) { this.flags = on ? (this.flags | 0x01) : (this.flags & ~0x01); };

  CPU.prototype.reg = function (i) {
    switch (i) {
      case 0: return this.b;
      case 1: return this.c;
      case 2: return this.d;
      case 3: return this.e;
      case 4: return this.h;
      case 5: return this.l;
      case 6: return this.rb(this.hl());
      default: return this.a;
    }
  };
  CPU.prototype.setReg = function (i, v) {
    v &= 0xff;
    switch (i) {
      case 0: this.b = v; break;
      case 1: this.c = v; break;
      case 2: this.d = v; break;
      case 3: this.e = v; break;
      case 4: this.h = v; break;
      case 5: this.l = v; break;
      case 6: this.wb(this.hl(), v); break;
      default: this.a = v;
    }
  };

  CPU.prototype.add = function (v, carry) {
    var res = this.a + v + carry;
    var ac = ((this.a & 0x0f) + (v & 0x0f) + carry) > 0x0f;
    this.a = res & 0xff;
    this.szp(this.a);
    this.setCy(res > 0xff);
    this.setAc(ac);
  };
  CPU.prototype.sub = function (v, borrow, isCmp) {
    var res = this.a - v - borrow;
    var ac = ((this.a & 0x0f) - (v & 0x0f) - borrow) < 0;
    var r = res & 0xff;
    if (!isCmp) this.a = r;
    this.szp(r);
    this.setCy(res < 0);
    this.setAc(ac);
  };
  CPU.prototype.alu = function (kind, v) {
    switch (kind) {
      case 0: this.add(v, 0); break;
      case 1: this.add(v, this.flags & 1); break;
      case 2: this.sub(v, 0, false); break;
      case 3: this.sub(v, this.flags & 1, false); break;
      case 4: // ANA
        this.setAc(((this.a | v) & 0x08) !== 0);
        this.a &= v;
        this.szp(this.a);
        this.setCy(false);
        break;
      case 5: // XRA
        this.a ^= v;
        this.szp(this.a);
        this.setCy(false);
        this.setAc(false);
        break;
      case 6: // ORA
        this.a |= v;
        this.szp(this.a);
        this.setCy(false);
        this.setAc(false);
        break;
      default: this.sub(v, 0, true); // CMP
    }
  };

  CPU.prototype.cond = function (cc) {
    switch (cc) {
      case 0: return (this.flags & 0x40) === 0; // NZ
      case 1: return (this.flags & 0x40) !== 0; // Z
      case 2: return (this.flags & 0x01) === 0; // NC
      case 3: return (this.flags & 0x01) !== 0; // C
      case 4: return (this.flags & 0x04) === 0; // PO
      case 5: return (this.flags & 0x04) !== 0; // PE
      case 6: return (this.flags & 0x80) === 0; // P
      default: return (this.flags & 0x80) !== 0; // M
    }
  };

  CPU.prototype.step = function () {
    if (this.pending !== -1 && this.intEnable) {
      var vec = this.pending;
      this.pending = -1;
      this.intEnable = false;
      this.halted = false;
      this.push(this.pc);
      this.pc = vec & 0x38;
      this.ticks += 11;
      return;
    }
    if (this.halted) { this.ticks += 4; return; }
    var op = this.fetch();
    this.ticks += 4;
    var i, t;
    if (op >= 0x40 && op <= 0x7f) {
      if (op === 0x76) { this.halted = true; return; }
      i = (op >> 3) & 7;
      t = op & 7;
      this.setReg(i, this.reg(t));
      if (i === 6 || t === 6) this.ticks += 3;
      return;
    }
    if (op >= 0x80 && op <= 0xbf) {
      i = op & 7;
      this.alu((op >> 3) & 7, this.reg(i));
      if (i === 6) this.ticks += 3;
      return;
    }
    switch (op) {
      // NOP и недокументированные NOP
      case 0x00: case 0x08: case 0x10: case 0x18:
      case 0x20: case 0x28: case 0x30: case 0x38:
        break;
      // LXI
      case 0x01: case 0x11: case 0x21: case 0x31: {
        var val = this.fetch16();
        this.ticks += 6;
        switch (op >> 4) {
          case 0: this.b = val >> 8; this.c = val & 0xff; break;
          case 1: this.d = val >> 8; this.e = val & 0xff; break;
          case 2: this.h = val >> 8; this.l = val & 0xff; break;
          default: this.sp = val;
        }
        break;
      }
      // STAX / LDAX
      case 0x02: this.wb((this.b << 8) | this.c, this.a); this.ticks += 3; break;
      case 0x12: this.wb((this.d << 8) | this.e, this.a); this.ticks += 3; break;
      case 0x0a: this.a = this.rb((this.b << 8) | this.c); this.ticks += 3; break;
      case 0x1a: this.a = this.rb((this.d << 8) | this.e); this.ticks += 3; break;
      // SHLD / LHLD / STA / LDA
      case 0x22: this.w16(this.fetch16(), this.hl()); this.ticks += 12; break;
      case 0x2a: this.setHL(this.r16(this.fetch16())); this.ticks += 12; break;
      case 0x32: this.wb(this.fetch16(), this.a); this.ticks += 9; break;
      case 0x3a: this.a = this.rb(this.fetch16()); this.ticks += 9; break;
      // INX
      case 0x03: case 0x13: case 0x23: case 0x33: {
        var rp = op >> 4;
        if (rp === 0) { var bc = (((this.b << 8) | this.c) + 1) & 0xffff; this.b = bc >> 8; this.c = bc & 0xff; }
        else if (rp === 1) { var de = (((this.d << 8) | this.e) + 1) & 0xffff; this.d = de >> 8; this.e = de & 0xff; }
        else if (rp === 2) this.setHL((this.hl() + 1) & 0xffff);
        else this.sp = (this.sp + 1) & 0xffff;
        this.ticks += 1;
        break;
      }
      // DCX
      case 0x0b: case 0x1b: case 0x2b: case 0x3b: {
        var rd = op >> 4;
        if (rd === 0) { var bc2 = (((this.b << 8) | this.c) - 1) & 0xffff; this.b = bc2 >> 8; this.c = bc2 & 0xff; }
        else if (rd === 1) { var de2 = (((this.d << 8) | this.e) - 1) & 0xffff; this.d = de2 >> 8; this.e = de2 & 0xff; }
        else if (rd === 2) this.setHL((this.hl() - 1) & 0xffff);
        else this.sp = (this.sp - 1) & 0xffff;
        this.ticks += 1;
        break;
      }
      // INR / DCR
      case 0x04: case 0x0c: case 0x14: case 0x1c: case 0x24: case 0x2c: case 0x34: case 0x3c: {
        i = (op >> 3) & 7;
        var old = this.reg(i);
        var nv = (old + 1) & 0xff;
        this.setReg(i, nv);
        var cySave = this.flags & 1;
        this.szp(nv);
        this.setCy(cySave);
        this.setAc((old & 0x0f) === 0x0f);
        if (i === 6) this.ticks += 6;
        break;
      }
      case 0x05: case 0x0d: case 0x15: case 0x1d: case 0x25: case 0x2d: case 0x35: case 0x3d: {
        i = (op >> 3) & 7;
        var old2 = this.reg(i);
        var nv2 = (old2 - 1) & 0xff;
        this.setReg(i, nv2);
        var cySave2 = this.flags & 1;
        this.szp(nv2);
        this.setCy(cySave2);
        this.setAc((old2 & 0x0f) === 0);
        if (i === 6) this.ticks += 6;
        break;
      }
      // MVI
      case 0x06: case 0x0e: case 0x16: case 0x1e: case 0x26: case 0x2e: case 0x36: case 0x3e: {
        i = (op >> 3) & 7;
        this.setReg(i, this.fetch());
        this.ticks += (i === 6 ? 6 : 3);
        break;
      }
      // Вращения аккумулятора
      case 0x07: { // RLC
        var c1 = (this.a >> 7) & 1;
        this.a = ((this.a << 1) | c1) & 0xff;
        this.setCy(c1);
        break;
      }
      case 0x0f: { // RRC
        var c2 = this.a & 1;
        this.a = (this.a >> 1) | (c2 << 7);
        this.setCy(c2);
        break;
      }
      case 0x17: { // RAL
        var c3 = this.flags & 1;
        this.setCy((this.a >> 7) & 1);
        this.a = ((this.a << 1) | c3) & 0xff;
        break;
      }
      case 0x1f: { // RAR
        var c4 = this.flags & 1;
        this.setCy(this.a & 1);
        this.a = (this.a >> 1) | (c4 << 7);
        break;
      }
      // DAD
      case 0x09: case 0x19: case 0x29: case 0x39: {
        var add = 0;
        switch (op >> 4) {
          case 0: add = (this.b << 8) | this.c; break;
          case 1: add = (this.d << 8) | this.e; break;
          case 2: add = this.hl(); break;
          default: add = this.sp;
        }
        var sum = this.hl() + add;
        this.setHL(sum & 0xffff);
        this.setCy(sum > 0xffff);
        this.ticks += 6;
        break;
      }
      case 0x27: { // DAA
        var a = this.a, corr = 0;
        var cy = (this.flags & 1) !== 0;
        var acf = (this.flags & 0x10) !== 0;
        var lsb = a & 0x0f, msb = a >> 4;
        if (acf || lsb > 9) corr |= 0x06;
        if (cy || msb > 9 || (msb >= 9 && lsb > 9)) { corr |= 0x60; cy = true; }
        var newAc = ((a & 0x0f) + (corr & 0x0f)) > 0x0f;
        this.a = (a + corr) & 0xff;
        this.szp(this.a);
        this.setCy(cy);
        this.setAc(newAc);
        break;
      }
      case 0x2f: this.a = (~this.a) & 0xff; break; // CMA
      case 0x37: this.setCy(true); break; // STC
      case 0x3f: this.setCy((this.flags & 1) === 0); break; // CMC

      // POP
      case 0xc1: case 0xd1: case 0xe1: case 0xf1: {
        var pv = this.pop();
        this.ticks += 6;
        if (op === 0xc1) { this.b = pv >> 8; this.c = pv & 0xff; }
        else if (op === 0xd1) { this.d = pv >> 8; this.e = pv & 0xff; }
        else if (op === 0xe1) { this.h = pv >> 8; this.l = pv & 0xff; }
        else { this.a = pv >> 8; this.flags = (pv & 0xff) | 0x02; }
        break;
      }
      // PUSH
      case 0xc5: case 0xd5: case 0xe5: case 0xf5: {
        var pw;
        if (op === 0xc5) pw = (this.b << 8) | this.c;
        else if (op === 0xd5) pw = (this.d << 8) | this.e;
        else if (op === 0xe5) pw = this.hl();
        else pw = (this.a << 8) | (this.flags | 0x02);
        this.push(pw);
        this.ticks += 7;
        break;
      }
      // Условные возвраты и просто RET
      case 0xc0: case 0xc8: case 0xd0: case 0xd8:
      case 0xe0: case 0xe8: case 0xf0: case 0xf8:
        if (this.cond((op >> 3) & 7)) { this.pc = this.pop(); this.ticks += 6; }
        break;
      case 0xc9: case 0xd9:
        this.pc = this.pop();
        this.ticks += 6;
        break;
      // JMP
      case 0xc3: case 0xcb:
        this.pc = this.fetch16();
        this.ticks += 6;
        break;
      case 0xc2: case 0xca: case 0xd2: case 0xda:
      case 0xe2: case 0xea: case 0xf2: case 0xfa: {
        var jaddr = this.fetch16();
        if (this.cond((op >> 3) & 7)) { this.pc = jaddr; this.ticks += 6; }
        break;
      }
      // CALL
      case 0xcd: case 0xdd: case 0xed: case 0xfd: {
        var caddr = this.fetch16();
        this.push(this.pc);
        this.pc = caddr;
        this.ticks += 13;
        break;
      }
      case 0xc4: case 0xcc: case 0xd4: case 0xdc:
      case 0xe4: case 0xec: case 0xf4: case 0xfc: {
        var caddr2 = this.fetch16();
        if (this.cond((op >> 3) & 7)) { this.push(this.pc); this.pc = caddr2; this.ticks += 7; }
        break;
      }
      // ALU с непосредственным операндом
      case 0xc6: case 0xce: case 0xd6: case 0xde:
      case 0xe6: case 0xee: case 0xf6: case 0xfe:
        this.alu((op >> 3) & 7, this.fetch());
        this.ticks += 3;
        break;
      // RST
      case 0xc7: case 0xcf: case 0xd7: case 0xdf:
      case 0xe7: case 0xef: case 0xf7: case 0xff:
        this.push(this.pc);
        this.pc = op & 0x38;
        this.ticks += 7;
        break;
      // XTHL, PCHL, SPHL, XCHG
      case 0xe3: { // XTHL
        var lo = this.rb(this.sp), hi = this.rb(this.sp + 1);
        this.wb(this.sp, this.l); this.wb(this.sp + 1, this.h);
        this.l = lo; this.h = hi;
        this.ticks += 11;
        break;
      }
      case 0xe9: this.pc = this.hl(); break; // PCHL
      case 0xf9: this.sp = this.hl(); this.ticks += 1; break; // SPHL
      case 0xeb: { // XCHG
        var th = this.h, tl = this.l;
        this.h = this.d; this.l = this.e;
        this.d = th; this.e = tl;
        break;
      }
      case 0xf3: this.intEnable = false; break; // DI
      case 0xfb: this.intEnable = true; break; // EI
      case 0xd3: { var op1 = this.fetch(); this.io.out(op1, this.a); this.ticks += 6; break; } // OUT
      case 0xdb: { var op2 = this.fetch(); this.a = this.io.in(op2); this.ticks += 6; break; } // IN
      case 0x76: this.halted = true; break;
      default:
        break;
    }
  };

  // ---------- Железо автомата Space Invaders ----------

  function Machine() {
    this.mem = new Uint8Array(0x4000);
    this.mem.set(ROM, 0);
    this.shiftReg = 0;
    this.shiftOffset = 0;
    this.keys = { left: false, right: false, fire: false, start1: false, start2: false, coin: 0 };
    this.cpu = new CPU(this.mem, this);
  }

  Machine.prototype.reset = function () {
    for (var i = 0x2000; i < 0x4000; i++) this.mem[i] = 0;
    this.shiftReg = 0;
    this.shiftOffset = 0;
    this.cpu.reset();
  };

  Machine.prototype.in = function (port) {
    switch (port & 7) {
      case 0: // INP0 не используется в этой версии ROM
        return 0x00;
      case 1: // INP1: пульт первого игрока и монета
        return (this.keys.coin > 0 ? 0x01 : 0) |
          (this.keys.start2 ? 0x02 : 0) |
          (this.keys.start1 ? 0x04 : 0) |
          (this.keys.fire ? 0x10 : 0) |
          (this.keys.left ? 0x20 : 0) |
          (this.keys.right ? 0x40 : 0);
      case 2: // INP2: DIP-переключатели (3 жизни, бонус за 1500) и пульт второго игрока
        return 0x00;
      case 3: {
        var off = this.shiftOffset & 7;
        return ((this.shiftReg << off) >> 8) & 0xff;
      }
    }
    return 0xff;
  };

  Machine.prototype.out = function (port, val) {
    switch (port & 7) {
      case 2: this.shiftOffset = val & 7; break;
      case 4: this.shiftReg = ((val << 8) | ((this.shiftReg >> 8) & 0xff)) & 0xffff; break;
      default: break; // звук и сторожевой таймер не эмулируются
    }
  };

  // Один кадр: 33336 тактов (2 МГц / 60 Гц), прерывание в середине и в конце кадра.
  Machine.prototype.frame = function () {
    var cpu = this.cpu;
    var start = cpu.ticks;
    var half = start + 16668;
    var end = start + 33336;
    var guard = 0;
    while (cpu.ticks < half && guard++ < 100000) cpu.step();
    cpu.pending = 0xcf; // RST 1 — середина экрана
    cpu.step();
    guard = 0;
    while (cpu.ticks < end && guard++ < 100000) cpu.step();
    cpu.pending = 0xd7; // RST 2 — гашение луча
    cpu.step();
    if (this.keys.coin > 0) this.keys.coin--;
  };

  // ---------- Экран ----------

  var SCREEN_W = 224, SCREEN_H = 256;
  var BG = [5, 8, 14, 255];
  var COLORS = [
    [255, 92, 92, 255],   // верх: красная полоса (как на оверлее автомата)
    [244, 248, 252, 255], // середина: белая полоса
    [72, 246, 176, 255]   // низ: зелёная полоса
  ];

  function Renderer(canvas) {
    canvas.width = SCREEN_W;
    canvas.height = SCREEN_H;
    this.ctx = canvas.getContext('2d');
    this.image = this.ctx.createImageData(SCREEN_W, SCREEN_H);
    var d = this.image.data;
    for (var i = 0; i < d.length; i += 4) {
      d[i] = BG[0]; d[i + 1] = BG[1]; d[i + 2] = BG[2]; d[i + 3] = BG[3];
    }
  }

  Renderer.prototype.draw = function (mem) {
    var d = this.image.data;
    // Сначала гасим все пиксели.
    for (var i = 0; i < d.length; i += 4) {
      d[i] = BG[0]; d[i + 1] = BG[1]; d[i + 2] = BG[2]; d[i + 3] = 255;
    }
    // Видеопамять 0x2400..0x3FFF: байт = 8 пикселей по вертикали.
    // Экран повёрнут на 90°: строка памяти становится столбцом изображения.
    for (var off = 0; off < 0x1c00; off++) {
      var b = mem[0x2400 + off];
      if (!b) continue;
      var px = (off >> 5);          // 0..223 — столбец
      var u = (off & 31) * 8;       // 0..255 — вертикаль (снизу вверх)
      var col = px < 40 ? COLORS[0] : (px > 180 ? COLORS[2] : COLORS[1]);
      for (var bit = 0; bit < 8; bit++) {
        if ((b >> bit) & 1) {
          var py = 255 - (u + bit);
          var idx = (py * SCREEN_W + px) * 4;
          d[idx] = col[0]; d[idx + 1] = col[1]; d[idx + 2] = col[2]; d[idx + 3] = 255;
        }
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
  };

  // ---------- Публичный интерфейс ----------

  function create(canvas) {
    var machine = new Machine();
    var renderer = new Renderer(canvas);
    var running = false;
    var rafId = 0;
    var last = 0;
    var acc = 0;

    function draw() { renderer.draw(machine.mem); }

    function loop(now) {
      if (!running) return;
      rafId = global.requestAnimationFrame(loop);
      if (!last) last = now;
      acc += now - last;
      last = now;
      if (acc > 250) acc = 250; // не догоняем после паузы вкладки
      var frames = 0;
      while (acc >= 1000 / 60 && frames < 4) {
        machine.frame();
        acc -= 1000 / 60;
        frames++;
      }
      if (frames) draw();
    }

    draw();

    return {
      start: function () {
        if (running) return;
        running = true;
        last = 0;
        acc = 0;
        rafId = global.requestAnimationFrame(loop);
      },
      stop: function () {
        running = false;
        if (rafId) global.cancelAnimationFrame(rafId);
        rafId = 0;
      },
      reset: function () {
        machine.reset();
        draw();
      },
      setKey: function (name, down) {
        if (name === 'coin') { if (down) machine.keys.coin = 6; return; }
        if (machine.keys.hasOwnProperty(name)) machine.keys[name] = !!down;
      },
      pressCoin: function () { machine.keys.coin = 6; },
      render: draw,
      _machine: machine
    };
  }

  global.SpaceInvaders = { create: create };
})(window);

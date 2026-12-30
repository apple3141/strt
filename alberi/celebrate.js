/*
 * Alberi – celebrations: confetti for a solved puzzle and a big show for a
 * completed level.
 *
 * Both draw on one full-screen canvas that does not catch clicks. With the
 * system setting "reduce motion", there are no particles; the level window
 * still appears, without moving.
 */
(function (root) {
  'use strict';

  const CONFETTI_COLORS = ['#e8505b', '#f9c74f', '#43aa8b', '#577590', '#f3722c', '#9b5de5', '#00bbf9'];
  const GOLD_COLORS = ['#ffd700', '#ffb700', '#fff3a0', '#f9c74f', '#ffe066', '#ffffff'];

  let canvas = null;
  let context = null;
  let particles = [];
  let running = false;
  let lastFrame = 0;

  function reducedMotion() {
    return root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1001';
    document.body.appendChild(canvas);
    context = canvas.getContext('2d');
    resize();
    root.addEventListener('resize', resize);
  }

  function resize() {
    const ratio = root.devicePixelRatio || 1;
    canvas.width = root.innerWidth * ratio;
    canvas.height = root.innerHeight * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function pick(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  /** A paper strip that flutters down. */
  function addConfetti(x, y, angle, speed, colors) {
    particles.push({
      kind: 'paper',
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: random(6, 11),
      color: pick(colors),
      spin: random(0, Math.PI * 2),
      spinSpeed: random(-12, 12),
      flip: random(0, Math.PI * 2),
      flipSpeed: random(6, 14),
      life: random(2.4, 3.6),
      age: 0,
      drag: 1.6,
      gravity: 520,
    });
  }

  /** A glowing spark (for fireworks). */
  function addSpark(x, y, angle, speed, color) {
    particles.push({
      kind: 'spark',
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: random(2, 3.5),
      color: color,
      life: random(1.0, 1.6),
      age: 0,
      drag: 2.2,
      gravity: 160,
    });
  }

  function start() {
    if (running) return;
    running = true;
    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    context.clearRect(0, 0, root.innerWidth, root.innerHeight);
    particles = particles.filter(function (p) {
      p.age += dt;
      if (p.age >= p.life || p.y > root.innerHeight + 40) return false;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const fade = Math.min(1, (p.life - p.age) / 0.6);
      context.globalAlpha = fade;
      if (p.kind === 'paper') {
        p.spin += p.spinSpeed * dt;
        p.flip += p.flipSpeed * dt;
        context.save();
        context.translate(p.x, p.y);
        context.rotate(p.spin);
        context.scale(1, Math.cos(p.flip));
        context.fillStyle = p.color;
        context.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        context.restore();
      } else {
        context.fillStyle = p.color;
        context.shadowColor = p.color;
        context.shadowBlur = 8;
        context.beginPath();
        context.arc(p.x, p.y, p.size * fade, 0, Math.PI * 2);
        context.fill();
        context.shadowBlur = 0;
      }
      return true;
    });
    context.globalAlpha = 1;
    if (particles.length) {
      requestAnimationFrame(frame);
    } else {
      running = false;
    }
  }

  /** Confetti bursting upwards from an element (e.g. the board), or from the middle of the screen. */
  function confetti(element) {
    if (reducedMotion()) return;
    ensureCanvas();
    const box = element ? element.getBoundingClientRect() : null;
    const x = box ? box.left + box.width / 2 : root.innerWidth / 2;
    const y = box ? box.top + box.height / 3 : root.innerHeight / 2;
    for (let i = 0; i < 140; i++) {
      addConfetti(x + random(-30, 30), y, random(-Math.PI * 0.9, -Math.PI * 0.1), random(350, 850), CONFETTI_COLORS);
    }
    start();
  }

  /** One firework rocket bursting at (x, y). */
  function firework(x, y) {
    const colors = Math.random() < 0.6 ? GOLD_COLORS : CONFETTI_COLORS;
    const count = 60;
    for (let i = 0; i < count; i++) {
      addSpark(x, y, (i / count) * Math.PI * 2 + random(-0.05, 0.05), random(180, 330), pick(colors));
    }
  }

  let overlay = null;
  let showTimers = [];

  function addStyles() {
    if (document.getElementById('celebrate-styles')) return;
    const style = document.createElement('style');
    style.id = 'celebrate-styles';
    style.textContent = `
      .celebrate-overlay {
        position: fixed; inset: 0; z-index: 1000;
        display: flex; align-items: center; justify-content: center;
        background: radial-gradient(circle, rgba(40, 30, 0, 0.55), rgba(0, 0, 0, 0.75));
        animation: celebrate-fade 0.4s ease-out;
      }
      .celebrate-card {
        position: relative; overflow: hidden;
        max-width: 22rem; margin: 1rem; padding: 2rem 1.5rem 1.5rem;
        border-radius: 1rem; text-align: center; color: #3b2a00;
        background: linear-gradient(160deg, #fff8d6, #ffe58a 60%, #ffd23f);
        box-shadow: 0 0 0 4px #fff3b0, 0 0 60px 10px rgba(255, 215, 0, 0.65);
        animation: celebrate-pop 0.7s cubic-bezier(0.2, 1.6, 0.4, 1);
      }
      .celebrate-rays {
        position: absolute; left: 50%; top: 4.2rem; width: 30rem; height: 30rem;
        margin: -15rem 0 0 -15rem; pointer-events: none; opacity: 0.45;
        background: repeating-conic-gradient(#fff 0deg 10deg, transparent 10deg 20deg);
        -webkit-mask-image: radial-gradient(circle, #000 15%, transparent 60%);
        mask-image: radial-gradient(circle, #000 15%, transparent 60%);
        animation: celebrate-spin 12s linear infinite;
      }
      .celebrate-medal {
        position: relative; font-size: 5rem; line-height: 1;
        animation: celebrate-medal 1.1s ease-out, celebrate-bob 2.4s ease-in-out 1.1s infinite;
      }
      .celebrate-card h2 { position: relative; margin: 0.75rem 0 0.25rem; font-size: 1.6rem; }
      .celebrate-card p { position: relative; margin: 0 0 1rem; }
      .celebrate-card button {
        position: relative; font-size: 1rem; padding: 0.5rem 1.4rem; cursor: pointer;
        border: 0; border-radius: 2rem; background: #3b2a00; color: #fff;
      }
      @keyframes celebrate-fade { from { opacity: 0; } }
      @keyframes celebrate-pop { from { transform: scale(0.3) rotate(-8deg); opacity: 0; } }
      @keyframes celebrate-spin { to { transform: rotate(360deg); } }
      @keyframes celebrate-medal {
        0% { transform: scale(0) rotateY(0deg); }
        60% { transform: scale(1.35) rotateY(540deg); }
        100% { transform: scale(1) rotateY(720deg); }
      }
      @keyframes celebrate-bob { 50% { transform: translateY(-6px) scale(1.05); } }
      @media (prefers-reduced-motion: reduce) {
        .celebrate-overlay, .celebrate-card, .celebrate-rays, .celebrate-medal { animation: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function closeShow() {
    showTimers.forEach(clearTimeout);
    showTimers = [];
    if (overlay) overlay.remove();
    overlay = null;
  }

  /**
   * The big show for a completed level: a golden window with a spinning medal,
   * fireworks and a rain of golden confetti for a few seconds.
   * `options`: { medal, title, text, button }.
   */
  function levelComplete(options) {
    closeShow();
    addStyles();
    overlay = document.createElement('div');
    overlay.className = 'celebrate-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    const card = document.createElement('div');
    card.className = 'celebrate-card';
    const rays = document.createElement('div');
    rays.className = 'celebrate-rays';
    const medal = document.createElement('div');
    medal.className = 'celebrate-medal';
    medal.textContent = options.medal || '🥇';
    const title = document.createElement('h2');
    title.textContent = options.title;
    const text = document.createElement('p');
    text.textContent = options.text || '';
    const button = document.createElement('button');
    button.textContent = options.button || 'Continue';
    card.append(rays, medal, title, text, button);
    overlay.appendChild(card);
    overlay.setAttribute('aria-label', options.title);
    document.body.appendChild(overlay);
    button.focus();
    button.addEventListener('click', closeShow);
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) closeShow();
    });
    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeShow();
    });

    if (reducedMotion()) return;
    ensureCanvas();
    const width = root.innerWidth;
    const height = root.innerHeight;
    // Two cannons from the lower corners …
    for (let i = 0; i < 120; i++) {
      addConfetti(0, height, random(-Math.PI * 0.45, -Math.PI * 0.2), random(600, 1100), GOLD_COLORS);
      addConfetti(width, height, random(-Math.PI * 0.8, -Math.PI * 0.55), random(600, 1100), GOLD_COLORS);
    }
    start();
    // … then fireworks and golden rain for about four seconds.
    for (let t = 300; t < 4200; t += 350) {
      showTimers.push(setTimeout(function () {
        firework(random(width * 0.15, width * 0.85), random(height * 0.12, height * 0.45));
        for (let i = 0; i < 25; i++) {
          addConfetti(random(0, width), -10, Math.PI / 2, random(40, 140), GOLD_COLORS);
        }
        start();
      }, t));
    }
  }

  root.Celebrate = { confetti: confetti, levelComplete: levelComplete };
})(this);

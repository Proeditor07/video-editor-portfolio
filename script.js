(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cursorCtl = { pause() {}, resume() {} }; // filled in by the custom cursor below

  /* Confetti: small paper pieces that burst out around an element */
  const CONFETTI_COLORS = ["#e5232e", "#ffc42e", "#161a2e", "#6fd3a8", "#ffffff"];
  const burst = (el, { count = 26, power = 1 } = {}) => {
    if (reduceMotion) return;
    const r = el.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const piece = document.createElement("span");
      piece.className = "confetti-piece";
      const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      piece.style.background = color;
      if (color === "#ffffff") piece.style.boxShadow = "0 0 0 1px #dfe1e7";
      const size = 5 + Math.random() * 6;
      piece.style.width = `${size}px`;
      piece.style.height = `${size * (Math.random() < 0.5 ? 1.6 : 0.6)}px`;
      if (Math.random() < 0.3) piece.style.borderRadius = "50%";
      // start somewhere along the button's edge
      const sx = r.left + Math.random() * r.width;
      const sy = r.top + Math.random() * r.height;
      piece.style.left = `${sx}px`;
      piece.style.top = `${sy}px`;
      document.body.appendChild(piece);

      const angle = Math.atan2(sy - (r.top + r.height / 2), sx - (r.left + r.width / 2)) + (Math.random() - 0.5) * 1.2;
      const speed = (60 + Math.random() * 90) * power;
      const dx = Math.cos(angle) * speed;
      const dy = Math.sin(angle) * speed - 30 * power;
      const spin = (Math.random() - 0.5) * 720;
      const fall = 50 * power;
      const frames = [];
      for (let f = 0; f <= 10; f++) {
        const t = f / 10;
        frames.push({
          transform: `translate(${dx * t}px, ${dy * t + fall * t * t}px) rotate(${spin * t}deg)`,
          opacity: t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35,
        });
      }
      piece.animate(frames, { duration: 750 + Math.random() * 450 * power, easing: "cubic-bezier(.2,.7,.4,1)", fill: "forwards" })
        .finished.then(() => piece.remove());
    }
  };

  /* Eased scroll to a section. The browser's own smooth scroll feels stiff and
     linear on phones, so this eases in, glides, and settles gently. It aims at
     the section afresh each frame (so late-loading images can't throw it off)
     and stops the moment the visitor touches or scrolls the page themselves. */
  /* The curve for section scrolls, cubic-bezier(.42, 0, 0, 1): it picks up
     gently, travels, then spends its last stretch easing in slow motion, so
     the page drifts the final few pixels into place instead of stopping dead. */
  const bezier = (x1, y1, x2, y2) => {
    const at = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
    const slope = (a, b, t) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a;
    return (x) => {
      if (x <= 0 || x >= 1) return Math.min(1, Math.max(0, x));
      let t = x;
      for (let i = 0; i < 8; i++) {
        const d = slope(x1, x2, t);
        if (Math.abs(d) < 1e-6) break;
        t -= (at(x1, x2, t) - x) / d;
      }
      if (!(t >= 0 && t <= 1) || Math.abs(at(x1, x2, t) - x) > 1e-4) { // fall back to halving
        let lo = 0, hi = 1;
        for (let i = 0; i < 30; i++) { t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
      }
      return at(y1, y2, t);
    };
  };
  const arrive = bezier(0.42, 0, 0, 1);

  let scrollRun = 0;
  let stopGlide = () => {};
  const scrollToSection = (el) => {
    stopGlide();
    const root = document.documentElement;
    const offset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const destination = () =>
      Math.min(el.getBoundingClientRect().top + window.scrollY - offset, root.scrollHeight - window.innerHeight);
    if (reduceMotion) { window.scrollTo(0, destination()); return 0; }
    const run = ++scrollRun;
    const start = window.scrollY;
    const distance = Math.abs(destination() - start);
    const duration = Math.min(2300, Math.max(1300, 1100 + distance * 0.22));
    const ease = arrive;
    const stop = () => { scrollRun++; };
    const cleanup = () => {
      root.style.scrollBehavior = "";
      ["wheel", "touchstart", "keydown"].forEach((t) => window.removeEventListener(t, stop));
    };
    root.style.scrollBehavior = "auto";
    ["wheel", "touchstart", "keydown"].forEach((t) => window.addEventListener(t, stop, { passive: true }));
    const t0 = performance.now();
    const frame = (now) => {
      if (run !== scrollRun) { cleanup(); return; }
      const t = Math.min(1, (now - t0) / duration);
      window.scrollTo(0, start + (destination() - start) * ease(t));
      if (t < 1) requestAnimationFrame(frame);
      else { scrollRun++; cleanup(); }
    };
    requestAnimationFrame(frame);
    return duration;
  };

  /* Smooth, weighty wheel scrolling (mouse and trackpad), like the Lenis setup on
     grow-co.net: each wheel step moves a target, and the page glides after it,
     covering 10% of the gap every 60th of a second, so it eases out and settles
     softly. The page still scrolls natively underneath, so the scrollbar,
     keyboard, find-in-page and everything that watches the scroll keep working.
     Touch scrolling stays native (phones already have momentum), as do wheel
     gestures over anything that scrolls on its own: the Shorts shelf, the review
     slider, text boxes, an open video player. */
  if (!reduceMotion) {
    const root = document.documentElement;
    const LAMBDA = 0.1 * 60; // Lenis's lerp 0.1, made frame-rate independent
    let target = 0, current = 0, gliding = false, last = 0;
    const maxScroll = () => root.scrollHeight - window.innerHeight;
    const scrollsItself = (el, dx, dy) => {
      for (; el && el !== document.body && el !== root; el = el.parentElement) {
        const cs = getComputedStyle(el);
        if (dy && /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1) {
          if ((dy > 0 && el.scrollTop + el.clientHeight < el.scrollHeight - 1) || (dy < 0 && el.scrollTop > 0)) return true;
        }
        if (dx && /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) return true;
      }
      return false;
    };
    const finish = () => { gliding = false; root.style.scrollBehavior = ""; };
    stopGlide = finish;
    const frame = (now) => {
      if (!gliding) return;
      // Someone else moved the page (scrollbar, keys, a link): hand over to them
      if (Math.abs(window.scrollY - Math.round(current)) > 2) { finish(); return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      target = Math.min(Math.max(target, 0), maxScroll());
      current += (target - current) * (1 - Math.exp(-LAMBDA * dt));
      if (Math.abs(target - current) < 0.5) current = target;
      window.scrollTo(0, current);
      if (current === target) finish();
      else requestAnimationFrame(frame);
    };
    window.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const dx = e.deltaX * unit, dy = e.deltaY * unit;
      if (Math.abs(dx) > Math.abs(dy) || scrollsItself(e.target, dx, dy)) return;
      e.preventDefault();
      if (!gliding) {
        current = target = window.scrollY;
        gliding = true;
        last = performance.now();
        root.style.scrollBehavior = "auto";
        requestAnimationFrame(frame);
      }
      target = Math.min(Math.max(target + dy, 0), maxScroll());
    }, { passive: false });
  }

  /* In-page links (nav, hero buttons): smooth scroll straight away, every time,
     even when the address already ends in that section's name */
  document.querySelectorAll('a[href^="#"]:not(.service-link)').forEach((link) => {
    const target = link.getAttribute("href").length > 1 && document.querySelector(link.getAttribute("href"));
    if (!target) return;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      scrollToSection(target);
      history.replaceState(null, "", link.getAttribute("href"));
    });
  });

  /* Header border once the page scrolls */
  const header = document.querySelector(".site-header");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* Mobile menu */
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.getElementById("site-nav");
  const setMenu = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
  };
  toggle.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });

  /* Nav dot: a small hand-drawn red dot under the link of the section in view.
     It slides along under the links as the page scrolls, squashing a little
     as it travels. Desktop nav only; hidden over the hero and the contact form. */
  {
    const links = [...nav.querySelectorAll("a:not(.btn)")];
    const dot = document.createElement("span");
    dot.className = "nav-dot";
    dot.setAttribute("aria-hidden", "true");
    dot.innerHTML = '<svg viewBox="0 0 12 12"><path d="M6.4 1.2c2.5.1 4.6 2.2 4.4 4.9-.2 2.9-2.5 4.8-5.2 4.6C3.1 10.5 1.1 8.4 1.3 5.7 1.4 3.1 3.7 1 6.4 1.2Z"/></svg>';
    nav.appendChild(dot);
    // The link marked as the current page wins (Results on the case studies page)
    const fixed = links.find((a) => a.getAttribute("aria-current") === "page");
    const targets = links.map((a) => {
      const hash = a.getAttribute("href").split("#")[1];
      return hash ? document.getElementById(hash) : null;
    });
    let current = null, placed = false;
    const place = (link) => {
      const collapsed = getComputedStyle(toggle).display !== "none";
      if (!link || collapsed) { dot.classList.remove("is-on"); current = null; return; }
      const x = link.offsetLeft + link.offsetWidth / 2;
      const y = link.offsetTop + link.offsetHeight + 5;
      if (link !== current && placed && current && !reduceMotion) {
        dot.firstChild.animate(
          [{ transform: "scale(1)" }, { transform: "scale(1.9, .7)" }, { transform: "scale(1)" }],
          { duration: 620, easing: "cubic-bezier(.65, 0, .35, 1)" }
        );
      }
      dot.style.transform = `translate(${x}px, ${y}px)`;
      // First placement jumps straight there; after that it glides
      if (!placed) { dot.getBoundingClientRect(); dot.classList.add("is-ready"); placed = true; }
      dot.classList.add("is-on");
      current = link;
    };
    const spy = () => {
      if (fixed) return place(fixed);
      const line = window.innerHeight * 0.4;
      let hit = null;
      targets.forEach((t, i) => {
        if (!t) return;
        const r = t.getBoundingClientRect();
        if (r.top <= line && r.bottom > line) hit = links[i];
      });
      place(hit);
    };
    let queued = false;
    const queue = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; spy(); }); } };
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", () => { current = null; queue(); });
    if (document.fonts) document.fonts.ready.then(() => { current = null; spy(); });
    spy();
  }

  /* Work filters */
  const filters = document.querySelectorAll(".filter");
  const items = document.querySelectorAll(".work-item");
  const workSection = document.getElementById("work");
  const workGrid = document.querySelector(".work-grid");
  const shortsShelf = document.querySelector(".shorts");
  let revealDelay = 0; // set by the service cards so the reveal waits for the scroll
  filters.forEach((btn) => {
    btn.addEventListener("click", () => {
      const wait = revealDelay;
      revealDelay = 0;
      const cat = btn.dataset.filter;
      filters.forEach((b) => {
        const on = b === btn;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", String(on));
      });
      items.forEach((item) => { item.hidden = cat !== "all" && item.dataset.cat !== cat; });
      workSection.dataset.view = cat;
      workGrid.hidden = cat === "short";
      shortsShelf.hidden = cat === "long";
      shortsShelf.querySelector(".shorts-row").scrollLeft = 0;
      // The videos that stay come back in with a soft blur, one after another
      const shown = [...items].filter((item) => !item.hidden);
      shown.forEach((item, i) => {
        item.classList.add("is-in");
        item.style.removeProperty("--d");
        if (reduceMotion || !item.animate) return;
        item.getAnimations().forEach((a) => a.cancel());
        item.animate(
          [
            { opacity: 0, filter: "blur(10px)", transform: "translateY(14px) scale(.98)" },
            { opacity: 1, filter: "blur(0)", transform: "none" },
          ],
          { duration: 520, delay: wait + i * 60, easing: "cubic-bezier(.2, .7, .2, 1)", fill: "backwards" }
        );
      });
    });
  });

  /* Recent edits: each row rises in as it scrolls into view, its videos
     a beat apart from left to right */
  if (workSection && !reduceMotion && "IntersectionObserver" in window) {
    workSection.classList.add("will-reveal");
    const shortItems = [...document.querySelectorAll(".short-item")];
    const rowIo = new IntersectionObserver((entries) => {
      const arriving = entries.filter((e) => e.isIntersecting).map((e) => e.target);
      // The Shorts shelf comes in as one row, including cards still off to the side on phones
      if (arriving.some((item) => item.classList.contains("short-item"))) {
        shortItems.forEach((item) => { if (!item.classList.contains("is-in") && !arriving.includes(item)) arriving.push(item); });
      }
      if (!arriving.length) return;
      const rows = new Map();
      arriving.forEach((item) => {
        const top = item.offsetTop;
        if (!rows.has(top)) rows.set(top, []);
        rows.get(top).push(item);
      });
      [...rows.keys()].sort((a, b) => a - b).forEach((top, r) => {
        rows.get(top).sort((a, b) => a.offsetLeft - b.offsetLeft).forEach((item, k) => {
          item.style.setProperty("--d", `${r * 180 + k * 110}ms`);
          item.classList.add("is-in");
          rowIo.unobserve(item);
        });
      });
    }, { threshold: 0.2, rootMargin: "0px 0px -8% 0px" });
    items.forEach((item) => rowIo.observe(item));
  }

  /* Service cards: hovering pops the card (CSS); clicking jumps to Recent edits
     with that filter on */
  document.querySelectorAll(".service-link").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      // Start the glide first, then hold the blur reveal until it has nearly arrived
      const glide = scrollToSection(document.getElementById("work"));
      revealDelay = Math.max(0, glide - 250);
      document.querySelector(`.filter[data-filter="${link.dataset.show}"]`).click();
      history.replaceState(null, "", "#work");
    });
  });

  /* Video reviews slider */
  const vr = document.querySelector(".vreviews");
  if (vr) {
    const track = vr.querySelector(".vr-track");
    const slides = [...vr.querySelectorAll(".vr-slide")];
    const dots = [...vr.querySelectorAll(".vr-dots button")];
    const prev = vr.querySelector(".vr-prev");
    const next = vr.querySelector(".vr-next");
    let current = 0;
    const show = (i) => {
      current = Math.max(0, Math.min(slides.length - 1, i));
      slides.forEach((s, k) => { if (k !== current) s.querySelector("video").pause(); });
      track.scrollTo({ left: current * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
      update();
    };
    const update = () => {
      dots.forEach((d, k) => d.setAttribute("aria-current", String(k === current)));
      prev.disabled = current === 0;
      next.disabled = current === slides.length - 1;
    };
    prev.addEventListener("click", () => show(current - 1));
    next.addEventListener("click", () => show(current + 1));
    dots.forEach((d, k) => d.addEventListener("click", () => show(k)));
    vr.addEventListener("keydown", (e) => {
      if (e.target.closest(".vr-frame")) return;
      if (e.key === "ArrowLeft") { e.preventDefault(); show(current - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); show(current + 1); }
    });
    // Swiping on touch screens moves the track: keep the dots and arrows in step
    let settle;
    track.addEventListener("scroll", () => {
      clearTimeout(settle);
      settle = setTimeout(() => {
        const i = Math.round(track.scrollLeft / track.clientWidth);
        if (i !== current) {
          slides[current].querySelector("video").pause();
          current = i;
          update();
        }
      }, 120);
    }, { passive: true });
    // The big play button pops like the ones on the work cards: 1.5 s after the
    // reviews scroll into view, 6 s later, 6 s after that, then every 12 s.
    // The arrows get a similar nudge on their own timer (below).
    if (!reduceMotion && "IntersectionObserver" in window) {
      let popTimer;
      const popPlay = () => {
        if (document.hidden) return;
        const frame = slides[current].querySelector(".vr-frame");
        const btn = frame.querySelector(".vr-play");
        if (frame.classList.contains("is-started") || btn.matches(":hover")) return;
        btn.classList.remove("is-pop");
        void btn.offsetWidth;
        btn.classList.add("is-pop");
      };
      vr.querySelectorAll(".vr-play").forEach((b) => b.addEventListener("animationend", (e) => {
        if (e.target === b) b.classList.remove("is-pop");
      }));
      // The arrows wiggle toward where they go: 10.5 s in, then halfway between the
      // play button pops (19.5 s, 31.5 s, ...) so the two never move together
      const arrows = [prev, next];
      let wiggleTimer;
      const wiggle = () => {
        if (document.hidden) return;
        arrows.forEach((a) => {
          if (a.disabled || a.matches(":hover")) return;
          a.classList.remove("is-wiggle");
          void a.offsetWidth;
          a.classList.add("is-wiggle");
        });
      };
      arrows.forEach((a) => a.addEventListener("animationend", (e) => {
        if (e.target === a) a.classList.remove("is-wiggle");
      }));
      // Runs fn after each wait in turn, then keeps repeating the last wait
      const every = (gaps, fn, setTimer) => {
        setTimer(setTimeout(() => { fn(); every(gaps.length > 1 ? gaps.slice(1) : gaps, fn, setTimer); }, gaps[0]));
      };
      new IntersectionObserver(([entry]) => {
        clearTimeout(popTimer); clearTimeout(wiggleTimer);
        if (!entry.isIntersecting) return;
        every([1500, 6000, 6000, 12000], popPlay, (t) => (popTimer = t));
        every([10500, 9000, 12000], wiggle, (t) => (wiggleTimer = t));
      }, { threshold: 0.6 }).observe(track);
    }
    // Big play button first, then our own controls. The browser's built-in
    // controls always show the system cursor, so these replace them and the
    // hand-drawn cursor works on them like everywhere else.
    const ICONS = {
      play: '<path class="fill" d="M8 5.2v13.6L19.2 12z"/>',
      pause: '<path class="fill" d="M6.8 5h3.6v14H6.8zM13.6 5h3.6v14h-3.6z"/>',
      sound: '<path class="fill" d="M3.5 9.3h3.8L12 5.2v13.6l-4.7-4.1H3.5z"/><path d="M15.4 9.2a4 4 0 0 1 0 5.6M18 6.6a7.6 7.6 0 0 1 0 10.8"/>',
      muted: '<path class="fill" d="M3.5 9.3h3.8L12 5.2v13.6l-4.7-4.1H3.5z"/><path d="M15.6 9.6l4.8 4.8M20.4 9.6l-4.8 4.8"/>',
      full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
      exit: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
    };
    const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
    const clock = (s) => {
      s = Math.max(0, Math.floor(s || 0));
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    };
    const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;

    slides.forEach((s) => {
      const video = s.querySelector("video");
      const frame = s.querySelector(".vr-frame");
      const bar = document.createElement("div");
      bar.className = "vr-bar";
      bar.innerHTML = `
        <button type="button" class="vr-btn vr-toggle"></button>
        <span class="vr-time">0:00 / 0:00</span>
        <div class="vr-seek" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><span class="vr-fill"></span></div>
        <button type="button" class="vr-btn vr-mute"></button>
        <button type="button" class="vr-btn vr-full"></button>`;
      frame.append(bar);
      const toggle = bar.querySelector(".vr-toggle");
      const time = bar.querySelector(".vr-time");
      const seek = bar.querySelector(".vr-seek");
      const fill = bar.querySelector(".vr-fill");
      const mute = bar.querySelector(".vr-mute");
      const full = bar.querySelector(".vr-full");

      const paintPlay = () => {
        toggle.innerHTML = icon(video.paused ? "play" : "pause");
        toggle.setAttribute("aria-label", video.paused ? "Play" : "Pause");
      };
      const paintMute = () => {
        mute.innerHTML = icon(video.muted ? "muted" : "sound");
        mute.setAttribute("aria-label", video.muted ? "Turn sound on" : "Mute");
      };
      const paintFull = () => {
        const on = fsElement() === frame;
        full.innerHTML = icon(on ? "exit" : "full");
        full.setAttribute("aria-label", on ? "Exit full screen" : "Full screen");
      };
      const paintTime = () => {
        const d = video.duration || 0;
        fill.style.width = d ? `${(video.currentTime / d) * 100}%` : "0%";
        time.textContent = `${clock(video.currentTime)} / ${clock(d)}`;
        seek.setAttribute("aria-valuemax", String(Math.floor(d)));
        seek.setAttribute("aria-valuenow", String(Math.floor(video.currentTime)));
        seek.setAttribute("aria-valuetext", `${clock(video.currentTime)} of ${clock(d)}`);
      };
      paintPlay(); paintMute(); paintFull();

      // Keep the progress bar gliding while it plays (timeupdate alone is jumpy)
      let raf = 0;
      const loop = () => { paintTime(); raf = requestAnimationFrame(loop); };
      video.addEventListener("play", () => { paintPlay(); cancelAnimationFrame(raf); loop(); wake(); });
      video.addEventListener("pause", () => { paintPlay(); cancelAnimationFrame(raf); paintTime(); frame.classList.remove("is-idle"); });
      video.addEventListener("ended", () => { frame.classList.remove("is-idle"); });
      ["loadedmetadata", "timeupdate", "seeked"].forEach((t) => video.addEventListener(t, paintTime));
      video.addEventListener("volumechange", paintMute);

      const playPause = () => (video.paused ? video.play().catch(() => {}) : video.pause());
      s.querySelector(".vr-play").addEventListener("click", () => {
        frame.classList.add("is-started");
        video.play().catch(() => {});
        toggle.focus({ preventScroll: true });
      });
      toggle.addEventListener("click", playPause);
      video.addEventListener("click", () => { if (frame.classList.contains("is-started")) playPause(); });
      mute.addEventListener("click", () => { video.muted = !video.muted; });

      full.addEventListener("click", () => {
        if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else if (frame.requestFullscreen) frame.requestFullscreen().catch(() => {});
        else if (frame.webkitRequestFullscreen) frame.webkitRequestFullscreen();
        else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen(); // iPhone
      });
      ["fullscreenchange", "webkitfullscreenchange"].forEach((t) => document.addEventListener(t, paintFull));

      // Seek by clicking or dragging along the bar, or with the arrow keys
      const seekTo = (clientX) => {
        const r = seek.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
        if (video.duration) { video.currentTime = ratio * video.duration; paintTime(); }
      };
      seek.addEventListener("pointerdown", (e) => {
        try { seek.setPointerCapture(e.pointerId); } catch {}
        seek.classList.add("is-dragging");
        seekTo(e.clientX);
      });
      seek.addEventListener("pointermove", (e) => { if (seek.hasPointerCapture(e.pointerId)) seekTo(e.clientX); });
      const endDrag = () => seek.classList.remove("is-dragging");
      seek.addEventListener("pointerup", endDrag);
      seek.addEventListener("pointercancel", endDrag);
      seek.addEventListener("keydown", (e) => {
        const steps = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 };
        if (e.key in steps) video.currentTime = Math.min(video.duration || 0, Math.max(0, video.currentTime + steps[e.key]));
        else if (e.key === "Home") video.currentTime = 0;
        else if (e.key === "End") video.currentTime = video.duration || 0;
        else return;
        e.preventDefault();
        paintTime();
      });

      // While it plays, the controls tuck away after a moment without movement
      let idle;
      const wake = () => {
        frame.classList.remove("is-idle");
        clearTimeout(idle);
        idle = setTimeout(() => { if (!video.paused) frame.classList.add("is-idle"); }, 2500);
      };
      ["pointermove", "pointerdown", "keydown"].forEach((t) => frame.addEventListener(t, wake, { passive: true }));
    });
    // Only one review plays at a time
    slides.forEach((s) => s.querySelector("video").addEventListener("play", (e) => {
      slides.forEach((o) => { const v = o.querySelector("video"); if (v !== e.target) v.pause(); });
    }));
    update();
  }

  /* Video player */
  const player = document.getElementById("player");
  const frame = player.querySelector(".player-frame");
  const title = document.getElementById("player-title");
  let lastTrigger = null;

  // Inside an embedding frame (like a claude.ai artifact) YouTube players are blocked,
  // so the thumbnails stay plain links to YouTube there.
  const canEmbed = window.self === window.top;
  document.querySelectorAll("[data-video]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      if (!canEmbed) return;
      e.preventDefault();
      lastTrigger = btn;
      title.textContent = btn.dataset.title;
      player.classList.toggle("is-vertical", btn.hasAttribute("data-vertical"));
      const iframe = document.createElement("iframe");
      iframe.src = `https://www.youtube-nocookie.com/embed/${btn.dataset.video}?autoplay=1&rel=0`;
      iframe.title = btn.dataset.title;
      iframe.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      iframe.allowFullscreen = true;
      frame.replaceChildren(iframe);
      player.showModal();
      cursorCtl.pause();
    });
  });
  const closePlayer = () => player.open && player.close();
  player.querySelector("[data-close]").addEventListener("click", closePlayer);
  player.addEventListener("click", (e) => { if (e.target === player) closePlayer(); });
  player.addEventListener("close", () => {
    cursorCtl.resume();
    frame.replaceChildren();
    if (lastTrigger) lastTrigger.focus();
  });

  /* Channels strip: endless drift, pauses on hover, arrows skip one channel */
  const marqueeWrap = document.querySelector("[data-marquee]");
  if (marqueeWrap) {
    const track = marqueeWrap.querySelector(".marquee-track");
    const list = track.querySelector(".client-list");
    const copy = list.cloneNode(true);
    copy.setAttribute("aria-hidden", "true");
    copy.querySelectorAll("a").forEach((a) => a.setAttribute("tabindex", "-1"));
    track.appendChild(copy);

    const SPEED = reduceMotion ? 0 : 45; // px per second
    let offset = 0;
    let paused = false;
    let nudge = null; // { from, to, start, duration }
    let last = performance.now();
    const loopWidth = () => list.getBoundingClientRect().width;
    const wrap = (v) => { const w = loopWidth(); return ((v % w) + w) % w; };

    const tick = (now) => {
      const dt = Math.min(now - last, 64) / 1000;
      last = now;
      if (nudge) {
        const t = Math.min((now - nudge.start) / nudge.duration, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        offset = nudge.from + (nudge.to - nudge.from) * eased;
        if (t === 1) { offset = wrap(offset); nudge = null; }
      } else if (!paused) {
        offset = wrap(offset + SPEED * dt);
      }
      track.style.transform = `translateX(${-wrap(offset)}px)`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    const setPaused = (v) => { paused = v; };
    marqueeWrap.addEventListener("mouseenter", () => setPaused(true));
    marqueeWrap.addEventListener("mouseleave", () => {
      setPaused(false);
      marqueeWrap.classList.remove("near-prev", "near-next");
    });
    marqueeWrap.addEventListener("focusin", () => setPaused(true));
    marqueeWrap.addEventListener("focusout", (e) => {
      if (!marqueeWrap.contains(e.relatedTarget)) setPaused(false);
    });

    // Show an arrow at half strength when the pointer is near that edge
    marqueeWrap.addEventListener("mousemove", (e) => {
      const r = marqueeWrap.getBoundingClientRect();
      const zone = Math.max(140, r.width * 0.16);
      marqueeWrap.classList.toggle("near-prev", e.clientX - r.left < zone);
      marqueeWrap.classList.toggle("near-next", r.right - e.clientX < zone);
    });

    marqueeWrap.querySelectorAll(".marquee-arrow").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = list.querySelector("li").getBoundingClientRect().width;
        const from = nudge ? nudge.to : offset;
        nudge = { from, to: from + step * Number(btn.dataset.dir), start: performance.now(), duration: reduceMotion ? 1 : 480 };
      });
    });
  }

  /* Case studies: as each card scrolls into view its subscriber line draws in
     (CSS) and its numbers count up on the same slow-arrival curve as the line.
     The totals above the cards count up from zero when they appear. */
  const cases = document.querySelector(".cases");
  if (cases) {
    const fmt = (v, kind) => {
      if (kind === "M" || v >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
      if (kind === "K" || v >= 1e4) { const k = v / 1000; return `${k >= 100 ? Math.round(k) : k.toFixed(1).replace(/\.0$/, "")}K`; }
      return String(Math.round(v));
    };
    const countUp = (el, delay) => {
      const to = +el.dataset.to, from = +(el.dataset.from || 0), kind = el.dataset.format;
      const final = fmt(to, kind);
      if (reduceMotion) { el.textContent = final; return; }
      el.textContent = fmt(from, kind);
      const dur = 2200;
      setTimeout(() => {
        const t0 = performance.now();
        const tick = (now) => {
          const t = Math.min(1, (now - t0) / dur);
          el.textContent = t < 1 ? fmt(from + (to - from) * arrive(t), kind) : final;
          if (t < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, delay);
    };
    if (!reduceMotion && "IntersectionObserver" in window) {
      cases.classList.add("will-reveal");
      const cards = [...cases.querySelectorAll(".case")];
      // Hide each line behind a dash as long as itself, and park the end dot on the start dot
      const lines = cards.map((card) => {
        const line = card.querySelector(".case-line");
        const dot = card.querySelector(".case-dot-end");
        const len = line.getTotalLength();
        line.style.strokeDasharray = `${len} ${len}`;
        line.style.strokeDashoffset = len;
        const start = line.getPointAtLength(0);
        dot.setAttribute("cx", start.x); dot.setAttribute("cy", start.y);
        return { line, dot, len };
      });
      cards.forEach((card, i) => {
        card.style.setProperty("--d", `${i * 180}ms`);
        card.querySelectorAll(".case-num[data-from]").forEach((n) => { n.textContent = fmt(+n.dataset.from); });
      });
      // Draw a card's line from its start point to its end point, the dot on the tip
      // and the subscriber number counting up in step with it
      const drawCard = (card, i) => {
        const { line, dot, len } = lines[i];
        const num = card.querySelector(".case-num[data-from]");
        const from = +num.dataset.from, to = +num.dataset.to;
        const dur = 2200;
        card.classList.add("is-drawing");
        const t0 = performance.now();
        const tick = (now) => {
          const t = Math.min(1, (now - t0) / dur), e = arrive(t);
          line.style.strokeDashoffset = len * (1 - e);
          const pt = line.getPointAtLength(len * e);
          dot.setAttribute("cx", pt.x); dot.setAttribute("cy", pt.y);
          num.textContent = t < 1 ? fmt(from + (to - from) * e) : fmt(to);
          if (t < 1) requestAnimationFrame(tick);
          else { card.classList.remove("is-drawing"); card.classList.add("is-drawn"); line.style.strokeDasharray = "none"; }
        };
        requestAnimationFrame(tick);
      };
      const totals = [...cases.querySelectorAll(".cases-total .case-num")];
      totals.forEach((n) => { n.textContent = fmt(0, n.dataset.format); });
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          io.unobserve(entry.target);
          if (entry.target.classList.contains("cases-total")) {
            totals.forEach((n, i) => countUp(n, i * 150));
            return;
          }
          const card = entry.target, i = cards.indexOf(card);
          card.classList.add("is-in");
          setTimeout(() => drawCard(card, i), i * 180 + 350);
        });
      }, { threshold: 0.15 });
      cards.forEach((c) => io.observe(c));
      io.observe(cases.querySelector(".cases-total"));
    }
  }

  /* Brands: the yellow swash draws under the title, then the cards rise in turn */
  const brands = document.querySelector(".brands");
  if (brands && !reduceMotion && "IntersectionObserver" in window) {
    brands.classList.add("will-reveal");
    brands.querySelectorAll(".brand").forEach((b, i) => b.style.setProperty("--d", `${250 + i * 110}ms`));
    const bio = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      bio.disconnect();
      brands.classList.add("is-in");
    }, { threshold: 0.3 });
    bio.observe(brands);
  }

  /* Stats: every digit is a reel that rolls up to its value, all at the same time */
  const statsBox = document.querySelector(".stats");
  const statEls = [...document.querySelectorAll("[data-count]")];
  if (statsBox && !reduceMotion && "IntersectionObserver" in window) {
    statEls.forEach((el) => {
      const value = el.dataset.count;
      const suffix = el.dataset.suffix || "";
      el.setAttribute("aria-label", value + suffix);
      el.textContent = "";
      [...value].forEach((d) => {
        const digit = document.createElement("span");
        digit.className = "digit";
        digit.setAttribute("aria-hidden", "true");
        const reel = document.createElement("span");
        reel.className = "digit-reel";
        for (let n = 0; n <= 9; n++) {
          const s = document.createElement("span");
          s.textContent = n;
          reel.appendChild(s);
        }
        reel.dataset.target = d;
        digit.appendChild(reel);
        el.appendChild(digit);
      });
      if (suffix) {
        const s = document.createElement("span");
        s.setAttribute("aria-hidden", "true");
        s.textContent = suffix;
        el.appendChild(s);
      }
    });
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      statsBox.querySelectorAll(".digit-reel").forEach((reel) => {
        reel.style.transform = `translateY(-${reel.dataset.target * 10}%)`;
      });
    }, { threshold: 0.5 });
    io.observe(statsBox);
  }

  /* Reviews: split each quote into visual lines so the highlighter can run line by line */
  const quoteTexts = [...document.querySelectorAll(".quote blockquote p")];
  quoteTexts.forEach((p) => { p.dataset.text = p.textContent; });
  const splitLines = () => {
    quoteTexts.forEach((p) => {
      const words = p.dataset.text.split(" ");
      p.textContent = "";
      const spans = words.map((w, i) => {
        const span = document.createElement("span");
        span.textContent = w;
        p.appendChild(span);
        if (i < words.length - 1) p.appendChild(document.createTextNode(" "));
        return span;
      });
      const lines = [];
      let top = null;
      spans.forEach((span, i) => {
        if (span.offsetTop !== top) { lines.push([]); top = span.offsetTop; }
        lines[lines.length - 1].push(words[i]);
      });
      p.textContent = "";
      const CHARS_PER_SECOND = 28; // a brisk reading pace
      let delay = 0;
      lines.forEach((line, i) => {
        const text = line.join(" ");
        const dur = text.length / CHARS_PER_SECOND;
        const span = document.createElement("span");
        span.className = "hl-line";
        span.textContent = text;
        span.style.setProperty("--hl-delay", `${delay.toFixed(2)}s`);
        span.style.setProperty("--hl-dur", `${Math.max(dur, 0.25).toFixed(2)}s`);
        delay += Math.max(dur, 0.25);
        p.appendChild(span);
        if (i < lines.length - 1) p.appendChild(document.createTextNode(" "));
      });
    });
  };
  /* Clicking "Read the full review" keeps that review popped and fully highlighted
     for when the visitor comes back; moving to anything else clears it. */
  const quotes = [...document.querySelectorAll(".quote")];
  quotes.forEach((q) => {
    q.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => {
      quotes.forEach((other) => other.classList.toggle("is-read", other === q));
      a.blur();
    }));
  });
  document.addEventListener("mouseover", (e) => {
    const read = document.querySelector(".quote.is-read");
    if (read && !read.contains(e.target)) read.classList.remove("is-read");
  });

  if (quoteTexts.length) {
    const run = () => splitLines();
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(run);
    let resizeTimer;
    let lastWidth = window.innerWidth;
    window.addEventListener("resize", () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(run, 150);
    });
  }

  /* Contact form: sent in the background through Web3Forms (web3forms.com),
     which forwards each brief to Aditya's inbox. Until a key is set, or if sending
     fails, it falls back to the visitor's own email app. */
  const WEB3FORMS_KEY = "a6da705f-d522-44d0-90ce-e131da7c1ca7";
  const MY_EMAIL = "hello@adityathosar.com";
  const form = document.getElementById("contact-form");
  if (form) {
  const errorBox = document.getElementById("form-error");
  const note = document.getElementById("form-note");
  const submitBtn = form.querySelector('button[type="submit"]');
  const submitLabel = submitBtn.textContent;
  const showNote = (html, sent) => {
    note.innerHTML = html;
    note.classList.toggle("is-sent", sent);
    note.hidden = false;
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const required = [...form.querySelectorAll("[required]")];
    const channel = form.elements.channel;
    let firstBad = null;
    required.concat(channel).forEach((field) => {
      const bad = !field.checkValidity();
      field.setAttribute("aria-invalid", String(bad));
      if (bad && !firstBad) firstBad = field;
    });
    if (firstBad) {
      const label = form.querySelector(`label[for="${firstBad.id}"]`).childNodes[0].textContent.trim();
      errorBox.textContent = firstBad.validity.valueMissing
        ? `Add ${label.toLowerCase()} so I can reply.`
        : `Check ${label.toLowerCase()}: it doesn’t look like a valid ${firstBad.type === "email" ? "email address" : "link"}.`;
      errorBox.hidden = false;
      note.hidden = true;
      firstBad.focus();
      return;
    }
    errorBox.hidden = true;

    const data = new FormData(form);
    const needs = data.getAll("need");
    const name = data.get("name").trim();
    const subject = `Video editing brief from ${name}`;
    const body = [
      `Name: ${name}`,
      `Email: ${data.get("email")}`,
      data.get("channel") ? `Channel: ${data.get("channel")}` : null,
      needs.length ? `I need: ${needs.join(", ")}` : null,
      "",
      data.get("about"),
    ].filter((line) => line !== null).join("\n");
    const mailto = `mailto:${MY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    // No key yet, or shown inside another site's frame (like claude.ai) where sending
    // is blocked: open the visitor's email app instead
    if (WEB3FORMS_KEY.startsWith("YOUR_") || !canEmbed) {
      burst(submitBtn, { count: 80, power: 1.9 });
      showNote(`Your email app should open with your brief filled in. If it doesn’t, send the details to <a href="mailto:${MY_EMAIL}">${MY_EMAIL}</a>.`, false);
      setTimeout(() => { window.location.href = mailto; }, reduceMotion ? 0 : 750);
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Sending…";
    note.hidden = true;
    try {
      const res = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          access_key: WEB3FORMS_KEY,
          subject,
          from_name: "Portfolio website",
          name,
          email: data.get("email"),
          channel: data.get("channel") || "Not given",
          needs: needs.length ? needs.join(", ") : "Not chosen",
          message: data.get("about"),
          botcheck: form.elements.botcheck.checked,
        }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.success) throw new Error(result.message || res.status);
      burst(submitBtn, { count: 80, power: 1.9 });
      form.reset();
      const first = name.split(" ")[0].replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
      showNote(`Thanks, ${first}! Your brief is in my inbox. I’ll reply within a day.`, true);
    } catch (err) {
      errorBox.innerHTML = `Your brief didn’t send. Try again, or <a href="${mailto}">email it to me</a> at ${MY_EMAIL}.`;
      errorBox.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = submitLabel;
    }
  });
  form.addEventListener("input", (e) => {
    if (e.target.getAttribute("aria-invalid") === "true" && e.target.checkValidity()) {
      e.target.setAttribute("aria-invalid", "false");
    }
  });
  }

  /* Headline eyes: the pupils look toward the cursor (or a tap), wander on touch
     screens, and the outlines "boil" like the hand-drawn cursor */
  const eyesSvg = document.querySelector(".eyes svg");
  if (eyesSvg) {
    const pupils = [...eyesSvg.querySelectorAll(".pupil")];
    const balls = [...eyesSvg.querySelectorAll(".eye-ball")];
    const gaze = pupils.map(() => ({ x: 0, y: 0, tx: 0, ty: 0 }));
    const face = eyesSvg.parentElement;
    const lines = [...eyesSvg.querySelectorAll(".eye-ball, .eye-rim, .brow, .mouth, .qmark")];
    // The face reacts to what the cursor is on: its own face, the hero buttons or the photo
    const MOODS = [
      [".portrait", "nervous"],
      ['a.btn[href="#contact"]', "beam"],
      ['.hero a.btn[href="#work"]', "grin"],
    ];
    const TILTS = { curious: 9, grin: 5, confused: -7, beam: 0, nervous: 3 }; // degrees, matching styles.css
    let mood = "curious", moodTimer = null;
    const setMood = (m) => { if (m !== mood) { mood = m; face.dataset.mood = m; } };
    // Is the cursor on the face (with a little room around it)?
    const onFace = (x, y) => {
      const r = eyesSvg.getBoundingClientRect(), pad = r.width * 0.3;
      return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
    };
    const moodFor = (target, x, y) => {
      if (x !== undefined && onFace(x, y)) return "confused";
      const match = target instanceof Element && MOODS.find(([sel]) => target.closest(sel));
      return match ? match[1] : "curious";
    };
    let pointer = null, raf = 0;

    const aimAt = (px, py) => {
      const box = eyesSvg.getBoundingClientRect();
      const units = 120 / box.width; // svg units per screen pixel
      // The face is drawn tilted (more when curious), so turn the aim back by the same amount
      const TILT = (TILTS[mood] * Math.PI) / 180;
      balls.forEach((ball, i) => {
        const b = ball.getBoundingClientRect();
        const dx = px - (b.left + b.width / 2), dy = py - (b.top + b.height / 2);
        const dist = Math.hypot(dx, dy) || 1;
        // Close to the eye the pupil moves part way; further off it presses to the edge
        const reach = Math.min(1, (dist * units) / 70) * Number(pupils[i].dataset.r);
        const ux = dx / dist, uy = dy / dist;
        gaze[i].tx = (ux * Math.cos(TILT) - uy * Math.sin(TILT)) * reach;
        gaze[i].ty = (ux * Math.sin(TILT) + uy * Math.cos(TILT)) * reach;
      });
    };
    const step = () => {
      raf = 0;
      if (pointer) { aimAt(pointer[0], pointer[1]); pointer = null; }
      let moving = false;
      gaze.forEach((g, i) => {
        const ease = reduceMotion ? 1 : 0.22;
        g.x += (g.tx - g.x) * ease;
        g.y += (g.ty - g.y) * ease;
        if (Math.abs(g.tx - g.x) > 0.05 || Math.abs(g.ty - g.y) > 0.05) moving = true;
        pupils[i].setAttribute("transform", `translate(${g.x.toFixed(2)} ${g.y.toFixed(2)})`);
      });
      if (moving) raf = requestAnimationFrame(step);
    };
    const look = (x, y) => { pointer = [x, y]; if (!raf) raf = requestAnimationFrame(step); };
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      look(e.clientX, e.clientY);
      setMood(moodFor(e.target, e.clientX, e.clientY));
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => setMood("curious"));
    // Keyboard users get the same reactions when they tab to the buttons
    document.addEventListener("focusin", (e) => { if (e.target.matches(":focus-visible")) setMood(moodFor(e.target)); });
    document.addEventListener("focusout", () => setMood("curious"));
    window.addEventListener("pointerdown", (e) => {
      look(e.clientX, e.clientY);
      // On touch screens a tap shows the reaction for a moment
      if (e.pointerType === "mouse") return;
      const m = moodFor(e.target, e.clientX, e.clientY);
      if (m === "curious") return;
      setMood(m);
      clearTimeout(moodTimer);
      moodTimer = setTimeout(() => setMood("curious"), 1800);
    }, { passive: true });

    // Touch screens have no cursor to follow: let the eyes glance around now and then
    let heroVisible = true, wanderTimer = null, boilTimer = null, boilFrame = 0;
    const wander = () => {
      const box = eyesSvg.getBoundingClientRect();
      const angle = Math.random() * Math.PI * 2;
      const far = 60 + Math.random() * 200;
      look(box.left + box.width / 2 + Math.cos(angle) * far, box.top + box.height / 2 + Math.sin(angle) * far);
    };
    const boil = () => {
      boilFrame = (boilFrame + 1) % 3;
      lines.forEach((l) => l.setAttribute("filter", `url(#eye-boil-${boilFrame})`));
    };
    const setRunning = (on) => {
      clearInterval(wanderTimer); clearInterval(boilTimer); wanderTimer = boilTimer = null;
      if (!on || reduceMotion) return;
      boilTimer = setInterval(boil, 125);
      if (!window.matchMedia("(hover: hover)").matches) wanderTimer = setInterval(wander, 2400);
    };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(([entry]) => {
        heroVisible = entry.isIntersecting;
        setRunning(heroVisible && !document.hidden);
      }).observe(eyesSvg);
    } else setRunning(true);
    document.addEventListener("visibilitychange", () => setRunning(heroVisible && !document.hidden));
  }

  /* Play buttons on long-form cards: every 3 seconds one card on screen pops,
     so visitors notice the thumbnails are videos they can play. */
  const plays = [...document.querySelectorAll(".work-grid .play")];
  if (plays.length && !reduceMotion) {
    const onScreen = new Set();
    let lastPop = null;
    if ("IntersectionObserver" in window) {
      const playObserver = new IntersectionObserver((entries) => {
        entries.forEach((e) => (e.isIntersecting ? onScreen.add(e.target) : onScreen.delete(e.target)));
      }, { threshold: 0.6 });
      plays.forEach((p) => playObserver.observe(p.closest(".thumb")));
    }
    plays.forEach((p) => p.addEventListener("animationend", (e) => {
      if (e.target === p) p.classList.remove("is-pop");
    }));
    setInterval(() => {
      if (document.hidden) return;
      const choices = plays.filter((p) => {
        const thumb = p.closest(".thumb");
        return onScreen.has(thumb) && !thumb.closest(".work-item").hidden && !p.closest(".work-btn").matches(":hover");
      });
      const pool = choices.length > 1 ? choices.filter((p) => p !== lastPop) : choices;
      if (!pool.length) return;
      const pick = pool[Math.floor(Math.random() * pool.length)];
      pick.classList.remove("is-pop");
      void pick.offsetWidth;
      pick.classList.add("is-pop");
      lastPop = pick;
    }, 3000);
  }

  /* Footer meadow: clouds drift left to right over a grassy hill. The grass and
     flowers sway in a breeze that rolls the same way, and the cursor acts as a
     gust: whatever it passes bends away and springs back slowly. */
  const meadow = document.querySelector(".meadow");
  const meadowCtx = meadow && meadow.getContext && meadow.getContext("2d");
  if (meadowCtx) {
    const ctx = meadowCtx;
    const footer = meadow.closest(".site-footer");
    const topRow = footer.querySelector(".footer-inner");
    const GREENS = ["#b4de78", "#93c957", "#73b33f", "#58a02f", "#418a24", "#2e711b"];
    const STEM = "#3f7f22";
    let W = 0, H = 0, DPR = 1, crest = 0, small = false, k = 1; // k scales the meadow to the footer's height
    let sky, ground, blades, flowers, clouds, bands;
    let t = 0, last = 0, raf = 0, visible = false;
    const ptr = { x: -9999, y: -9999, lastX: null, vel: 0 };

    // Seeded random numbers, so the meadow is laid out the same way on every visit
    const seeded = (seed) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
    const hillY = (x) => {
      const u = x / W;
      // a broad mound; on a narrow phone it's flatter and wider so it doesn't turn into a peak
      return crest + (H - crest) * (small ? 0.18 : 0.3) * (1 - Math.exp(-(((u - 0.46) / (small ? 0.75 : 0.42)) ** 2))) +
        k * (5 * Math.sin(u * 9 + 1) + 3 * Math.sin(u * 23 + 2));
    };
    // The breeze: slow waves rolling left to right, with an occasional gust
    const breeze = (x) =>
      0.06 + 0.1 * Math.sin(t * 0.9 - x * 0.0055) + 0.045 * Math.sin(t * 2.3 - x * 0.016 + 1.7) +
      0.08 * Math.max(0, Math.sin(t * 0.23 - x * 0.002)) ** 3;

    const makeCloud = (rand) => {
      const w = 340 + rand() * 280, h = w * (0.34 + rand() * 0.1), pad = h * 0.45;
      const c = document.createElement("canvas");
      c.width = Math.ceil(w); c.height = Math.ceil(h + pad);
      const g = c.getContext("2d");
      const puffs = [];
      const n = 9 + Math.floor(rand() * 6);
      for (let i = 0; i < n; i++) {
        const p = (i + 0.5) / n;
        const r = h * (0.15 + 0.2 * Math.sin(Math.PI * p)) * (0.85 + rand() * 0.3);
        const cx = w * (0.12 + 0.76 * p) + (rand() - 0.5) * w * 0.05;
        const cy = pad + h * 0.66 - r * (0.35 + rand() * 0.35);
        puffs.push([cx, cy, r]);
        for (let k = 0; k < 2; k++) {
          const a = -Math.PI * (0.2 + rand() * 0.6);
          puffs.push([cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7, r * (0.35 + rand() * 0.2)]);
        }
      }
      puffs.forEach(([cx, cy, r]) => {
        const gr = g.createRadialGradient(cx - r * 0.2, cy - r * 0.3, r * 0.05, cx, cy, r);
        gr.addColorStop(0, "rgba(255,255,255,1)");
        gr.addColorStop(0.55, "rgba(255,255,255,.93)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      });
      // Shade the underside blue-grey, like real cumulus
      g.globalCompositeOperation = "source-atop";
      const shade = g.createLinearGradient(0, pad + h * 0.2, 0, c.height);
      shade.addColorStop(0, "rgba(160,185,215,0)");
      shade.addColorStop(1, "rgba(130,158,196,.6)");
      g.fillStyle = shade; g.fillRect(0, 0, c.width, c.height);
      return c;
    };

    const bladePath = (p, x, y, len, w, a) => {
      const tx = x + Math.sin(a) * len, ty = y - Math.cos(a) * len;
      const cx = x + Math.sin(a * 0.5) * len * 0.55, cy = y - Math.cos(a * 0.5) * len * 0.55;
      p.moveTo(x - w, y);
      p.quadraticCurveTo(cx - w * 0.4, cy, tx, ty);
      p.quadraticCurveTo(cx + w * 0.4, cy, x + w, y);
    };

    // Everything that never moves (the hill and its short grass) is drawn once
    const buildGround = (rand) => {
      const c = document.createElement("canvas");
      c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
      const g = c.getContext("2d");
      g.scale(DPR, DPR);
      g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, hillY(x));
      g.lineTo(W, H); g.closePath();
      const fill = g.createLinearGradient(0, crest, 0, H);
      fill.addColorStop(0, "#8fcb52"); fill.addColorStop(0.35, "#5aa532"); fill.addColorStop(1, "#22591a");
      g.fillStyle = fill; g.fill();
      g.save(); g.clip();
      const sun = g.createRadialGradient(W * 0.32, crest, 10, W * 0.32, crest, W * 0.55);
      sun.addColorStop(0, "rgba(225,255,170,.35)"); sun.addColorStop(1, "rgba(225,255,170,0)");
      g.fillStyle = sun; g.fillRect(0, 0, W, H);
      g.restore();
      const paths = GREENS.map(() => new Path2D());
      const count = Math.round((W * (H - crest)) / (small ? 26 : 18));
      for (let i = 0; i < count; i++) {
        const x = rand() * W, top = hillY(x) + 2;
        const y = top + rand() * (H - top + 10);
        const s = (y - top) / (H - top);
        const len = (5 + s * 18) * k * (0.6 + rand() * 0.8);
        const shade = Math.min(5, Math.max(0, Math.floor(s * 4 + rand() * 2.6)));
        bladePath(paths[shade], x, y, len, 0.5 + s * 1.3, (rand() - 0.4) * 0.5);
      }
      paths.forEach((p, k) => { g.fillStyle = GREENS[k]; g.fill(p); });
      // Far-off specks of flowers on the hilltop
      for (let i = 0; i < W / (small ? 9 : 6); i++) {
        const x = rand() * W, top = hillY(x);
        const y = top + 4 + rand() ** 1.6 * (H - top) * 0.5;
        g.fillStyle = rand() < 0.55 ? "rgba(255,255,250,.9)" : "rgba(226,68,47,.9)";
        g.beginPath(); g.arc(x, y, 0.8 + rand() * 1.2, 0, Math.PI * 2); g.fill();
      }
      return c;
    };

    const build = () => {
      const rect = footer.getBoundingClientRect();
      W = Math.round(rect.width); H = Math.round(rect.height);
      if (!W || !H) return false;
      small = W < 700;
      DPR = Math.min(window.devicePixelRatio || 1, small ? 2 : 1.6);
      meadow.width = Math.round(W * DPR); meadow.height = Math.round(H * DPR);
      crest = Math.max(topRow.offsetTop + topRow.offsetHeight + 28, H * 0.4);
      k = Math.max(0.45, Math.min(1, (H - crest) / 300));
      const rand = seeded(7);

      // A soft, faded sky that starts as the page's white, so the footer has no hard top edge
      const pad = parseFloat(getComputedStyle(footer).paddingTop) || 0;
      const skyEnd = crest + 14, f = Math.min(0.85, (pad * 0.85) / skyEnd);
      sky = ctx.createLinearGradient(0, 0, 0, skyEnd);
      sky.addColorStop(0, "#ffffff"); sky.addColorStop(f * 0.45, "#f1f8fe"); sky.addColorStop(f, "#bcdef7");
      sky.addColorStop(f + (1 - f) * 0.5, "#a9d4f4"); sky.addColorStop(1, "#ddeffb");
      const skyTop = pad * 0.55;
      ground = buildGround(rand);

      const sprites = [0, 1, 2, 3].map(() => makeCloud(rand));
      clouds = Array.from({ length: small ? 4 : 7 }, () => {
        const d = rand(), sprite = sprites[Math.floor(rand() * sprites.length)];
        const scale = ((small ? 0.4 : 0.5) + d * 0.55) * Math.min(1, (crest - skyTop) / 260);
        return {
          sprite, scale, d,
          x: rand() * (W + 200) - sprite.width * scale,
          y: skyTop + (crest - skyTop) * (0.7 - d * 0.55) - sprite.height * scale * 0.5,
          speed: 5 + d * 13, alpha: 0.72 + d * 0.28,
        };
      }).sort((a, b) => a.d - b.d);

      // Grass that moves: a fringe along the ridge (it shows against the sky) and taller blades below
      const list = [];
      for (let x = 0; x < W; x += small ? 4 : 3) {
        list.push({ x: x + rand() * 2, y: hillY(x) + 3 + rand() * 4, len: (9 + rand() * 14) * (0.4 + 0.6 * k), w: 0.9 + rand() * 0.8, c: Math.floor(rand() * 3) });
      }
      for (let i = 0, n = Math.round((small ? 450 : 1000) * Math.max(0.55, k)); i < n; i++) {
        const x = rand() * W, top = hillY(x);
        const y = top + rand() ** 0.75 * (H - top + 20);
        const s = (y - top) / (H - top);
        list.push({ x, y, len: (14 + s * 42) * k * (0.7 + rand() * 0.6), w: (1.1 + s * 2.4) * (0.5 + 0.5 * k), c: Math.min(5, Math.floor(s * 3.5 + rand() * 2.5)) });
      }
      list.sort((a, b) => a.y - b.y);
      const N = list.length;
      blades = { N, x: new Float32Array(N), y: new Float32Array(N), len: new Float32Array(N), w: new Float32Array(N),
        c: new Uint8Array(N), a: new Float32Array(N), v: new Float32Array(N), lean: new Float32Array(N), flex: new Float32Array(N) };
      list.forEach((b, i) => {
        blades.x[i] = b.x; blades.y[i] = b.y; blades.len[i] = b.len; blades.w[i] = b.w; blades.c[i] = b.c;
        blades.lean[i] = (rand() - 0.5) * 0.25; blades.flex[i] = 0.5 + Math.min(1, b.len / 50);
        blades.a[i] = blades.lean[i];
      });

      // Flowers: red clusters mostly near the ridge, small white daisies through the grass
      flowers = [];
      const addFlower = (type, x, y) => {
        const top = hillY(x), s = Math.max(0, (y - top) / (H - top));
        const f = { type, x, y, s, len: (16 + s * 46) * k * (0.8 + rand() * 0.4), size: (0.7 + s * 1.6) * (0.55 + 0.45 * k), a: 0, v: 0, lean: (rand() - 0.5) * 0.3, rot: rand() * Math.PI, dots: [] };
        f.flex = 0.6 + Math.min(1, f.len / 60);
        if (type === "red") {
          const reds = ["#e2442f", "#f0603c", "#c92b22", "#ff7a52"];
          for (let k = 0, n = 6 + Math.floor(rand() * 4); k < n; k++) {
            const ang = rand() * Math.PI * 2, dist = rand() * 3.2;
            f.dots.push([Math.cos(ang) * dist, Math.sin(ang) * dist * 0.8 - 1, 1.3 + rand() * 1.2, reds[Math.floor(rand() * reds.length)]]);
          }
        }
        f.a = f.lean;
        flowers.push(f);
      };
      for (let i = 0, n = Math.round((small ? 9 : 18) * Math.max(0.6, k)); i < n; i++) { // red ones grow in clumps
        const cx = rand() * W, top = hillY(cx);
        const cy = top + 6 + rand() ** 1.8 * (H - top) * 0.7;
        const spread = (6 + ((cy - top) / (H - top)) * 22) * k;
        for (let k = 0, m = 2 + Math.floor(rand() * 4); k < m; k++) {
          addFlower("red", cx + (rand() - 0.5) * spread * 2, cy + (rand() - 0.5) * spread * 0.5);
        }
      }
      for (let i = 0, n = Math.round((small ? 40 : 90) * Math.max(0.6, k)); i < n; i++) {
        const x = rand() * W, top = hillY(x);
        addFlower("white", x, top + 10 + rand() ** 0.8 * (H - top - 10));
      }
      flowers.sort((a, b) => a.y - b.y);

      // Draw back to front in a few depth bands; within a band the blades are batched by colour
      const B = 5;
      bands = Array.from({ length: B }, () => ({ blades: GREENS.map(() => []), flowers: [] }));
      const bandOf = (y) => Math.min(B - 1, Math.max(0, Math.floor(((y - crest) / (H - crest)) * B)));
      for (let i = 0; i < N; i++) bands[bandOf(blades.y[i])].blades[blades.c[i]].push(i);
      flowers.forEach((f) => bands[bandOf(f.y)].flowers.push(f));
      return true;
    };

    // Springs: each blade leans toward the breeze; the cursor pushes it.
    // Low stiffness and high damping make it swing in slow motion.
    const R = 110, R2 = R * R;
    const push = (bx, by, len, a) => {
      const mx = bx + Math.sin(a) * len * 0.6 - ptr.x, my = by - Math.cos(a) * len * 0.6 - ptr.y;
      const d2 = mx * mx + my * my;
      if (d2 > R2) return 0;
      let f = 1 - Math.sqrt(d2) / R; f *= f;
      return f * (Math.max(-0.035, Math.min(0.035, ptr.vel * 0.0035)) + (mx > 0 ? 0.006 : -0.006));
    };
    const step = () => {
      const near = ptr.x > -999;
      for (let i = 0; i < blades.N; i++) {
        const target = blades.lean[i] + breeze(blades.x[i]) * blades.flex[i];
        let v = blades.v[i] * 0.93 + (target - blades.a[i]) * 0.018;
        if (near) v += push(blades.x[i], blades.y[i], blades.len[i], blades.a[i]);
        blades.v[i] = v;
        blades.a[i] = Math.max(-1.1, Math.min(1.1, blades.a[i] + v));
      }
      flowers.forEach((f) => {
        const target = f.lean + breeze(f.x) * f.flex;
        f.v = f.v * 0.94 + (target - f.a) * 0.012 + (near ? push(f.x, f.y, f.len, f.a) * 0.8 : 0);
        f.a = Math.max(-1, Math.min(1, f.a + f.v));
      });
    };

    const drawFlower = (f) => {
      const tx = f.x + Math.sin(f.a) * f.len, ty = f.y - Math.cos(f.a) * f.len;
      const cx = f.x + Math.sin(f.a * 0.5) * f.len * 0.55, cy = f.y - Math.cos(f.a * 0.5) * f.len * 0.55;
      ctx.strokeStyle = STEM; ctx.lineWidth = 0.7 + f.s * 1.2;
      ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
      const z = f.size;
      if (f.type === "red") {
        f.dots.forEach(([dx, dy, r, col]) => {
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.arc(tx + dx * z, ty + dy * z, r * z, 0, Math.PI * 2); ctx.fill();
        });
      } else {
        const pr = 2.6 * z;
        ctx.fillStyle = "#fbfbf4";
        for (let k = 0; k < 5; k++) {
          const ang = f.rot + f.a + (k * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.ellipse(tx + Math.cos(ang) * pr * 0.85, ty + Math.sin(ang) * pr * 0.55, pr * 0.7, pr * 0.4, ang, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#f2c84b";
        ctx.beginPath(); ctx.arc(tx, ty, pr * 0.42, 0, Math.PI * 2); ctx.fill();
      }
    };

    const draw = () => {
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
      clouds.forEach((c) => {
        ctx.globalAlpha = c.alpha;
        ctx.drawImage(c.sprite, c.x, c.y, c.sprite.width * c.scale, c.sprite.height * c.scale);
      });
      ctx.globalAlpha = 1;
      ctx.drawImage(ground, 0, 0, W, H);
      bands.forEach((band) => {
        band.blades.forEach((ids, k) => {
          if (!ids.length) return;
          ctx.fillStyle = GREENS[k];
          ctx.beginPath();
          for (const i of ids) bladePath(ctx, blades.x[i], blades.y[i], blades.len[i], blades.w[i], blades.a[i]);
          ctx.fill();
        });
        band.flowers.forEach(drawFlower);
      });
    };

    const frame = (now) => {
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now; t += dt;
      ptr.vel = ptr.lastX === null || ptr.x < -999 ? ptr.vel * 0.9 : ptr.vel * 0.8 + (ptr.x - ptr.lastX) * 0.2;
      ptr.lastX = ptr.x < -999 ? null : ptr.x;
      clouds.forEach((c) => {
        c.x += c.speed * dt;
        if (c.x > W + 20) c.x = -c.sprite.width * c.scale - Math.random() * 160;
      });
      step();
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!raf && !reduceMotion) { last = 0; raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };

    const rebuild = () => {
      if (!build()) return;
      t = 3; step(); draw(); // first frame, already settled into the breeze
    };
    rebuild();
    let lastW = W, resizeTimer;
    new ResizeObserver(() => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const r = footer.getBoundingClientRect();
        if (Math.round(r.width) !== lastW || Math.round(r.height) !== H) { lastW = Math.round(r.width); rebuild(); }
      }, 150);
    }).observe(footer);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      visible && !document.hidden ? start() : stop();
    }, { rootMargin: "120px" }).observe(footer);
    document.addEventListener("visibilitychange", () => (visible && !document.hidden ? start() : stop()));

    footer.addEventListener("pointermove", (e) => {
      const r = meadow.getBoundingClientRect();
      ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top;
    });
    footer.addEventListener("pointerleave", () => { ptr.x = ptr.y = -9999; });
  }

  /* The man at the computer in the footer: hover or tap and he waves and says a line */
  const worker = document.querySelector(".worker");
  if (worker) {
    let talkTimer;
    const bubble = worker.querySelector(".w-bubble");
    // A wrapped paragraph keeps its full max-width, leaving a gap on the right:
    // shrink the bubble to its widest line so the padding is even all round
    const fitBubble = () => {
      if (!bubble) return;
      bubble.style.width = "";
      const box = bubble.getBoundingClientRect();
      const scale = box.width / bubble.offsetWidth || 1; // it's scaled down while hidden
      const range = document.createRange();
      range.selectNodeContents(bubble);
      const widest = Math.max(...[...range.getClientRects()].map((r) => r.width)) / scale;
      const cs = getComputedStyle(bubble);
      const extra = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      bubble.style.width = `${Math.ceil(widest + extra) + 1}px`;
    };
    const wave = () => {
      fitBubble();
      worker.classList.add("is-waving", "is-talking");
      clearTimeout(talkTimer);
      talkTimer = setTimeout(() => worker.classList.remove("is-talking"), 4800);
    };
    worker.addEventListener("pointerenter", wave);
    worker.addEventListener("click", wave);
    worker.addEventListener("animationend", (e) => {
      if (e.animationName === "wave-arm") worker.classList.remove("is-waving");
    });
  }

  /* Footer year */
  const year = document.querySelector("[data-year]");
  if (year) year.textContent = new Date().getFullYear();

  /* Hand-drawn cursor with "line boil": the outline is redrawn through three
     slightly different noise filters ~8 times a second, like old hand-drawn animation. */
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (finePointer && !reduceMotion) {
    const el = document.createElement("div");
    el.className = "cursor";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = `
      <svg class="cursor-inner" width="44" height="44" viewBox="0 0 44 44" overflow="visible">
        <defs>
          ${[3, 11, 27].map((seed, i) => `
          <filter id="boil-${i}" x="-25%" y="-25%" width="150%" height="150%">
            <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="${seed}" result="noise"/>
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.6" xChannelSelector="R" yChannelSelector="G"/>
          </filter>`).join("")}
        </defs>
        <g class="cur-shape cur-arrow">
          <path d="M5 4 L5.6 29 L12 22.6 L17 33.4 L21.6 31.2 L16.6 20.6 L25.6 20.2 Z"
                fill="#ffc42e" stroke="#161a2e" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
          <path d="M8.4 11 L8.8 21" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8"/>
        </g>
        <g class="cur-shape cur-hand">
          <path d="M14 18 V6.5 a2.6 2.6 0 0 1 5.2 0 V15 v-0.6 a2.4 2.4 0 0 1 4.8 0.5 v1.1 a2.3 2.3 0 0 1 4.6 0.8 v1 a2.2 2.2 0 0 1 4.4 0.6 v5.6 c0 5.6 -3.4 9.6 -9.2 9.6 h-2.6 c-3.8 0 -6 -2 -8.2 -5 l-4 -5.6 a2.3 2.3 0 0 1 3.6 -2.9 z"
                fill="#ffffff" stroke="#161a2e" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
          <path d="M19.2 15 v4.4 M24 15.9 v3.8 M28.6 17.6 v2.6" stroke="#161a2e" stroke-width="2" stroke-linecap="round"/>
        </g>
      </svg>`;
    document.body.appendChild(el);

    const shapes = el.querySelectorAll(".cur-shape");
    const HOTSPOT = { arrow: [5, 4], hand: [16.6, 4] };
    let x = -100, y = -100, mode = "arrow", frame = 0, active = true, boilTimer = null;

    const place = () => {
      const [hx, hy] = HOTSPOT[mode];
      el.style.transform = `translate3d(${x - hx}px, ${y - hy}px, 0)`;
      el.style.setProperty("--hx", `${hx}px`);
      el.style.setProperty("--hy", `${hy}px`);
    };
    const boil = () => {
      frame = (frame + 1) % 3;
      shapes.forEach((g) => g.setAttribute("filter", `url(#boil-${frame})`));
    };
    const startBoil = () => { if (!boilTimer) { boil(); boilTimer = setInterval(boil, 125); } };
    const stopBoil = () => { clearInterval(boilTimer); boilTimer = null; };

    const TEXT_FIELDS = 'input[type="text"], input[type="email"], input[type="url"], textarea';
    const CLICKABLE = 'a, button, label, summary, [role="button"], [role="slider"], select, .check';

    const show = (v) => {
      el.classList.toggle("is-visible", v);
      v ? startBoil() : stopBoil();
    };
    const enable = () => { active = true; document.documentElement.classList.add("custom-cursor"); };
    const disable = () => { active = false; document.documentElement.classList.remove("custom-cursor"); show(false); };

    document.addEventListener("mousemove", (e) => {
      if (!active) return;
      x = e.clientX; y = e.clientY;
      const t = e.target instanceof Element ? e.target : null;
      const overText = t && t.closest(TEXT_FIELDS);
      const nextMode = t && t.closest(CLICKABLE) ? "hand" : "arrow";
      if (nextMode !== mode) {
        mode = nextMode;
        el.classList.toggle("is-pointer", mode === "hand");
      }
      place();
      show(!overText);
    }, { passive: true });
    document.addEventListener("mousedown", () => el.classList.add("is-down"));
    document.addEventListener("mouseup", () => el.classList.remove("is-down"));
    document.documentElement.addEventListener("mouseleave", () => show(false));
    window.addEventListener("blur", () => show(false));

    cursorCtl.pause = disable;
    cursorCtl.resume = enable;
    // A fullscreen video shows only the video, so give the normal cursor back
    document.addEventListener("fullscreenchange", () => {
      if (document.fullscreenElement) disable();
      else if (!document.getElementById("player").open) enable();
    });
    enable();
  }
})();

/* Case studies page: interactive growth charts and scroll-in motion.
   Each chart reads the channel's monthly numbers (public YouTube data in #cs-data)
   and shows either subscribers (a green line) or views per month (green bars).
   Hover, tap or use the arrow keys to read any month. */
(() => {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const data = JSON.parse(document.getElementById("cs-data").textContent);
  const NS = "http://www.w3.org/2000/svg";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthName = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`;
  const fmt = (v) => {
    if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, "")}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace(/\.0$/, "")}K`;
    return String(Math.round(v));
  };
  const el = (name, attrs = {}, parent) => {
    const n = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };
  // Rounded axis steps: 1, 2, 2.5, 5 × 10^n
  const niceStep = (span, count) => {
    const raw = span / count, mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  };
  // Smooth line through the points (Catmull-Rom as cubic Béziers)
  const smooth = (pts) => pts.reduce((d, p, i) => {
    if (i === 0) return `M${p[0]} ${p[1]}`;
    const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
    const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6];
    const c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
    return `${d}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p[0]} ${p[1]}`;
  }, "");

  document.querySelectorAll(".cs-chart").forEach((fig) => {
    const rows = data[fig.dataset.channel];
    const plot = fig.querySelector(".cs-plot");
    const tip = fig.querySelector(".cs-tip");
    const buttons = [...fig.querySelectorAll(".cs-toggle button")];
    // Subscribers: one point per month start, plus today
    const subs = rows.map((r) => ({ label: r === rows[rows.length - 1] ? "Today" : monthName(r[0]), value: r[1] }));
    // Views per month: the gain between month starts (the unfinished current month is left out)
    const views = [];
    for (let i = 0; i + 1 < rows.length; i++) {
      if (rows[i + 1][0].slice(8) !== "01") break;
      views.push({ label: monthName(rows[i][0]), value: rows[i + 1][2] - rows[i][2] });
    }
    let mode = "subs", seen = false, svg = null, pos = [], active = -1;

    const draw = (animate) => {
      const W = plot.clientWidth, H = plot.clientHeight;
      if (!W || !H) return;
      const small = W < 520;
      const pad = { l: small ? 40 : 52, r: small ? 8 : 14, t: 26, b: 30 };
      const series = mode === "subs" ? subs : views;
      const vals = series.map((p) => p.value);
      let lo = mode === "subs" ? Math.min(...vals) : 0, hi = Math.max(...vals);
      const step = niceStep(hi - lo || hi, small ? 3 : 4);
      lo = Math.floor(lo / step) * step;
      hi = Math.ceil((hi * 1.04) / step) * step;
      const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
      const X = mode === "subs"
        ? (i) => pad.l + (iw * i) / (series.length - 1)
        : (i) => pad.l + (iw * (i + 0.5)) / series.length;
      const Y = (v) => pad.t + ih * (1 - (v - lo) / (hi - lo));

      if (svg) svg.remove();
      svg = el("svg", { viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
      plot.insertBefore(svg, tip);
      const grid = el("g", { class: "cs-grid" }, svg);
      const axis = el("g", { class: "cs-axis" }, svg);
      for (let v = lo; v <= hi + step / 2; v += step) {
        el("line", { x1: pad.l, x2: W - pad.r, y1: Y(v), y2: Y(v) }, grid);
        el("text", { x: pad.l - 10, y: Y(v) + 4, "text-anchor": "end" }, axis).textContent = fmt(v);
      }
      // Month labels: about one every 6 months (fewer on phones), plus the last one
      const every = Math.max(1, Math.round(series.length / (small ? 3 : 6)));
      series.forEach((p, i) => {
        if (i % every && i !== series.length - 1) return;
        if (i !== series.length - 1 && series.length - 1 - i < every * 0.6) return;
        const anchor = i === 0 && mode === "subs" ? "start" : i === series.length - 1 && mode === "subs" ? "end" : "middle";
        el("text", { x: X(i), y: H - 8, "text-anchor": anchor }, axis).textContent = p.label;
      });

      const dur = animate && !reduceMotion ? 1600 : 0;
      if (mode === "subs") {
        if (100000 > lo && 100000 < hi) { // the 100K milestone
          const mile = el("g", { class: "cs-mile" }, svg);
          el("line", { x1: pad.l, x2: W - pad.r, y1: Y(100000), y2: Y(100000) }, mile);
          // The label sits on the side of the chart the line isn't on: above the
          // dashed line where the channel was still under 100K, below it after
          const late = series.findIndex((p) => p.value >= 100000) > series.length / 2;
          el("text", late
            ? { x: pad.l + 10, y: Y(100000) - 10, "text-anchor": "start" }
            : { x: W - pad.r - 10, y: Y(100000) + 20, "text-anchor": "end" }, mile)
            .textContent = `Passed 100K in ${fig.dataset.mile}`;
        }
        const pts = series.map((p, i) => [+X(i).toFixed(1), +Y(p.value).toFixed(1)]);
        const id = `g-${fig.dataset.channel}`;
        const defs = el("defs", {}, svg);
        const grad = el("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
        el("stop", { offset: 0, "stop-color": "#1a9e5a", "stop-opacity": ".24" }, grad);
        el("stop", { offset: 1, "stop-color": "#1a9e5a", "stop-opacity": "0" }, grad);
        const line = smooth(pts);
        const area = el("path", { d: `${line}L${pts[pts.length - 1][0]} ${pad.t + ih}L${pts[0][0]} ${pad.t + ih}Z`, fill: `url(#${id})` }, svg);
        const path = el("path", { d: line, class: "cs-line", pathLength: 1 }, svg);
        const end = el("circle", { cx: pts[pts.length - 1][0], cy: pts[pts.length - 1][1], r: 6, class: "cs-hover", style: "opacity:1" }, svg);
        if (dur) {
          path.animate([{ strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDasharray: 1, strokeDashoffset: 0 }], { duration: dur, easing: "cubic-bezier(.42,0,0,1)" });
          area.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: dur * 0.55, fill: "backwards" });
          end.animate([{ transform: "scale(0)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }],
            { duration: 600, delay: dur * 0.9, easing: "cubic-bezier(.34,1.56,.64,1)", fill: "backwards" });
          end.style.transformBox = "fill-box"; end.style.transformOrigin = "center";
        }
        pos = pts.map((p) => p[0]);
      } else {
        const bw = Math.max(2, (iw / series.length) * 0.62);
        const best = vals.indexOf(Math.max(...vals));
        series.forEach((p, i) => {
          const y = Y(p.value);
          const bar = el("rect", { x: X(i) - bw / 2, y, width: bw, height: pad.t + ih - y, rx: Math.min(4, bw / 2), class: `cs-bar${i === best ? " is-best" : ""}` }, svg);
          if (dur) {
            bar.style.transformBox = "fill-box"; bar.style.transformOrigin = "bottom";
            bar.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }],
              { duration: 700, delay: (i / series.length) * 700, easing: "cubic-bezier(.2,.7,.2,1)", fill: "backwards" });
          }
        });
        const left = X(best) > W * 0.75;
        el("text", { x: X(best) + (left ? -bw : bw), y: Y(vals[best]) - 8, class: "cs-best-label", "text-anchor": left ? "end" : "start" }, svg)
          .textContent = `Best month: ${fmt(vals[best])}`;
        pos = series.map((_, i) => X(i));
      }
      el("line", { class: "cs-cross", x1: 0, x2: 0, y1: pad.t, y2: pad.t + ih }, svg);
      if (mode === "subs") el("circle", { class: "cs-hover", r: 6, cx: -20, cy: -20 }, svg);
      fig._series = series; fig._Y = Y;
      if (active >= 0) show(Math.min(active, series.length - 1));
    };

    const show = (i) => {
      active = i;
      const series = fig._series, p = series[i];
      const x = pos[i], y = fig._Y(p.value);
      const cross = svg.querySelector(".cs-cross"), dot = svg.querySelector(".cs-hover:last-of-type");
      cross.setAttribute("x1", x); cross.setAttribute("x2", x);
      if (mode === "subs") { dot.setAttribute("cx", x); dot.setAttribute("cy", y); }
      svg.querySelectorAll(".cs-bar").forEach((b, j) => b.classList.toggle("is-hot", j === i));
      tip.innerHTML = `<strong>${fmt(p.value)}</strong>${mode === "subs" ? "subscribers" : "views"}, ${p.label}`;
      const W = plot.clientWidth, tw = tip.offsetWidth;
      tip.style.left = `${Math.min(W - tw / 2, Math.max(tw / 2, x))}px`;
      tip.style.top = `${Math.max(y, 40)}px`;
      plot.classList.add("is-hovering");
    };
    const hide = () => { active = -1; plot.classList.remove("is-hovering"); svg && svg.querySelectorAll(".cs-bar.is-hot").forEach((b) => b.classList.remove("is-hot")); };
    const nearest = (clientX) => {
      const x = clientX - plot.getBoundingClientRect().left;
      let best = 0;
      pos.forEach((p, i) => { if (Math.abs(p - x) < Math.abs(pos[best] - x)) best = i; });
      return best;
    };
    plot.addEventListener("pointermove", (e) => show(nearest(e.clientX)));
    plot.addEventListener("pointerdown", (e) => show(nearest(e.clientX)));
    plot.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") hide(); });
    plot.addEventListener("blur", hide);
    plot.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      const last = fig._series.length - 1;
      const cur = active < 0 ? last : active;
      show(e.key === "Home" ? 0 : e.key === "End" ? last : Math.min(last, Math.max(0, cur + (e.key === "ArrowRight" ? 1 : -1))));
    });

    buttons.forEach((btn) => btn.addEventListener("click", () => {
      if (btn.dataset.mode === mode) return;
      mode = btn.dataset.mode;
      buttons.forEach((b) => { b.classList.toggle("is-active", b === btn); b.setAttribute("aria-pressed", String(b === btn)); });
      hide();
      draw(true);
    }));

    // Draw once it scrolls into view (animated), and again whenever it resizes
    let lastW = 0;
    new ResizeObserver(() => {
      if (plot.clientWidth === lastW) return;
      lastW = plot.clientWidth;
      if (seen) draw(false);
    }).observe(plot);
    const io = new IntersectionObserver((entries) => {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      seen = true;
      draw(true);
    }, { threshold: 0.35 });
    io.observe(plot);
  });

  // Blocks rise in as they scroll into view
  if (!reduceMotion && "IntersectionObserver" in window) {
    const blocks = document.querySelectorAll(".cs-head, .cs-stats > div, .cs-chart, .cs-story > div, .cs-videos");
    document.body.classList.add("cs-armed");
    blocks.forEach((b) => {
      b.classList.add("cs-rise");
      const sibs = [...b.parentElement.children];
      if (b.parentElement.matches(".cs-stats, .cs-story")) b.style.setProperty("--d", `${sibs.indexOf(b) * 90}ms`);
    });
    const rise = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add("is-in"); rise.unobserve(e.target); }
    }), { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
    blocks.forEach((b) => rise.observe(b));
  }
})();

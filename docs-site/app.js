import { NAV_GROUPS, PAGES } from "./pages.js";

const FLAT_PAGES = NAV_GROUPS.flatMap((g) => g.items.map((item) => ({ ...item, group: g.title })));

const sidebarEl = document.getElementById("sidebar");
const articleEl = document.getElementById("article");
const pagerEl = document.getElementById("pager");
const tocEl = document.getElementById("toc");
const menuBtn = document.getElementById("menuBtn");
const backdropEl = document.getElementById("backdrop");
const themeBtn = document.getElementById("themeBtn");
const searchTrigger = document.getElementById("searchTrigger");
const searchModal = document.getElementById("searchModal");
const searchInput = document.getElementById("searchInput");
const searchResults = document.getElementById("searchResults");
const searchClose = document.getElementById("searchClose");

let currentId = "intro";
let easingRaf = null;
let signalRaf = null;

// --- Minimal regex syntax highlighter (escape first to stay XSS-safe) ---
function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function highlightCode(raw) {
  const escaped = escapeHtml(raw);
  return escaped.replace(
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:import|export|from|const|let|var|function|return|new|class|extends|get|set|yield|if|else|for|while|true|false|null|undefined|async|await|type|interface|readonly)\b|\b\d+(?:\.\d+)?\b|\b[A-Z][A-Za-z0-9_]*\b)/g,
    (tok) => {
      if (tok.startsWith("//") || tok.startsWith("/*")) return `<span class="tok-cmt">${tok}</span>`;
      if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
        return `<span class="tok-str">${tok}</span>`;
      }
      if (/^\d/.test(tok)) return `<span class="tok-num">${tok}</span>`;
      if (
        /^(import|export|from|const|let|var|function|return|new|class|extends|get|set|yield|if|else|for|while|true|false|null|undefined|async|await|type|interface|readonly)$/.test(
          tok,
        )
      ) {
        return `<span class="tok-kw">${tok}</span>`;
      }
      return `<span class="tok-type">${tok}</span>`;
    },
  );
}

// --- Sidebar ---
function renderSidebar() {
  sidebarEl.innerHTML = NAV_GROUPS.map(
    (g) => `
    <div class="nav-group">
      <div class="nav-group-title">${g.title}</div>
      ${g.items
        .map(
          (item) => `
        <a href="#${item.id}" class="nav-item${item.id === currentId ? " active" : ""}">
          <span>${item.title}</span>
          ${item.tag ? `<span class="nav-tag">${item.tag}</span>` : ""}
        </a>`,
        )
        .join("")}
    </div>`,
  ).join("");
}

function closeMobileNav() {
  sidebarEl.classList.remove("open");
  backdropEl.classList.remove("open");
}

// --- Page rendering ---
function renderPage(rawId) {
  if (easingRaf) cancelAnimationFrame(easingRaf);
  if (signalRaf) cancelAnimationFrame(signalRaf);

  const id = PAGES[rawId] ? rawId : "intro";
  currentId = id;
  const page = PAGES[id];

  articleEl.innerHTML = `
    <div class="breadcrumb">${page.group}</div>
    <h1>${page.title}</h1>
    <p class="lead">${page.lead}</p>
    ${page.html}
  `;

  // Enhance code blocks with syntax highlighting + copy buttons
  articleEl.querySelectorAll(".code-block").forEach((block) => {
    const codeEl = block.querySelector("pre code");
    const headEl = block.querySelector(".code-head");
    if (!codeEl || !headEl) return;
    const raw = codeEl.textContent ?? "";
    codeEl.innerHTML = highlightCode(raw);

    const btn = document.createElement("button");
    btn.className = "copy-btn";
    btn.type = "button";
    btn.textContent = "Copy";
    btn.onclick = () => {
      navigator.clipboard?.writeText(raw).catch(() => {});
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy"), 1400);
    };
    headEl.appendChild(btn);
  });

  // Build Right TOC from h2 headings
  const headings = [...articleEl.querySelectorAll("h2")];
  headings.forEach((h, i) => {
    const slug =
      h.textContent
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `sec-${i}`;
    h.id = slug;
  });
  tocEl.innerHTML = headings
    .map((h) => `<a href="#${id}" data-target="${h.id}">${h.textContent}</a>`)
    .join("");
  tocEl.querySelectorAll("a").forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      document.getElementById(a.dataset.target)?.scrollIntoView({ behavior: "smooth" });
    };
  });

  // Prev / Next Pagination
  const idx = FLAT_PAGES.findIndex((p) => p.id === id);
  const prev = idx > 0 ? FLAT_PAGES[idx - 1] : null;
  const next = idx < FLAT_PAGES.length - 1 ? FLAT_PAGES[idx + 1] : null;
  pagerEl.innerHTML = `
    ${
      prev
        ? `<a class="pager-link prev" href="#${prev.id}">
             <span class="pager-dir">← Previous</span>
             <span class="pager-label">${prev.title}</span>
           </a>`
        : "<div></div>"
    }
    ${
      next
        ? `<a class="pager-link next" href="#${next.id}">
             <span class="pager-dir">Next →</span>
             <span class="pager-label">${next.title}</span>
           </a>`
        : ""
    }
  `;

  renderSidebar();
  initSignalWidget();
  initEasingWidget();
  window.scrollTo({ top: 0 });
  closeMobileNav();
}

// --- Interactive Signal Playground ---
function initSignalWidget() {
  const slider = document.getElementById("sigSlider");
  const btn = document.getElementById("sigAnimateBtn");
  const circle = document.getElementById("sigCircle");
  if (!slider || !btn || !circle) return;

  const rVal = document.getElementById("sigRadiusVal");
  const mR = document.getElementById("mRadius");
  const mD = document.getElementById("mDiam");
  const mA = document.getElementById("mArea");
  const mC = document.getElementById("mCirc");

  const update = (r) => {
    const val = Math.round(r);
    slider.value = String(val);
    rVal.textContent = String(val);
    mR.textContent = String(val);
    mD.textContent = String(val * 2);
    mA.textContent = String(Math.round(Math.PI * val * val));
    mC.textContent = String(Math.round(2 * Math.PI * val));
    const px = Math.max(20, val * 1.1);
    circle.style.width = `${px}px`;
    circle.style.height = `${px}px`;
  };

  slider.oninput = () => update(Number(slider.value));
  btn.onclick = () => {
    if (signalRaf) cancelAnimationFrame(signalRaf);
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / 1400);
      const r =
        t < 0.5
          ? 40 + 45 * (1 - Math.pow(1 - t * 2, 3))
          : 85 - 45 * (1 - Math.pow(1 - (t - 0.5) * 2, 3));
      update(r);
      if (t < 1) signalRaf = requestAnimationFrame(tick);
    };
    signalRaf = requestAnimationFrame(tick);
  };
  update(Number(slider.value));
}

// --- Interactive Easing Visualizer ---
const EASINGS = {
  linear: (t) => t,
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeInOutExpo: (t) =>
    t === 0
      ? 0
      : t === 1
        ? 1
        : t < 0.5
          ? Math.pow(2, 20 * t - 10) / 2
          : (2 - Math.pow(2, -20 * t + 10)) / 2,
  easeOutBounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  easeOutElastic: (t) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
};

function initEasingWidget() {
  const canvas = document.getElementById("easeCanvas");
  const select = document.getElementById("easeSelect");
  const playBtn = document.getElementById("easePlayBtn");
  if (!canvas || !select || !playBtn) return;
  const ctx = canvas.getContext("2d");

  const drawFrame = (progress) => {
    const w = canvas.width;
    const h = canvas.height;
    const fn = EASINGS[select.value] ?? EASINGS.easeInOutCubic;
    const padX = 48;
    const padY = 38;
    const gw = w - padX * 2 - 70;
    const gh = h - padY * 2;

    ctx.clearRect(0, 0, w, h);

    // Grid box
    ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, padY, gw, gh);

    // Linear guide
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(padX, padY + gh);
    ctx.lineTo(padX + gw, padY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Curve
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 100; i++) {
      const t = i / 100;
      const y = fn(t);
      const px = padX + t * gw;
      const py = padY + gh - y * gh;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Animated dot on curve + side vertical bounce track
    const ev = fn(progress);
    const cx = padX + progress * gw;
    const cy = padY + gh - ev * gh;

    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
    ctx.fill();

    const trackX = w - 42;
    ctx.strokeStyle = "rgba(148,163,184,0.22)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(trackX, padY);
    ctx.lineTo(trackX, padY + gh);
    ctx.stroke();

    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(trackX, cy, 8.5, 0, Math.PI * 2);
    ctx.fill();
  };

  const play = () => {
    if (easingRaf) cancelAnimationFrame(easingRaf);
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / 1100);
      drawFrame(p);
      if (p < 1) easingRaf = requestAnimationFrame(tick);
    };
    easingRaf = requestAnimationFrame(tick);
  };

  select.onchange = play;
  playBtn.onclick = play;
  play();
}

// --- Search Modal ---
function renderSearch(query) {
  const q = query.trim().toLowerCase();
  const matches = FLAT_PAGES.filter((p) => {
    if (!q) return true;
    const page = PAGES[p.id];
    const hay = `${p.group} ${p.title} ${page.lead} ${page.html}`.toLowerCase();
    return hay.includes(q);
  }).slice(0, 14);

  if (matches.length === 0) {
    searchResults.innerHTML = `<div class="search-empty">No results for "${escapeHtml(query)}"</div>`;
    return;
  }

  searchResults.innerHTML = matches
    .map(
      (m) => `
      <a class="search-result" href="#${m.id}">
        <div class="search-result-group">${m.group}</div>
        <div class="search-result-title">${m.title}</div>
        <div class="search-result-desc">${PAGES[m.id].lead}</div>
      </a>`,
    )
    .join("");
  searchResults.querySelectorAll("a").forEach((a) => {
    a.onclick = () => closeSearch();
  });
}

function openSearch() {
  searchModal.hidden = false;
  searchInput.value = "";
  renderSearch("");
  searchInput.focus();
}

function closeSearch() {
  searchModal.hidden = true;
}

searchTrigger.onclick = openSearch;
searchClose.onclick = closeSearch;
searchModal.onclick = (e) => {
  if (e.target === searchModal) closeSearch();
};
searchInput.oninput = () => renderSearch(searchInput.value);

// --- Theme & Mobile Nav ---
const savedTheme = localStorage.getItem("bc-docs-theme");
if (savedTheme === "light" || savedTheme === "dark") {
  document.documentElement.dataset.theme = savedTheme;
}
themeBtn.onclick = () => {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("bc-docs-theme", next);
};

menuBtn.onclick = () => {
  sidebarEl.classList.toggle("open");
  backdropEl.classList.toggle("open");
};
backdropEl.onclick = closeMobileNav;

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    openSearch();
  } else if (e.key === "Escape" && !searchModal.hidden) {
    closeSearch();
  }
});

window.addEventListener("hashchange", () => {
  renderPage(location.hash.replace(/^#/, "") || "intro");
});

renderPage(location.hash.replace(/^#/, "") || "intro");

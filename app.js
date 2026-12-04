/* Hash-routed views over data.json (news, ai, learn, predictions).
   Every node is built with h(), so collected text only ever lands in text nodes. */
"use strict";

const SECTIONS = ["경제", "사회", "과학", "기술", "국제"];
const LISTS = new Set(["전체", ...SECTIONS, "AI소식"]);
const PAGES = new Set(["learn", "predict", "ranking", "press"]);
const TABS = [["#/", "홈"], ["#/s/전체", "최신"], ...SECTIONS.map(c => ["#/s/" + c, c]), null,
  ["#/s/AI소식", "AI소식"], ["#/learn", "AI학습"], ["#/predict", "예측"], null,
  ["#/ranking", "랭킹"], ["#/press", "출처별"]];
const TIERS = { all: [0, 100, "전체 점수"], top: [80, 100, "80점 이상"], high: [70, 79, "70점대"],
  mid: [60, 69, "60점대"], low: [0, 59, "60점 미만"] };
const PERIODS = { "1": [1, "오늘"], "3": [3, "3일"], "7": [7, "7일"], "0": [0, "전체 기간"] };
const STEP = 20;

let ALL = [], NEWS = [], PREDICTIONS = [], latest = "", loaded = false, moved = false;
const byKey = new Map();
const shown = new Map();      // list length per route, kept for "더보기" and the back button
const scrollPos = new Map();
const marked = new Set();
let currentHash = location.hash || "#/";

const $ = id => document.getElementById(id);

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value !== false && value != null) el.setAttribute(name, value);
  }
  el.append(...kids.flat(Infinity).filter(k => k !== false && k != null && k !== "").map(glue));
  return el;
}

/* keep-all still lets a line break next to punctuation. A word joiner (U+2060) on both
   sides keeps the whole space-delimited chunk together. */
const glue = k => typeof k === "string"
  ? k.replace(/(?<=\S)(?=[\p{P}\p{Sm}])|(?<=[\p{P}\p{Sm}])(?=\S)/gu, "\u2060") : k;

const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return "출처 미표시"; } };
const unquote = v => String(v ?? "").trim().replace(/^["']|["']$/g, "").replace(/\\(["'])/g, "$1");
const enc = encodeURIComponent;

function hashKey(text) {
  let n = 0;
  for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0;
  return "t" + (n >>> 0).toString(36);
}

function normalize(list, kind) {
  return list.map(it => {
    const url = safeUrl(it.url);
    const item = { ...it, kind, url, key: it.id || hashKey(it.t || ""),
      section: kind === "ai" ? "AI소식" : kind === "learn" ? "AI학습" : it.c,
      source: url ? hostOf(url) : "출처 미표시", date: String(it.date || "").slice(0, 10), s: Number(it.s) || 0 };
    byKey.set(item.key, item);
    return item;
  });
}

const newest = (a, b) => b.date.localeCompare(a.date) || b.s - a.s;
const best = (a, b) => b.s - a.s || b.date.localeCompare(a.date);
const daysBefore = (date, n) => new Date(Date.parse(date) - n * 86400000).toISOString().slice(0, 10);
const within = (list, days) => days && latest ? list.filter(i => i.date > daysBefore(latest, days)) : list;
const inSection = name => name === "전체" ? NEWS
  : name === "AI소식" ? ALL.filter(i => i.kind === "ai")
  : name === "AI학습" ? ALL.filter(i => i.kind === "learn")
  : NEWS.filter(i => i.c === name);
const sectionHref = name => name === "AI학습" ? "#/learn" : "#/s/" + name;

/* Highest scores among recent items; widens the window when a section had a quiet few days. */
function headlines(list, n) {
  let pool = within(list, 3);
  if (pool.length < n) pool = within(list, 14);
  if (pool.length < n) pool = list;
  return [...pool].sort(best).slice(0, n);
}

const link = it => "#/read/" + enc(it.key);
const shortDate = date => date ? date.slice(5).replace("-", ".") + "." : "";
const empty = text => h("p", { class: "empty" }, text);
const note = text => h("p", { class: "note" }, text);

function row(it, lead) {
  return h("li", { class: lead ? "row lead" : "row" },
    h("a", { href: link(it) },
      h("span", { class: "tt" }, it.t),
      h("p", { class: "lede" }, it.d),
      h("span", { class: "meta" },
        h("span", { class: "press" }, it.source),
        h("span", null, it.kind === "learn" ? `${it.vendor || "기타"} · ${it.type || "기타"}` : it.section),
        h("span", null, shortDate(it.date))),
      h("span", { class: "score", title: "평가 점수" }, it.s)));
}

const headlineList = list => h("ul", { class: "list" }, list.map((it, i) => row(it, i === 0)));

function brief(list, numbered) {
  if (!list.length) return empty("항목이 없습니다.");
  return h("ol", { class: "brief" }, list.map((it, i) => h("li", null,
    h("a", { href: link(it) }, numbered && h("span", { class: "no" }, i + 1), h("span", { class: "tt" }, it.t)))));
}

function block(title, body, more, level = "h2") {
  return h("section", { class: "block" },
    h("div", { class: "block-head" }, h(level, null, title), more && h("a", { class: "more", href: more }, "더보기 ›")),
    body);
}

const pageHead = title => h("div", { class: "block-head" }, h("h1", null, title));

function chips(options, active, href, count) {
  return h("div", { class: "chips" }, Object.entries(options).map(([k, v]) =>
    h("a", { class: "chip", href: href(k), "aria-current": k === active ? "true" : false },
      v[v.length - 1] + (count ? ` ${count(v)}` : ""))));
}

/* Latest list with date headers and a "더보기" button. */
function feed(list) {
  const n = shown.get(currentHash) || STEP;
  if (!list.length) return empty("해당하는 기사가 없습니다.");
  const out = [];
  let last = null, ul = null;
  for (const it of list.slice(0, n)) {
    if (it.date !== last) {
      last = it.date;
      ul = h("ul", { class: "list" });
      out.push(h("h3", { class: "daymark" }, it.date || "날짜 없음"), ul);
    }
    ul.append(row(it));
  }
  if (list.length > n) {
    out.push(h("button", { class: "morebtn", type: "button", "data-more": n + STEP },
      `기사 더보기 (${Math.min(n, list.length)} / ${list.length})`));
  }
  return out;
}

/* Headline block plus the score-filtered latest list, shared by sections and AI학습.
   "전체" (the 최신 tab) is the list only: home already shows the headlines of all news. */
function listPage(name, base, tier) {
  const list = inSection(name);
  const key = Object.hasOwn(TIERS, tier) ? tier : "all";
  const [lo, hi] = TIERS[key];
  const listOnly = name === "전체";
  const latestBlock = block("최신 뉴스", [
    chips(TIERS, key, k => `${base}/${k}`, ([a, b]) => list.filter(i => i.s >= a && i.s <= b).length),
    feed(list.filter(i => i.s >= lo && i.s <= hi).sort(newest)),
  ], null, listOnly ? "h1" : "h2");
  return listOnly ? [latestBlock] : [block(name + " 헤드라인", headlineList(headlines(list, 5)), null, "h1"), latestBlock];
}

const views = {
  home() {
    return [
      block("헤드라인", headlineList(headlines(NEWS, 6)), "#/ranking", "h1"),
      h("div", { class: "grid" }, SECTIONS.map(c => block(c, brief(headlines(inSection(c), 4)), "#/s/" + c))),
    ];
  },
  section: (name, tier) => listPage(name, "#/s/" + enc(name), tier),
  learn: tier => listPage("AI학습", "#/learn", tier),
  ranking(period) {
    const key = Object.hasOwn(PERIODS, period) ? period : "3";
    return [
      pageHead("랭킹 뉴스"),
      note("조회수가 아니라 평가 점수 순입니다."),
      chips(PERIODS, key, k => "#/ranking/" + k),
      h("div", { class: "grid" }, [...SECTIONS, "AI소식", "AI학습"].map(c =>
        block(c, brief(within(inSection(c), PERIODS[key][0]).sort(best).slice(0, 10), true)))),
    ];
  },
  press(host) {
    if (host) {
      return [
        block(host, feed(ALL.filter(i => i.source === host).sort(newest)), null, "h1"),
        h("p", null, h("a", { class: "btn", href: "#/press" }, "‹ 출처 목록")),
      ];
    }
    const groups = new Map();
    for (const it of ALL) {
      if (!it.url) continue;
      if (!groups.has(it.source)) groups.set(it.source, []);
      groups.get(it.source).push(it);
    }
    const top = [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, 24);
    return [
      pageHead("출처별 뉴스"),
      note("원문 주소 기준, 기사가 많은 24곳입니다."),
      h("div", { class: "grid" }, top.map(([name, list]) =>
        block(`${name} (${list.length})`, brief(list.sort(newest).slice(0, 5)), "#/press/" + enc(name)))),
    ];
  },
  predict() {
    return block(`예측 ${PREDICTIONS.length}건`, [
      note("뉴스 사이 상호연관성 분석입니다. 확정 사실이 아닙니다."),
      PREDICTIONS.length ? PREDICTIONS.map(p => h("details", { class: "pred" },
        h("summary", null, unquote(p.t)),
        h("p", null, unquote(p.d)),
        h("p", { class: "meta" }, "신뢰도 " + (unquote(p.conf) || "-")))) : empty("예측이 없습니다."),
    ], null, "h1");
  },
  search(q) {
    const needle = q.replaceAll("\u2060", "").trim().toLowerCase(); // pasted titles carry joiners
    const found = needle ? ALL.filter(i => [i.t, i.d, i.content, i.source, i.vendor, i.type, i.fresh]
      .join(" ").toLowerCase().includes(needle)).sort(newest) : [];
    return block(`"${q}" 검색 결과 ${found.length}건`, feed(found), null, "h1");
  },
  read(key) {
    const it = byKey.get(key);
    if (!it) {
      return [empty("기사를 찾을 수 없습니다. 갱신으로 목록에서 빠졌을 수 있습니다."), h("a", { class: "btn", href: "#/" }, "홈으로")];
    }
    markRead(it.id);
    const others = headlines(inSection(it.section).filter(i => i.key !== it.key), 5);
    return [
      h("article", { class: "article" },
        h("a", { class: "crumb", href: sectionHref(it.section) }, it.section),
        h("h1", null, it.t),
        h("div", { class: "meta" },
          h("span", { class: "press" }, it.source),
          h("span", null, it.date),
          h("span", null, `평가 ${it.s}점`),
          it.vendor && h("span", null, `${it.vendor} · ${it.type || "기타"}`),
          it.kind !== "news" && it.fresh && h("span", null, it.fresh)),
        h("div", { class: "body" }, it.content || it.d || "(본문 없음)"),
        note("자동 수집·요약한 내용입니다. 정확한 내용은 원문에서 확인하세요."),
        h("div", { class: "actions" },
          it.url && h("a", { class: "btn primary", href: it.url, target: "_blank", rel: "noopener noreferrer" }, "원문 보기"),
          h("button", { class: "btn", type: "button", "data-back": "" }, "목록"))),
      block(it.section + " 주요 뉴스", brief(others), sectionHref(it.section)),
    ];
  },
};

/* Read tracking feeds the 30-day retention policy; only news items have an id. */
function markRead(id) {
  if (!id || marked.has(id)) return;
  marked.add(id);
  try {
    const url = "/api/mark-read?id=" + enc(id);
    if (!navigator.sendBeacon || !navigator.sendBeacon(url)) fetch(url, { keepalive: true }).catch(() => {});
  } catch (e) { /* never block reading */ }
}

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/")
    .map(p => { try { return decodeURIComponent(p); } catch (e) { return p; } });
  const [head, a, b] = parts;
  if (head === "s" && LISTS.has(a)) return { view: "section", args: [a, b], tab: "#/s/" + a, rank: a };
  if (head === "search") return { view: "search", args: [parts.slice(1).join("/")], tab: "", rank: "전체" };
  if (head === "read") {
    const section = byKey.get(a)?.section;
    return { view: "read", args: [a], tab: section ? sectionHref(section) : "", rank: section || "전체" };
  }
  if (PAGES.has(head)) return { view: head, args: [a], tab: "#/" + head, rank: head === "learn" ? "AI학습" : "전체" };
  return { view: "home", args: [], tab: "#/", rank: "전체" };
}

function render() {
  const route = parseRoute();
  document.querySelectorAll("#tabs a").forEach(a => {
    if (a.dataset.tab === route.tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  // Narrow screens scroll the tab row; keep the current tab in sight.
  const row = $("tabs"), current = row.querySelector("[aria-current]");
  if (current) row.scrollLeft = current.offsetLeft - row.offsetLeft - (row.clientWidth - current.offsetWidth) / 2;
  if (!loaded) return;
  $("main").replaceChildren(...[views[route.view](...route.args)].flat(Infinity));
  $("rank").replaceChildren(brief(headlines(inSection(route.rank), 10), true));
  $("rankTitle").textContent = (route.rank === "전체" ? "" : route.rank + " ") + "점수 랭킹";
  const title = $("main").querySelector("h1");
  document.title = route.view === "home" || !title ? "세상의 눈 모아보기" : title.textContent + " · 세상의 눈";
}

function onRoute() {
  const from = currentHash;
  scrollPos.set(from, scrollY);
  currentHash = location.hash || "#/";
  moved = true;
  render();
  // Coming back from an article returns to the same place in the list.
  scrollTo(0, from.startsWith("#/read/") ? scrollPos.get(currentHash) || 0 : 0);
}

function renderCalendar() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const cells = Array(new Date(y, m, 1).getDay()).fill(null);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) cells.push(d);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let r = 0; r < cells.length; r += 7) {
    weeks.push(h("tr", null, cells.slice(r, r + 7).map(d => h("td", { class: d === now.getDate() ? "now" : false }, d))));
  }
  $("minical").replaceChildren(h("table", null,
    h("caption", null, `${y}년 ${m + 1}월`),
    h("thead", null, h("tr", null, [..."일월화수목금토"].map(w => h("th", null, w)))),
    h("tbody", null, weeks)));
}

const WMO_MAP = {
  0:{icon:"☀️",desc:"맑음"}, 1:{icon:"🌤️",desc:"대체로 맑음"}, 2:{icon:"⛅",desc:"부분 흐림"}, 3:{icon:"☁️",desc:"흐림"},
  45:{icon:"🌫️",desc:"안개"}, 48:{icon:"🌫️",desc:"서리 안개"},
  51:{icon:"🌦️",desc:"가벼운 이슬비"}, 53:{icon:"🌦️",desc:"이슬비"}, 55:{icon:"🌦️",desc:"강한 이슬비"},
  61:{icon:"🌧️",desc:"가벼운 비"}, 63:{icon:"🌧️",desc:"비"}, 65:{icon:"🌧️",desc:"강한 비"},
  71:{icon:"🌨️",desc:"가벼운 눈"}, 73:{icon:"🌨️",desc:"눈"}, 75:{icon:"🌨️",desc:"강한 눈"},
  80:{icon:"🌦️",desc:"소나기"}, 81:{icon:"🌦️",desc:"강한 소나기"}, 82:{icon:"🌦️",desc:"매우 강한 소나기"},
  95:{icon:"⛈️",desc:"뇌우"}, 96:{icon:"⛈️",desc:"우박 동반 뇌우"}, 99:{icon:"⛈️",desc:"강한 우박 뇌우"},
};

function loadJakartaWeather() {
  fetch("https://api.open-meteo.com/v1/forecast?latitude=-6.2088&longitude=106.8456&current_weather=true")
    .then(r => r.json())
    .then(d => {
      const cw = d.current_weather;
      const info = WMO_MAP[cw.weathercode] || { icon: "🌍", desc: "정보없음" };
      $("jakartaTemp").textContent = Math.round(cw.temperature) + "°C";
      $("jakartaIcon").textContent = info.icon;
      $("jakartaDesc").textContent = info.desc;
    })
    .catch(() => { $("jakartaDesc").textContent = "날씨 로드 실패"; });
}

function lunarSuffix(dateStr) {
  try {
    const parts = (dateStr || "").split(" ")[0].split("-").map(Number);
    if (parts.length < 3 || typeof Solar === "undefined") return "";
    const lunar = Solar.fromYmd(parts[0], parts[1], parts[2]).getLunar();
    const lm = lunar.getMonth();
    const leap = lm < 0 ? "윤" : "";
    return ` (음력 ${lunar.getYear()}년 ${leap}${Math.abs(lm)}월 ${lunar.getDay()}일)`;
  } catch (e) { return ""; }
}

function start(data) {
  NEWS = normalize(data.items || [], "news");
  ALL = NEWS.concat(normalize(data.ai || [], "ai"), normalize(data.learn || [], "learn"));
  PREDICTIONS = data.predictions || [];
  latest = NEWS.reduce((max, i) => i.date > max ? i.date : max, "");
  const avg = NEWS.length ? (NEWS.reduce((sum, i) => sum + i.s, 0) / NEWS.length).toFixed(1) : "0";
  $("updated").textContent = (data.generated_at || "-") + lunarSuffix(data.generated_at);
  $("count").textContent = `${NEWS.length}건 수집 · 평균 ${avg}점 · 예측 ${PREDICTIONS.length}건`;
  loaded = true;
  render();
}

$("tabs").replaceChildren(...TABS.map(t => t
  ? h("li", null, h("a", { href: t[0], "data-tab": t[0] }, t[1]))
  : h("li", { class: "sep", "aria-hidden": "true" })));
$("skip").addEventListener("click", e => { e.preventDefault(); $("main").focus(); });
$("searchForm").addEventListener("submit", e => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q) location.hash = "#/search/" + enc(q);
});
$("main").addEventListener("click", e => {
  const more = e.target.closest("[data-more]");
  if (more) {
    const y = scrollY;
    shown.set(currentHash, Number(more.dataset.more));
    render();
    scrollTo(0, y);
  } else if (e.target.closest("[data-back]")) {
    if (moved) history.back();
    else location.hash = "#/";
  }
});
history.scrollRestoration = "manual";
addEventListener("hashchange", onRoute);
render();
renderCalendar();
loadJakartaWeather();
fetch("./data.json", { cache: "no-cache" })  // revalidate: unchanged data returns 304
  .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
  .then(start)
  .catch(e => { $("main").replaceChildren(empty(`뉴스를 불러오지 못했습니다 (${e.message}). 새로고침해 주세요.`)); });

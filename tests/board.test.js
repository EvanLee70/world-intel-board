// Run: node --test tests/
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

// Just enough DOM for app.js to run: nodes keep their tag, attributes and children.
function fakeNode(tag) {
  return {
    tag, attrs: {}, kids: [], dataset: {}, textContent: "",
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    append(...k) { this.kids.push(...k); },
    replaceChildren(...k) { this.kids = k; },
    addEventListener() {}, querySelector() { return null; },
  };
}

function load(hash) {
  const nodes = {};
  const context = vm.createContext({
    URL, location: { hash }, history: {}, navigator: {}, addEventListener() {},
    fetch: () => new Promise(() => {}),
    document: {
      createElement: fakeNode, querySelectorAll: () => [], title: "",
      getElementById: id => nodes[id] || (nodes[id] = fakeNode("div")),
    },
  });
  vm.runInContext(read("app.js"), context);
  return { run: code => vm.runInContext(code, context), nodes };
}

const text = node => typeof node !== "object" ? String(node) : node.kids.map(text).join(" ");
const item = { id: "a", t: "<img src=x onerror=1>", c: "경제", d: "d", s: 91, date: "2026-12-01", url: "https://www.example.com/a" };

test("normal input: items render in their section and markup stays text", () => {
  const app = load("#/s/%EA%B2%BD%EC%A0%9C");
  app.run(`start(${JSON.stringify({ generated_at: "2026-12-01 00:00", items: [item], predictions: [] })})`);
  assert.match(text(app.nodes.main), /경제 헤드라인/);
  assert.ok(text(app.nodes.main).includes(item.t));
  assert.ok(text(app.nodes.main).includes("example.com"));
});

test("read view shows fresh only where it names a source, not a news freshness flag", () => {
  const news = load("#/read/a");
  news.run(`start(${JSON.stringify({ generated_at: "2026-12-01 00:00", items: [{ ...item, fresh: "volatile" }], predictions: [] })})`);
  assert.ok(text(news.nodes.main).includes(item.t));
  assert.ok(!text(news.nodes.main).includes("volatile"));
});

test("latest tab lists all news without repeating the home headlines", () => {
  const app = load("#/s/%EC%A0%84%EC%B2%B4");
  app.run(`start({ items: [${JSON.stringify(item)}] })`);
  assert.match(text(app.nodes.main), /최신 뉴스/);
  assert.doesNotMatch(text(app.nodes.main), /헤드라인/);
});

test("empty input: no items shows an empty state", () => {
  const app = load("#/s/%EA%B2%BD%EC%A0%9C");
  app.run("start({})");
  assert.match(text(app.nodes.main), /해당하는 기사가 없습니다/);
});

test("invalid input: bad routes fall back and unsafe URLs are dropped", () => {
  const app = load("#/");
  for (const hash of ["#/constructor", "#/s/nope", "#/%E0%A4%A", "#/ranking/__proto__"]) {
    app.run(`location.hash = ${JSON.stringify(hash)}`);
    app.run(`start({ items: [${JSON.stringify(item)}] })`);
    assert.ok(app.nodes.main.kids.length, hash);
  }
  assert.strictEqual(app.run('safeUrl("javascript:alert(1)")'), "");
});

test("AI tabs come from data.json and a missing feed is empty", () => {
  const data = { ai: [{ t: "<b>ai item</b>", s: 80, date: "2026-12-01" }],
    learn: [{ t: "learn item", s: 80, date: "2026-12-01", vendor: "Claude", type: "Skill" }] };
  for (const [hash, title] of [["#/s/AI%EC%86%8C%EC%8B%9D", "<b>ai item</b>"], ["#/learn", "learn item"]]) {
    const app = load(hash);
    app.run(`start(${JSON.stringify(data)})`);
    assert.ok(text(app.nodes.main).includes(title), title);
    app.run("start({})");
    assert.ok(!text(app.nodes.main).includes(title), title);
  }
});

test("politics, culture and environment have no tab, and the brand has no suffix", () => {
  const app = load("#/");
  const tabs = app.run('TABS.filter(Boolean).map(t => t[1])');
  for (const name of ["정치", "문화", "환경"]) assert.ok(!tabs.includes(name), name);
  assert.strictEqual(app.run("SECTIONS.join()"), "경제,사회,과학,기술,국제");
  assert.match(read("index.html"), /<span><b>세상의 눈<\/b><\/span>/);
});

test("index.html carries no collected data, so bot text is never run as script", () => {
  assert.doesNotMatch(read("index.html"), /AI_ITEMS|AI_LEARN_ITEMS/);
});

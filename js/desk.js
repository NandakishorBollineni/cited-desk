// Cited Desk: the page's own logic. The assistant calls the same methods through
// site-actions.js, so the manual page and the agent share one set of rules.
//
// Nothing here calls a model. Search is keyword scoring over the published index,
// reading a rule is a fetch of the published text, and checking a quote is a string
// match. That is the point of the site: the check cannot be talked around.

const CORPUS_DIR = "./corpus/";
const LEDGER_LIMIT = 40;

/** Collapse whitespace and case so a quote is checked against the published text. */
export function normalize(text) {
  return String(text || "")
    .replace(/\u00ad/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Split a query into searchable words, dropping very short ones. */
function words(query) {
  return normalize(query)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

export class CitedDesk {
  constructor() {
    this.index = [];
    this.meta = new Map();
    this.texts = new Map();
    this.state = { query: "", results: [], selected: null, ledger: [], checks: 0, passed: 0 };
  }

  /** Load the published corpus: every rule's metadata and its full text, in one file. */
  async load() {
    const response = await fetch(`${CORPUS_DIR}rules.json`, { cache: "force-cache" });
    if (!response.ok) {
      throw new Error(`Could not load the rule corpus (HTTP ${response.status}).`);
    }
    const docs = await response.json();
    this.texts = new Map(docs.map((doc) => [doc.id, doc.text]));
    this.index = docs.map(({ text, ...meta }) => meta);
    this.meta = new Map(this.index.map((entry) => [entry.id, entry]));
    return this.index.length;
  }

  /** The published text of one rule. */
  async text(id) {
    if (!this.texts.has(id)) {
      throw new Error(`No published text for ${id}.`);
    }
    return this.texts.get(id);
  }

  /** Score every published rule against a query and return the best matches. */
  search(query, limit = 8) {
    const terms = words(query);
    if (!terms.length) {
      return { ok: false, reason: "Give at least one word of three letters or more to search for." };
    }
    const scored = [];
    for (const entry of this.index) {
      const title = normalize(entry.title);
      const agencies = normalize((entry.agencies || []).join(" "));
      const abstract = normalize(entry.abstract);
      let score = 0;
      let matched = 0;
      for (const term of terms) {
        let hit = 0;
        if (title.includes(term)) hit += 6;
        if (agencies.includes(term)) hit += 3;
        if (abstract.includes(term)) hit += 2;
        if (hit) matched += 1;
        score += hit;
      }
      if (score) {
        // Reward rules that match more of the query, and shorter titles slightly.
        scored.push({ entry, score: score + matched * 4 });
      }
    }
    scored.sort((a, b) => b.score - a.score || (b.entry.date || "").localeCompare(a.entry.date || ""));
    const results = scored.slice(0, limit).map(({ entry }) => ({
      id: entry.id,
      title: entry.title,
      agencies: entry.agencies,
      date: entry.date,
      url: entry.url,
      chars: entry.chars,
      abstract: entry.abstract.length > 320 ? `${entry.abstract.slice(0, 317)}...` : entry.abstract,
    }));
    this.state.query = query;
    this.state.results = results;
    this.render();
    return {
      ok: true,
      query,
      total_matches: scored.length,
      results,
      note: results.length
        ? "These are the published rules that match. Read one with read_rule before quoting it."
        : "No published rule matches that query. Say so; do not answer from memory.",
    };
  }

  /** Open one rule: its published metadata and the start of its text. */
  async readRule(id, offset = 0, length = 4000) {
    const entry = this.meta.get(id);
    if (!entry) {
      return { ok: false, reason: `No published rule has the id ${id}. Search first.` };
    }
    const text = await this.text(id);
    const start = Math.max(0, Math.min(Math.floor(offset) || 0, text.length));
    const size = Math.max(200, Math.min(Math.floor(length) || 4000, 8000));
    const slice = text.slice(start, start + size);
    this.state.selected = { ...entry, offset: start };
    this.render();
    return {
      ok: true,
      id,
      title: entry.title,
      agencies: entry.agencies,
      date: entry.date,
      url: entry.url,
      chars: text.length,
      offset: start,
      returned: slice.length,
      text: slice,
      next_offset: start + slice.length < text.length ? start + slice.length : null,
      note: "Quote from this text exactly. Every quote you use must pass check_quote.",
    };
  }

  /**
   * Check one quote against the published text of one rule. Whitespace, case and
   * curly quotes are normalized; nothing else is. No model is involved.
   */
  async checkQuote(id, quote) {
    const entry = this.meta.get(id);
    if (!entry) {
      return { ok: false, reason: `No published rule has the id ${id}.` };
    }
    const needle = normalize(quote);
    if (needle.length < 12) {
      return { ok: false, reason: "A quote must be at least 12 characters, so it can be checked." };
    }
    const text = await this.text(id);
    const haystack = normalize(text);
    const at = haystack.indexOf(needle);
    const found = at !== -1;
    const context = found
      ? haystack.slice(Math.max(0, at - 90), Math.min(haystack.length, at + needle.length + 90))
      : null;
    const check = {
      id: entry.id,
      title: entry.title,
      quote: String(quote).trim(),
      found,
      checkedAt: new Date().toISOString(),
    };
    this.state.checks += 1;
    if (found) {
      this.state.passed += 1;
    }
    this.state.ledger.unshift(check);
    this.state.ledger = this.state.ledger.slice(0, LEDGER_LIMIT);
    this.render();
    return {
      ok: true,
      id,
      title: entry.title,
      found,
      checked_characters: needle.length,
      document_characters: haystack.length,
      context,
      verdict: found
        ? "The quote is in the published text of this rule."
        : "The quote is NOT in the published text of this rule. Do not use it. Drop the claim or quote a sentence you read with read_rule.",
    };
  }

  /** What the page shows now, as plain data. */
  getState() {
    const selected = this.state.selected
      ? {
          id: this.state.selected.id,
          title: this.state.selected.title,
          agencies: this.state.selected.agencies,
          date: this.state.selected.date,
          url: this.state.selected.url,
          chars: this.state.selected.chars,
        }
      : null;
    return {
      corpus: {
        documents: this.index.length,
        earliest: this.index.length ? this.index[this.index.length - 1].date : null,
        latest: this.index.length ? this.index[0].date : null,
        source: "Federal Register final rules, public domain (17 U.S.C. 105)",
      },
      query: this.state.query,
      results: this.state.results.slice(0, 6).map((r) => ({
        id: r.id,
        title: r.title,
        agencies: r.agencies,
        date: r.date,
      })),
      selected,
      checks: this.state.checks,
      passed: this.state.passed,
      ledger: this.state.ledger.slice(0, 10).map((c) => ({
        id: c.id,
        quote: c.quote.length > 160 ? `${c.quote.slice(0, 157)}...` : c.quote,
        found: c.found,
      })),
    };
  }

  /** The ids in the corpus, for the action schema's enum. */
  ids() {
    return this.index.map((entry) => entry.id);
  }

  // ---- the page ----------------------------------------------------------

  render() {
    const results = document.querySelector("#cd-results");
    const selected = document.querySelector("#cd-selected");
    const ledger = document.querySelector("#cd-ledger");
    if (!results) {
      return;
    }
    results.replaceChildren();
    const summary = document.querySelector("#cd-results-summary");
    if (summary) {
      summary.textContent = this.state.query
        ? `${this.state.results.length} of ${this.index.length} published rules match "${this.state.query}".`
        : `${this.index.length} published final rules, newest first.`;
    }
    const shown = this.state.results.length
      ? this.state.results
      : this.index.slice(0, 8).map((entry) => ({ ...entry }));
    for (const entry of shown) {
      const item = document.createElement("li");
      item.className = "cd-rule";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "cd-rule-open";
      button.dataset.id = entry.id;
      const title = document.createElement("span");
      title.className = "cd-rule-title";
      title.textContent = entry.title;
      const meta = document.createElement("span");
      meta.className = "cd-rule-meta";
      meta.textContent = `${(entry.agencies || []).join(", ")} | ${entry.date} | ${entry.id}`;
      button.append(title, meta);
      button.addEventListener("click", () => this.readRule(entry.id, 0, 4000).then(() => this.renderSelected()));
      item.append(button);
      results.append(item);
    }
    this.renderSelected();
    if (ledger) {
      ledger.replaceChildren();
      const counts = document.querySelector("#cd-ledger-counts");
      if (counts) {
        counts.textContent = this.state.checks
          ? `${this.state.passed} of ${this.state.checks} quotes found in the published text.`
          : "No quotes checked yet.";
      }
      for (const check of this.state.ledger.slice(0, 12)) {
        const row = document.createElement("li");
        row.className = `cd-check ${check.found ? "cd-check-pass" : "cd-check-fail"}`;
        const mark = document.createElement("span");
        mark.className = "cd-check-mark";
        mark.textContent = check.found ? "found" : "not found";
        const quote = document.createElement("q");
        quote.textContent = check.quote.length > 140 ? `${check.quote.slice(0, 137)}...` : check.quote;
        const where = document.createElement("span");
        where.className = "cd-check-doc";
        where.textContent = check.id;
        row.append(mark, quote, where);
        ledger.append(row);
      }
    }
    void selected;
  }

  renderSelected() {
    const panel = document.querySelector("#cd-selected");
    if (!panel) {
      return;
    }
    panel.replaceChildren();
    const selected = this.state.selected;
    if (!selected) {
      panel.textContent = "Choose a rule above to read it here.";
      return;
    }
    const heading = document.createElement("h3");
    heading.textContent = selected.title;
    const meta = document.createElement("p");
    meta.className = "cd-rule-meta";
    meta.textContent = `${(selected.agencies || []).join(", ")} | published ${selected.date} | ${selected.chars.toLocaleString()} characters`;
    const link = document.createElement("a");
    link.href = selected.url;
    link.rel = "noopener";
    link.textContent = "Read it on federalregister.gov";
    const body = document.createElement("pre");
    body.className = "cd-text";
    const text = this.texts.get(selected.id) || "";
    body.textContent = text.slice(selected.offset || 0, (selected.offset || 0) + 4000);
    panel.append(heading, meta, link, body);
  }
}

/** The page object the actions module and the assistant mount import. */
export class App {
  static page = null;
}

App.page = new CitedDesk();

/** Boot the page. It works with or without the assistant. */
export async function start() {
  const check = document.querySelector("#cd-check");
  if (check) {
    check.addEventListener("submit", async (event) => {
      event.preventDefault();
      const doc = document.querySelector("#cd-check-doc").value.trim();
      const quote = document.querySelector("#cd-check-quote").value.trim();
      const verdict = document.querySelector("#cd-check-verdict");
      try {
        const result = await App.page.checkQuote(doc, quote);
        verdict.textContent = result.ok === false ? result.reason : result.verdict;
        verdict.className = result.found ? "cd-hint cd-pass" : "cd-hint cd-fail";
      } catch (error) {
        verdict.textContent = `Could not check that: ${error.message}`;
        verdict.className = "cd-hint cd-fail";
      }
    });
  }
  const form = document.querySelector("#cd-search");
  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const input = document.querySelector("#cd-query");
      App.page.search(input.value || "", 8);
    });
  }
  try {
    await App.page.load();
    App.page.render();
    const status = document.querySelector("#cd-corpus-status");
    if (status) {
      const first = App.page.index[App.page.index.length - 1];
      const last = App.page.index[0];
      status.textContent = `${App.page.index.length} final rules published between ${first.date} and ${last.date}.`;
    }
  } catch (error) {
    const status = document.querySelector("#cd-corpus-status");
    if (status) {
      status.textContent = "The rule index could not load. The assistant is still available below.";
    }
    console.error(error);
  }
}

if (typeof document !== "undefined" && document.querySelector("#cd-search")) {
  start();
}

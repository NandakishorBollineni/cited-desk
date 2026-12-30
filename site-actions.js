// Registers Cited Desk's operations with the agent runtime. The rules live in
// js/cited-desk.js; this module only wraps them, so the page's own controls and the
// assistant run the same code.
import { App } from "./js/cited-desk.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.stateAction());
    actions.register(SiteActions.searchAction());
    actions.register(SiteActions.readAction());
    actions.register(SiteActions.checkAction());
  }

  static stateAction() {
    return {
      name: "get_site_state",
      description:
        "Read what this page shows now: the corpus size and date range, the last search and its top results, the rule currently open, and every quote check run so far with its verdict. Call it before answering, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static searchAction() {
    return {
      name: "search_rules",
      description:
        "Search the published corpus of US federal final rules by keyword. Returns up to 8 rules with id, title, agencies, publication date and an abstract excerpt. Use it to find which rules could answer the visitor's question. It does not read the rule text: call read_rule for that.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["query"],
        properties: {
          query: { type: "string", minLength: 3, maxLength: 200, description: "Keywords from the visitor's question." },
          limit: { type: "integer", minimum: 1, maximum: 8, description: "How many rules to return. Default 8." },
        },
      },
      execute: (args) => App.page.search(args.query, args.limit || 8),
    };
  }

  static readAction() {
    return {
      name: "read_rule",
      description:
        "Read the published text of one rule, from a character offset. Returns the metadata, a slice of the text and next_offset when there is more. Quote only sentences that appear in the returned text, word for word. Call search_rules first to get an id.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", description: "The rule id from search_rules, such as 2026-26549." },
          offset: { type: "integer", minimum: 0, description: "Character offset to start at. Default 0." },
          length: { type: "integer", minimum: 200, maximum: 8000, description: "Characters to return, 200 to 8000. Default 4000." },
        },
      },
      execute: (args) => App.page.readRule(args.id, args.offset || 0, args.length || 4000),
    };
  }

  static checkAction() {
    return {
      name: "check_quote",
      description:
        "Check one exact quote against the published text of the rule it cites. The check is a plain string match in the browser, not a model. Returns found true or false, with context. Record it in the page's check ledger: the visitor sees every result. Run it on every quote before you use it.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id", "quote"],
        properties: {
          id: { type: "string", description: "The rule id the quote comes from." },
          quote: { type: "string", minLength: 12, maxLength: 600, description: "The words to check, copied exactly from read_rule output." },
        },
      },
      execute: (args) => App.page.checkQuote(args.id, args.quote),
    };
  }
}

export const registerActions = SiteActions.registerActions;

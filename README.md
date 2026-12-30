# Cited Desk

An open agentic website built to the [Worldwide Agentic Web MVP Profile
0.3](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

Ask a question about a recent US federal rule. The assistant searches the rules published
on this site, reads the one that matters, and answers from that text only. Every quotation
it uses is checked against the published rule by a plain string match in the browser, not
by a model. A quotation that is not in the published text is marked **not found** in the
check ledger, and the assistant has to drop the claim.

## Why it exists

An agent that answers legal or regulatory questions is easy to build and hard to trust: a
plausible sentence and a fabricated one look the same in chat. Cited Desk makes the check
visible and mechanical. The checker is `String.prototype.indexOf` on normalised text, so a
judge, a reader or another agent can verify the trust claim without trusting anyone.

This is also a tool other agentic websites can call: the network is published at
`cited_desk`, with `agent-manifest.json` at the site root.

## What is in the box

- `index.html`, `styles.css`: the page. Search, read a rule, the check ledger, and the
  assistant. It works with or without the assistant.
- `js/cited-desk.js`: the page object. `search`, `readRule`, `checkQuote`, `getState`. The
  page's own controls and the assistant call the same methods.
- `site-actions.js`: the four actions the agents get: `get_site_state`, `search_rules`,
  `read_rule`, `check_quote`.
- `cited_desk.hocon` and `cited_desk.network.json`: the agent network. A front agent that
  searches and reads, and a separate `quote_checker` agent that owns the check tool and
  cannot answer the visitor.
- `agent-manifest.json`, `links.json`, `agent-mcp.json`, `.well-known/`: the public bundle.
- `runtime/`: Cognizant AI Lab's nsdeploy browser runtime, Apache-2.0, copied unchanged.
- `corpus/`: 102 recent US federal final rules, from the Federal Register's own API, with
  one source URL per document.

## The corpus and its licence

The documents are US federal government works. Under 17 U.S.C. 105 they are not subject to
copyright in the United States, which is why they can be redistributed here. Each document
keeps its `federalregister.gov` URL. The corpus is a sample of final rules published from
September 2026 onward, not the whole Federal Register.

## Run it

```shell
node scripts/serve_site.mjs . --port 8080     # or any static server that sends CORS headers
```

Open the printed address, then open **AI model settings**, paste your own OpenAI-compatible
key (a free Groq key works; the site defaults to `llama-3.3-70b-versatile` on Groq), and
ask: *what does the food labeling compliance date rule require?*

The visitor pays for their own inference; the site host pays for nothing. No key is stored
on the site.

## Build the network

```shell
node scripts/build_network.mjs cited_desk.hocon --manifest agent-manifest.json
```

`scripts/` holds the challenge's own build and serve scripts, kept here so the network can
be rebuilt without the parent repository.

## What this is not

Not legal advice. Not a compliance service. Not the whole Federal Register. The check proves
the quoted words are in the published rule; it does not prove the rule applies to you, that
the answer is complete, or that the assistant read the right rule.

## Licence

MIT for the site's own code. `runtime/` is Apache-2.0, from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web). The
corpus is public domain under 17 U.S.C. 105.

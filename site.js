// Mounts the assistant in the page's assistant section. The page keeps working when
// this fails: every rule can still be searched and read by hand.
import { App } from "./js/cited-desk.js";

export class AssistantMount {
  static GREETING =
    "I search the recent US federal rules published on this page, read the one that matters, and answer from that text only. Every quote I use is checked against the published rule before you see it, and you can watch the checks in the ledger above. Ask me something like: what does the food labeling compliance date rule require?";

  static engine = null;

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/bundle.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      const needsKey = AssistantMount.needsKey(booted.engine);
      if (status) {
        status.textContent = needsKey
          ? "The assistant needs an AI provider key. Add yours in AI model settings below: any OpenAI-compatible provider works."
          : "The assistant is connected to this page.";
      }
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "The assistant could not load. You can still search and read the rules directly.";
      }
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return (
      !engine.mockLLM &&
      !engine.publisherFundedLLM &&
      (!engine.byokKey || engine.byokKey === "demo")
    );
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }
}

AssistantMount.start();
void App;

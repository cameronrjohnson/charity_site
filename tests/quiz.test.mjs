import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function loadQuiz(search, { answers = [], carries = [], results = false } = {}) {
  const links = answers.map(([href, answer]) => ({
    href, dataset: { quizAnswer: answer }, getAttribute: () => href,
  }));
  const carryLinks = carries.map((href) => ({
    href, dataset: {}, getAttribute: () => href,
  }));
  const resultElements = results ? {
    "#quiz-results-directory": { href: "../charity/charities.html" },
    "#quiz-results-cause": { textContent: "your cause." },
    "#quiz-results-summary": { textContent: "", hidden: true },
  } : {};
  const context = vm.createContext({
    URLSearchParams,
    window: { location: { search } },
    document: {
      querySelectorAll: (selector) => selector.includes("data-quiz-answer") ? links : carryLinks,
      querySelector: (selector) => resultElements[selector] ?? null,
    },
  });
  const apiSource = await readFile(new URL("../js/charity/charity-api.js", import.meta.url), "utf8");
  const keySource = await readFile(new URL("../js/charity/charity-api-key.js", import.meta.url), "utf8");
  const resultsSource = await readFile(new URL("../js/charity/charity-results.js", import.meta.url), "utf8");
  const key = new vm.SourceTextModule(keySource, { context });
  await key.link(() => { throw new Error("Unexpected import"); });
  const api = new vm.SourceTextModule(apiSource, { context });
  await api.link(() => key);
  const resultsModule = new vm.SourceTextModule(resultsSource, { context });
  await resultsModule.link(() => { throw new Error("Unexpected import"); });
  const module = new vm.SourceTextModule(await readFile(new URL("../js/quiz.js", import.meta.url), "utf8"), { context });
  await module.link((specifier) => {
    if (specifier === "./charity/charity-api.js") return api;
    if (specifier === "./charity/charity-results.js") return resultsModule;
    throw new Error(`Unexpected import: ${specifier}`);
  });
  await module.evaluate();
  return { links, carryLinks, resultElements };
}

test("answer links merge the carried state with their own answer", async () => {
  const { links, carryLinks } = await loadQuiz("?cause=health", {
    answers: [
      ["../quiz/quiz-scope.html", "focus=immediate"],
      ["../quiz/quiz-scope.html", ""],
    ],
    carries: ["../quiz/quiz-focus.html"],
  });
  assert.equal(links[0].href, "../quiz/quiz-scope.html?cause=health&focus=immediate");
  assert.equal(links[1].href, "../quiz/quiz-scope.html?cause=health");
  assert.equal(carryLinks[0].href, "../quiz/quiz-focus.html?cause=health");
});

test("invalid or unknown parameters are ignored", async () => {
  const { links } = await loadQuiz("?cause=<script>&focus=nonsense&scope=mars", {
    answers: [["../quiz/quiz-results.html", "scope=global"]],
  });
  assert.equal(links[0].href, "../quiz/quiz-results.html?scope=global");
});

test("results page composes the directory search from every answer", async () => {
  const { resultElements } = await loadQuiz("?cause=education&focus=protect&scope=global", { results: true });
  assert.equal(
    resultElements["#quiz-results-directory"].href,
    "../charity/charities.html?q=education+conservation+international&cause=education",
  );
  assert.equal(resultElements["#quiz-results-cause"].textContent, "education.");
  assert.equal(
    resultElements["#quiz-results-summary"].textContent,
    "Cause: education \u00b7 Impact: protecting places and resources \u00b7 Reach: around the world",
  );
  assert.equal(resultElements["#quiz-results-summary"].hidden, false);
});

test("results page without answers keeps the plain directory link", async () => {
  const { resultElements } = await loadQuiz("", { results: true });
  assert.equal(resultElements["#quiz-results-directory"].href, "../charity/charities.html");
  assert.equal(resultElements["#quiz-results-cause"].textContent, "your cause.");
  assert.equal(resultElements["#quiz-results-summary"].hidden, true);
});

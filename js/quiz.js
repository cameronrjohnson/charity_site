// Quiz flow: carries answers between questions as URL parameters and turns
// them into a live Every.org directory search on the results page.
import { isApiConfigured, searchCharities, searchCauses } from "./charity/charity-api.js";
import { renderResults } from "./charity/charity-results.js";

const FOCUS_KEYWORDS = { immediate: "relief", longterm: "community development", protect: "conservation" };
const SCOPE_KEYWORDS = { local: "local community", global: "international" };
const FOCUS_LABELS = { immediate: "immediate needs", longterm: "long-term change", protect: "protecting places and resources" };
const SCOPE_LABELS = { local: "close to home", global: "around the world" };

const params = new URLSearchParams(window.location.search);
const state = {};
function read(key, allowed) {
  const value = (params.get(key) || "").trim().toLowerCase();
  if (allowed.includes(value)) state[key] = value;
}
read("cause", searchCauses);
read("focus", Object.keys(FOCUS_KEYWORDS));
read("scope", Object.keys(SCOPE_KEYWORDS));

function withState(href, extra = "") {
  const [base] = href.split("?");
  const merged = new URLSearchParams();
  for (const key of ["cause", "focus", "scope"]) {
    if (state[key]) merged.set(key, state[key]);
  }
  if (extra) {
    const [key, value] = extra.split("=");
    merged.set(key, value);
  }
  const query = merged.toString();
  return query ? `${base}?${query}` : base;
}

// Answer links add their own answer to the carried state; carry-only links
// (such as back links) just keep the state.
document.querySelectorAll("a[data-quiz-answer]").forEach((link) => {
  link.href = withState(link.getAttribute("href"), link.dataset.quizAnswer);
});
document.querySelectorAll("a[data-quiz-carry]").forEach((link) => {
  link.href = withState(link.getAttribute("href"));
});

// Results page: compose the directory search from every answer.
const directoryLink = document.querySelector("#quiz-results-directory");
if (directoryLink) {
  const keywords = [state.cause, FOCUS_KEYWORDS[state.focus], SCOPE_KEYWORDS[state.scope]].filter(Boolean);
  if (keywords.length) {
    const query = new URLSearchParams({ q: keywords.join(" ") });
    if (state.cause) query.set("cause", state.cause);
    directoryLink.href = `../charity/charities.html?${query.toString()}`;
  }
  const causeLabel = document.querySelector("#quiz-results-cause");
  if (causeLabel && state.cause) causeLabel.textContent = `${state.cause}.`;
  const summary = document.querySelector("#quiz-results-summary");
  if (summary) {
    const parts = [];
    if (state.cause) parts.push(`Cause: ${state.cause}`);
    if (state.focus) parts.push(`Impact: ${FOCUS_LABELS[state.focus]}`);
    if (state.scope) parts.push(`Reach: ${SCOPE_LABELS[state.scope]}`);
    summary.textContent = parts.join(" \u00b7 ");
    summary.hidden = parts.length === 0;
  }

  // Show the first matches right on the page. If the combined answers are too
  // narrow for the directory, fall back to a broader search.
  const resultsList = document.querySelector("#quiz-results-list");
  const resultsStatus = document.querySelector("#quiz-results-status");
  const fallbackTerm = state.cause || FOCUS_KEYWORDS[state.focus] || "";
  if (resultsList && resultsStatus && keywords.length) {
    if (!isApiConfigured()) {
      resultsStatus.textContent = "Live matches are not configured yet. Use the directory search instead.";
    } else {
      loadTopMatches();
    }
  }

  async function loadTopMatches() {
    resultsStatus.textContent = "Finding charities...";
    try {
      let found = await searchCharities(keywords.join(" "), { cause: state.cause || "", take: 6 });
      let broadened = false;
      if (!found.length && fallbackTerm && keywords.length > 1) {
        found = await searchCharities(fallbackTerm, { cause: state.cause || "", take: 6 });
        broadened = true;
        const query = new URLSearchParams({ q: fallbackTerm });
        if (state.cause) query.set("cause", state.cause);
        directoryLink.href = `../charity/charities.html?${query.toString()}`;
      }
      renderResults(resultsList, found);
      resultsStatus.textContent = !found.length
        ? "No charities matched your answers. Open the directory and try your own keywords."
        : broadened
          ? "Few organizations matched every answer, so here is a broader starting list."
          : "A few places to start. Open the directory for the full list.";
    } catch (error) {
      resultsStatus.textContent = error?.message || "Could not load matches. Use the directory search instead.";
    }
  }
}


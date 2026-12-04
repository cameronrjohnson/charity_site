// Live charity search on pages/charity/charities.html backed by the Every.org API.
import { isApiConfigured, searchCharities, searchCauses } from "./charity-api.js";
import { renderResults } from "./charity-results.js";

const form = document.querySelector("#charity-search-form");
const input = document.querySelector("#charity-search-input");
const causeSelect = document.querySelector("#charity-search-cause");
const status = document.querySelector("#charity-search-status");
const resultsList = document.querySelector("#charity-search-results");

const DEBOUNCE_MS = 300;
let debounceTimer;
let activeController;
let requestCounter = 0;

function setStatus(text, isError = false) {
  if (!status) return;
  status.textContent = text;
  if (isError) status.setAttribute("data-state", "error");
  else status.removeAttribute("data-state");
}

async function runSearch() {
  const term = input.value.trim();
  if (activeController) activeController.abort();
  if (!term) {
    resultsList.textContent = "";
    setStatus("");
    return;
  }
  activeController = new AbortController();
  const requestId = ++requestCounter;
  setStatus("Searching...");
  try {
    const found = await searchCharities(term, {
      cause: causeSelect ? causeSelect.value : "",
      signal: activeController.signal,
    });
    if (requestId !== requestCounter) return;
    renderResults(resultsList, found);
    setStatus(found.length
      ? `Showing ${found.length} result${found.length === 1 ? "" : "s"} from Every.org.`
      : "No charities matched that search. Try a different term or cause.");
  } catch (error) {
    if (error?.name === "AbortError" || requestId !== requestCounter) return;
    resultsList.textContent = "";
    setStatus(error?.message || "Charity search failed. Try again.", true);
  }
}

function scheduleSearch() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(runSearch, DEBOUNCE_MS);
}

if (form && input && resultsList) {
  if (causeSelect) {
    for (const cause of searchCauses) {
      const option = document.createElement("option");
      option.value = cause;
      option.textContent = cause[0].toUpperCase() + cause.slice(1);
      causeSelect.append(option);
    }
    causeSelect.addEventListener("change", runSearch);
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    clearTimeout(debounceTimer);
    runSearch();
  });
  input.addEventListener("input", scheduleSearch);
  if (!isApiConfigured()) {
    input.disabled = true;
    if (causeSelect) causeSelect.disabled = true;
    setStatus("Live search is not configured yet. Add a free Every.org public API key in js/charity/charity-api-key.js to enable it.", true);
  } else {
    // Pre-fill the search from quiz results or shared directory links.
    const params = new URLSearchParams(window.location.search);
    const initialCause = (params.get("cause") || "").trim().toLowerCase();
    if (causeSelect && searchCauses.includes(initialCause)) causeSelect.value = initialCause;
    const initialTerm = (params.get("q") || "").trim();
    if (initialTerm) {
      input.value = initialTerm;
      runSearch();
    }
  }
}

import { supabase } from "../supabase-client.js";
import { getSuggestions, submitSuggestion, deleteSuggestion } from "./community-data.js";

const form = document.querySelector("#suggest-form");
const nameInput = document.querySelector("#suggest-name");
const websiteInput = document.querySelector("#suggest-website");
const detailsInput = document.querySelector("#suggest-details");
const submitButton = document.querySelector("#suggest-submit");
const signInHint = document.querySelector("#suggest-signin-hint");
const list = document.querySelector("#suggest-list");
const status = document.querySelector("#suggest-status");
let userId;
let revision = 0;
let busy = false;
let suggestions = [];

function message(text, error = false) {
  status.textContent = text;
  status.dataset.state = error ? "error" : "info";
}

function errorText(error) {
  return typeof error?.message === "string" ? error.message : "The request failed. Please try again.";
}

function updateControls() {
  const disabled = busy || !userId;
  [nameInput, websiteInput, detailsInput, submitButton].forEach((control) => {
    control.disabled = disabled;
  });
  list.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
  signInHint.hidden = Boolean(userId);
}

function renderSuggestions() {
  list.replaceChildren();
  if (!userId || suggestions.length === 0) {
    const notice = document.createElement("p");
    notice.textContent = userId
      ? "You have not sent any recommendations yet."
      : "Sign in to send a recommendation and see the ones you have sent.";
    list.append(notice);
  } else {
    const items = document.createElement("ul");
    for (const suggestion of suggestions) {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = suggestion.charity_name;
      item.append(name);
      const sent = document.createElement("time");
      sent.dateTime = suggestion.created_at;
      sent.textContent = ` — sent ${new Date(suggestion.created_at).toLocaleDateString()}`;
      item.append(sent);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove your recommendation for ${suggestion.charity_name}`);
      remove.addEventListener("click", () => runAction(
        () => deleteSuggestion(suggestion.id), "Recommendation removed.",
      ));
      item.append(remove);
      items.append(item);
    }
    list.append(items);
  }
  updateControls();
}

async function loadSuggestions(expectedRevision) {
  if (expectedRevision !== revision) return;
  try {
    const rows = userId ? await getSuggestions() : [];
    if (expectedRevision !== revision) return;
    suggestions = rows;
  } catch (error) {
    if (expectedRevision !== revision) return;
    suggestions = [];
    message(`Could not load your recommendations: ${errorText(error)}`, true);
  }
  renderSuggestions();
}

async function runAction(action, success) {
  if (busy || !userId) return;
  const expectedRevision = revision;
  busy = true;
  message("");
  updateControls();
  try {
    await action();
    if (expectedRevision !== revision) return;
    message(success);
    await loadSuggestions(expectedRevision);
  } catch (error) {
    if (expectedRevision === revision) message(errorText(error), true);
  } finally {
    if (expectedRevision === revision) {
      busy = false;
      updateControls();
    }
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const expectedRevision = revision;
  runAction(async () => {
    await submitSuggestion(nameInput.value, websiteInput.value, detailsInput.value);
    if (expectedRevision === revision) form.reset();
  }, "Thanks! Your recommendation was sent.");
});

function sessionChanged(session) {
  const nextUserId = session?.user.id ?? null;
  if (nextUserId === userId) return;
  userId = nextUserId;
  revision += 1;
  busy = false;
  suggestions = [];
  form.reset();
  message("");
  renderSuggestions();
  const expectedRevision = revision;
  setTimeout(() => loadSuggestions(expectedRevision), 0);
}

supabase.auth.onAuthStateChange((_event, session) => sessionChanged(session));
try {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  sessionChanged(data.session);
} catch (error) {
  message(`Could not check your sign-in status: ${errorText(error)}`, true);
  updateControls();
}

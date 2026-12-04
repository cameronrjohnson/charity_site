import { supabase } from "../supabase-client.js";
import { getDonations, addDonation, deleteDonation } from "./community-data.js";

const section = document.querySelector("#donation-tracker");
const signIn = document.querySelector("#donation-sign-in");
const form = document.querySelector("#donation-form");
const nameInput = document.querySelector("#donation-charity");
const amountInput = document.querySelector("#donation-amount");
const dateInput = document.querySelector("#donation-date");
const submitButton = document.querySelector("#donation-save");
const total = document.querySelector("#donation-total");
const list = document.querySelector("#donation-list");
const status = document.querySelector("#donation-status");
let userId;
let revision = 0;
let busy = false;
let ready = false;
let donations = [];

function message(text, error = false) {
  status.textContent = text;
  status.dataset.state = error ? "error" : "info";
}

function errorText(error) {
  return typeof error?.message === "string" ? error.message : "The request failed. Please try again.";
}

function currency(value) {
  return Number(value).toLocaleString(undefined, { style: "currency", currency: "USD" });
}

function today() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
}

function updateControls() {
  const disabled = busy || !userId;
  [nameInput, amountInput, dateInput, submitButton].forEach((control) => {
    control.disabled = disabled;
  });
  list.querySelectorAll("button").forEach((button) => {
    button.disabled = disabled;
  });
}

function renderDonations() {
  list.replaceChildren();
  if (!userId || !ready || donations.length === 0) {
    total.textContent = "";
    const notice = document.createElement("p");
    notice.textContent = !userId ? "Sign in to track your donations."
      : !ready ? "Loading your donations..."
        : "No donations logged yet. Add your first one above.";
    list.append(notice);
  } else {
    const sum = donations.reduce((running, donation) => running + Number(donation.amount), 0);
    total.textContent = `Total donated: ${currency(sum)} across ${donations.length} ${donations.length === 1 ? "donation" : "donations"}.`;
    const items = document.createElement("ul");
    for (const donation of donations) {
      const item = document.createElement("li");
      const summary = document.createElement("span");
      const date = document.createElement("time");
      date.dateTime = donation.donated_on;
      date.textContent = new Date(`${donation.donated_on}T00:00:00`).toLocaleDateString();
      summary.append(`${currency(donation.amount)} to ${donation.charity_name} on `, date);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove the ${currency(donation.amount)} donation to ${donation.charity_name}`);
      remove.addEventListener("click", () => runAction(
        () => deleteDonation(donation.id), "Donation removed.",
      ));
      item.append(summary, remove);
      items.append(item);
    }
    list.append(items);
  }
  updateControls();
}

async function loadDonations(expectedRevision) {
  if (expectedRevision !== revision) return;
  try {
    const rows = userId ? await getDonations() : [];
    if (expectedRevision !== revision) return;
    donations = rows;
    ready = true;
  } catch (error) {
    if (expectedRevision !== revision) return;
    donations = [];
    ready = false;
    message(`Could not load your donations: ${errorText(error)}`, true);
  }
  renderDonations();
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
    await loadDonations(expectedRevision);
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
    await addDonation(nameInput.value, amountInput.value, dateInput.value);
    if (expectedRevision === revision) {
      form.reset();
      dateInput.value = today();
    }
  }, "Donation logged.");
});

function sessionChanged(session) {
  const nextUserId = session?.user.id ?? null;
  if (nextUserId === userId) return;
  userId = nextUserId;
  revision += 1;
  busy = false;
  ready = false;
  donations = [];
  form.reset();
  dateInput.value = today();
  section.hidden = !userId;
  if (signIn) signIn.hidden = Boolean(userId);
  message("");
  renderDonations();
  const expectedRevision = revision;
  setTimeout(() => loadDonations(expectedRevision), 0);
}

dateInput.value = today();
supabase.auth.onAuthStateChange((_event, session) => sessionChanged(session));
try {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  sessionChanged(data.session);
} catch (error) {
  message(`Could not check your sign-in status: ${errorText(error)}`, true);
  updateControls();
}

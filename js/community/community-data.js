import { supabase } from "../supabase-client.js";

// Every.org identifiers (slug or EIN) accepted by the database check constraint.
const CHARITY_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,119}$/;

function requireCharity(charityId) {
  if (typeof charityId !== "string" || !CHARITY_ID_PATTERN.test(charityId)) {
    throw new Error("Unknown charity.");
  }
}

function check(result) {
  if (result.error) throw result.error;
  return result.data;
}

export async function getComments(charityId, offset = 0) {
  requireCharity(charityId);
  return check(await supabase.rpc("get_charity_comments", {
    p_charity: charityId,
    p_offset: offset,
  }));
}

export async function postComment(charityId, body) {
  requireCharity(charityId);
  const trimmedBody = body.trim();
  if (!trimmedBody || [...trimmedBody].length > 2000) {
    throw new Error("Comments must contain between 1 and 2,000 characters.");
  }
  check(await supabase.from("comments").insert({ charity_id: charityId, body: trimmedBody }));
}

export async function deleteComment(id) {
  const rows = check(await supabase.from("comments").delete().eq("id", id).select("id"));
  if (rows.length !== 1) throw new Error("This comment was removed or you cannot delete it. Refresh the comments.");
}

export async function setCommentLiked(commentId, liked) {
  if (liked) {
    check(await supabase.from("comment_likes").insert({ comment_id: commentId }));
  } else {
    check(await supabase.from("comment_likes").delete().eq("comment_id", commentId));
  }
}

export async function getFavorites() {
  return check(await supabase.from("favorites").select("charity_id, charity_name, created_at")
    .order("created_at", { ascending: false }));
}

export async function setFavorite(charityId, saved, charityName = "") {
  requireCharity(charityId);
  if (saved) {
    const name = typeof charityName === "string" ? charityName.trim().slice(0, 200) : "";
    check(await supabase.from("favorites").insert({ charity_id: charityId, charity_name: name || null }));
  } else {
    check(await supabase.from("favorites").delete().eq("charity_id", charityId));
  }
}

function requireText(value, label, maxLength, required = true) {
  const trimmed = typeof value === "string" ? value.trim() : "";
  if (required && !trimmed) throw new Error(`${label} is required.`);
  if ([...trimmed].length > maxLength) {
    throw new Error(`${label} must be ${maxLength.toLocaleString()} characters or fewer.`);
  }
  return trimmed;
}

export async function getSuggestions() {
  return check(await supabase.from("charity_suggestions")
    .select("id, charity_name, website, details, created_at")
    .order("created_at", { ascending: false }));
}

export async function submitSuggestion(charityName, website = "", details = "") {
  const name = requireText(charityName, "The charity name", 200);
  const site = requireText(website, "The website", 200, false);
  const info = requireText(details, "The details text", 1000, false);
  check(await supabase.from("charity_suggestions").insert({
    charity_name: name,
    website: site || null,
    details: info || null,
  }));
}

export async function deleteSuggestion(id) {
  const rows = check(await supabase.from("charity_suggestions").delete().eq("id", id).select("id"));
  if (rows.length !== 1) throw new Error("This suggestion was already removed. Refresh your suggestions.");
}

export async function getDonations() {
  return check(await supabase.from("donations")
    .select("id, charity_name, amount, donated_on, created_at")
    .order("donated_on", { ascending: false })
    .order("created_at", { ascending: false }));
}

export async function addDonation(charityName, amount, donatedOn) {
  const name = requireText(charityName, "The charity name", 200);
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0 || value > 1000000) {
    throw new Error("Donation amounts must be between 0.01 and 1,000,000.");
  }
  if (typeof donatedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(donatedOn)) {
    throw new Error("Choose the date of the donation.");
  }
  check(await supabase.from("donations").insert({
    charity_name: name,
    amount: Math.round(value * 100) / 100,
    donated_on: donatedOn,
  }));
}

export async function deleteDonation(id) {
  const rows = check(await supabase.from("donations").delete().eq("id", id).select("id"));
  if (rows.length !== 1) throw new Error("This donation was already removed. Refresh your donations.");
}

export async function getProfile(userId) {
  return check(await supabase.from("profiles").select("username")
    .eq("user_id", userId).single());
}

export async function updateUsername(userId, username) {
  const trimmedUsername = username.trim();
  if (!/^[A-Za-z0-9_]{3,40}$/.test(trimmedUsername)) {
    throw new Error("Usernames must be 3-40 letters, numbers, or underscores.");
  }
  const result = await supabase.from("profiles").update({ username: trimmedUsername })
    .eq("user_id", userId).select("username").single();
  if (result.error?.code === "23505") {
    throw new Error("That username is already taken. Please choose another.");
  }
  return check(result);
}

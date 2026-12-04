import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function setup(result = { data: [], error: null }) {
  const calls = [];
  const query = {};
  for (const method of ["select", "insert", "delete", "eq", "order", "single", "update"]) {
    query[method] = (...args) => {
      calls.push([method, ...args]);
      return query;
    };
  }
  query.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  const supabase = {
    from: (table) => {
      calls.push(["from", table]);
      return query;
    },
    rpc: async (...args) => {
      calls.push(["rpc", ...args]);
      return result;
    },
  };
  const context = vm.createContext({});
  const client = new vm.SyntheticModule(["supabase"], function () {
    this.setExport("supabase", supabase);
  }, { context });
  const module = new vm.SourceTextModule(
    await readFile(new URL("../js/community/community-data.js", import.meta.url), "utf8"), { context },
  );
  await module.link((specifier) => {
    if (specifier === "../supabase-client.js") return client;
    throw new Error(`Unexpected import: ${specifier}`);
  });
  await module.evaluate();
  return { api: module.namespace, calls };
}

test("posting trims body and never supplies a user ID", async () => {
  const { api, calls } = await setup();
  await api.postComment("direct-relief", "  A question\n ");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "comments"], ["insert", { charity_id: "direct-relief", body: "A question" }],
  ]);
});

test("blank, overlong and invalid-charity comments never reach the database", async () => {
  const { api, calls } = await setup();
  await assert.rejects(api.postComment("direct-relief", " \t\n"), /1 and 2,000/);
  await assert.rejects(api.postComment("direct-relief", "x".repeat(2001)), /1 and 2,000/);
  for (const charityId of ["", "Direct-Relief", "two words", "-leading", `a${"b".repeat(120)}`, 42]) {
    await assert.rejects(api.postComment(charityId, "Hello"), /Unknown charity/);
  }
  assert.equal(calls.length, 0);
});

test("2,000 characters are accepted", async () => {
  const { api, calls } = await setup();
  await api.postComment("donorschoose", "x".repeat(2000));
  assert.equal(calls[1][1].body.length, 2000);
});

test("database errors propagate instead of returning empty success", async () => {
  const failure = { message: "Permission denied" };
  const { api } = await setup({ data: null, error: failure });
  await assert.rejects(api.getFavorites(), (error) => error === failure);
  await assert.rejects(api.getComments("direct-relief"), (error) => error === failure);
  await assert.rejects(api.setFavorite("direct-relief", true), (error) => error === failure);
  await assert.rejects(api.setCommentLiked("comment-1", true), (error) => error === failure);
});

test("comments request a charity-specific page through the privacy-preserving RPC", async () => {
  const { api, calls } = await setup();
  await api.getComments("581-ein-example", 20);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["rpc", "get_charity_comments", { p_charity: "581-ein-example", p_offset: 20 }],
  ]);
});

test("likes and favorites insert no forged identity and remove only their target", async () => {
  const { api, calls } = await setup();
  await api.setCommentLiked("comment-1", true);
  await api.setCommentLiked("comment-1", false);
  await api.setFavorite("donorschoose", true, "  DonorsChoose  ");
  await api.setFavorite("red-cross", true);
  await api.setFavorite("donorschoose", false);
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "comment_likes"], ["insert", { comment_id: "comment-1" }],
    ["from", "comment_likes"], ["delete"], ["eq", "comment_id", "comment-1"],
    ["from", "favorites"], ["insert", { charity_id: "donorschoose", charity_name: "DonorsChoose" }],
    ["from", "favorites"], ["insert", { charity_id: "red-cross", charity_name: null }],
    ["from", "favorites"], ["delete"], ["eq", "charity_id", "donorschoose"],
  ]);
});

test("deleting a missing or unauthorized comment reports failure", async () => {
  const { api } = await setup();
  await assert.rejects(api.deleteComment("comment-1"), /cannot delete/);
});

test("deleting an owned comment confirms the returned row", async () => {
  const { api, calls } = await setup({ data: [{ id: "comment-1" }], error: null });
  await api.deleteComment("comment-1");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "comments"], ["delete"], ["eq", "id", "comment-1"], ["select", "id"],
  ]);
});

test("suggestions trim values, null empty optional fields, and never supply a user ID", async () => {
  const { api, calls } = await setup();
  await api.submitSuggestion("  Local Food Bank ", " https://example.org ", "  Helps nearby families. ");
  await api.submitSuggestion("Another Charity");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "charity_suggestions"],
    ["insert", { charity_name: "Local Food Bank", website: "https://example.org", details: "Helps nearby families." }],
    ["from", "charity_suggestions"],
    ["insert", { charity_name: "Another Charity", website: null, details: null }],
  ]);
});

test("invalid suggestions never reach the database", async () => {
  const { api, calls } = await setup();
  await assert.rejects(api.submitSuggestion(" \t\n"), /required/);
  await assert.rejects(api.submitSuggestion(42), /required/);
  await assert.rejects(api.submitSuggestion("x".repeat(201)), /200/);
  await assert.rejects(api.submitSuggestion("Charity", "w".repeat(201)), /200/);
  await assert.rejects(api.submitSuggestion("Charity", "", "d".repeat(1001)), /1,000/);
  assert.equal(calls.length, 0);
});

test("suggestion reads and deletes touch only the suggestions table", async () => {
  const { api, calls } = await setup({ data: [{ id: "suggestion-1" }], error: null });
  await api.getSuggestions();
  await api.deleteSuggestion("suggestion-1");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "charity_suggestions"],
    ["select", "id, charity_name, website, details, created_at"],
    ["order", "created_at", { ascending: false }],
    ["from", "charity_suggestions"], ["delete"], ["eq", "id", "suggestion-1"], ["select", "id"],
  ]);
});

test("deleting a missing suggestion reports failure", async () => {
  const { api } = await setup();
  await assert.rejects(api.deleteSuggestion("suggestion-1"), /already removed/);
});

test("donations store trimmed name, cent-rounded amount, and date without a user ID", async () => {
  const { api, calls } = await setup();
  await api.addDonation("  Direct Relief ", "25.504", "2026-11-20");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "donations"],
    ["insert", { charity_name: "Direct Relief", amount: 25.5, donated_on: "2026-11-20" }],
  ]);
});

test("invalid donations never reach the database", async () => {
  const { api, calls } = await setup();
  await assert.rejects(api.addDonation(" ", "10", "2026-11-20"), /required/);
  await assert.rejects(api.addDonation("x".repeat(201), "10", "2026-11-20"), /200/);
  for (const amount of ["", "0", "-5", "abc", "1000000.01", Infinity, NaN]) {
    await assert.rejects(api.addDonation("Charity", amount, "2026-11-20"), /0.01 and 1,000,000/);
  }
  for (const date of ["", "today", "11/20/2026", "2026-11-20T00:00:00", undefined]) {
    await assert.rejects(api.addDonation("Charity", "10", date), /date of the donation/);
  }
  assert.equal(calls.length, 0);
});

test("donation reads and deletes touch only the donations table", async () => {
  const { api, calls } = await setup({ data: [{ id: "donation-1" }], error: null });
  await api.getDonations();
  await api.deleteDonation("donation-1");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "donations"],
    ["select", "id, charity_name, amount, donated_on, created_at"],
    ["order", "donated_on", { ascending: false }],
    ["order", "created_at", { ascending: false }],
    ["from", "donations"], ["delete"], ["eq", "id", "donation-1"], ["select", "id"],
  ]);
});

test("deleting a missing donation reports failure and errors propagate", async () => {
  const { api } = await setup();
  await assert.rejects(api.deleteDonation("donation-1"), /already removed/);
  const failure = { message: "Permission denied" };
  const failing = await setup({ data: null, error: failure });
  await assert.rejects(failing.api.getDonations(), (error) => error === failure);
  await assert.rejects(failing.api.getSuggestions(), (error) => error === failure);
  await assert.rejects(failing.api.addDonation("Charity", "10", "2026-11-20"), (error) => error === failure);
  await assert.rejects(failing.api.submitSuggestion("Charity"), (error) => error === failure);
});

test("profile reads request only the current user's public username", async () => {
  const { api, calls } = await setup({ data: { username: "River" }, error: null });
  assert.equal((await api.getProfile("user-1")).username, "River");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "profiles"], ["select", "username"], ["eq", "user_id", "user-1"], ["single"],
  ]);
});

test("username updates trim whitespace and change only username", async () => {
  const { api, calls } = await setup({ data: { username: "River_2" }, error: null });
  assert.equal((await api.updateUsername("user-1", " River_2 ")).username, "River_2");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    ["from", "profiles"], ["update", { username: "River_2" }],
    ["eq", "user_id", "user-1"], ["select", "username"], ["single"],
  ]);
});

test("username format validation rejects invalid values before querying", async () => {
  const { api, calls } = await setup();
  for (const value of ["", "ab", "a".repeat(41), "two words", "<script>", "name@example.com"]) {
    await assert.rejects(api.updateUsername("user-1", value), /3-40/);
  }
  assert.equal(calls.length, 0);
  await api.updateUsername("user-1", "abc");
  await api.updateUsername("user-1", "a".repeat(40));
});

test("username conflicts have a useful message and other errors propagate", async () => {
  const duplicate = await setup({ data: null, error: { code: "23505", message: "duplicate key" } });
  await assert.rejects(duplicate.api.updateUsername("user-1", "River"), /already taken/);
  const failure = { code: "42501", message: "Permission denied" };
  const { api } = await setup({ data: null, error: failure });
  await assert.rejects(api.getProfile("user-1"), (error) => error === failure);
  await assert.rejects(api.updateUsername("user-1", "River"), (error) => error === failure);
});

import assert from "node:assert/strict";

const audience = "sts.amazonaws.com";
const endpoint = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
endpoint.searchParams.set("audience", audience);
const response = await fetch(endpoint, {
  headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` }
});
if (!response.ok) throw new Error("GitHub OIDC token request failed");
const { value } = await response.json();
const claims = JSON.parse(Buffer.from(value.split(".")[1], "base64url"));
const repository = "lunytales/skill-amazon-luny-tales";
assert.equal(process.env.GITHUB_EVENT_NAME, "push");
assert.equal(claims.iss, "https://token.actions.githubusercontent.com");
assert.equal(claims.aud, audience);
assert.equal(claims.repository, repository);
assert.equal(claims.ref, process.env.GITHUB_REF);
assert.equal(claims.sub, `repo:${repository}:ref:${process.env.GITHUB_REF}`);
assert.equal(claims.event_name, "push");
assert.equal(claims.repository_id, "1151510294");
console.log(JSON.stringify({ issuer: claims.iss, audience: claims.aud, subject: claims.sub, event: claims.event_name }));

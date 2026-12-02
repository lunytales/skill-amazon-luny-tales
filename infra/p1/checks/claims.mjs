import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const audience = "sts.amazonaws.com";
const requestToken = async (audience) => {
  const endpoint = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  endpoint.searchParams.set("audience", audience);
  const response = await fetch(endpoint, {
    headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` }
  });
  if (!response.ok) throw new Error("GitHub OIDC token request failed");
  return (await response.json()).value;
};
const value = await requestToken(audience);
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

if (process.env.GITHUB_REF === "refs/heads/p1/private-audio-candidate") {
  const folder = await mkdtemp(join(tmpdir(), "lunytales-oidc-"));
  const tokenPath = join(folder, "token");
  const verifyRejected = async (token, role, errorCode) => {
    await writeFile(tokenPath, token, { mode: 0o600 });
    const result = spawnSync("aws", [
      "sts", "assume-role-with-web-identity", "--region", "us-east-1",
      "--role-arn", `arn:aws:iam::${process.env.AWS_ACCOUNT_ID}:role/${role}`,
      "--web-identity-token", `file://${tokenPath}`,
      "--role-session-name", "lunytales-negative-trust-check"
    ], { encoding: "utf8" });
    if (result.status === 0 || !result.stderr?.includes(errorCode)) {
      throw new Error(`Unexpected STS result for ${errorCode}`);
    }
  };
  try {
    await verifyRejected(value, "LunyTalesP1Ops", "AccessDenied");
    const wrongAudience = await requestToken("https://lunytales.example/p1-negative-test");
    await verifyRejected(wrongAudience, "LunyTalesP1Deploy", "InvalidIdentityToken");
    console.log("STS rejected the wrong branch subject and the untrusted audience.");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

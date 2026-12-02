import assert from "node:assert/strict";
import test from "node:test";
import { ListObjectVersionsCommand } from "@aws-sdk/client-s3";
import { createCatalogReader } from "../catalog.mjs";
import { POINTER_KEY, REVISION_PREFIX } from "../catalog-schema.mjs";

const prior = "11111111-1111-1111-1111-111111111111";
const latest = "22222222-2222-2222-2222-222222222222";
const pointer = (revision) => ({ schemaVersion: 1, revision });
const response = (value, extra = {}) => ({
  Body: { transformToString: async () => JSON.stringify(value) },
  ...extra
});
const atVersion = (versionId, key = POINTER_KEY) => ({ Key: key, VersionId: versionId });

test("cold recovery uses a committed pointer version when the current revision is unavailable", async () => {
  const calls = [];
  const client = { send: async (command, { abortSignal }) => {
    assert.ok(abortSignal instanceof AbortSignal);
    calls.push(command.input);
    const { Key, VersionId } = command.input;
    if (command instanceof ListObjectVersionsCommand) {
      assert.equal(command.input.Prefix, POINTER_KEY);
      assert.equal(command.input.MaxKeys, 6);
      return { Versions: [
        atVersion("new"), atVersion("foreign", POINTER_KEY + ".copy"),
        atVersion("corrupt"), atVersion("previous")
      ], DeleteMarkers: [atVersion("deleted")] };
    }
    if (Key === POINTER_KEY && !VersionId) return response(pointer(latest), { VersionId: "new" });
    if (Key === POINTER_KEY && VersionId === "corrupt") return response({ revision: "invalid" });
    if (Key === POINTER_KEY && VersionId === "previous") return response(pointer(prior));
    if (Key === `${REVISION_PREFIX}${prior}.json`) return response({ ...pointer(prior), entradas: [] });
    throw new Error("UNREADABLE");
  } };

  const read = createCatalogReader({ bucket: "test", client });
  assert.equal((await read(undefined, "music")).revision, prior);
  assert.deepEqual(calls.filter((call) => call.VersionId).map((call) => call.VersionId), ["corrupt", "previous"]);
  assert.equal((await read(prior)).revision, prior);
});

test("a warm reader uses its validated revision and recovers when the pointer returns", async () => {
  let requestedRevision = prior;
  let pointerReads = 0;
  const client = { send: async (command) => {
    const { Key, IfNoneMatch } = command.input;
    if (Key !== POINTER_KEY) return response({ ...pointer(requestedRevision), entradas: [] });
    pointerReads++;
    if (pointerReads > 1) assert.equal(IfNoneMatch, "first");
    if (pointerReads === 2) throw new Error("UNREADABLE");
    return response(pointer(requestedRevision), { ETag: "first" });
  } };

  const read = createCatalogReader({ bucket: "test", client });
  assert.equal((await read(undefined, "music")).revision, prior);
  assert.equal((await read(undefined, "music")).revision, prior);
  requestedRevision = latest;
  assert.equal((await read(undefined, "music")).revision, latest);
});

test("an unavailable cold catalog leaves the error visible and a pinned session is never remapped", async () => {
  let historicalReads = 0;
  const client = { send: async (command) => {
    if (command instanceof ListObjectVersionsCommand) {
      historicalReads++;
      return { DeleteMarkers: [atVersion("deleted")] };
    }
    throw new Error("UNREADABLE");
  } };

  const read = createCatalogReader({ bucket: "test", client });
  await assert.rejects(read(undefined, "music"), /NO_RECOVERABLE_CATALOG/);
  await assert.rejects(read(prior), /UNREADABLE/);
  assert.equal(historicalReads, 1);
});

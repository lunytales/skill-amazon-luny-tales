import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ListObjectVersionsCommand } from "@aws-sdk/client-s3";
import { compileCalendar } from "../calendar.mjs";
import { createCatalogReader } from "../catalog.mjs";
import { POINTER_KEY, REVISION_PREFIX } from "../catalog-schema.mjs";
import { selectStory } from "../selection.mjs";

const approved = JSON.parse(readFileSync(new URL("../../infra/p3/calendario.json", import.meta.url)));
const december = new Date("2026-12-26T12:00:00Z");
const sample = (calendar, groups) => ({
  calendar: compileCalendar(calendar),
  bySeason: new Map(Object.entries(groups).map(([season, ids]) => [season, ids.map((id) => ({ id }))]))
});

function counts(view, date, draws) {
  const result = Object.create(null);
  for (let index = 0; index < draws; index++) {
    const item = selectStory(view, date, () => (index + 0.5) / draws);
    result[item.id] = (result[item.id] ?? 0) + 1;
  }
  return { ...result };
}

test("the approved weights give three general stories 66.7% and one eligible Christmas story 33.3%", () => {
  const view = sample(approved, { generales: ["g1", "g2", "g3"], navidad: ["n1"] });
  assert.deepEqual(counts(view, december, 9000), { g1: 2000, g2: 2000, g3: 2000, n1: 3000 });
  assert.deepEqual(counts(view, new Date("2027-01-07T06:00:00Z"), 9000), { g1: 3000, g2: 3000, g3: 3000 });
});

test("overlapping seasons weight individual stories equally regardless of folder size or empty groups", () => {
  const rule = { tipo: "fija", inicio: "12-26", finExclusivo: "01-07" };
  const calendar = { ...approved, temporadas: [...approved.temporadas, { id: "vacia", regla: rule }] };
  const view = sample(calendar, {
    generales: ["g1"], navidad: ["n1", "n2"], "anio-nuevo": ["a1"], halloween: ["h1"], vacia: []
  });
  assert.deepEqual(counts(view, december, 1100), { g1: 200, n1: 300, n2: 300, a1: 300 });
});

test("calendar data changes the weight and historical calendars use the approved default", () => {
  const groups = { generales: ["g1", "g2", "g3"], navidad: ["n1"] };
  assert.deepEqual(counts(sample({ ...approved, pesoEstacional: 3 }, groups), december, 600),
    { g1: 100, g2: 100, g3: 100, n1: 300 });
  const { pesoEstacional, ...historical } = approved;
  assert.equal(pesoEstacional, 1.5);
  assert.equal(compileCalendar(historical).pesoEstacional, 1.5);
  const unseasonal = sample(approved, { navidad: ["n1"] });
  assert.equal(selectStory(unseasonal, new Date("2027-01-20T12:00:00Z")), undefined);
});

test("invalid calendar weights are rejected and finite positive extremes keep the draw valid", () => {
  for (const value of [0, -1.5, "1.5", null, true, Infinity, NaN]) {
    assert.throws(() => compileCalendar({ ...approved, pesoEstacional: value }), /INVALID_EDITORIAL_CALENDAR/);
  }
  const groups = { generales: ["g1"], navidad: ["n1", "n2"] };
  const large = sample({ ...approved, pesoEstacional: Number.MAX_VALUE }, groups);
  assert.deepEqual(counts(large, december, 200), { n1: 100, n2: 100 });
  const small = sample({ ...approved, pesoEstacional: Number.MIN_VALUE }, { navidad: ["n1", "n2"] });
  assert.deepEqual(counts(small, december, 200), { n1: 100, n2: 100 });
});

test("reader recovery keeps the current eligibility generation and rejects invalid weights", async () => {
  const active = "11111111-1111-4111-8111-111111111111";
  const unusable = "22222222-2222-4222-8222-222222222222";
  const older = "33333333-3333-4333-8333-333333333333";
  const fallback = "44444444-4444-4444-8444-444444444444";
  const currentPolicy = "55555555-5555-4555-8555-555555555555";
  const oldPolicy = "66666666-6666-4666-8666-666666666666";
  const pointer = (revision, elegibilidad) => ({ schemaVersion: 2, revision, elegibilidad });
  const s3 = (value, extra = {}) => ({ Body: { transformToString: async () => JSON.stringify(value) }, ...extra });
  const manifest = (revision, elegibilidad, pesoEstacional) => ({
    ...pointer(revision, elegibilidad), calendario: { versionId: "calendar", reglas: { ...approved, pesoEstacional } },
    entradas: [], traslados: []
  });
  let fallbackExists = true;
  const client = { async send(command) {
    if (command instanceof ListObjectVersionsCommand) return { Versions: ["old", "bad", "fallback"].map(
      (VersionId) => ({ Key: POINTER_KEY, VersionId })) };
    const { Key, VersionId } = command.input;
    if (Key === POINTER_KEY) {
      if (VersionId === "old") return s3(pointer(older, oldPolicy));
      if (VersionId === "bad") return s3(pointer(unusable, currentPolicy));
      if (VersionId === "fallback") return s3(pointer(fallback, currentPolicy));
      return s3(pointer(active, currentPolicy), { VersionId: "current" });
    }
    if (Key === `${REVISION_PREFIX}${older}.json`) return s3(manifest(older, oldPolicy, 2));
    if (Key === `${REVISION_PREFIX}${unusable}.json`) return s3(manifest(unusable, currentPolicy, 0));
    if (fallbackExists && Key === `${REVISION_PREFIX}${fallback}.json`) return s3(manifest(fallback, currentPolicy, 1.5));
    throw new Error("UNREADABLE");
  } };
  const reader = () => createCatalogReader({ bucket: "test", client, requireSeasonal: true });
  assert.equal((await reader()()).calendar.pesoEstacional, 1.5);
  fallbackExists = false;
  await assert.rejects(reader()(), /NO_RECOVERABLE_CATALOG/);
});

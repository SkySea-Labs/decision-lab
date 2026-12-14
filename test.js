"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const lab = require("./app.js");
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
const known = [
  { label: 0, probability: 0.9, group: "a" },
  { label: 1, probability: 0.8, group: "a" },
  { label: 0, probability: 0.2, group: "b" },
  { label: 1, probability: 0.4, group: "b" }
];

test("known probabilities produce independently calculated accuracy, Brier, and ECE", () => {
  const result = lab.summarize(known);
  close(result.accuracy, 0.5);
  close(result.brier, 0.3125);
  close(result.ece, 0.475);
  assert.equal(result.calibrationBins.reduce((n, bin) => n + bin.count, 0), 4);
});

test("confidence is the maximum class probability; threshold is inclusive", () => {
  const result = lab.selective(known, 0.8);
  assert.equal(result.accepted, 3);
  assert.equal(result.errors, 1);
  close(result.coverage, 0.75);
  close(result.risk, 1 / 3);
});

test("zero accepted predictions have undefined risk, not a perfect score", () => {
  const result = lab.selective(known, 1);
  assert.equal(result.accepted, 0);
  assert.equal(result.abstained, 4);
  assert.equal(result.coverage, 0);
  assert.equal(result.risk, null);
});

test("confidence ties enter the risk-coverage curve together", () => {
  const curve = lab.riskCoverage(known);
  assert.deepEqual(curve.map((p) => p.accepted), [1, 3, 4]);
  for (const point of curve) {
    const selected = lab.selective(known, point.threshold);
    close(selected.coverage, point.coverage);
    close(selected.risk, point.risk);
  }
  const reversed = lab.riskCoverage([...known].reverse());
  assert.deepEqual(curve, reversed);
});

test("per-group denominators do not use the whole dataset", () => {
  const result = lab.analyze(known, 0.8);
  const b = result.groups.find((g) => g.group === "b");
  assert.equal(b.count, 2);
  assert.equal(b.accepted, 1);
  close(b.coverage, 0.5);
  close(b.risk, 0);
});

test("boundary probabilities and prediction ties follow the documented convention", () => {
  const perfect = lab.parseCsv("label,probability,group\n0,0,a\n1,1,a");
  const result = lab.analyze(perfect, 1);
  close(result.overall.brier, 0);
  close(result.overall.ece, 0);
  close(result.selected.coverage, 1);
  assert.equal(result.overall.calibrationBins[9].count, 2);
  const tied = lab.parseCsv("label,probability,group\n1,.5,a\n0,.5,a");
  close(lab.summarize(tied).accuracy, 0.5);
});

test("parser accepts BOM, CRLF, surrounding whitespace, blank lines, and exponent notation", () => {
  const rows = lab.parseCsv("\uFEFFlabel, probability, group\r\n\r\n 1, 8e-1, evaluation \r\n0, .2, control\r\n");
  assert.deepEqual(rows, [
    { label: 1, probability: 0.8, group: "evaluation" },
    { label: 0, probability: 0.2, group: "control" }
  ]);
});

test("parser rejects ambiguous, malformed, or nonfinite data instead of coercing it", () => {
  const invalid = ["", "label,probability,group", "probability,label,group\n.5,1,g",
    "label,probability,group\n2,.5,g", "label,probability,group\n1,,g",
    "label,probability,group\n1,NaN,g", "label,probability,group\n1,Infinity,g",
    "label,probability,group\n1,1e999,g", "label,probability,group\n1,-.1,g",
    "label,probability,group\n1,1.1,g", "label,probability,group\n1,.8,",
    "label,probability,group\n1,.8,g,extra", 'label,probability,group\n1,.8,"g"',
    "label,probability,group\n1,.8," + "g".repeat(65)];
  for (const value of invalid) assert.throws(() => lab.parseCsv(value));
});

test("parser reports the physical CSV line for invalid values", () => {
  assert.throws(() => lab.parseCsv("label,probability,group\n\n1,invalid,g"), /Line 3/);
});

test("group names are data, including special object-property names", () => {
  const rows = lab.parseCsv("label,probability,group\n1,.9,__proto__\n0,.1,<b>group</b>");
  assert.deepEqual(lab.analyze(rows).groups.map((g) => g.group).sort(), ["<b>group</b>", "__proto__"].sort());
});

test("invalid direct inputs and thresholds fail clearly", () => {
  assert.throws(() => lab.summarize([]));
  assert.throws(() => lab.summarize([{ label: 0, probability: NaN, group: "g" }]));
  for (const threshold of [0.49, 1.01, NaN, Infinity]) assert.throws(() => lab.selective(known, threshold));
  assert.throws(() => lab.summarize(known, 0));
});

test("example is deterministic, has two groups, and yields finite metrics", () => {
  assert.equal(lab.makeExampleCsv(), lab.makeExampleCsv());
  const rows = lab.parseCsv(lab.makeExampleCsv());
  assert.equal(rows.length, 240);
  const result = lab.analyze(rows);
  assert.equal(result.groups.length, 2);
  for (const key of ["accuracy", "brier", "ece"]) assert.ok(Number.isFinite(result.overall[key]));
  close(result.curve.at(-1).coverage, 1);
  close(result.curve.at(-1).risk, 1 - result.overall.accuracy);
});

test("large pasted input has an explicit row limit", () => {
  assert.throws(() => lab.parseCsv("label,probability,group\n" + "1,.8,g\n".repeat(lab.MAX_ROWS + 1)), /at most/);
});

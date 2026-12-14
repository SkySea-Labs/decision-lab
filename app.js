/* SkySea Decision Lab — numerical core. No dependencies or network access. */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DecisionLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const MAX_ROWS = 25000;
  const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  function parseCsv(text) {
    if (typeof text !== "string") throw new Error("CSV input must be text.");
    if (text.length > 4000000) throw new Error("CSV is too large. Keep it below 4 million characters.");
    const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
    const nonempty = lines.map((text, i) => ({ text: text.trim(), line: i + 1 }))
      .filter((line) => line.text.length > 0);
    if (!nonempty.length) throw new Error("Paste CSV with the header label,probability,group and at least one data row.");
    if (nonempty.some((line) => line.text.includes('"'))) {
      throw new Error("Quoted CSV fields are not supported. Use simple unquoted fields with no commas inside a value.");
    }
    const header = nonempty[0].text.split(",").map((s) => s.trim());
    if (header.join(",") !== "label,probability,group") {
      throw new Error("The header must be label,probability,group, in that order.");
    }
    if (nonempty.length < 2) throw new Error("The CSV has a header but no prediction rows.");
    if (nonempty.length - 1 > MAX_ROWS) throw new Error("Use at most " + MAX_ROWS.toLocaleString("en-US") + " prediction rows.");
    return nonempty.slice(1).map(({ text, line }) => {
      const cells = text.split(",").map((s) => s.trim());
      if (cells.length !== 3) throw new Error("Line " + line + ": expected exactly 3 comma-separated fields.");
      if (cells[0] !== "0" && cells[0] !== "1") throw new Error("Line " + line + ": label must be 0 or 1.");
      if (!numeric.test(cells[1])) throw new Error("Line " + line + ": probability must be a finite number from 0 to 1.");
      const probability = Number(cells[1]);
      if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
        throw new Error("Line " + line + ": probability must be a finite number from 0 to 1.");
      }
      if (!cells[2] || cells[2].length > 64) throw new Error("Line " + line + ": group must contain 1–64 characters.");
      return { label: Number(cells[0]), probability, group: cells[2] };
    });
  }

  function validateRows(rows) {
    if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) throw new Error("Provide 1–" + MAX_ROWS + " valid prediction rows.");
    for (const row of rows) {
      if (!row || (row.label !== 0 && row.label !== 1) || !Number.isFinite(row.probability) || row.probability < 0 || row.probability > 1 || typeof row.group !== "string" || !row.group.length || row.group.length > 64) {
        throw new Error("Each row needs a binary label, a probability in [0, 1], and a nonempty group of at most 64 characters.");
      }
    }
  }

  function predictedLabel(row) { return row.probability >= 0.5 ? 1 : 0; }
  function confidence(row) { return Math.max(row.probability, 1 - row.probability); }
  function isCorrect(row) { return Number(predictedLabel(row) === row.label); }

  function summarize(rows, numberOfBins = 10) {
    validateRows(rows);
    if (!Number.isInteger(numberOfBins) || numberOfBins < 1 || numberOfBins > 100) throw new Error("Use 1–100 calibration bins.");
    const bins = Array.from({ length: numberOfBins }, (_, i) => ({
      lower: i / numberOfBins, upper: (i + 1) / numberOfBins,
      count: 0, confidenceTotal: 0, correct: 0
    }));
    let correct = 0, brierTotal = 0;
    for (const row of rows) {
      const c = confidence(row), hit = isCorrect(row);
      correct += hit;
      brierTotal += (row.probability - row.label) ** 2;
      const bin = bins[Math.min(numberOfBins - 1, Math.floor(c * numberOfBins))];
      bin.count += 1;
      bin.confidenceTotal += c;
      bin.correct += hit;
    }
    let ece = 0;
    const calibrationBins = bins.map((bin) => {
      const meanConfidence = bin.count ? bin.confidenceTotal / bin.count : null;
      const accuracy = bin.count ? bin.correct / bin.count : null;
      if (bin.count) ece += bin.count / rows.length * Math.abs(meanConfidence - accuracy);
      return { lower: bin.lower, upper: bin.upper, count: bin.count, meanConfidence, accuracy };
    });
    return { count: rows.length, correct, accuracy: correct / rows.length, brier: brierTotal / rows.length, ece, calibrationBins };
  }

  function selective(rows, threshold) {
    validateRows(rows);
    if (!Number.isFinite(threshold) || threshold < 0.5 || threshold > 1) throw new Error("Threshold must be between 0.5 and 1.");
    let accepted = 0, errors = 0;
    for (const row of rows) {
      if (confidence(row) >= threshold) {
        accepted += 1;
        errors += 1 - isCorrect(row);
      }
    }
    return {
      threshold, total: rows.length, accepted, abstained: rows.length - accepted,
      errors, coverage: accepted / rows.length, risk: accepted ? errors / accepted : null
    };
  }

  function riskCoverage(rows) {
    validateRows(rows);
    const sorted = rows.map((row) => ({ confidence: confidence(row), correct: isCorrect(row) }))
      .sort((a, b) => b.confidence - a.confidence);
    const points = [];
    let errors = 0;
    for (let i = 0; i < sorted.length; i += 1) {
      errors += 1 - sorted[i].correct;
      if (i === sorted.length - 1 || sorted[i].confidence !== sorted[i + 1].confidence) {
        points.push({ threshold: sorted[i].confidence, accepted: i + 1,
          coverage: (i + 1) / sorted.length, errors, risk: errors / (i + 1) });
      }
    }
    return points;
  }

  function analyze(rows, threshold = 0.8) {
    const overall = summarize(rows);
    const selected = selective(rows, threshold);
    const grouped = new Map();
    for (const row of rows) {
      if (!grouped.has(row.group)) grouped.set(row.group, []);
      grouped.get(row.group).push(row);
    }
    const groups = Array.from(grouped, ([group, values]) => ({
      group, count: values.length, ...selective(values, threshold),
      accuracy: values.reduce((sum, row) => sum + isCorrect(row), 0) / values.length
    })).sort((a, b) => a.group.localeCompare(b.group));
    return { overall, selected, groups, curve: riskCoverage(rows) };
  }

  function makeExampleCsv() {
    let state = 13;
    function random() { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; }
    const lines = ["label,probability,group"];
    for (let i = 0; i < 240; i += 1) {
      const base = 0.08 + 0.84 * random();
      const group = i < 120 ? "reference" : "shifted";
      const trueProbability = group === "reference" ? base : 0.5 + 0.35 * (base - 0.5);
      const probability = 1 / (1 + Math.exp(-1.8 * Math.log(base / (1 - base))));
      const label = random() < trueProbability ? 1 : 0;
      lines.push([label, probability.toFixed(6), group].join(","));
    }
    return lines.join("\n");
  }

  return { parseCsv, summarize, selective, riskCoverage, analyze, makeExampleCsv, MAX_ROWS };
});

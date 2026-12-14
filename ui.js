/* DOM rendering and local downloads. All user-provided text uses textContent. */
(function () {
  "use strict";
  const core = window.DecisionLab;
  const $ = (id) => document.getElementById(id);
  const example = core.makeExampleCsv();
  let rows = [], report = null, source = "synthetic example", dirty = false;
  const pct = (value) => value === null ? "N/A" : (100 * value).toFixed(1) + "%";
  const integer = (value) => value.toLocaleString("en-US");
  const ns = "http://www.w3.org/2000/svg";

  function svgNode(name, attrs = {}, text = null) {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text !== null) node.textContent = text;
    return node;
  }

  function drawChart(result) {
    const width = 540, height = 282;
    const left = 53, right = 18, top = 31, bottom = 41;
    const plotWidth = width - left - right, plotHeight = height - top - bottom;
    const maxRisk = Math.max(...result.curve.map((point) => point.risk), 0.05);
    const yMax = Math.min(1, Math.max(0.1, Math.ceil(maxRisk * 11) / 10));
    const x = (coverage) => left + coverage * plotWidth;
    const y = (risk) => top + (1 - risk / yMax) * plotHeight;
    const svg = svgNode("svg", { viewBox: "0 0 " + width + " " + height, role: "img", "aria-labelledby": "curve-title curve-description" });
    svg.append(svgNode("title", { id: "curve-title" }, "Empirical error versus coverage"));
    svg.append(svgNode("desc", { id: "curve-description" }, "Coverage is on the horizontal axis. Error among accepted predictions is on the vertical axis. Current coverage: " + pct(result.selected.coverage) + "; current error: " + pct(result.selected.risk) + ". Full curve data is available in the JSON download."));
    svg.append(svgNode("text", { x: left, y: 13, fill: "var(--muted)", "font-size": 10 }, "Error among accepted"));
    for (let i = 0; i <= 4; i += 1) {
      const risk = yMax * i / 4, py = y(risk);
      svg.append(svgNode("line", { x1: left, x2: width - right, y1: py, y2: py, stroke: "var(--line)", "stroke-width": 1 }));
      svg.append(svgNode("text", { x: left - 9, y: py + 3, "text-anchor": "end", fill: "var(--muted)", "font-size": 10 }, Math.round(risk * 100) + "%"));
    }
    for (let i = 0; i <= 4; i += 1) {
      const coverage = i / 4;
      svg.append(svgNode("text", { x: x(coverage), y: height - 23, "text-anchor": "middle", fill: "var(--muted)", "font-size": 10 }, Math.round(coverage * 100) + "%"));
    }
    svg.append(svgNode("text", { x: left + plotWidth / 2, y: height - 4, "text-anchor": "middle", fill: "var(--muted)", "font-size": 10 }, "Coverage · fraction of predictions accepted"));
    const points = result.curve.map((point) => x(point.coverage).toFixed(3) + "," + y(point.risk).toFixed(3)).join(" ");
    svg.append(svgNode("polyline", { points, fill: "none", stroke: "var(--teal)", "stroke-width": 2.3, "stroke-linejoin": "round" }));
    if (result.curve.length === 1) {
      svg.append(svgNode("circle", { cx: x(result.curve[0].coverage), cy: y(result.curve[0].risk), r: 3, fill: "var(--teal)" }));
    }
    if (result.selected.risk !== null) {
      const px = x(result.selected.coverage), py = y(result.selected.risk);
      svg.append(svgNode("line", { x1: px, x2: px, y1: py, y2: y(0), stroke: "var(--orange)", "stroke-dasharray": "3 4", "stroke-width": 1 }));
      svg.append(svgNode("circle", { cx: px, cy: py, r: 6, fill: "var(--orange)", stroke: "var(--panel)", "stroke-width": 2 }));
    }
    $("chart").replaceChildren(svg);
    $("chartSummary").textContent = result.selected.accepted
      ? "At this threshold, " + integer(result.selected.accepted) + " of " + integer(result.overall.count) + " predictions are accepted, with " + integer(result.selected.errors) + " errors. The curve is descriptive; higher confidence need not mean lower error."
      : "No predictions reach this threshold. Coverage is 0%; error among accepted is undefined (N/A), rather than zero.";
  }

  function render() {
    if (!rows.length) return;
    const threshold = Number($("threshold").value);
    report = core.analyze(rows, threshold);
    $("thresholdValue").value = Math.round(threshold * 100) + "%";
    $("threshold").setAttribute("aria-valuetext", Math.round(threshold * 100) + " percent minimum confidence");
    $("accuracy").textContent = pct(report.overall.accuracy);
    $("brier").textContent = report.overall.brier.toFixed(3);
    $("ece").textContent = pct(report.overall.ece);
    $("count").textContent = integer(report.overall.count);
    $("groupCount").textContent = integer(report.groups.length) + (report.groups.length === 1 ? " group in this dataset" : " groups in this dataset");
    $("coverage").textContent = pct(report.selected.coverage);
    $("accepted").textContent = integer(report.selected.accepted) + " of " + integer(report.overall.count) + " accepted";
    $("risk").textContent = pct(report.selected.risk);
    $("errors").textContent = report.selected.accepted ? integer(report.selected.errors) + " wrong among accepted" : "No accepted predictions";
    $("abstained").textContent = integer(report.selected.abstained);
    const body = document.createDocumentFragment();
    for (const group of report.groups) {
      const tr = document.createElement("tr");
      for (const value of [group.group, integer(group.count), pct(group.accuracy), pct(group.coverage), integer(group.errors) + " / " + integer(group.accepted), pct(group.risk)]) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      body.append(tr);
    }
    $("groupRows").replaceChildren(body);
    drawChart(report);
  }

  function updateState(message, kind = "") {
    $("dataStatus").textContent = message;
    $("dataStatus").className = "status" + (kind ? " " + kind : "");
    $("datasetBadge").textContent = dirty ? "Showing last valid data · unapplied edits" : (source === "synthetic example" ? "Synthetic example" : "Pasted dataset") + " · " + integer(rows.length) + " rows";
    $("datasetBadge").className = "tag" + (dirty ? " pending" : "");
    $("downloadText").disabled = dirty || !report;
    $("downloadJson").disabled = dirty || !report;
  }

  function applyCsv() {
    try {
      const parsed = core.parseCsv($("csvInput").value);
      rows = parsed;
      source = $("csvInput").value.trim() === example.trim() ? "synthetic example" : "user-provided dataset (provenance not verified)";
      dirty = false;
      $("csvInput").removeAttribute("aria-invalid");
      render();
      updateState(integer(rows.length) + " rows analyzed. " + (source === "synthetic example" ? "These are synthetic scores, not measurements of a trained model." : "Results describe only the supplied rows."));
    } catch (error) {
      dirty = true;
      $("csvInput").setAttribute("aria-invalid", "true");
      updateState(error.message + " Results still show the last valid dataset.", "error");
    }
  }

  function exportObject() {
    return {
      product: "SkySea Decision Lab", version: "0.1.0", generatedAt: new Date().toISOString(),
      dataSource: source,
      definition: { probability: "P(label = 1)", predictedLabel: "1 when probability >= 0.5; otherwise 0", confidence: "max(probability, 1 - probability)", acceptance: "confidence >= threshold", brier: "mean((probability - label)^2)", ece: "top-label ECE with 10 equal-width bins on [0, 1]; final bin includes 1", risk: "errors / accepted; null when accepted = 0" },
      limitations: ["Descriptive results, not a safety certification.", "The built-in example is entirely synthetic; no model was trained.", "Threshold exploration belongs on development data; freeze the policy before evaluating on fresh held-out data.", "No uncertainty intervals are estimated. Small groups and ECE can be noisy.", "Curve points include all tied confidences together."],
      ...report
    };
  }

  function download(content, type, name) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  $("threshold").addEventListener("input", render);
  $("analyzeButton").addEventListener("click", applyCsv);
  $("exampleButton").addEventListener("click", () => { $("csvInput").value = example; applyCsv(); });
  $("csvInput").addEventListener("input", () => {
    dirty = true;
    $("csvInput").removeAttribute("aria-invalid");
    updateState("Your edits have not been applied. Select Analyze CSV to update the results and enable downloads.", "pending");
  });
  $("downloadJson").addEventListener("click", () => {
    if (!dirty && report) download(JSON.stringify(exportObject(), null, 2) + "\n", "application/json", "skysea-decision-lab-report.json");
  });
  $("downloadText").addEventListener("click", () => {
    if (dirty || !report) return;
    const data = exportObject();
    const lines = ["SKYSEA DECISION LAB — EXPERIMENT SNAPSHOT", "", "Generated: " + data.generatedAt, "Data: " + data.dataSource,
      "Rows: " + data.overall.count, "Accuracy: " + pct(data.overall.accuracy), "Binary Brier score: " + data.overall.brier.toFixed(6),
      "Top-label ECE (10 bins): " + pct(data.overall.ece), "", "SELECTED POLICY", "Accept confidence >= " + data.selected.threshold.toFixed(2),
      "Coverage: " + pct(data.selected.coverage), "Accepted: " + data.selected.accepted, "Errors among accepted: " + data.selected.errors,
      "Error among accepted: " + pct(data.selected.risk), "Abstained: " + data.selected.abstained, "", "GROUP SLICES"];
    for (const group of data.groups) lines.push(group.group + ": rows=" + group.count + "; coverage=" + pct(group.coverage) + "; accepted errors=" + group.errors + "/" + group.accepted + "; error=" + pct(group.risk));
    lines.push("", "DEFINITIONS");
    for (const [key, value] of Object.entries(data.definition)) lines.push(key + ": " + value);
    lines.push("", "LIMITATIONS", ...data.limitations.map((item) => "- " + item));
    download(lines.join("\n") + "\n", "text/plain;charset=utf-8", "skysea-decision-lab-report.txt");
  });
  $("csvInput").value = example;
  applyCsv();
})();

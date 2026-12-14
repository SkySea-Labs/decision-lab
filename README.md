# SkySea Decision Lab

**A product prototype for exploring when a binary classifier should answer or abstain.**

[Open the live demo](https://skysea-labs.github.io/decision-lab/) · [View the source on GitHub](https://github.com/SkySea-Labs/decision-lab)

Paste prediction probabilities, move a confidence threshold, and inspect the trade-off between coverage and errors. Compare group slices and download an experiment snapshot.

The interface uses SkySea's dark sky-and-ocean theme: deep navy surfaces, bright cyan and teal accents, and restrained CSS stars and horizon lines. The chart, form controls, focus indicators, and input states share the same dark palette. Decorative graphics are local CSS; the interface loads no external fonts or images. Native controls, responsive layouts, and reduced-motion/forced-color styles support different ways of using the app.

This is a working learning and product-discovery prototype. It has no claimed users, adoption, production validation, or safety certification. The built-in example is **entirely synthetic**; no model was trained to produce its scores.

## Open it

Use the live demo above, or run the app offline. For offline use, keep `index.html`, `styles.css`, `app.js`, and `ui.js` in the same folder and double-click `index.html` in a current browser. The local version needs no installation, build step, API key, server, or network connection.

The hosted demo downloads its static page, styles, and scripts from GitHub Pages. Prediction analysis runs entirely in your browser: the app does not upload pasted CSV data, use analytics, or save predictions in cookies, local storage, or a backend. Pasted data lives in the current page; reload clears it. Report downloads occur only when you select a download button.

1. Explore the synthetic example.
2. Move the threshold and observe coverage, accepted errors, and abstentions.
3. Paste your own **development-set** predictions and select **Analyze CSV**.
4. Download a text report or JSON containing the metrics, groups, calibration bins, and full empirical curve.

Changing the text does not silently replace the analyzed data. Unapplied or invalid input is clearly marked; downloads are disabled until a valid dataset is analyzed.

## Input format

The deliberately small parser accepts simple, **unquoted** CSV:

```csv
label,probability,group
1,0.92,reference
0,0.17,reference
1,0.61,shifted
0,0.84,shifted
```

- The header is exactly `label,probability,group` in that order; surrounding spaces are accepted.
- `label` is `0` or `1`.
- `probability` is **P(label = 1)**, a finite number in `[0, 1]`. It is not the confidence assigned to an arbitrary predicted class.
- `group` is a nonempty value of at most 64 characters. Use any task slice you can justify; group labels are treated as text.
- Values cannot contain commas or quotes. Quoted RFC 4180 CSV, multiline fields, and alternate delimiters are intentionally unsupported and fail with a clear error.
- Blank lines, UTF-8 BOM, Windows line endings, decimal values, and scientific notation are supported.
- Limit: 25,000 prediction rows and 4 million input characters.
- Each row has equal weight. The app does not detect duplicate or dependent observations.

## Exact metric definitions

For row `i`, let `p_i = P(y_i = 1)` and `y_i` be its binary label.

| Quantity | Definition |
| --- | --- |
| Predicted class | `1` if `p_i >= 0.5`, otherwise `0`. A probability tie predicts class 1. |
| Top-label confidence | `c_i = max(p_i, 1 - p_i)`. |
| Accuracy | Number of correct predictions divided by all rows. |
| Binary Brier score | Mean of `(p_i - y_i)^2`. This is the one-probability binary convention; it is not multiplied by two. Lower is better. |
| Top-label ECE | Split `[0, 1]` into 10 equal-width bins. For each occupied bin, take the absolute difference between mean confidence and accuracy, weighted by its fraction of all rows. Bins are left-closed/right-open, except the last includes 1. The UI displays this as a percentage. |
| Acceptance rule | Accept if `c_i >= threshold`. |
| Coverage | Accepted rows divided by all rows. |
| Error among accepted / selective risk | Wrong accepted predictions divided by accepted predictions. If none are accepted, the value is **N/A** in the UI and **null** in JSON. |
| Abstentions | All rows minus accepted rows. |
| Per-group coverage and error | Apply the same threshold, using that group's denominators. |

The risk/coverage curve sorts predictions by descending confidence and includes all equal-confidence predictions together. The curve contains every attainable nonempty selection; connected lines are a visual guide, not interpolated evidence about intermediate policies. The current slider uses one-percentage-point steps, while JSON preserves the full curve. A zero-coverage policy has undefined risk and is not drawn as a zero-error point.

## What this prototype can teach

**Product hypothesis:** ML learners and small teams may find a simple local tool useful for inspecting classifier probabilities before building a larger evaluation workflow. This is a hypothesis to validate with interviews and observed use, not an established customer claim.

**Research question:** Does a confidence threshold selected on development data retain its error/coverage trade-off after the evaluation distribution changes?

The built-in fixture deliberately contrasts two synthetic conditions. It uses a deterministic pseudo-random generator with seed 13, 120 rows per group, and a base probability sampled between 0.08 and 0.92. Reported scores exaggerate the base log-odds by a factor of 1.8. Reference labels are sampled using the base probability. Shifted labels use `0.5 + 0.35 * (base_probability - 0.5)`, weakening the link between reported scores and labels. This construction illustrates a measurement problem; it is not an empirical finding about an actual model.

## Limitations and interpretation

- Exploring thresholds belongs on development data. Freeze the chosen policy before measuring it on fresh held-out data. If you inspect test results to change the threshold, that dataset has become development data.
- Good calibration or low selective error does not establish an AI system's overall safety. This app measures only the supplied binary predictions.
- Higher confidence does not guarantee a lower empirical error rate; the curve need not be monotonic.
- ECE depends on binning and sample size. It is one descriptive measure, not a complete account of calibration. Brier score also reflects aspects beyond calibration alone.
- Small groups can produce unstable rates. No uncertainty intervals, significance tests, fairness guarantees, or deployment decisions are provided.
- The tool does not fit a model, calibrate probabilities, choose an optimal threshold, verify data provenance, assess downstream harm, or evaluate multiclass systems.
- The accepted set, data labels, class balance, and cost of abstention all matter. A policy that abstains on everything is not useful merely because it avoids accepted mistakes.
- The original CSV is not embedded in exported reports. JSON includes metrics, group names, curve points, and bin summaries; handle those exports according to your data permissions.

## Meaningful checks

The tests use Node's built-in runner and require no packages:

```bash
node --test test.js
```

They check independently calculated Brier/ECE values, negative-class confidence, inclusive thresholds, zero coverage, tied-confidence curve behavior, group denominators, probability endpoints, malformed CSV rejection, parser line numbers, and deterministic sample generation.

## Day 1 extension: use predictions from your own model

1. Pick an existing small binary classifier you understand, or train a modest baseline.
2. Export development-set labels and **positive-class probabilities** in the documented format. Use a meaningful group column such as data source or corruption condition.
3. Before looking at the final test set, write down a candidate threshold and the trade-off you expect.
4. Export one development report and explain three errors the tool reveals.
5. Freeze the threshold and evaluate fresh held-out predictions. Record any loss in coverage or increase in error without hiding an inconvenient result.

Use this sequence as a small research artifact and a product test: ask a peer to interpret the report without help, then improve the confusing part of the interface.

## Files

- `app.js`: dependency-free numerical and CSV core; also usable from Node.
- `ui.js`: browser interaction, safe text rendering, SVG plot, and downloads.
- `index.html` and `styles.css`: accessible, responsive local interface.
- `test.js`: numerical and parser checks.

## Reading

- Guo et al., [On Calibration of Modern Neural Networks](https://proceedings.mlr.press/v70/guo17a.html), ICML 2017, for the calibration background. This prototype does not implement temperature scaling.
- [Inspect documentation](https://inspect.aisi.org.uk/), for an example of a larger evaluation framework to study when the experiment needs more infrastructure.

## Project status

Static product prototype published on GitHub Pages, with offline use also supported. There is no backend or external model integration. Add a license after choosing the terms under which you want to share the code.

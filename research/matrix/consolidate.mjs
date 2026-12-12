// Consolidates the C1/C3/C4 export-matrix measurements collected in research/matrix/.
// Reads the raw per-control files and emits research/matrix/export-matrix.json + a console summary.
// Run: node research/matrix/consolidate.mjs   (no Studio interaction, pure file work)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => (existsSync(join(here, f)) ? JSON.parse(readFileSync(join(here, f), "utf8")) : null);

/** The panel readback reduced to the controls the matrix tracks (drops screenshot/words noise). */
function panelAfter(after) {
  const keys = ["Dateiname", "Pfad", "Exportmodus", "Voreinstellung", "Auflösung", "Rahmen", "Bitrate", "Kodierung", "Farbraum"];
  const out = {};
  for (const k of keys) if (k in after) out[k] = after[k];
  return out;
}

/** A raw option-effects file -> one entry per control, one row per option. */
function optionEffects(raw) {
  return (raw?.effects ?? []).map((e) => ({
    control: e.control,
    ok: e.ok,
    before: e.before,
    error: e.error,
    options: (e.options ?? []).map((o) => ({ option: o.option, ok: o.ok, err: o.err, after: o.after ? panelAfter(o.after) : null })),
  }));
}

// --- C1: the option inventory per control (measured by opening each list box) ---
const CONTROLS = ["Auflösung", "Rahmen", "Bitrate", "Kodierung", "Farbraum"];
const inventory = {};
for (const c of CONTROLS) {
  const raw = read(`lam360-opt-${c}.json`);
  if (!raw) continue;
  inventory[c] = {
    value_when_measured: raw.value,
    click: raw.click,
    options: raw.options,
    listbox: raw.listBox?.box ?? null,
    // OCR traps proven on this strip: "IObit" is 10bit, "6000" is 60.00, "V Empfohlen" is a tick + Empfohlen
  };
}

// --- C1/C3: preset side effects (one preset rewrites several controls at once) ---
const presetMatrix = read("lam360-preset-matrix.json") ?? [];
const presets = presetMatrix.map((r) => ({
  preset: r.preset,
  selected: r.ok,
  error: r.error,
  // readback is what the panel shows AFTER choosing the preset.
  // Only trust it when the selection itself succeeded: on a failed selection the
  // reader has been observed to return the NEIGHBOURING row's values (row-shift trap),
  // which would turn OCR noise into a fake finding.
  forces:
    r.ok && r.readback
      ? {
          Kodierung: r.readback.Kodierung,
          Farbraum: r.readback.Farbraum,
          Rahmen: r.readback.Rahmen,
          Auflösung: r.readback.Auflösung,
        }
      : null,
  unmeasured_reason: r.ok ? null : (r.error ?? "selection failed; readback not trustworthy"),
}));

// --- C1: option -> effect on the panel, pass 1 (Exportmodus; Auflösung 4K only) and pass 2 (all five at 4K) ---
const optionEffectsPass1 = optionEffects(read("option-effects.json"));
const optionEffectsPass2 = optionEffects(read("option-effects2.json"));

// --- C3: option -> what Studio PERSISTS in the underlying preset model ---
// dialog-persistence.json is a flat stream: a header item (with an `options` list and the
// `baseline` preset-model snapshot) followed by one item per picked option. Group them here.
const dpRaw = read("dialog-persistence.json");
let dialogPersistence = null;
if (dpRaw) {
  const controls = [];
  let cur = null;
  for (const r of dpRaw.results ?? []) {
    if (Array.isArray(r.options)) {
      cur = { control: r.control, options: r.options, baseline: r.baseline ?? null, picks: [] };
      controls.push(cur);
    } else if (r.option !== undefined) {
      if (!cur) controls.push((cur = { control: r.control, options: [], baseline: null, picks: [] }));
      cur.picks.push({ option: r.option, pickOk: r.pickOk, readback: r.readback, persisted: r.persisted ?? [] });
    }
  }
  dialogPersistence = { file: dpRaw.file ?? null, opening: dpRaw.opening ?? null, finished: dpRaw.finished ?? null, controls };
}

// --- C1: the Rahmen retry (the one control pass 1/2 could not fully drive) ---
const rrRaw = read("rahmen-retry.json");
const rahmenRetry = rrRaw
  ? {
      resetOk: rrRaw.resetOk,
      attempts: (rrRaw.attempts ?? []).map((a) => ({
        want: a.want,
        ok: a.ok,
        tries: (a.tries ?? []).length,
        firstErr: (a.tries ?? []).find((t) => !t.ok)?.err ?? null,
      })),
    }
  : null;

const out = {
  collected_at: new Date().toISOString(),
  project: "LamspringeKlon (2:1 3600 Panorama, 60fps)",
  inventory,
  presets,
  option_effects_pass1: optionEffectsPass1,
  option_effects_pass2: optionEffectsPass2,
  dialog_persistence: dialogPersistence,
  rahmen_retry: rahmenRetry,
  ocr_traps: {
    "Rec.709 IObit": "Rec.709 10bit",
    "Die Bildrate des Projekts anpassen - 6000": "… - 60.00",
    "V Empfohlen": "✓ Empfohlen (tick glyph read as V)",
    "Exportmod": "Exportmodus (label truncated by the column width)",
    "Quellauflösung überneh.„": "Quellauflösung übernehmen (row truncated by the column width)",
  },
  residual: [
    "Bitrate 'Empfohlen' vs 'Original' vs 'Benutzerdefiniert': the Mb/s field itself was never read; the persisted `bitrate` values (10 / 179 / 179) are the preset-model numbers, not the on-screen field.",
    "Rahmen per-value effect is only measured in the states the panel accepted: 24.00 in pass 2, 25.00 and 50.00 in the persistence run. 29.97 / 30.00 / 59.94 were never selected — every try ended with `control \"Rahmen\" not found`.",
    "Kodierung ProRes vs ProRes 422LT: both read back as `ProRes` and both force Farbraum→10bit + a .mov name; the panel does not distinguish them, so the split lives only in `encodeFormat` (2 vs 3) in the preset model.",
    "Quellauflösung übernehmen as a Voreinstellung was never selectable by name ('no option matching …'); the panel offers it only as a Rahmen value (`Quellauflösung überneh.„`).",
  ],
};

writeFileSync(join(here, "export-matrix.json"), JSON.stringify(out, null, 1));

// --- summary (printed, not guessed) ---
console.log("== C1 option inventory ==");
for (const [c, v] of Object.entries(inventory)) {
  console.log(`  ${c.padEnd(12)} @${v.click.x},${v.click.y}  ${v.options.length} opts: ${v.options.join(" | ")}`);
}
console.log("== C3 presets (forced Kodierung/Farbraum/Rahmen) ==");
for (const p of presets) {
  const f = p.forces;
  console.log(`  ${String(p.preset).padEnd(26)} ${p.selected ? "ok " : "FAIL"} ${f ? `kode=${f.Kodierung} farbe=${f.Farbraum} rahmen=${f.Rahmen} auf=${f.Auflösung}` : p.error}`);
}
const nPass1 = optionEffectsPass1.reduce((n, e) => n + e.options.length, 0);
const nPass2 = optionEffectsPass2.reduce((n, e) => n + e.options.length, 0);
console.log(`== option effects: pass 1 = ${optionEffectsPass1.length} controls / ${nPass1} options; pass 2 = ${optionEffectsPass2.length} controls / ${nPass2} options ==`);
if (dialogPersistence) {
  const nPicks = dialogPersistence.controls.reduce((n, c) => n + c.picks.length, 0);
  console.log(`== dialog persistence: ${dialogPersistence.controls.length} controls / ${nPicks} picks -> video_export_preset_model.json ==`);
  for (const c of dialogPersistence.controls) {
    for (const p of c.picks) {
      console.log(`  ${String(c.control).padEnd(11)} ${String(p.option).padEnd(36)} ${p.pickOk ? "ok " : "FAIL"} ${p.persisted.join("; ") || "(no preset-model change)"}`);
    }
  }
}
if (rahmenRetry) {
  console.log("== Rahmen retry ==");
  for (const a of rahmenRetry.attempts) {
    console.log(`  ${String(a.want).padEnd(40)} ${a.ok ? "ok " : "FAIL"} tries=${a.tries} ${a.firstErr ?? ""}`);
  }
}
console.log("written: research/matrix/export-matrix.json");

#!/usr/bin/env node
/**
 * aka-bench.mjs — Akamai Inference (aka) endpoint stress / TPS benchmark
 *
 * Reads every model declared under provider "aka" in the opencode config,
 * then for each model runs:
 *   1. warmup
 *   2. sequential single-stream runs   -> per-stream TPS, TTFT, ITL (c=1 baseline)
 *   3. concurrent stress ramp (e.g. 4,8,16) -> aggregate TPS, latency, success rate
 *
 * Streaming is used so we can also read the server-side vLLM `metrics` block
 * (tokens_per_second / time_to_first_token_ms / mean_itl_ms) when the model
 * exposes it. Otherwise TPS is measured client-side from first-token -> last.
 *
 * Usage:
 *   node aka-bench.mjs [options]
 *     --config <path>     opencode config (default ~/.config/opencode/opencode.json)
 *     --models a,b,c      subset of model ids (default: all aka models)
 *     --max-tokens N      tokens per completion (default 256)
 *     --runs N            sequential runs per model (default 3)
 *     --concurrency LIST  comma list of stress concurrency levels (default 4,8,16)
 *     --requests N        requests per model per level (default 8)
 *     --timeout N         per-request timeout seconds (default 240)
 *     --out <dir>         output directory (default .)
 *     --label <name>      label embedded in filenames (default "run")
 *     --no-stress         skip concurrent phase
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HELP = `aka endpoint stress / TPS benchmark (see header comment for options)`;

// ---------------------------------------------------------------- config ---

function parseArgs(argv) {
  const out = {
    config: path.join(os.homedir(), ".config", "opencode", "opencode.json"),
    models: null,
    maxTokens: 256,
    runs: 3,
    concurrency: [4, 8, 16],
    requests: 8,
    timeout: 240,
    out: ".",
    label: "run",
    noStress: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    switch (a) {
      case "--config": out.config = next(); break;
      case "--models": out.models = next().split(",").map((s) => s.trim()).filter(Boolean); break;
      case "--max-tokens": out.maxTokens = +next(); break;
      case "--runs": out.runs = +next(); break;
      case "--concurrency": out.concurrency = next().split(",").map((s) => +s.trim()).filter((n) => n > 0); break;
      case "--requests": out.requests = +next(); break;
      case "--timeout": out.timeout = +next(); break;
      case "--out": out.out = next(); break;
      case "--label": out.label = next(); break;
      case "--no-stress": out.noStress = true; break;
      case "-h": case "--help": console.log(HELP); process.exit(0);
      default: console.error(`unknown arg: ${a}`); process.exit(2);
    }
  }
  return out;
}

function loadAka(opts) {
  const cfg = JSON.parse(fs.readFileSync(opts.config, "utf8"));
  const aka = cfg.provider?.aka;
  if (!aka) throw new Error(`no provider "aka" in ${opts.config}`);
  return {
    baseURL: aka.options.baseURL.replace(/\/$/, ""),
    apiKey: aka.options.apiKey,
    allModels: Object.keys(aka.models || {}),
  };
}

// ------------------------------------------------------------------ stats ---

const nums = (arr) => arr.filter((v) => v != null && !Number.isNaN(v) && Number.isFinite(v));
const pct = (arr0, p) => {
  const arr = nums(arr0);
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
};
const mean = (arr0) => { const a = nums(arr0); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
const min = (arr0) => { const a = nums(arr0); return a.length ? Math.min(...a) : null; };
const max = (arr0) => { const a = nums(arr0); return a.length ? Math.max(...a) : null; };
const round = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(d));

// -------------------------------------------------------------- streaming ---

const PROMPT =
  "Write a detailed technical explanation of how HTTP streaming works, " +
  "covering chunked transfer encoding, server-sent events and backpressure. " +
  "Be thorough and continuous.";

async function streamOnce({ baseURL, apiKey, model, maxTokens, timeout }, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout * 1000);
  const t0 = performance.now();
  let tFirstToken = null;
  let completionTokens = 0;
  let promptTokens = 0;
  let server = null;
  let chunks = 0;
  let httpStatus = null;

  try {
    const res = await fetch(`${baseURL}/chat/completions`, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: opts.messages || [{ role: "user", content: PROMPT }],
        max_tokens: maxTokens,
        temperature: 0.7,
        stream: true,
      }),
    });
    httpStatus = res.status;
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status}: ${body.slice(0, 240)}`);
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line || !line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (payload === "[DONE]") continue;
        let obj;
        try { obj = JSON.parse(payload); } catch { continue; }
        chunks++;
        const delta = obj.choices?.[0]?.delta;
        if (delta) {
          const piece = (delta.content || "") + (delta.reasoning || "");
          if (piece.length && tFirstToken == null) tFirstToken = performance.now();
        }
        if (obj.usage) {
          completionTokens = obj.usage.completion_tokens ?? completionTokens;
          promptTokens = obj.usage.prompt_tokens ?? promptTokens;
        }
        if (obj.metrics) server = obj.metrics;
      }
    }

    const tEnd = performance.now();
    const ttftMs = tFirstToken != null ? tFirstToken - t0 : null;
    const totalMs = tEnd - t0;
    const genMs = tFirstToken != null ? tEnd - tFirstToken : null;
    const clientTps = completionTokens && genMs ? completionTokens / (genMs / 1000) : null;

    return {
      ok: true, httpStatus, model, promptTokens, completionTokens, chunks,
      ttftMs, totalMs, genMs, clientTps,
      tps: server?.tokens_per_second ?? clientTps,
      serverTps: server?.tokens_per_second ?? null,
      serverTtftMs: server?.time_to_first_token_ms ?? null,
      serverItlMs: server?.mean_itl_ms ?? null,
    };
  } catch (e) {
    return {
      ok: false, httpStatus, model,
      error: e.name === "AbortError" ? `timeout ${timeout}s` : String(e.message || e),
      totalMs: performance.now() - t0,
    };
  } finally {
    clearTimeout(timer);
  }
}

// ------------------------------------------------------------------- run ---

async function sequential(cfg, opts) {
  const runs = [];
  for (let i = 0; i < opts.runs; i++) {
    const r = await streamOnce(cfg, opts);
    runs.push(r);
    process.stdout.write(`\r    seq ${i + 1}/${opts.runs} ... ${r.ok ? round(r.tps) + " tps" : "FAIL"}`.padEnd(60));
  }
  process.stdout.write("\r" + " ".repeat(60) + "\r");
  return runs;
}

async function concurrent(cfg, opts, conc) {
  const total = opts.requests;
  const results = new Array(total);
  let next = 0;
  const wallStart = performance.now();
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= total) return;
      results[i] = await streamOnce(cfg, opts);
      process.stdout.write(`\r    load c=${conc} ${results.filter(Boolean).length}/${total} ...`.padEnd(60));
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(conc, total)) }, worker));
  const wallMs = performance.now() - wallStart;
  process.stdout.write("\r" + " ".repeat(60) + "\r");
  const okRuns = results.filter((r) => r && r.ok);
  const outTokens = okRuns.reduce((a, r) => a + (r.completionTokens || 0), 0);
  return { results, wallMs, concurrency: conc, total, ok: okRuns.length, outputTokens: outTokens };
}

function summarizeSequential(runs) {
  const ok = runs.filter((r) => r.ok);
  return {
    attempts: runs.length, ok: ok.length,
    tps: { mean: round(mean(ok.map((r) => r.tps))), min: round(min(ok.map((r) => r.tps))), max: round(max(ok.map((r) => r.tps))) },
    clientTps: { mean: round(mean(ok.map((r) => r.clientTps))) },
    serverTps: { mean: round(mean(ok.map((r) => r.serverTps))) },
    ttftMs: { mean: round(mean(ok.map((r) => r.ttftMs))), p50: round(pct(ok.map((r) => r.ttftMs), 50)) },
    serverItlMs: { mean: round(mean(ok.map((r) => r.serverItlMs))) },
    outputTokens: { mean: round(mean(ok.map((r) => r.completionTokens))) },
    errors: runs.filter((r) => !r.ok).map((r) => r.error),
  };
}

function summarizeLoad(load) {
  const ok = load.results.filter((r) => r && r.ok);
  const lat = ok.map((r) => r.totalMs);
  const ttft = ok.map((r) => r.ttftMs);
  return {
    concurrency: load.concurrency, requests: load.total, ok: load.ok, failed: load.total - load.ok,
    successRate: round((load.ok / load.total) * 100, 1),
    wallMs: round(load.wallMs), outputTokens: load.outputTokens,
    aggregateTps: round(load.wallMs ? load.outputTokens / (load.wallMs / 1000) : null),
    perStreamTps: round(mean(ok.map((r) => r.tps))),
    latencyMs: { mean: round(mean(lat)), p50: round(pct(lat, 50)), p95: round(pct(lat, 95)), max: round(max(lat)) },
    ttftMs: { mean: round(mean(ttft)), p95: round(pct(ttft, 95)) },
    errors: load.results.filter((r) => r && !r.ok).map((r) => r.error),
  };
}

// ------------------------------------------------------------------ main ---

function fmtTable(rows, cols) {
  const widths = cols.map((c) => Math.max(c.h.length, ...rows.map((r) => String(c.get(r)).length)));
  const line = (ch) => cols.map((c, i) => ch.repeat(widths[i] + 2)).join("+");
  const header = cols.map((c, i) => " " + c.h.padEnd(widths[i]) + " ").join("|");
  const body = rows.map((r) => cols.map((c, i) => " " + String(c.get(r)).padEnd(widths[i]) + " ").join("|"));
  return [line("-"), header, line("-"), ...body, line("-")].join("\n");
}

async function main() {
  const opts = parseArgs(process.argv);
  const { baseURL, apiKey, allModels } = loadAka(opts);
  const models = opts.models || allModels;
  const outDir = path.resolve(opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`aka endpoint : ${baseURL}`);
  console.log(`models       : ${models.join(", ")}`);
  console.log(`params       : max_tokens=${opts.maxTokens} seq_runs=${opts.runs} ` +
    (opts.noStress ? "" : `load_levels=[${opts.concurrency.join(",")}] x ${opts.requests}req `) + `timeout=${opts.timeout}s`);
  console.log("");

  let advertised = [];
  try {
    const res = await fetch(`${baseURL}/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
    advertised = (await res.json()).data?.map((m) => m.id) || [];
  } catch {}

  const report = {
    meta: {
      generatedAt: new Date().toISOString(), label: opts.label, baseURL, host: os.hostname(),
      runtime: `node ${process.version}`,
      params: { maxTokens: opts.maxTokens, runs: opts.runs, concurrency: opts.concurrency, requests: opts.requests, timeout: opts.timeout },
    },
    models: {},
  };

  for (const model of models) {
    console.log(`== ${model} ==${advertised.length && !advertised.includes(model) ? "  (not in /models!)" : ""}`);
    const cfg = { baseURL, apiKey, model, maxTokens: opts.maxTokens, timeout: opts.timeout };

    const warmup = await streamOnce(cfg, { messages: [{ role: "user", content: "ping" }], maxTokens: 8 });

    const seq = await sequential(cfg, opts);
    const seqSummary = summarizeSequential(seq);
    console.log(`    seq  : tps=${seqSummary.tps.mean ?? "-"} (client=${seqSummary.clientTps.mean ?? "-"} server=${seqSummary.serverTps.mean ?? "-"})  ` +
      `ttft=${seqSummary.ttftMs.mean ?? "-"}ms  itl=${seqSummary.serverItlMs.mean ?? "-"}ms  out=${seqSummary.outputTokens.mean ?? "-"}tok  ok=${seqSummary.ok}/${seqSummary.attempts}`);
    if (seqSummary.errors.length) console.log(`    ! ${seqSummary.errors.slice(0, 2).join(" | ")}`);

    const loads = [];
    if (!opts.noStress) {
      for (const c of opts.concurrency) {
        const load = await concurrent(cfg, opts, c);
        const s = summarizeLoad(load);
        loads.push(s);
        console.log(`    load : c=${s.concurrency} ok=${s.ok}/${s.requests} agg=${s.aggregateTps ?? "-"}tps  perStream=${s.perStreamTps ?? "-"}tps  ` +
          `lat(p50=${s.latencyMs.p50 ?? "-"} p95=${s.latencyMs.p95 ?? "-"}ms)  ttft_p95=${s.ttftMs.p95 ?? "-"}ms  ok=${s.successRate}%`);
        if (s.errors.length) console.log(`    ! ${s.errors.slice(0, 3).join(" | ")}`);
        report.models[model] ??= { sequential: seqSummary, loads: [], raw: { warmup, sequential: seq, loads: [] } };
        report.models[model].loads.push(s);
        report.models[model].raw.loads.push(load.results);
      }
    }
    console.log("");
    report.models[model] ??= { sequential: seqSummary, loads: [], raw: { warmup, sequential: seq, loads: [] } };
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = path.join(outDir, `aka-bench-${opts.label}-${stamp}`);
  fs.writeFileSync(`${base}.json`, JSON.stringify(report, null, 2));

  const rows = [];
  for (const m of models) {
    const d = report.models[m];
    rows.push({ model: m, level: "seq(1)", tps: d.sequential.tps.mean, ttft: d.sequential.ttftMs.mean, p95lat: "-", itl: d.sequential.serverItlMs.mean, succ: `${d.sequential.ok}/${d.sequential.attempts}` });
    for (const l of d.loads) {
      rows.push({ model: m, level: `c=${l.concurrency}`, tps: l.aggregateTps, ttft: l.ttftMs.mean, p95lat: l.latencyMs.p95, itl: "-", succ: `${l.successRate}%` });
    }
  }
  const cols = [
    { h: "model", get: (r) => r.model },
    { h: "level", get: (r) => r.level },
    { h: "TPS", get: (r) => r.tps ?? "-" },
    { h: "TTFT ms", get: (r) => r.ttft ?? "-" },
    { h: "p95 lat ms", get: (r) => r.p95lat ?? "-" },
    { h: "ITL ms", get: (r) => r.itl ?? "-" },
    { h: "ok", get: (r) => r.succ },
  ];
  const table = fmtTable(rows, cols);
  const md = [
    `# aka endpoint benchmark — ${opts.label}`,
    ``,
    `- generated: ${report.meta.generatedAt}`,
    `- endpoint: ${baseURL}`,
    `- params: max_tokens=${opts.maxTokens}, seq_runs=${opts.runs}, load_levels=[${opts.concurrency.join(",")}] x ${opts.requests} requests, timeout=${opts.timeout}s`,
    ``,
    "```",
    table,
    "```",
    ``,
    `- **seq(1)** row = single-stream baseline. TPS there = per-stream TPS.`,
    `- **c=N** rows = concurrent stress. TPS there = **aggregate** output tokens / wall clock.`,
    `- TTFT/ITL: ITL is server-reported inter-token latency (only some models expose it).`,
    `- Full per-request raw data: see the matching .json file.`,
    ``,
  ].join("\n");
  fs.writeFileSync(`${base}.md`, md);

  console.log("summary table:");
  console.log(table);
  console.log(`\nwrote: ${base}.json`);
  console.log(`wrote: ${base}.md`);
}

main().catch((e) => { console.error(e); process.exit(1); });

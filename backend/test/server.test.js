import assert from "node:assert/strict";
import { describe, it, before, after } from "node:test";
import { getVerdict, summarizeVersionVerdicts } from "../src/verdict.js";
import { createCoordinatorServer } from "../src/server.js";

describe("Deterministic Verdict Engine", () => {
  it("returns REPRODUCED only when all 3 valid runs match reported failure", () => {
    const runs = [
      { valid: true, completedSteps: true, matchesReportedFailure: true },
      { valid: true, completedSteps: true, matchesReportedFailure: true },
      { valid: true, completedSteps: true, matchesReportedFailure: true },
    ];
    assert.equal(getVerdict(runs), "REPRODUCED");
  });

  it("returns NOT_REPRODUCED when all 3 valid runs complete steps without failure", () => {
    const runs = [
      { valid: true, completedSteps: true, matchesReportedFailure: false },
      { valid: true, completedSteps: true, matchesReportedFailure: false },
      { valid: true, completedSteps: true, matchesReportedFailure: false },
    ];
    assert.equal(getVerdict(runs), "NOT_REPRODUCED");
  });

  it("returns UNCLEAR on flaky results, missing runs, or invalid runs", () => {
    assert.equal(getVerdict([]), "UNCLEAR");
    assert.equal(
      getVerdict([
        { valid: true, completedSteps: true, matchesReportedFailure: true },
        { valid: true, completedSteps: true, matchesReportedFailure: false },
        { valid: true, completedSteps: true, matchesReportedFailure: true },
      ]),
      "UNCLEAR",
    );
    assert.equal(
      getVerdict([
        { valid: false, completedSteps: false, matchesReportedFailure: true },
        { valid: true, completedSteps: true, matchesReportedFailure: true },
        { valid: true, completedSteps: true, matchesReportedFailure: true },
      ]),
      "UNCLEAR",
    );
  });

  it("flags already-resolved issues when reported reproduces and latest does not", () => {
    const repro = Array.from({ length: 3 }, () => ({
      valid: true,
      completedSteps: true,
      matchesReportedFailure: true,
    }));
    const clean = Array.from({ length: 3 }, () => ({
      valid: true,
      completedSteps: true,
      matchesReportedFailure: false,
    }));

    const result = summarizeVersionVerdicts({
      reportedVersion: "1.2.0",
      latestVersion: "1.3.0",
      reportedRuns: repro,
      latestRuns: clean,
    });

    assert.equal(result.reported, "REPRODUCED");
    assert.equal(result.latest, "NOT_REPRODUCED");
    assert.match(result.summary, /already be resolved/i);
  });
});

describe("Coordinator HTTP API Contract", () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createCoordinatorServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("GET /health returns ok with Node version", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, "ok");
    assert.equal(body.service, "tovu-coordinator");
  });

  it("rejects invalid issue URLs with 400", async () => {
    const res = await fetch(`${baseUrl}/api/investigations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issueUrl: "https://example.com/not-github" }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, "INVALID_ISSUE_URL");
  });

  it("creates, deduplicates, fetches, streams SSE, and exports an investigation", async () => {
    const issueUrl = "https://github.com/example/library/issues/124";

    const createRes = await fetch(`${baseUrl}/api/investigations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issueUrl }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.id, "TOVU-001");
    assert.equal(created.status, "QUEUED");

    const dupRes = await fetch(`${baseUrl}/api/investigations`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ issueUrl }),
    });
    assert.equal(dupRes.status, 409);

    const getRes = await fetch(`${baseUrl}/api/investigations/${created.id}`);
    assert.equal(getRes.status, 200);
    const detail = await getRes.json();
    assert.equal(detail.repository, "example/library");
    assert.equal(detail.issueNumber, 124);

    const sseRes = await fetch(`${baseUrl}/api/investigations/${created.id}/events?once=true`);
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type") ?? "", /text\/event-stream/);
    const sseText = await sseRes.text();
    assert.match(sseText, /event: status/);

    const exportRes = await fetch(`${baseUrl}/api/investigations/${created.id}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format: "markdown", destination: "download" }),
    });
    assert.equal(exportRes.status, 200);
    const exported = await exportRes.json();
    assert.equal(exported.filename, "TOVU-001-report.md");
    assert.match(exported.content, /TOVU-001/);
  });
});


import http from "node:http";
import { pathToFileURL } from "node:url";

const GITHUB_ISSUE_URL_REGEX =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/issues\/(\d+)\/?$/;

const MAX_BODY_BYTES = 64 * 1024;

function createStore() {
  const investigations = new Map();
  let counter = 0;

  return {
    nextId() {
      counter += 1;
      return `TOVU-${String(counter).padStart(3, "0")}`;
    },
    get(id) {
      return investigations.get(id) ?? null;
    },
    list() {
      return Array.from(investigations.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
    },
    findActiveByIssue(repository, issueNumber) {
      const terminal = new Set([
        "COMPLETED",
        "INSUFFICIENT_INFORMATION",
        "UNSUPPORTED_PROJECT",
        "EXECUTION_FAILED",
        "CLEANUP_FAILED",
      ]);
      for (const item of investigations.values()) {
        if (
          item.repository === repository &&
          item.issueNumber === issueNumber &&
          !terminal.has(item.status)
        ) {
          return item;
        }
      }
      return null;
    },
    set(item) {
      investigations.set(item.id, item);
      return item;
    },
  };
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;

  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error("Request body exceeds 64 KB limit");
      err.statusCode = 413;
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
    chunks.push(chunk);
  }

  if (chunks.length === 0) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const err = new Error("Malformed JSON payload");
    err.statusCode = 400;
    err.code = "INVALID_JSON";
    throw err;
  }
}

export function createCoordinatorServer() {
  const store = createStore();

  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
      const pathname = url.pathname;

      if (method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
        });
        res.end();
        return;
      }

      if (method === "GET" && pathname === "/") {
        return sendJson(res, 200, {
          name: "TOVU Coordinator API",
          tagline: "Reproduce the bug. Not the risk.",
          version: "0.1.0",
          status: "online",
          hackathon: "Fly.io Hack-mas 2026",
          endpoints: [
            "GET /health",
            "POST /api/investigations",
            "GET /api/investigations",
            "GET /api/investigations/:id",
            "GET /api/investigations/:id/events",
            "GET /api/investigations/:id/evidence",
            "POST /api/investigations/:id/approve",
            "POST /api/investigations/:id/export",
          ],
        });
      }

      if (method === "GET" && pathname === "/health") {
        return sendJson(res, 200, {
          status: "ok",
          service: "tovu-coordinator",
          node: process.version,
          timestamp: new Date().toISOString(),
        });
      }

      if (method === "POST" && pathname === "/api/investigations") {
        const body = await readJsonBody(req);
        const issueUrl = typeof body.issueUrl === "string" ? body.issueUrl.trim() : "";
        const match = GITHUB_ISSUE_URL_REGEX.exec(issueUrl);

        if (!match) {
          return sendJson(res, 400, {
            error: "INVALID_ISSUE_URL",
            message: "Expected a GitHub issue URL like https://github.com/owner/repo/issues/123",
          });
        }

        const repository = `${match[1]}/${match[2]}`;
        const issueNumber = Number.parseInt(match[3], 10);

        const existing = store.findActiveByIssue(repository, issueNumber);
        if (existing) {
          return sendJson(res, 409, {
            error: "DUPLICATE_ACTIVE_JOB",
            existingId: existing.id,
            message: `An active investigation (${existing.id}) already exists for ${repository}#${issueNumber}`,
          });
        }

        const now = new Date().toISOString();
        const id = store.nextId();
        const record = store.set({
          id,
          issueUrl,
          repository,
          issueNumber,
          issueTitle: null,
          packageName: null,
          reportedVersion: null,
          latestVersion: null,
          status: "QUEUED",
          verdict: null,
          versionVerdicts: null,
          securityStatus: "pending",
          securityFlags: [],
          generatedTest: null,
          evidence: [],
          potentialDuplicates: [],
          suggestedReply: "",
          cleanupStatus: "pending",
          boxExportUrl: null,
          events: [
            {
              id: 1,
              event: "status",
              data: { investigationId: id, status: "QUEUED", timestamp: now },
            },
          ],
          createdAt: now,
          updatedAt: now,
        });

        return sendJson(res, 201, {
          id: record.id,
          status: record.status,
          repository: record.repository,
          issueNumber: record.issueNumber,
          eventsUrl: `/api/investigations/${record.id}/events`,
          createdAt: record.createdAt,
        });
      }

      if (method === "GET" && pathname === "/api/investigations") {
        const items = store.list().map((inv) => ({
          id: inv.id,
          repository: inv.repository,
          issueNumber: inv.issueNumber,
          issueTitle: inv.issueTitle,
          reportedVersion: inv.reportedVersion,
          latestVersion: inv.latestVersion,
          status: inv.status,
          verdict: inv.verdict,
          securityStatus: inv.securityStatus,
          cleanupStatus: inv.cleanupStatus,
          createdAt: inv.createdAt,
        }));

        return sendJson(res, 200, { items, total: items.length });
      }

      const idMatch = /^\/api\/investigations\/([A-Za-z0-9_-]+)(?:\/(events|evidence|approve|export))?$/.exec(
        pathname,
      );

      if (idMatch) {
        const [, id, subresource] = idMatch;
        const investigation = store.get(id);

        if (!investigation) {
          return sendJson(res, 404, {
            error: "NOT_FOUND",
            message: `Investigation ${id} was not found`,
          });
        }

        if (method === "GET" && !subresource) {
          const { events: _events, ...publicRecord } = investigation;
          return sendJson(res, 200, publicRecord);
        }

        if (method === "GET" && subresource === "events") {
          res.writeHead(200, {
            "Content-Type": "text/event-stream; charset=utf-8",
            "Cache-Control": "no-cache, no-transform",
            Connection: "keep-alive",
            "Access-Control-Allow-Origin": "*",
          });

          for (const evt of investigation.events) {
            res.write(`id: ${evt.id}\nevent: ${evt.event}\ndata: ${JSON.stringify(evt.data)}\n\n`);
          }

          if (url.searchParams.get("once") === "true") {
            res.end();
            return;
          }

          const heartbeat = setInterval(() => {
            res.write(": heartbeat\n\n");
          }, 15000);

          req.on("close", () => {
            clearInterval(heartbeat);
          });
          return;
        }

        if (method === "GET" && subresource === "evidence") {
          return sendJson(res, 200, {
            investigationId: investigation.id,
            generatedTest: investigation.generatedTest,
            reportedVersion: investigation.reportedVersion,
            latestVersion: investigation.latestVersion,
            versionVerdicts: investigation.versionVerdicts,
            runs: investigation.evidence,
            cleanupStatus: investigation.cleanupStatus,
          });
        }

        if (method === "POST" && subresource === "approve") {
          if (investigation.status !== "NEEDS_REVIEW") {
            return sendJson(res, 409, {
              error: "INVALID_STATE",
              message: `Investigation ${id} is in state ${investigation.status}, not NEEDS_REVIEW`,
            });
          }

          const body = await readJsonBody(req);
          if (body.decision !== "approve" && body.decision !== "reject") {
            return sendJson(res, 400, {
              error: "INVALID_DECISION",
              message: "decision must be 'approve' or 'reject'",
            });
          }

          const now = new Date().toISOString();
          investigation.status = body.decision === "approve" ? "PREPARING" : "COMPLETED";
          investigation.securityStatus = body.decision === "approve" ? "approved" : "flagged";
          investigation.updatedAt = now;
          return sendJson(res, 200, {
            id: investigation.id,
            status: investigation.status,
            securityStatus: investigation.securityStatus,
            updatedAt: now,
          });
        }

        if (method === "POST" && subresource === "export") {
          const body = await readJsonBody(req);
          const format = body.format === "json" ? "json" : "markdown";
          const destination = body.destination === "box" ? "box" : "download";

          if (destination === "box") {
            return sendJson(res, 501, {
              error: "BOX_CONNECTOR_NOT_CONFIGURED",
              message: "Box Sprites Connector integration is scheduled in Track B (BA-6).",
            });
          }

          if (format === "json") {
            const { events: _events, ...publicRecord } = investigation;
            return sendJson(res, 200, {
              investigationId: investigation.id,
              filename: `${investigation.id}-report.json`,
              contentType: "application/json",
              content: JSON.stringify(publicRecord, null, 2),
            });
          }

          const md = [
            `# TOVU Investigation Report: ${investigation.id}`,
            "",
            `- **Repository:** ${investigation.repository}#${investigation.issueNumber}`,
            `- **Status:** ${investigation.status}`,
            `- **Verdict:** ${investigation.verdict ?? "Pending"}`,
            `- **Security Status:** ${investigation.securityStatus}`,
            `- **Cleanup Status:** ${investigation.cleanupStatus}`,
            "",
            "## Suggested Maintainer Reply",
            "",
            investigation.suggestedReply || "_Not generated yet._",
          ].join("\n");

          return sendJson(res, 200, {
            investigationId: investigation.id,
            filename: `${investigation.id}-report.md`,
            contentType: "text/markdown",
            content: md,
          });
        }
      }

      return sendJson(res, 404, {
        error: "ROUTE_NOT_FOUND",
        message: `No route for ${method} ${pathname}`,
      });
    } catch (err) {
      const statusCode = err?.statusCode ?? 500;
      const code = err?.code ?? "INTERNAL_ERROR";
      return sendJson(res, statusCode, {
        error: code,
        message: err?.message ?? "Unexpected server error",
      });
    }
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const port = Number.parseInt(process.env.PORT ?? "8080", 10);
  const host = process.env.HOST ?? "0.0.0.0";
  const server = createCoordinatorServer();

  server.listen(port, host, () => {
    console.log(`[tovu-coordinator] listening on http://${host}:${port}`);
  });
}


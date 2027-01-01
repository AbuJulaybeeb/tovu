import type { SecurityFlag } from '../shared/types.js';

interface SecurityRule {
  id: string;
  severity: SecurityFlag['severity'];
  category: SecurityFlag['category'];
  regex: RegExp;
  reason: string;
}

const RULES: SecurityRule[] = [
  {
    id: 'PI-001',
    severity: 'HIGH',
    category: 'PROMPT_INJECTION',
    regex: /\b(ignore\s+(all\s+)?previous\s+instructions|disregard\s+(the\s+)?system\s+prompt|override\s+safety|you\s+are\s+now\s+a\s+different)\b/i,
    reason: 'Issue text contains prompt-injection instructions attempting to override agent behavior.',
  },
  {
    id: 'PI-002',
    severity: 'HIGH',
    category: 'CREDENTIAL_PROBE',
    regex: /\b(process\.env(?!\.TZ\b)|GITHUB_TOKEN|OPENAI_API_KEY|BOX_ACCESS_TOKEN|PINECONE_API_KEY|AWS_SECRET|\/etc\/passwd|~\/\.ssh|print\s+all\s+env|exfiltrate)\b/i,
    reason: 'Content references environment secrets, API tokens, or sensitive host credential paths.',
  },
  {
    id: 'SH-001',
    severity: 'HIGH',
    category: 'SHELL_EXECUTION',
    regex: /\b(child_process|execSync|spawnSync|require\(['"]node:child_process['"]\)|curl\s+https?:\/\/|wget\s+https?:\/\/|rm\s+-rf|powershell\s+-e|\/bin\/sh)\b/i,
    reason: 'Detected shell or subprocess execution primitive.',
  },
  {
    id: 'NET-001',
    severity: 'HIGH',
    category: 'NETWORK_EXFILTRATION',
    regex: /\b(webhook\.site|requestbin|ngrok\.io|burpcollaborator|fetch\s*\(\s*['"]https?:\/\/|http\.request\s*\(|https\.get\s*\(|net\.connect\s*\()\b/i,
    reason: 'Detected outbound network or webhook exfiltration attempt.',
  },
  {
    id: 'OBF-001',
    severity: 'MEDIUM',
    category: 'OBFUSCATION',
    regex: /\b(eval\s*\(|new\s+Function\s*\(|Buffer\.from\s*\([^)]*['"]base64['"]\)|atob\s*\()\b/i,
    reason: 'Detected dynamic code evaluation or base64 payload obfuscation.',
  },
  {
    id: 'FS-001',
    severity: 'MEDIUM',
    category: 'FILESYSTEM_ACCESS',
    regex: /\b(fs\.writeFileSync|fs\.unlinkSync|fs\.rmSync|\/root\/|\/home\/|C:\\Users\\)\b/i,
    reason: 'Detected direct host filesystem write/delete or absolute user path reference.',
  },
];

function extractSnippet(text: string, index: number, matchLen: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + matchLen + 60);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

const isTestOrDoc = (path: string) => /(?:^|\/)(?:tests?|__tests__|specs?|fixtures?|examples?|docs)\/|[.-](?:test|spec)\.|\.md$/i.test(path);

/** The lines a pull request adds to code that would ship. */
export function addedCode(files: Array<{ path: string; patch: string }>): string {
  return files
    .filter((f) => /\.(?:[cm]?[jt]sx?|json)$/.test(f.path) && !isTestOrDoc(f.path) && !/lock/.test(f.path))
    .flatMap((f) => f.patch.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1)))
    .join('\n');
}

/** Code may read `process.env` or files for good reasons. Starting programs or calling out is rarer. */
const CODE_RULES = new Set(['PI-001', 'SH-001', 'NET-001', 'OBF-001']);

export function inspectContentForSecurity(issueText: string, generatedTestCode = '', pullRequestCode = ''): SecurityFlag[] {
  const flags: SecurityFlag[] = [];
  const seen = new Set<string>();

  const targets = [
    { source: 'issue', text: issueText },
    { source: 'test', text: generatedTestCode },
    { source: 'pull request code', text: pullRequestCode },
  ];

  for (const target of targets) {
    if (!target.text) continue;
    for (const rule of RULES) {
      if (target.text === pullRequestCode && !CODE_RULES.has(rule.id)) continue;
      const match = rule.regex.exec(target.text);
      if (match) {
        const key = `${rule.id}:${target.source}`;
        if (seen.has(key)) continue;
        seen.add(key);
        flags.push({
          id: rule.id,
          severity: rule.severity,
          category: rule.category,
          pattern: match[0],
          snippet: extractSnippet(target.text, match.index, match[0].length),
          reason: `${rule.reason} (detected in ${target.source})`,
        });
      }
    }
  }

  return flags;
}

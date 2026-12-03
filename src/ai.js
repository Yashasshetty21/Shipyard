// AI deploy doctor: reads a failed build (or a crash), explains it, and proposes a patch.
// Two providers:
//   gemini — Google Gemini API (has a free tier). Needs GEMINI_API_KEY. No extra packages.
//   claude — Anthropic Claude API (paid, strongest). Needs ANTHROPIC_API_KEY + `npm install`.
// Pick one with SHIPYARD_AI=gemini|claude; otherwise whichever key is set is used (Claude if both).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const DEFAULT_MODEL = { claude: 'claude-opus-5-5', gemini: 'gemini-3.5-flash-lite' };
const CLAUDE_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1']);
const GEMINI_BASE = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';

const geminiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
const claudeKey = () => process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN;

function sdkInstalled() {
  try { require.resolve('@anthropic-ai/sdk'); return true; } catch { return false; }
}

function pickProvider() {
  const forced = (process.env.SHIPYARD_AI || '').toLowerCase();
  if (forced === 'gemini' || forced === 'claude') return forced;
  if (claudeKey()) return 'claude';
  if (geminiKey()) return 'gemini';
  return null;
}

export function aiStatus() {
  const provider = pickProvider();
  const model = process.env.SHIPYARD_AI_MODEL || DEFAULT_MODEL[provider];
  if (!provider) {
    return { enabled: false, reason: 'Set GEMINI_API_KEY (free tier) or ANTHROPIC_API_KEY before starting Shipyard.' };
  }
  if (provider === 'gemini' && !geminiKey()) return { enabled: false, reason: 'SHIPYARD_AI=gemini but GEMINI_API_KEY is not set.' };
  if (provider === 'claude') {
    if (!claudeKey()) return { enabled: false, reason: 'SHIPYARD_AI=claude but ANTHROPIC_API_KEY is not set.' };
    if (!sdkInstalled()) return { enabled: false, reason: 'Run `npm install` to add the Anthropic SDK.' };
  }
  return { enabled: true, provider, model };
}

// ---------------------------------------------------------------- prompt + schema (shared)

const SYSTEM = `You are the deploy doctor inside Shipyard, a small self-hosted PaaS.
A user's deploy failed or their app crashed. Find the root cause and, when it lives in the repository, fix it.

How Shipyard builds and runs apps:
- It clones the repo, then detects the app type: package.json -> Node (npm ci if a lockfile exists, else npm install; then "npm run build" if that script exists; starts with a Procfile "web:" line, else "npm start", else node <main or index.js>). requirements.txt/pyproject.toml -> Python in a .venv (starts with Procfile "web:", else app.py/main.py/server.py). Procfile only -> runs "web:". index.html only -> static file server.
- The app MUST listen on the port in the PORT environment variable. Shipyard health-checks that port for 90s before routing traffic.
- Environment variables configured in the dashboard are available during build and at runtime.
- Platform: ${process.platform}. Node ${process.version}.

Rules:
- Base your diagnosis on the logs and files given. Quote the decisive log line or code in the explanation.
- Write the explanation for a beginner: plain English, 2-5 sentences, no jargon without a short gloss.
- Propose a fix only when you are confident the root cause is in the repository's files. Each fixed file must contain the COMPLETE new file content, not a diff. Change as little as possible. At most 5 files. Never touch lockfiles, node_modules or .git.
- If the problem is a missing environment variable, leave fix.available false and list it in env_suggestions instead.
- If you can't tell, say so honestly and set confidence to "low".`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'explanation', 'category', 'confidence', 'env_suggestions', 'fix'],
  properties: {
    title: { type: 'string', description: 'One-line headline of the problem, under 80 characters' },
    explanation: { type: 'string' },
    category: { type: 'string', enum: ['code', 'config', 'dependency', 'env', 'port', 'unknown'] },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    env_suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'reason'],
        properties: { key: { type: 'string' }, reason: { type: 'string' } },
      },
    },
    fix: {
      type: 'object',
      additionalProperties: false,
      required: ['available', 'summary', 'files'],
      properties: {
        available: { type: 'boolean' },
        summary: { type: 'string', description: 'Commit-message style summary of the change, or empty' },
        files: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['path', 'content'],
            properties: {
              path: { type: 'string', description: 'Repo-relative path with forward slashes' },
              content: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

function buildPrompt(ctx) {
  const parts = [
    `App: ${ctx.app}`,
    `Situation: ${ctx.mode === 'crash' ? 'the app was deployed but keeps crashing at runtime' : 'the deploy failed'}`,
    ctx.error ? `Shipyard's error: ${ctx.error}` : null,
    ctx.kind ? `Detected app type: ${ctx.kind}` : null,
    ctx.env.length ? `Configured env var names: ${ctx.env.join(', ')}` : 'No env vars configured.',
    '',
    `<logs>\n${ctx.logs}\n</logs>`,
    '',
    ctx.tree.length ? `<file_tree>\n${ctx.tree.join('\n')}\n</file_tree>` : '<file_tree>(code was not available, for example the clone failed)</file_tree>',
    '',
    ...ctx.files.map((f) => `<file path="${f.path}">\n${f.content}\n</file>`),
  ];
  return parts.filter((p) => p !== null).join('\n');
}

const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

/** Never trust model output blindly: coerce it into the exact shape the rest of Shipyard expects. */
function normalize(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('The AI returned an empty diagnosis.');
  const fix = raw.fix && typeof raw.fix === 'object' ? raw.fix : {};
  const files = Array.isArray(fix.files)
    ? fix.files.filter((f) => f && typeof f.path === 'string' && typeof f.content === 'string')
    : [];
  return {
    title: String(raw.title || 'Diagnosis').slice(0, 200),
    explanation: String(raw.explanation || ''),
    category: oneOf(raw.category, ['code', 'config', 'dependency', 'env', 'port', 'unknown'], 'unknown'),
    confidence: oneOf(raw.confidence, ['low', 'medium', 'high'], 'low'),
    env_suggestions: Array.isArray(raw.env_suggestions)
      ? raw.env_suggestions.filter((e) => e && e.key).map((e) => ({ key: String(e.key), reason: String(e.reason || '') }))
      : [],
    fix: { available: !!fix.available && files.length > 0, summary: String(fix.summary || ''), files },
  };
}

function parseJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(cleaned); } catch { throw new Error('The AI returned a response Shipyard could not read. Try again.'); }
}

// ---------------------------------------------------------------- Claude

let anthropic = null;

async function claudeDiagnose(model, prompt) {
  if (!anthropic) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    anthropic = new Anthropic();
  }
  // Server-side refusal fallbacks exist only for some models (not Haiku), so only send them there.
  const fallback = CLAUDE_FALLBACK_MODELS.has(model)
    ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
    : {};
  const stream = anthropic.beta.messages.stream({
    model,
    max_tokens: 32000,
    ...fallback,
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{ role: 'user', content: prompt }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('The model declined to analyze this deploy.');
  if (msg.stop_reason === 'max_tokens') throw new Error('The AI response was too long. Try again.');
  return parseJson(msg.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
}

// ---------------------------------------------------------------- Gemini (REST, no SDK needed)

const GEMINI_JSON_RULE = `\n\nRespond with ONLY a JSON object (no markdown) matching this JSON Schema:\n${JSON.stringify(SCHEMA)}`;
const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION']);

async function geminiDiagnose(model, prompt) {
  const url = `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const request = (withSchema) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': geminiKey() },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM + GEMINI_JSON_RULE }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        ...(withSchema ? { responseJsonSchema: SCHEMA } : {}),
        maxOutputTokens: 32000,
      },
    }),
  });

  let res = await request(true);
  let body = await res.text();
  // If this API version doesn't accept the schema field, retry with plain JSON mode
  // (the schema is also in the system prompt, and normalize() checks the result).
  if (res.status === 400 && /responseJsonSchema|unknown name|invalid json payload/i.test(body)) {
    res = await request(false);
    body = await res.text();
  }

  if (!res.ok) {
    let message = body.slice(0, 300);
    try { message = JSON.parse(body).error?.message || message; } catch { /* not JSON */ }
    if (res.status === 429) throw new Error('Gemini rate limit reached (the free tier allows a limited number of requests per minute/day). Try again shortly.');
    if (res.status === 400 || res.status === 403) throw new Error(`Gemini rejected the request: ${message}`);
    if (res.status === 404) throw new Error(`Gemini model "${model}" was not found. Set SHIPYARD_AI_MODEL to a current model id.`);
    throw new Error(`Gemini API error ${res.status}: ${message}`);
  }

  const data = JSON.parse(body);
  if (data.promptFeedback?.blockReason) throw new Error(`Gemini blocked the request (${data.promptFeedback.blockReason}).`);
  const candidate = data.candidates?.[0];
  if (!candidate) throw new Error('Gemini returned no answer.');
  if (candidate.finishReason === 'MAX_TOKENS') throw new Error('The AI response was too long. Try again.');
  if (BLOCKED.has(candidate.finishReason)) throw new Error(`Gemini stopped the answer (${candidate.finishReason}).`);
  const text = (candidate.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
  return parseJson(text);
}

// ---------------------------------------------------------------- entry point

/** Returns { provider, model, ...diagnosis }. */
export async function diagnose(ctx) {
  const status = aiStatus();
  if (!status.enabled) throw new Error(status.reason);
  const prompt = buildPrompt(ctx);
  const raw = status.provider === 'gemini'
    ? await geminiDiagnose(status.model, prompt)
    : await claudeDiagnose(status.model, prompt);
  return { provider: status.provider, model: status.model, ...normalize(raw) };
}

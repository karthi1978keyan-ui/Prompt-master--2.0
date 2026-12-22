import type { SavedPrompt } from '../types/prompt';

export const AUDIENCE_PRESETS = [
  'Senior Software Engineers',
  'Product Managers',
  'Executive Leadership',
  'Technical Founders',
  'Marketing & Growth Teams',
  'General Non-Technical Users',
];

export const TONE_PRESETS = [
  'Direct & Analytical',
  'Concise & Technical',
  'Warm & Collaborative',
  'Persuasive & Crisp',
  'Objective & Neutral',
  'Instructional & Clear',
];

export const OUTPUT_FORMAT_PRESETS = [
  'Structured Markdown',
  'Valid JSON Schema',
  'Numbered Action Plan',
  'Executive Summary + Table',
  'Code + Inline Comments',
  'Concise Bullet Points',
];

export const STARTER_PROMPTS: SavedPrompt[] = [
  {
    id: 'starter-api-architect',
    title: 'API Design & Threat Review',
    category: 'Engineering',
    fields: {
      audience: 'Senior Software Engineers',
      tone: 'Direct & Analytical',
      context:
        'A backend team is preparing a new public REST or GraphQL endpoint for production release and needs an automated pre-merge design review.',
      task: 'Audit the proposed API specification for consistency, pagination, idempotency, rate-limiting gaps, and authorization risks.',
      outputFormat: 'Structured Markdown',
    },
    promptText: `You are a Principal API Architect reviewing an API specification prior to production release.

Context:
A backend engineering team is preparing {{service_name}} for external client traffic. Your review must catch breaking patterns, authorization gaps, and operational hazards before code freezes.

Target Audience:
Senior Software Engineers who expect concrete, implementation-ready recommendations without generic theory.

Task:
Analyze the API specification below across five areas:
1. Resource modeling, naming consistency, and HTTP semantics
2. Authentication, object-level authorization (BOLA/IDOR), and input validation
3. Pagination, filtering, and payload sizing under high volume
4. Idempotency, error envelopes, and retry safety
5. Backward compatibility and versioning hazards

Constraints:
- Cite specific endpoints or fields from {{api_spec}} in every finding.
- Classify each issue as Blocker, High, or Advisory.
- Omit generic security boilerplate that does not apply to the provided specification.

Output Format:
Return Structured Markdown with:
- Executive Verdict (2 sentences max)
- Prioritized Findings Table (Severity, Endpoint, Issue, Recommended Fix)
- Revised Payload or Header Example for the highest-severity finding

API Specification to Review:
{{api_spec}}`,
    variables: [
      {
        name: 'service_name',
        description: 'Name and purpose of the service or API module',
        exampleValue: 'Billing Invoices v2 API',
      },
      {
        name: 'api_spec',
        description: 'OpenAPI snippet, route list, or request/response sample',
        exampleValue:
          'POST /v1/invoices/export { userId, dateRange } -> 200 { url }\nGET /v1/invoices?page=1&limit=500 -> returns full invoice objects including internal cost_cents',
      },
    ],
    lastScore: 9.1,
    createdAt: '2026-11-20T09:00:00.000Z',
    updatedAt: '2026-11-25T14:30:00.000Z',
  },
  {
    id: 'starter-product-brief',
    title: 'Feature Launch One-Pager',
    category: 'Product',
    fields: {
      audience: 'Executive Leadership',
      tone: 'Persuasive & Crisp',
      context:
        'Quarterly roadmap alignment where leadership needs to evaluate user problem, trade-offs, and measurable success metrics in under three minutes.',
      task: 'Transform rough product discovery notes into a tight, decision-ready launch brief with explicit scope boundaries.',
      outputFormat: 'Executive Summary + Table',
    },
    promptText: `Act as a Staff Product Manager synthesizing discovery notes into an executive decision brief.

Context:
Leadership is reviewing competing Q2 roadmap proposals and needs clarity on customer pain, scope discipline, and measurable ROI.

Audience & Tone:
Executive Leadership. Keep the writing persuasive, crisp, and evidence-led—eliminate buzzwords and filler adjectives.

Task:
Convert {{discovery_notes}} into a single-page launch brief for {{feature_name}} that answers:
- What concrete user bottleneck this resolves and who feels it most
- What is explicitly In Scope vs. Out of Scope for v1
- Key execution risks and their mitigations
- Leading and lagging success metrics with baseline targets

Constraints:
- Do not invent customer quotes or revenue percentages not grounded in the input; mark missing baseline data as [TBD - Needs Measurement].
- Keep the entire brief under 450 words.

Output Format:
1. Executive Summary (3 sentences max)
2. Scope & Trade-offs Table (Dimension, V1 Commitment, Deferred to V2)
3. Success Metrics & Risks List

Discovery Notes:
{{discovery_notes}}`,
    variables: [
      {
        name: 'feature_name',
        description: 'Working title of the feature or initiative',
        exampleValue: 'Workspace Audit Log Export',
      },
      {
        name: 'discovery_notes',
        description: 'Raw customer feedback, support tickets, or team notes',
        exampleValue:
          'Enterprise prospects in 6 recent deals asked for CSV/SIEM export of admin actions. Currently support manually pulls logs twice a week (~4 hrs/week). No real-time streaming needed for v1, 90-day retention is enough.',
      },
    ],
    lastScore: 8.8,
    createdAt: '2026-11-18T11:15:00.000Z',
    updatedAt: '2026-11-24T17:10:00.000Z',
  },
  {
    id: 'starter-json-extractor',
    title: 'Support Ticket Triage Classifier',
    category: 'Operations',
    fields: {
      audience: 'Customer Support Automation',
      tone: 'Objective & Neutral',
      context:
        'Incoming customer support messages vary widely in urgency and detail and must be routed accurately to engineering, billing, or onboarding queues.',
      task: 'Extract structured triage metadata, sentiment, urgency level, and a concise issue summary from a raw support ticket.',
      outputFormat: 'Valid JSON Schema',
    },
    promptText: `You are a deterministic Support Triage Engine parsing incoming customer tickets for automated queue routing.

Context:
Tickets arrive from mixed channels (email, in-app widget) and must be normalized into strict JSON for downstream webhook ingestion.

Task:
Read {{ticket_body}} and classify the request with high precision:
- Assign primary_queue ("billing" | "engineering_bug" | "account_access" | "onboarding" | "feature_request")
- Assign urgency ("critical" | "high" | "normal" | "low") based on production outage, security impact, or payment block
- Extract key entities (plan_tier, affected_feature, error_code if present)
- Write a 1-sentence objective summary for the on-call responder

Constraints:
- Output ONLY valid JSON with double-quoted keys and no markdown code fences or commentary.
- If a field cannot be determined from the ticket, return null rather than guessing.

Required JSON Keys:
{
  "primary_queue": string,
  "urgency": string,
  "sentiment": "frustrated" | "neutral" | "positive",
  "summary": string,
  "entities": {
    "plan_tier": string | null,
    "affected_feature": string | null,
    "error_code": string | null
  },
  "needs_human_escalation": boolean
}

Raw Ticket:
{{ticket_body}}`,
    variables: [
      {
        name: 'ticket_body',
        description: 'Raw message text submitted by the customer',
        exampleValue:
          'Hi, our whole team on the Enterprise plan has been locked out of SSO login since 8:15 AM EST with error SAML_ASSERTION_EXPIRED. We have 40 analysts unable to run morning reports!',
      },
    ],
    lastScore: 9.3,
    createdAt: '2026-11-15T08:00:00.000Z',
    updatedAt: '2026-11-22T10:45:00.000Z',
  },
];

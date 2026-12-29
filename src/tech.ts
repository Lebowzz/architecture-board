// What a component is built with: the language, framework, library or product, each with a version when it matters.
export type TechKind = 'language' | 'framework' | 'library' | 'product'
export type Tech = { kind: TechKind; name: string; version?: string }
export const techKinds: { id: TechKind; name: string; many: string }[] = [
  { id: 'language', name: 'Language', many: 'Languages' }, { id: 'framework', name: 'Framework', many: 'Frameworks' },
  { id: 'library', name: 'Library', many: 'Libraries' }, { id: 'product', name: 'Product', many: 'Products' },
]
/** The most on one component, and the longest name and version. */
export const TECHS = 8, TECH = 40, VERSION = 16

/** Well-known ones, so the app knows what they are and can offer them. `on` are the kinds of component they are offered for first. */
const list = (kind: TechKind, on: string, names: string) => names.split(', ').map((name) => ({ kind, name, on: on.split(' ') }))
const code = 'function workflow mcp tool timer server container agent api rule'
const known: { kind: TechKind; name: string; on: string[] }[] = [
  ...list('language', code, 'Python, TypeScript, C#, Java, Go, JavaScript, Rust, PHP, Ruby, Kotlin, Swift, C++, Scala, Elixir, PowerShell, Bash, R, Dart'),
  ...list('language', 'webapp', 'TypeScript, JavaScript'), ...list('language', 'db table', 'SQL'), ...list('language', 'network cloud', 'Bicep, Terraform'),
  ...list('framework', 'webapp', 'React, Next.js, Vue, Angular, Svelte, Blazor, Nuxt, Astro, Remix, Flutter, React Native'),
  ...list('framework', 'server api container', 'FastAPI, ASP.NET Core, Express, Spring Boot, Django, NestJS, Flask, Hono, Laravel, Ruby on Rails, .NET, Node.js'),
  ...list('framework', 'agent', 'LangGraph, LangChain, LlamaIndex, CrewAI, OpenAI Agents SDK, Claude Agent SDK, Microsoft Agent Framework, Semantic Kernel, Pydantic AI'),
  ...list('library', 'mcp', 'MCP SDK, FastMCP'), ...list('library', 'function', 'Pydantic, SQLAlchemy, Entity Framework, Prisma, Zod, pandas, NumPy, Celery, BullMQ, Hangfire, MassTransit, Polly, PyTorch, scikit-learn, Playwright'),
  ...list('library', 'webapp', 'Tailwind CSS, Redux, Zustand, TanStack Query, Vite, React Flow, D3'),
  ...list('product', 'queue', 'Azure Service Bus, RabbitMQ, Amazon SQS, Redis, Azure Queue Storage, Google Pub/Sub'), ...list('product', 'topic', 'Apache Kafka, Azure Event Hubs, Azure Event Grid, Amazon SNS, Amazon Kinesis, NATS, Google Pub/Sub'),
  ...list('product', 'db table', 'PostgreSQL, SQL Server, MySQL, MongoDB, Azure SQL, Cosmos DB, SQLite, MariaDB, Oracle Database, DynamoDB, Supabase, Snowflake, BigQuery, Dataverse, Elasticsearch, Neo4j'),
  ...list('product', 'cache', 'Redis, Valkey, Memcached, Cloudflare'), ...list('product', 'blob file', 'Azure Blob Storage, Amazon S3, Google Cloud Storage, SharePoint, MinIO, OneDrive'),
  ...list('product', 'vector', 'pgvector, Azure AI Search, Pinecone, Qdrant, Weaviate, Chroma, Milvus, LanceDB'), ...list('product', 'model', 'Claude, GPT, Gemini, Llama, Mistral, Azure OpenAI, Amazon Bedrock, Ollama'),
  ...list('product', 'gateway', 'Azure API Management, NGINX, Kong, Traefik, Cloudflare, AWS API Gateway, Envoy'), ...list('product', 'identity', 'Microsoft Entra ID, Auth0, Keycloak, Okta, Amazon Cognito, Firebase Auth'),
  ...list('product', 'vault', 'Azure Key Vault, HashiCorp Vault, AWS Secrets Manager, 1Password'), ...list('product', 'monitor', 'Grafana, Prometheus, Application Insights, Datadog, Sentry, OpenTelemetry, LangSmith, Langfuse'),
  ...list('product', 'registry', 'Azure Container Registry, Docker Hub, GitHub Packages, npm, NuGet, PyPI'), ...list('product', 'email', 'Microsoft 365, Gmail, SendGrid, Amazon SES, Resend, Outlook'),
  ...list('product', 'container server', 'Docker, Azure Container Apps, Kubernetes, Azure App Service, AWS Lambda, Azure Functions, Cloud Run, Vercel'), ...list('product', 'timer', 'Azure Functions, cron, GitHub Actions'),
  ...list('product', 'workflow', 'Power Automate, Azure Logic Apps, n8n, Temporal, Zapier, Apache Airflow, AWS Step Functions'), ...list('product', 'dataflow', 'Azure Data Factory, Apache Airflow, dbt, Apache Spark, Fivetran, Databricks'),
  ...list('product', 'external outsideapi', 'Salesforce, Dynamics 365, HubSpot, Stripe, SAP, Shopify, Twilio, Microsoft Graph'),
]
const flat = (t: string) => t.toLowerCase().replace(/[\s_-]+/g, '')
export const sameTech = (a: { kind: TechKind; name: string }, b: { kind: TechKind; name: string }) => a.kind === b.kind && flat(a.name) === flat(b.name)
export const techText = (t: Tech) => (t.version ? `${t.name} ${t.version}` : t.name)
export const knownTech = (name: string) => known.find((k) => flat(k.name) === flat(name))
/** What an unknown name most likely is: on a queue or a database a product, in code a library. */
export const likelyKind = (on: string): TechKind => (code.split(' ').includes(on) || on === 'webapp' || on === 'prompt' ? 'library' : 'product')

/** “Python 3.12” is Python with version 3.12, but “Dynamics 365” is a name. */
export function splitVersion(text: string): { name: string; version?: string } {
  const t = text.trim().replace(/\s+/g, ' ')
  if (knownTech(t)) return { name: t }
  const m = /^(.*\S) v?(\d[\w.+-]*|\d+ LTS)$/i.exec(t)
  return m && m[2].length <= VERSION && !/^365$/.test(m[2]) ? { name: m[1], version: m[2] } : { name: t }
}
/** From names the app knows, for boards that come with it: “Python 3.12, FastAPI”. */
export const techOf = (names?: string): Tech[] | undefined => names === undefined ? undefined : readTech(names.split(', ').map((x) => { const { name, version } = splitVersion(x); return { kind: knownTech(name)?.kind, name, version } }))
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const order = (t: Tech) => techKinds.findIndex((k) => k.id === t.kind)
/** In a fixed order, each once, and nothing that is not one. */
export function readTech(v: unknown): Tech[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: Tech[] = []
  for (const x of v) {
    const name = clean(x?.name, TECH), version = clean(x?.version, VERSION)
    if (!name || !techKinds.some((k) => k.id === x.kind)) continue
    const t: Tech = { kind: x.kind, name, ...(version ? { version } : {}) }
    if (!out.some((o) => sameTech(o, t))) out.push(t)
  }
  return out.length ? out.slice(0, TECHS).sort((a, b) => order(a) - order(b)) : undefined
}

export type Offer = Tech & { fresh?: boolean }
/** What to offer for a component: what is used on this board comes first, so the same thing keeps the same name. */
export function offers(text: string, on: string, has: Tech[], used: { tech: Tech; on: string }[]): Offer[] {
  const { name, version } = splitVersion(text), q = flat(name), out: Offer[] = []
  const add = (t: { kind: TechKind; name: string }) => { if (!has.some((h) => sameTech(h, t)) && !out.some((o) => sameTech(o, t))) out.push({ kind: t.kind, name: t.name, ...(version ? { version } : {}) }) }
  if (!q) {
    for (const u of used) if (u.on === on) add(u.tech)
    // One of each kind before a second one, so code is offered a language and a framework.
    const fits = known.filter((k) => k.on.includes(on)), rows = techKinds.map((k) => fits.filter((f) => f.kind === k.id))
    for (let i = 0; i < 6; i++) for (const r of rows) if (r[i]) add(r[i])
    return out.slice(0, 5)
  }
  const all = [...used.map((u) => u.tech), ...known.filter((k) => k.on.includes(on)), ...known]
  const words = (t: { name: string }) => t.name.toLowerCase().split(/[\s.]+/).some((w) => w.startsWith(name.toLowerCase()))
  for (const f of [(t: { name: string }) => flat(t.name) === q, (t: { name: string }) => flat(t.name).startsWith(q), words]) for (const t of all) if (f(t)) add(t)
  if (out.some((o) => flat(o.name) === q) || has.some((h) => flat(h.name) === q)) return out.slice(0, 6)
  const first = likelyKind(on), kinds = [first, ...techKinds.map((k) => k.id).filter((k) => k !== first)]
  return [...out.slice(0, 4), ...kinds.map((kind) => ({ kind, name: name.slice(0, TECH), ...(version ? { version } : {}), fresh: true }))]
}

// ---- Pointing out what uses something. A spot is a pattern, one technology, or everything with details.
export const ALL = 'tech:'
export const spotOf = (t: { kind: TechKind; name: string }) => `${ALL}${t.kind}:${flat(t.name)}`
/** What a component has of what is pointed out, or nothing. */
export function spotted(d: { pattern?: string; tech?: Tech[] }, spot?: string): string | undefined {
  if (!spot) return undefined
  if (!spot.startsWith(ALL)) return d.pattern === spot ? spot : undefined
  if (spot === ALL) return d.tech?.map(techText).join(' · ')
  const t = d.tech?.find((x) => spotOf(x) === spot)
  return t && techText(t)
}
/** Everything in use, the most used first, with how many use each version. */
export function usedTech(parts: { tech?: Tech[] }[]) {
  const by = new Map<string, { tech: Tech; n: number; versions: Map<string, number> }>()
  for (const p of parts) for (const t of p.tech ?? []) {
    const k = spotOf(t), u = by.get(k) ?? { tech: t, n: 0, versions: new Map() }
    u.n++; if (t.version) u.versions.set(t.version, (u.versions.get(t.version) ?? 0) + 1); by.set(k, u)
  }
  return [...by].map(([spot, u]) => ({ spot, ...u })).sort((a, b) => b.n - a.n || a.tech.name.localeCompare(b.tech.name))
}
/** “3.12 in 4, 3.9 in 1, no version in 2” */
export function versionsText({ n, versions }: { n: number; versions: Map<string, number> }) {
  const some = [...versions].sort((a, b) => b[1] - a[1]), rest = n - some.reduce((t, v) => t + v[1], 0)
  return some.length ? `Version ${[...some.map(([v, k]) => `${v} in ${k}`), ...(rest ? [`not given in ${rest}`] : [])].join(', ')}` : undefined
}

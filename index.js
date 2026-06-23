const REQUEST_TIMEOUT_MS = 8000
const MODEL_DEFAULT_ID = "$default"
const PROVIDER_ONLY_OPTION_KEYS = new Set([
  "apiKey",
  "baseURL",
  "chunkTimeout",
  "enterpriseUrl",
  "fetch",
  "headerTimeout",
  "headers",
  "includeUsage",
  "setCacheKey",
  "timeout",
])
const MODEL_DEFAULT_FIELDS = [
  "attachment",
  "headers",
  "interleaved",
  "limit",
  "modalities",
  "options",
  "reasoning",
  "temperature",
  "tool_call",
  "variants",
]

function trimTrailingSlash(value) {
  return String(value).replace(/\/+$/, "")
}

function resolveSecret(value) {
  if (typeof value !== "string") return undefined
  const match = value.match(/^\{env:([^}]+)\}$/)
  if (!match) return value
  return process.env[match[1]]
}

function configuredApiKey(provider) {
  const optionKey = resolveSecret(provider.options?.apiKey)
  if (optionKey) return optionKey
  if (!Array.isArray(provider.env)) return undefined
  return provider.env.map((name) => process.env[name]).find(Boolean)
}

function requestHeaders(provider) {
  const headers =
    provider.options?.headers && typeof provider.options.headers === "object" && !Array.isArray(provider.options.headers)
      ? { ...provider.options.headers }
      : {}
  const apiKey = configuredApiKey(provider)
  if (apiKey && !headers.Authorization && !headers.authorization) headers.Authorization = `Bearer ${apiKey}`
  return headers
}

function isOpenAICompatible(provider) {
  return typeof provider?.npm === "string" && provider.npm.includes("openai-compatible")
}

function baseURL(provider) {
  return provider.options?.baseURL ?? provider.api
}

function modelID(item) {
  if (typeof item === "string") return item
  if (typeof item?.id === "string") return item.id
  return undefined
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

function clone(value) {
  if (value === undefined) return undefined
  return structuredClone(value)
}

function mergeDeep(base, override) {
  if (!isRecord(base) || !isRecord(override)) return clone(override ?? base)
  return Object.fromEntries(
    Array.from(new Set([...Object.keys(base), ...Object.keys(override)])).map((key) => [
      key,
      key in override ? mergeDeep(base[key], override[key]) : clone(base[key]),
    ]),
  )
}

function configuredModels(provider) {
  return Object.fromEntries(Object.entries(provider.models ?? {}).filter(([id]) => id !== MODEL_DEFAULT_ID))
}

function providerRequestOptions(provider) {
  if (!isRecord(provider.options)) return {}
  return Object.fromEntries(Object.entries(provider.options).filter(([key]) => !PROVIDER_ONLY_OPTION_KEYS.has(key)))
}

function pickModelDefaults(model) {
  if (!isRecord(model)) return {}
  return Object.fromEntries(MODEL_DEFAULT_FIELDS.flatMap((key) => (key in model ? [[key, clone(model[key])]] : [])))
}

function modelDefaults(provider, models) {
  const explicit = provider.models?.[MODEL_DEFAULT_ID]
  const fallback = Object.values(models).find(isRecord)
  const model = pickModelDefaults(explicit ?? fallback)
  return mergeDeep({ options: providerRequestOptions(provider) }, model)
}

function discoveredModel(id, defaults) {
  return mergeDeep(defaults, { name: id })
}

function mergeModels(discovered, configured, defaults) {
  return Object.fromEntries(
    Array.from(new Set([...Object.keys(discovered), ...Object.keys(configured)])).map((id) => [
      id,
      mergeDeep(discovered[id] ?? discoveredModel(id, defaults), configured[id] ?? {}),
    ]),
  )
}

export default {
  id: "openai-compatible-models",
  server: async () => ({
    async config(cfg) {
      for (const entry of Object.entries(cfg.provider ?? {})) {
        const providerID = entry[0]
        const provider = entry[1]
        if (!isOpenAICompatible(provider)) continue

        const providerBaseURL = baseURL(provider)
        if (!providerBaseURL) continue

        const configured = configuredModels(provider)
        const defaults = modelDefaults(provider, configured)
        provider.models = configured
        try {
          const response = await fetch(`${trimTrailingSlash(providerBaseURL)}/models`, {
            headers: requestHeaders(provider),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)

          const body = await response.json()
          const discovered = Object.fromEntries(
            (Array.isArray(body.data) ? body.data : [])
              .map(modelID)
              .filter((id) => typeof id === "string" && id.length > 0)
              .map((id) => [id, discoveredModel(id, defaults)]),
          )
          if (Object.keys(discovered).length === 0) throw new Error("empty model list")

          provider.models = mergeModels(discovered, configured, defaults)
        } catch (error) {
          console.warn(
            `[${providerID}-models] failed to discover models: ${error instanceof Error ? error.message : String(error)}`,
          )
        }
      }
    },
  }),
}

# OpenCode OpenAI-Compatible Models

An OpenCode plugin that fills `provider.<id>.models` by calling each configured OpenAI-compatible provider's `/models` endpoint at startup.

It is useful when one OpenAI-compatible endpoint exposes many models and you do not want to maintain a long static model list in `opencode.json`.

## Features

- Discovers models for providers using `npm: "@ai-sdk/openai-compatible"`.
- Calls `${baseURL}/models` with the provider's configured API key and headers.
- Keeps manually configured models as overrides.
- Supports a `models.$default` template for shared model limits, options, capabilities, headers, modalities, and variants.
- Never exposes `$default` as a selectable model.

## Install

Copy `index.js` into your OpenCode plugin directory:

```bash
mkdir -p ~/.config/opencode/plugins
cp index.js ~/.config/opencode/plugins/openai-compatible-models.js
```

Or clone this repository and symlink the plugin file:

```bash
git clone https://github.com/Zzzia/opencode-openai-compatible-models.git
ln -sf "$PWD/opencode-openai-compatible-models/index.js" ~/.config/opencode/plugins/openai-compatible-models.js
```

## Example Configuration

```json
{
  "$schema": "https://opencode.ai/config.json",
  "provider": {
    "my-openai-compatible": {
      "name": "My OpenAI-Compatible Provider",
      "npm": "@ai-sdk/openai-compatible",
      "options": {
        "baseURL": "https://example.com/v1",
        "apiKey": "{env:MY_PROVIDER_API_KEY}",
        "store": false,
        "reasoningSummary": "auto",
        "textVerbosity": "low"
      },
      "models": {
        "$default": {
          "reasoning": true,
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 32000,
            "input": 128000
          },
          "options": {
            "reasoningEffort": "high",
            "store": false
          }
        },
        "special-model-id": {
          "limit": {
            "context": 1000000,
            "output": 128000,
            "input": 1000000
          },
          "options": {
            "reasoningEffort": "max"
          }
        }
      }
    }
  },
  "model": "my-openai-compatible/special-model-id"
}
```

`$default` is a template only. It will be applied to discovered models but will not appear in `opencode models`.

## Verify

```bash
opencode models my-openai-compatible
opencode models my-openai-compatible --verbose
```

## Merge Rules

For each configured provider:

1. The plugin skips providers whose `npm` does not include `openai-compatible`.
2. It reads `options.baseURL` or `api`.
3. It requests `${baseURL}/models`.
4. Each discovered model starts with defaults from:
   - request-style provider options that can also be model options, excluding connection and credential keys such as `apiKey`, `baseURL`, `headers`, `timeout`, and `setCacheKey`;
   - `models.$default`, if present;
   - otherwise the first manually configured model, as a fallback.
5. Manually configured models override discovered models with the same id.

## Notes

- The plugin runs during OpenCode's `config(cfg)` hook, before OpenCode reads providers.
- If a provider's `/models` request fails, the plugin logs a warning and leaves only the manually configured real models for that provider.
- Keep API keys out of public config files. Prefer `{env:NAME}` for `options.apiKey`.

## License

MIT

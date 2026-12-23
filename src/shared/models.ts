// ─────────────────────────────────────────────────────────────────────────────
//  THE AI MODELS DISTILL USES — HARD-CODED, ONE PER PROVIDER.
//  To change a model, edit `model` here and release a new version of Distill.
//  Verified against each provider's official model documentation on 2026-12-21.
// ─────────────────────────────────────────────────────────────────────────────
import type { ProviderId } from './types'

export type ProviderApi =
  | 'anthropic' // @anthropic-ai/sdk, structured outputs
  | 'openai-responses' // openai SDK, Responses API, json_schema strict
  | 'openai-chat-schema' // openai SDK, Chat Completions, response_format json_schema
  | 'openai-chat-json' // openai SDK, Chat Completions, json_object (schema given in the prompt)
  | 'gemini' // @google/genai, responseJsonSchema

export interface ProviderSpec {
  id: ProviderId
  name: string // what the user sees
  company: string
  model: string // HARD-CODED model id sent to the API
  modelLabel: string
  api: ProviderApi
  baseURL?: string
  /** Fallback model used only if the main model declines a request (Anthropic only). */
  refusalFallbackModel?: string
  keyPage: string
  billingPage: string
  cost: string
  steps: string[]
  advanced?: boolean
  note?: string
}

export const PROVIDERS: ProviderSpec[] = [
  {
    id: 'gemini',
    name: 'Gemini (Google)',
    company: 'Google',
    model: 'gemini-helium',
    modelLabel: 'Gemini Helium',
    api: 'gemini',
    keyPage: 'https://aistudio.google.com/apikey',
    billingPage: 'https://aistudio.google.com/usage',
    cost: 'Has a free tier — no credit card needed. If you use it a lot, Google may ask you to turn on billing.',
    steps: [
      'Click “Open the website” below. It opens Google AI Studio.',
      'Sign in with any Google (Gmail) account.',
      'If asked, accept the terms.',
      'Click “Create API key”. Google creates a project for you automatically.',
      'Click the copy button next to the new key.',
      'Come back to Distill, paste the key in the box below, and click “Save key”. A brand-new key can take about a minute to start working.'
    ]
  },
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    company: 'Anthropic',
    model: 'claude-opus-5-5',
    modelLabel: 'Claude Opus 5.5',
    api: 'anthropic',
    refusalFallbackModel: 'claude-opus-4-8',
    keyPage: 'https://platform.claude.com/settings/keys',
    billingPage: 'https://platform.claude.com/settings/billing',
    cost: 'Pay as you go: you buy credits first (a few dollars lasts a long time with Distill). Claude Max and Team plans include monthly API credits you can claim.',
    steps: [
      'Click “Open the website” below. It opens the Claude Console (this is separate from the Claude chat app).',
      'Sign in or create an account.',
      'Go to Billing and add credits (a small amount is enough to start).',
      'Go to “API keys” and click “Create key”. Give it a name such as “Distill”.',
      'Copy the key — it is shown only once.',
      'Come back to Distill, paste the key in the box below, and click “Save key”.'
    ]
  },
  {
    id: 'openai',
    name: 'ChatGPT (OpenAI)',
    company: 'OpenAI',
    model: 'gpt-6.2-sol',
    modelLabel: 'GPT-6.2 Sol',
    api: 'openai-responses',
    keyPage: 'https://platform.openai.com/api-keys',
    billingPage: 'https://platform.openai.com/settings/organization/billing',
    cost: 'Pay as you go: OpenAI requires about $5 of prepaid credit before the API works. A ChatGPT Plus subscription does NOT include API use.',
    steps: [
      'Click “Open the website” below. It opens the OpenAI developer platform (separate from the ChatGPT app).',
      'Sign in or create an account. OpenAI may ask to verify your phone number.',
      'Go to Billing and add at least $5 of credit.',
      'Go to “API keys” and click “Create new secret key”. Name it “Distill”.',
      'Copy the key — it is shown only once.',
      'Come back to Distill, paste the key in the box below, and click “Save key”.'
    ]
  },
  {
    id: 'xai',
    name: 'Grok (xAI)',
    company: 'xAI',
    model: 'grok-4.7',
    modelLabel: 'Grok 4.7',
    api: 'openai-responses',
    baseURL: 'https://api.grok.com/v1',
    keyPage: 'https://console.x.ai/team/default/api-keys',
    billingPage: 'https://console.x.ai/team/default/billing',
    cost: 'Prepaid credits: requests stop working when the credits run out.',
    steps: [
      'Click “Open the website” below. It opens the xAI Console.',
      'Sign in or create an account.',
      'Go to Billing and buy credits.',
      'Go to “API Keys” and create a new key.',
      'Copy the key.',
      'Come back to Distill, paste the key in the box below, and click “Save key”.'
    ]
  },
  {
    id: 'mistral',
    name: 'Mistral',
    company: 'Mistral AI',
    model: 'mistral-large-4-0',
    modelLabel: 'Mistral Large 4',
    api: 'openai-chat-schema',
    baseURL: 'https://api.mistral.ai/v1',
    keyPage: 'https://console.mistral.ai/api-keys',
    billingPage: 'https://console.mistral.ai/billing',
    cost: "Pay as you go. Mistral's free plan does not include API use.",
    steps: [
      'Click “Open the website” below. It opens the Mistral console.',
      'Sign in or create an account, and set up pay-as-you-go billing.',
      'Go to “API keys” and click “New key”.',
      'Copy the key — it is shown only once.',
      'Come back to Distill, paste the key in the box below, and click “Save key”.'
    ]
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    company: 'DeepSeek',
    model: 'deepseek-v4-pro',
    modelLabel: 'DeepSeek V4 Pro',
    api: 'openai-chat-json',
    baseURL: 'https://api.deepseek.com',
    keyPage: 'https://platform.deepseek.com/api_keys',
    billingPage: 'https://platform.deepseek.com/top_up',
    cost: 'Prepaid balance required. Note: DeepSeek is operated from China — check your firm’s data policy before sending questions there.',
    steps: [
      'Click “Open the website” below. It opens the DeepSeek platform.',
      'Sign in or create an account, and top up your balance.',
      'Go to “API keys” and create a new key.',
      'Copy the key.',
      'Come back to Distill, paste the key in the box below, and click “Save key”.'
    ]
  },
  {
    id: 'azure',
    name: 'Microsoft (Azure OpenAI)',
    company: 'Microsoft',
    model: 'gpt-6.2-sol',
    modelLabel: 'GPT-6.2 Sol on Azure (deployment must be named “gpt-6.2-sol”)',
    api: 'openai-responses',
    keyPage: 'https://ai.azure.com/',
    billingPage: 'https://portal.azure.com/',
    cost: 'Billed through your Azure subscription.',
    advanced: true,
    note: 'Looking for Copilot? Microsoft Copilot and GitHub Copilot do not offer API keys for apps like Distill. (GitHub Models, the old key-based option, was shut down on July 30, 2026.) Microsoft’s route for apps is Azure OpenAI, which needs an Azure subscription and a little setup — your IT person can do it in a few minutes. If you just want something that works, choose Gemini: it is free to start.',
    steps: [
      'In the Azure AI Foundry portal, create (or open) an Azure OpenAI resource.',
      'Deploy the model gpt-6.2-sol and name the deployment exactly “gpt-6.2-sol”.',
      'Copy the resource endpoint (it looks like https://YOUR-NAME.openai.azure.com) into the “Azure endpoint” box below.',
      'Copy one of the resource keys into the key box below, and click “Save key”.'
    ]
  }
]

export const PROVIDER_BY_ID = new Map(PROVIDERS.map((p) => [p.id, p]))

/** Azure endpoint -> OpenAI-compatible base URL. Only *.openai.azure.com hosts are accepted. */
export function azureBaseUrl(endpoint: string): string | null {
  try {
    const u = new URL(endpoint.trim())
    if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.openai\.azure\.com$/i.test(u.hostname))
      return null
    return `https://${u.hostname}/openai/v1/`
  } catch {
    return null
  }
}

/** Pages the app may open in the browser, besides www.sec.gov. */
export const EXTERNAL_HOSTS = new Set([
  'www.sec.gov',
  ...PROVIDERS.flatMap((p) => [new URL(p.keyPage).hostname, new URL(p.billingPage).hostname]),
  'github.com',
  'distill-tool.com',
  'finnhub.io'
])

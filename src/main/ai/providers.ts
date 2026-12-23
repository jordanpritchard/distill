// Thin adapters: send one request to the chosen provider with the user's key and return the
// model's raw text. The caller validates everything that comes back.

import Anthropic from '@anthropic-ai/sdk'
import { ApiError as GeminiApiError, GoogleGenAI } from '@google/genai'
import OpenAI from 'openai'
import { AppError } from '../errors'
import { azureBaseUrl, type ProviderSpec } from '../../shared/models'

export interface CompletionRequest {
  system: string
  user: string
  /** JSON schema for structured output; omit for plain text. */
  schema?: Record<string, unknown>
  schemaName?: string
  maxOutputTokens?: number
}

export interface ProviderContext {
  apiKey: string
  azureEndpoint?: string
  /** Test hook: replaces the network layer. */
  fetchImpl?: typeof fetch
}

export async function complete(
  spec: ProviderSpec,
  ctx: ProviderContext,
  req: CompletionRequest
): Promise<string> {
  try {
    switch (spec.api) {
      case 'anthropic':
        return await callAnthropic(spec, ctx, req)
      case 'gemini':
        return await callGemini(spec, ctx, req)
      default:
        return await callOpenAICompatible(spec, ctx, req)
    }
  } catch (err) {
    throw toProviderError(spec, err)
  }
}

async function callAnthropic(
  spec: ProviderSpec,
  ctx: ProviderContext,
  req: CompletionRequest
): Promise<string> {
  const client = new Anthropic({
    apiKey: ctx.apiKey,
    maxRetries: 2,
    timeout: 120_000,
    fetch: ctx.fetchImpl
  })
  const res = await client.beta.messages.create({
    model: spec.model,
    max_tokens: req.maxOutputTokens ?? 16000,
    betas: ['server-side-fallback-2026-07-01'],
    ...(spec.refusalFallbackModel ? { fallbacks: [{ model: spec.refusalFallbackModel }] } : {}),
    output_config: {
      effort: 'medium',
      ...(req.schema ? { format: { type: 'json_schema' as const, schema: req.schema } } : {})
    },
    system: req.system,
    messages: [{ role: 'user', content: req.user }]
  })
  if (res.stop_reason === 'refusal') {
    throw new AppError(
      'provider-error',
      'The AI declined to answer this request. Please rephrase it.'
    )
  }
  if (res.stop_reason === 'max_tokens') {
    throw new AppError('bad-ai-output', 'The AI’s answer was cut off. Please try again.')
  }
  return res.content
    .filter((b) => b.type === 'text')
    .map((b) => (b as { text: string }).text)
    .join('')
}

async function callGemini(
  spec: ProviderSpec,
  ctx: ProviderContext,
  req: CompletionRequest
): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: ctx.apiKey, httpOptions: { timeout: 120_000 } })
  const res = await ai.models.generateContent({
    model: spec.model,
    contents: req.user,
    config: {
      systemInstruction: req.system,
      maxOutputTokens: req.maxOutputTokens ?? 16000,
      ...(req.schema
        ? { responseMimeType: 'application/json', responseJsonSchema: req.schema }
        : {})
    }
  })
  return res.text ?? ''
}

async function callOpenAICompatible(
  spec: ProviderSpec,
  ctx: ProviderContext,
  req: CompletionRequest
): Promise<string> {
  let baseURL = spec.baseURL
  const defaultHeaders: Record<string, string> = {}
  if (spec.id === 'azure') {
    const b = azureBaseUrl(ctx.azureEndpoint ?? '')
    if (!b) {
      throw new AppError(
        'invalid-input',
        'Please enter your Azure endpoint (it looks like https://YOUR-NAME.openai.azure.com) in Settings → API Key.'
      )
    }
    baseURL = b
    defaultHeaders['api-key'] = ctx.apiKey
  }
  const client = new OpenAI({
    apiKey: ctx.apiKey,
    baseURL,
    defaultHeaders,
    maxRetries: 2,
    timeout: 120_000,
    fetch: ctx.fetchImpl
  })

  if (spec.api === 'openai-responses') {
    const res = await client.responses.create({
      model: spec.model,
      instructions: req.system,
      input: req.user,
      max_output_tokens: req.maxOutputTokens ?? 16000,
      ...(req.schema
        ? {
            text: {
              format: {
                type: 'json_schema' as const,
                name: req.schemaName ?? 'output',
                schema: req.schema,
                strict: true
              }
            }
          }
        : {})
    })
    return res.output_text ?? ''
  }

  const system =
    spec.api === 'openai-chat-json' && req.schema
      ? `${req.system}\n\nReply with a single json object that follows this JSON schema exactly:\n${JSON.stringify(req.schema)}`
      : req.system
  const res = await client.chat.completions.create({
    model: spec.model,
    max_tokens: req.maxOutputTokens ?? 8000,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: req.user }
    ],
    ...(req.schema
      ? spec.api === 'openai-chat-schema'
        ? {
            response_format: {
              type: 'json_schema' as const,
              json_schema: { name: req.schemaName ?? 'output', schema: req.schema, strict: true }
            }
          }
        : { response_format: { type: 'json_object' as const } }
      : {})
  })
  return res.choices[0]?.message?.content ?? ''
}

const CREDIT_CODES = new Set([
  'insufficient_quota',
  'credit_balance_exhausted',
  'project_spend_limit_exceeded',
  'api_key_spend_limit_exceeded',
  'organization_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'quota_exceeded'
])

function retryAtFrom(headers: Headers | undefined): number | undefined {
  const v = headers?.get?.('retry-after')
  if (!v) return undefined
  const secs = parseInt(v, 10)
  if (!Number.isNaN(secs)) return Date.now() + secs * 1000
  const when = Date.parse(v)
  return Number.isNaN(when) ? undefined : when
}

/** Turns any provider error into a plain-English AppError. */
export function toProviderError(spec: ProviderSpec, err: unknown): AppError {
  if (err instanceof AppError) return err
  const who = spec.company
  const credits = (): AppError =>
    new AppError(
      'out-of-credits',
      `Your ${who} account has run out of credit or reached its free limit. Add credit (or wait for the free limit to reset) on the ${who} website, then try again.`,
      { link: spec.billingPage }
    )
  const badKey = (): AppError =>
    new AppError(
      'bad-key',
      `${who} did not accept your API key. Please check it in Settings → API Key (copy it again from the ${who} website).`,
      { link: spec.keyPage }
    )
  const rateLimited = (headers?: Headers): AppError =>
    new AppError(
      'rate-limited',
      `${who} says too many requests were sent just now. Please wait a minute and try again.`,
      {
        retryAt: retryAtFrom(headers)
      }
    )
  const retired = (): AppError =>
    new AppError(
      'model-retired',
      `${who} no longer offers the AI model this version of Distill uses (${spec.model}). Please download the latest version of Distill.`
    )
  const unreachable = (): AppError =>
    new AppError(
      'provider-error',
      `Distill couldn't reach ${who}. Please check your internet connection and try again.`
    )
  const region = (): AppError =>
    new AppError(
      'provider-error',
      `${who} does not offer its AI service in your country or region. Please choose a different AI company in Settings → API Key.`
    )
  // On Azure a 404 means the deployment or endpoint is wrong, not that the model was retired.
  const notFound = (): AppError =>
    spec.id === 'azure'
      ? new AppError(
          'invalid-input',
          `Azure could not find a deployment named “${spec.model}” at your endpoint. In the Azure portal, create a deployment with exactly that name, and check the endpoint address in Settings → API Key.`,
          { link: spec.keyPage }
        )
      : retired()

  if (err instanceof Anthropic.APIError || err instanceof OpenAI.APIError) {
    const status = err.status
    const code = (err as { code?: string | null }).code ?? ''
    const body = JSON.stringify((err as { error?: unknown }).error ?? '').toLowerCase()
    const outOfCredit =
      CREDIT_CODES.has(code) || /quota|credit|balance|billing|spending limit/.test(body)
    if (status === undefined) return unreachable()
    if (status === 403 && /country|region|territor/.test(body)) return region()
    if (status === 403 && outOfCredit) return credits() // xAI answers 403 when a team has no credit
    if (status === 401 || status === 403) return badKey()
    if (status === 402) return credits()
    if (status === 404) return notFound()
    if (status === 429)
      return outOfCredit && !/per.?min|rate.?limit/.test(body)
        ? credits()
        : rateLimited(err.headers)
    if (status === 400 && body.includes('credit balance')) return credits()
    if (status >= 500)
      return new AppError(
        'provider-error',
        `${who} is having trouble right now. Please try again in a few minutes.`
      )
    return new AppError(
      'provider-error',
      `${who} rejected the request (error ${status}). Please try again.`
    )
  }
  if (err instanceof GeminiApiError) {
    const msg = String(err.message).toLowerCase()
    if (err.status === 401 || err.status === 403) return badKey()
    if (err.status === 400 && msg.includes('api key')) return badKey()
    if (err.status === 402 || msg.includes('failed_precondition') || msg.includes('billing'))
      return credits()
    if (err.status === 404) return retired()
    // Every Gemini 429 says "quota", whether it is the per-minute or the daily free limit, so
    // Distill says both plainly instead of guessing.
    if (err.status === 429) {
      return /per.?day|daily/.test(msg)
        ? new AppError(
            'out-of-credits',
            'Google’s free daily limit for your key is used up. It resets at midnight Pacific time, or you can add billing on the Google AI Studio website.',
            { link: spec.billingPage }
          )
        : new AppError(
            'rate-limited',
            'Google says your key has hit its usage limit for now. Please wait a minute and try again. If it keeps happening, the free daily limit is used up; it resets at midnight Pacific time.',
            { link: spec.billingPage }
          )
    }
    if (err.status >= 500)
      return new AppError(
        'provider-error',
        `${who} is having trouble right now. Please try again in a few minutes.`
      )
    return new AppError(
      'provider-error',
      `${who} rejected the request (error ${err.status}). Please try again.`
    )
  }
  if (err instanceof TypeError) return unreachable()
  console.error(err)
  return new AppError('provider-error', `Something went wrong talking to ${who}. Please try again.`)
}

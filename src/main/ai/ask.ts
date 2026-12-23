import type { AskResult, CompanyInfo, Filing } from '../../shared/types'
import type { ProviderSpec } from '../../shared/models'
import { AppError, toErrorShape } from '../errors'
import type { CompanyModel } from '../sec/table'
import { executePlan } from './execute'
import { INTERPRET_SYSTEM_PROMPT, buildInterpretMessage, parseInterpretation } from './interpret'
import {
  PLAN_JSON_SCHEMA,
  PLAN_SYSTEM_PROMPT,
  PlanError,
  buildPlanUserMessage,
  validatePlan
} from './plan'
import { complete, type ProviderContext } from './providers'

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_:-]{0,149}$/

const CATALOG_TAXONOMIES = new Set(['us-gaap', 'dei', 'srt', 'ifrs-full', 'invest'])

export interface AskArgs {
  spec: ProviderSpec
  ctx: ProviderContext
  model: CompanyModel
  info: CompanyInfo
  filings: Filing[]
  question: string
  allowInterpretation: boolean
  today: string // YYYY-MM-DD
}

export async function ask(a: AskArgs): Promise<AskResult> {
  const question = a.question.trim()
  if (!question) throw new AppError('invalid-input', 'Please type a question first.')
  if (question.length > 1000)
    throw new AppError('invalid-input', 'Please keep the question under 1,000 characters.')

  const catalog = a.model
    .concepts()
    .filter((c) => CATALOG_TAXONOMIES.has(c.taxonomy))
    .map((c) => `${c.taxonomy}:${c.tag}`)
    .sort()
  const latest =
    [...a.model.annualColumns(), ...a.model.quarterColumns()]
      .map((c) => c.end)
      .sort()
      .at(-1) ?? null

  let feedback: string | undefined
  let validated: ReturnType<typeof validatePlan> | null = null
  for (let attempt = 0; attempt < 2 && !validated; attempt++) {
    const raw = await complete(a.spec, a.ctx, {
      system: PLAN_SYSTEM_PROMPT,
      user: buildPlanUserMessage({
        companyName: a.info.name,
        tickers: a.info.tickers,
        latestPeriodEnd: latest,
        today: a.today,
        catalog,
        question,
        feedback
      }),
      schema: PLAN_JSON_SCHEMA,
      schemaName: 'distill_query_plan'
    })
    try {
      validated = validatePlan(raw, (k) => a.model.hasConcept(k))
    } catch (err) {
      if (!(err instanceof PlanError)) throw err
      feedback = err.message
    }
  }
  if (!validated) {
    throw new AppError(
      'bad-ai-output',
      'The AI did not return a usable request. Please rephrase your question — for example “Revenue for the last 5 years”.'
    )
  }

  const { plan, dropped } = validated
  const exec = executePlan(a.model, a.filings, plan)

  let interpretation: AskResult['interpretation'] = null
  let interpretationError: string | null = null
  if (
    a.allowInterpretation &&
    exec.table &&
    exec.table.rows.some((r) => r.cells.some((c) => c.fact))
  ) {
    const { message, facts, periods } = buildInterpretMessage(question, exec.table)
    try {
      const text = await complete(a.spec, a.ctx, {
        system: INTERPRET_SYSTEM_PROMPT,
        user: message,
        maxOutputTokens: 4000
      })
      interpretation = parseInterpretation(text, facts, periods)
    } catch (err) {
      // The numbers are already here; keep them and say why the explanation is missing.
      interpretationError = toErrorShape(err).message
    }
  }

  return {
    question,
    plan,
    choices: exec.choices,
    // Only identifier-shaped names are shown (as the AI typed them); anything else could be
    // free text, so it is counted but not displayed.
    droppedItems: dropped.filter((d) => IDENTIFIER.test(d)),
    droppedOther: dropped.filter((d) => !IDENTIFIER.test(d)).length,
    table: exec.table,
    filings: exec.filings,
    message: exec.message,
    interpretation,
    interpretationError,
    provider: a.spec.name,
    model: a.spec.model
  }
}

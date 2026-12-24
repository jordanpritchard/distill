import { api, errorShape, run } from './api'
import { createChatStore } from './chat'

/** Every company's Ask conversation, kept until Distill quits. */
export const chat = createChatStore(
  (cik, question, allow) => run(api.ask(cik, question, allow)),
  errorShape
)

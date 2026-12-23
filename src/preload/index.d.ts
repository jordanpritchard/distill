import type { DistillApi } from '../shared/api'

declare global {
  interface Window {
    distill: DistillApi
  }
}

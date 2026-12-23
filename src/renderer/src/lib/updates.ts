import { useEffect, useState } from 'react'
import type { UpdateStatus } from '../../../shared/types'
import { api, run } from './api'

/** Where Distill's automatic update stands, kept current as it moves along. */
export function useUpdateStatus(): UpdateStatus {
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' })
  useEffect(() => {
    let live = true
    run(api.updateStatus()).then(
      (s) => live && setStatus(s),
      () => undefined
    )
    const off = api.onUpdateStatus((s) => live && setStatus(s))
    return () => {
      live = false
      off()
    }
  }, [])
  return status
}

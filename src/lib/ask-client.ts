import { generateClient } from 'aws-amplify/data'
import type { Schema } from '../../amplify/data/resource'
import type { AskResult } from '../../amplify/functions/shared/rag/types'
import { outputs } from './outputs'

/** One typed data client for the module; `outputs` has configured Amplify before this runs. */
export const askAvailable = !!outputs?.data
const client = askAvailable ? generateClient<Schema>() : null

/** `a.json()` arrives as a JSON string. */
function decode<T>(value: unknown): T {
  let v = value
  while (typeof v === 'string') v = JSON.parse(v)
  return v as T
}

export async function askRecalls(question: string, market?: string): Promise<AskResult> {
  const { data, errors } = await client!.queries.askRecalls({ question, market }, { authMode: 'apiKey' })
  if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No answer')
  return decode<AskResult>(data)
}

export async function rateAnswer(id: string, helpful: boolean): Promise<void> {
  await client!.mutations.rateAnswer({ id, helpful }, { authMode: 'apiKey' })
}

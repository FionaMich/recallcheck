import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

/**
 * The Amplify Gen 3 database (households, medicines, alerts). The agents sign with their Lambda role
 * and reach it as service_role, which row level security does not limit: only agents may import this.
 */
let client: ReturnType<typeof createClient> | undefined
export function database() {
  return (client ??= createClient(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: fromNodeProviderChain() }))
}

interface Answer<T> {
  data: T
  error: { code?: string; message: string } | null
}

/** The rows, or a thrown error so EventBridge retries. Only the code is kept: a message can quote a row. */
export async function rows<T>(query: PromiseLike<Answer<T>>): Promise<T> {
  const { data, error } = await query
  if (error) throw new Error(`Database refused the request: ${error.code || 'unreachable'}`)
  return data
}

const PAGE = 1000 // the most rows one read returns
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Answer<T[] | null>>): Promise<T[]> {
  const all: T[] = []
  for (;;) {
    const got = (await rows(page(all.length, all.length + PAGE - 1))) ?? []
    all.push(...got)
    if (got.length < PAGE) return all
  }
}

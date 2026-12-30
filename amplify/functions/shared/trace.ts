import { BaseCallbackHandler } from '@langchain/core/callbacks/base'
import type { LLMResult } from '@langchain/core/outputs'
import { randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'

type Notes = Record<string, string | number | boolean>

/**
 * One step of a trace, as an AWS X-Ray subsegment. It carries a name, two times, whether it failed and
 * the notes given here: never a question, an answer, an error message or an ID that points at a person.
 */
export function subsegment(name: string, startMs: number, endMs: number, notes: Notes, failed: boolean, header = process.env._X_AMZN_TRACE_ID): string | null {
  const field = Object.fromEntries((header ?? '').split(';').map((p) => p.split('=') as [string, string]))
  if (field.Sampled !== '1' || !field.Root || !field.Parent) return null
  return JSON.stringify({
    type: 'subsegment',
    id: randomBytes(8).toString('hex'),
    trace_id: field.Root,
    parent_id: field.Parent,
    name: name.replace(/[^\w\s.:/%&#=+\\@-]/g, ''),
    start_time: startMs / 1000,
    end_time: endMs / 1000,
    ...(failed ? { fault: true } : {}),
    annotations: notes,
  })
}

/** Lambda runs the X-Ray daemon beside the function; UDP, so a lost trace never slows or fails an answer. */
async function send(body: string | null): Promise<void> {
  const [host, port] = (process.env.AWS_XRAY_DAEMON_ADDRESS ?? '').split(':')
  if (!body || !host || !port) return
  const socket = createSocket('udp4')
  await new Promise<void>((done) => {
    socket.once('error', () => done())
    socket.send(`{"format":"json","version":1}\n${body}`, Number(port), host, () => done())
  })
  socket.close()
}

/** Times one step. The work's result or error passes through unchanged. */
export async function span<T>(name: string, work: () => Promise<T>, notes: (result: T) => Notes = () => ({})): Promise<T> {
  const start = Date.now()
  try {
    const result = await work()
    await send(subsegment(name, start, Date.now(), notes(result), false))
    return result
  } catch (e) {
    await send(subsegment(name, start, Date.now(), {}, true))
    throw e
  }
}

/** Every agent's model call becomes a step with its model and token counts. */
export class ModelTrace extends BaseCallbackHandler {
  name = 'model-trace'
  // Lambda freezes the function when the handler returns, so the step must be sent before then.
  awaitHandlers = true
  private started = new Map<string, number>()

  constructor(private readonly model: string) {
    super()
  }

  handleChatModelStart(_llm: unknown, _messages: unknown, runId: string) {
    this.started.set(runId, Date.now())
  }

  async handleLLMEnd(output: LLMResult, runId: string) {
    const usage = (output.generations[0]?.[0] as { message?: { usage_metadata?: { input_tokens: number; output_tokens: number } } } | undefined)?.message?.usage_metadata
    await this.finish(runId, { inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0 }, false)
  }

  async handleLLMError(_error: unknown, runId: string) {
    await this.finish(runId, {}, true)
  }

  private async finish(runId: string, notes: Notes, failed: boolean) {
    const start = this.started.get(runId)
    this.started.delete(runId)
    if (start) await send(subsegment(`Model ${this.model}`, start, Date.now(), notes, failed))
  }
}

import { database, rows } from './database'

/** The fields of a saved medicine an agent may read: codes and lot, never who owns it. */
export interface MedicineCodes {
  id: string
  householdId: string
  codeSystem?: string
  productCode?: string
  lot?: string
  name?: string
}

export async function readMedicineCodes(id: string): Promise<MedicineCodes | null> {
  const m = await rows(database().from('medicines').select('id, household_id, code_system, product_code, lot, name').eq('id', id).maybeSingle())
  if (!m) return null
  return {
    id: m.id,
    householdId: m.household_id,
    codeSystem: m.code_system ?? undefined,
    productCode: m.product_code ?? undefined,
    lot: m.lot ?? undefined,
    name: m.name ?? undefined,
  }
}

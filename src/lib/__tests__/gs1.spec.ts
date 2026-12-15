import { describe, expect, it } from 'vitest'
import type { RecallNotice } from '../../../amplify/functions/shared/notice'
import { codeFromGtin, parseScan } from '../gs1'
import sample from '../sample-notice.json'

const notice = sample as RecallNotice
const GS = '\x1d'

describe('parseScan', () => {
  it('reads a raw GS1 DataMatrix: GTIN, expiry, lot ended by GS, serial', () => {
    expect(parseScan(`01003519918170171729053110PK25110035${GS}21SYNTH0001`)).toEqual({
      gtin: '00351991817017',
      expiry: '2029-05-31',
      lot: 'PK25110035',
      serial: 'SYNTH0001',
    })
  })

  it('reads the human-readable form with brackets, and a symbology prefix', () => {
    expect(parseScan(']d2(01)00351991817017(10)PK25110035(17)290500')).toEqual({ gtin: '00351991817017', lot: 'PK25110035', expiry: '2029-05' })
  })

  it('reads a UPC-A from a US bottle as a GTIN with no lot', () => {
    expect(parseScan('351991817017')).toEqual({ gtin: '00351991817017' })
  })

  it('refuses a GTIN whose check digit is wrong', () => {
    expect(parseScan('0100351991817018')).toBeNull()
  })

  it('refuses text that is not a GS1 code', () => {
    expect(parseScan('https://example.com')).toBeNull()
  })
})

describe('codeFromGtin', () => {
  it('finds the NDC inside a US GTIN and returns it as the notice writes it', () => {
    expect(codeFromGtin(notice, '00351991817017')).toBe('51991-817-01')
  })

  it('finds a related strength too, so the checker can say so', () => {
    expect(codeFromGtin(notice, '00351991818014')).toBe('51991-818-01')
  })

  it('returns null for a pack this notice does not name', () => {
    expect(codeFromGtin(notice, '00300930058011')).toBeNull()
  })

  it('EC-SCAN-001 a non-US EAN-13 that starts with 3, read from a real tube, is never taken for a US NDC', () => {
    const scan = parseScan('3337875761123')
    expect(scan).toEqual({ gtin: '03337875761123' })
    const sameDigits: RecallNotice = { ...notice, products: [{ system: 'NDC', code: '37875-761-12', normalised: '37875076112', productKey: '378750761' }] }
    expect(codeFromGtin(sameDigits, scan!.gtin)).toBeNull()
    expect(codeFromGtin(notice, scan!.gtin)).toBeNull()
  })
})

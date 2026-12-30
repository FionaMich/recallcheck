import { describe, expect, it } from 'vitest'
import type { RecallNotice } from '../../../amplify/functions/shared/notice'
import { checkPack } from '../pack'
import sample from '../sample-notice.json'

const notice = sample as RecallNotice

describe('checkPack, on the real D-0194-2027 notice', () => {
  it('says affected when the code and a listed lot match', () => {
    expect(checkPack(notice, '51991-817-01', 'PK25110035')).toBe('affected')
  })

  it('ignores case, spaces and dashes in the lot, as the Matcher does', () => {
    expect(checkPack(notice, ' 51991-817-01 ', 'pk2511-0035')).toBe('affected')
  })

  it('asks for the lot when the code matches and no lot was given', () => {
    expect(checkPack(notice, '51991-817-01', '')).toBe('check_lot')
  })

  it('says the lot is not listed when the product matches but the lot does not', () => {
    expect(checkPack(notice, '51991-817-01', 'PK25110099')).toBe('lot_not_listed')
  })

  it('flags another strength from the same firm as related, never as affected', () => {
    expect(checkPack(notice, '51991-818-01', 'PK25110035')).toBe('related_product')
  })

  it('says another product is not named', () => {
    expect(checkPack(notice, '00093-0058-01', 'PK25110035')).toBe('other_product')
  })

  it('refuses text that is not a product code', () => {
    expect(checkPack(notice, 'propranolol', 'PK25110035')).toBe('bad_code')
  })
})

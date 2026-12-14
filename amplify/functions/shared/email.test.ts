import { describe, expect, it } from 'vitest'
import { alertEmail, skipEmail } from './email'

const input = {
  title: 'Propranolol Hydrochloride',
  message: 'A recall names lot PK25110035. Speak to your pharmacist.',
  recallUrl: 'https://recallcheck.example/recall/abc?receipt=def',
  verifyUrl: 'https://recallcheck.example/verify/def',
}

describe('alertEmail', () => {
  it('links to the recall page and the receipt, in HTML and plain text', () => {
    const mail = alertEmail(input)
    expect(mail.html).toContain('href="https://recallcheck.example/recall/abc?receipt=def"')
    expect(mail.html).toContain('href="https://recallcheck.example/verify/def"')
    expect(mail.text).toContain('What to do: https://recallcheck.example/recall/abc?receipt=def')
    expect(mail.text).toContain('Check this alert is genuine: https://recallcheck.example/verify/def')
  })

  it('always ends with the pharmacist line and the synthetic label', () => {
    for (const body of [alertEmail(input).html, alertEmail(input).text]) {
      expect(body).toContain('Speak to your pharmacist')
      expect(body).toContain('Synthetic demo')
    }
  })

  it('escapes notice text, so a hostile title cannot inject markup', () => {
    const mail = alertEmail({ ...input, title: '<script>x</script>', message: 'a "b" & c' })
    expect(mail.html).not.toContain('<script>x')
    expect(mail.html).toContain('&lt;script&gt;x&lt;/script&gt;')
    expect(mail.html).toContain('a &quot;b&quot; &amp; c')
  })
})

describe('skipEmail', () => {
  const published = { message: 'A recall names lot PK25110035. Speak to your pharmacist.', messageStatus: 'published', owner: 'sub::user' }

  it('sends a published alert to a household that said yes', () => {
    expect(skipEmail(published, true)).toBeUndefined()
  })

  it('EC-NOTIFY-001 sends nothing when the household turned email off or never said yes', () => {
    expect(skipEmail(published, false)).toBe('email_off')
    expect(skipEmail(published, null)).toBe('email_off')
    expect(skipEmail(published, undefined)).toBe('email_off')
  })

  it('EC-NOTIFY-002 sends nothing for a message that is held, still drafting, or has no owner', () => {
    expect(skipEmail({ ...published, messageStatus: 'held_for_review' }, true)).toBe('nothing_to_send')
    expect(skipEmail({ ...published, messageStatus: 'drafting', message: null }, true)).toBe('nothing_to_send')
    expect(skipEmail({ ...published, owner: null }, true)).toBe('nothing_to_send')
    expect(skipEmail(null, true)).toBe('nothing_to_send')
  })
})

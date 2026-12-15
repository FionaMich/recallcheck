/**
 * The alert email, in the site's palette. Table layout and inline styles, because mail clients
 * ignore stylesheets. It carries what the alert already shows and two links: the recall page
 * (what to do) and the receipt (is this genuine). No name of a person and no medicine nickname.
 */
export interface AlertEmailInput {
  /** The notice title, such as "Propranolol Hydrochloride". */
  title: string
  /** The Writer's published message, already checked against the notice. */
  message: string
  recallUrl: string
  verifyUrl: string
}

/**
 * Why an alert is not emailed, or undefined when it should be. Only a published message goes out, and
 * only to a household that said yes: a preference never set counts as no.
 */
export function skipEmail(
  alert: { message?: string | null; messageStatus?: string | null; owner?: string | null } | null | undefined,
  emailAlerts: boolean | null | undefined,
): 'nothing_to_send' | 'email_off' | undefined {
  if (!alert?.message || alert.messageStatus !== 'published' || !alert.owner) return 'nothing_to_send'
  if (emailAlerts !== true) return 'email_off'
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function alertEmail(i: AlertEmailInput): { subject: string; html: string; text: string } {
  const subject = `Recall: ${i.title} names one of your packs`
  const text = [
    `A recall notice names one of the packs you watch: ${i.title}.`,
    '',
    i.message,
    '',
    `What to do: ${i.recallUrl}`,
    `Check this alert is genuine: ${i.verifyUrl}`,
    '',
    'RecallCheck never tells you to stop or change a medicine. Speak to your pharmacist.',
    'Synthetic demo: every household and alert in RecallCheck is invented.',
  ].join('\n')

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#0b0d12">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #0b0d12">
<tr><td style="background:#2b3bff;color:#ffffff;padding:14px 24px;font:700 15px/1 Arial,Helvetica,sans-serif;letter-spacing:.04em;text-transform:uppercase">RecallCheck</td></tr>
<tr><td style="padding:28px 24px 8px">
<p style="margin:0 0 10px;font:600 11px/1.4 'Courier New',monospace;letter-spacing:.06em;text-transform:uppercase;color:#d92d26">Recall alert</p>
<h1 style="margin:0 0 16px;font:800 24px/1.15 Arial,Helvetica,sans-serif">${esc(i.title)} names one of your packs</h1>
<p style="margin:0 0 20px;font:16px/1.55 Arial,Helvetica,sans-serif;color:#4b5260">${esc(i.message)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#0b0d12">
<a href="${esc(i.recallUrl)}" style="display:inline-block;padding:14px 20px;color:#ffffff;text-decoration:none;font:600 13px/1 'Courier New',monospace;letter-spacing:.05em;text-transform:uppercase">What to do &rarr;</a>
</td></tr></table>
<p style="margin:18px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif"><a href="${esc(i.verifyUrl)}" style="color:#1f2bd1">Check this alert is genuine</a>: every alert carries a receipt signed in AWS KMS.</p>
</td></tr>
<tr><td style="padding:24px;border-top:1px solid #d5d8de;font:12px/1.5 Arial,Helvetica,sans-serif;color:#4b5260">
RecallCheck never tells you to stop or change a medicine. Speak to your pharmacist.<br>Synthetic demo: every household and alert in RecallCheck is invented.
</td></tr>
</table>
</td></tr></table>
</body></html>`
  return { subject, html, text }
}

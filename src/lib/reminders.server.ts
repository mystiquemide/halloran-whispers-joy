import { londonParts, londonToUtc } from './slots'
import { sendTemplateEmail } from './email-templates/send-email'

// Server-only. Shared by the owner button and the scheduled send.

const APPLIANCE: Record<string, string> = {
  washing_machine: 'washing machine',
  dishwasher: 'dishwasher',
  oven: 'oven',
  tumble_dryer: 'tumble dryer',
  other: 'appliance',
}

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const dayFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

export interface ReminderRunResult {
  date: string
  due: number
  sent: number
  failed: number
  suppressed: number
  noEmail: number
}

/**
 * Sends the evening-before reminder for every approved booking that starts
 * tomorrow (Europe/London) and has no email_reminder_sent_at yet. Safe to
 * re-run: sent rows are timestamped and skipped.
 */
export async function sendTomorrowReminders(admin: any, siteUrl: string): Promise<ReminderRunResult> {
  const now = new Date()
  const today = londonParts(now)
  const tomorrowDate = new Date(Date.UTC(today.y, today.m - 1, today.d + 1))
  const key = tomorrowDate.toISOString().slice(0, 10)
  const [y, m, d] = key.split('-').map(Number) as [number, number, number]
  const from = londonToUtc(y, m, d, 0)
  const to = londonToUtc(y, m, d, 24 * 60)

  const { data: bookings, error } = await admin
    .from('bookings')
    .select('id, request_id, start_at, end_at')
    .gte('start_at', from.toISOString())
    .lt('start_at', to.toISOString())
    .is('email_reminder_sent_at', null)
    .order('start_at')
  if (error) throw new Error(error.message)

  const result: ReminderRunResult = { date: key, due: 0, sent: 0, failed: 0, suppressed: 0, noEmail: 0 }
  const list = bookings ?? []
  if (!list.length) return result

  const ids = list.map((b: any) => b.request_id)
  const { data: reqs } = await admin
    .from('requests')
    .select('id, customer_name, email, postcode, appliance_hint, status')
    .in('id', ids)
  const reqMap = new Map<string, any>((reqs ?? []).map((r: any) => [r.id, r]))

  const { data: tokens } = await admin.from('requests').select('id, public_token').in('id', ids)
  const tokenMap = new Map<string, string>((tokens ?? []).map((r: any) => [r.id, r.public_token]))

  for (const b of list) {
    const q = reqMap.get(b.request_id)
    if (!q || q.status !== 'approved') continue
    result.due += 1
    if (!q.email) {
      result.noEmail += 1
      continue
    }

    const start = new Date(b.start_at)
    const end = new Date(b.end_at)
    const token = tokenMap.get(b.request_id)
    try {
      const send = await sendTemplateEmail('booking-reminder', q.email, {
        templateData: {
          firstName: (q.customer_name ?? '').split(' ')[0] || 'there',
          dayLabel: `tomorrow, ${dayFmt.format(start)}`,
          timeLabel: `${timeFmt.format(start)} to ${timeFmt.format(end)}`,
          appliance: APPLIANCE[q.appliance_hint] ?? 'appliance',
          postcode: q.postcode ?? '',
          statusUrl: token ? `${siteUrl}/r/${token}` : '',
        },
        idempotencyKey: `booking-reminder-${b.id}`,
      })
      if (send.sent) {
        result.sent += 1
        const { error: upErr } = await admin
          .from('bookings')
          .update({ email_reminder_sent_at: new Date().toISOString() })
          .eq('id', b.id)
        if (upErr) console.error('reminder timestamp failed', b.id, upErr.message)
      } else {
        result.suppressed += 1
      }
    } catch (err) {
      result.failed += 1
      console.error('reminder send failed', b.id, err instanceof Error ? err.message : err)
    }
  }
  return result
}

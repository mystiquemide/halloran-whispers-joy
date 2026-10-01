import { createFileRoute } from '@tanstack/react-router'
import { timingSafeEqual } from 'crypto'

// Scheduled daily (18:00 UK time) by the database cron job. Also safe to
// trigger manually with the token. Verifies the caller before doing anything:
// the token lives in the cron_tokens table, readable only by the backend.
export const Route = createFileRoute('/api/public/cron/send-reminders')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const got = request.headers.get('authorization') ?? ''
        if (!got.startsWith('Bearer ')) return new Response('Invalid signature', { status: 401 })

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
        const { data: row } = await (supabaseAdmin as any)
          .from('cron_tokens')
          .select('token')
          .eq('name', 'send-reminders')
          .maybeSingle()
        if (!row?.token) return new Response('Server configuration error', { status: 500 })

        const a = Buffer.from(got.slice(7))
        const b = Buffer.from(row.token)
        if (a.length !== b.length || !timingSafeEqual(a, b)) {
          return new Response('Invalid signature', { status: 401 })
        }

        const { sendTomorrowReminders } = await import('@/lib/reminders.server')
        const siteUrl = process.env['VITE_SITE_URL'] ?? new URL(request.url).origin
        const result = await sendTomorrowReminders(supabaseAdmin, siteUrl)
        return Response.json(result)
      },
    },
  },
})

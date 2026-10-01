import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware'

async function assertOwner(supabase: any) {
  const { data, error } = await supabase.rpc('is_owner')
  if (error || data !== true) throw new Error("This account can't open Sam's tools.")
}

/** Owner-only backup button: sends tomorrow's email reminders now. */
export const sendRemindersNow = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({}).passthrough().parse(data ?? {}))
  .handler(async ({ context }) => {
    await assertOwner(context.supabase)
    const { supabaseAdmin: admin } = await import('@/integrations/supabase/client.server')
    const { sendTomorrowReminders } = await import('./reminders.server')
    const { getRequest } = await import('@tanstack/react-start/server')
    const siteUrl = process.env['VITE_SITE_URL'] ?? new URL(getRequest().url).origin
    return sendTomorrowReminders(admin, siteUrl)
  })

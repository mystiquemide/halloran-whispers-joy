<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Public and owner headers live in one AppShell rendered by __root; it picks the header from the pathname. Why: one place for chrome across all routes.
- Anonymous visitors get no direct table or storage access; every customer action goes through server functions using the admin client. Why: customers never sign in, so RLS is owner-only.
- The AI job read runs as separate server steps (start, voice, video, plate) so the customer sees real progress; read confidence is always decided on the server, never by the model. Why: honest progress and injection-proof confidence.
- Slot proposals come from a pure, unit-tested engine; the final slot claim goes through one locked database function. Why: no double bookings and testable rules.
- Owner actions are server functions that verify is_owner first; bookings have one row per request (unique index) so approve is idempotent. Why: safe double clicks and owner-only writes.
- North cutoff is returned once with slot-list metadata, not repeated in each slot reason. Why: the same location rule should appear once above the choices.
- The no-login Sam's view (/r/{token}/sam) authorises by public_token and calls the same shared approve/decline/detail cores as the owner inbox, capped at 5 actions per request. Why: identical booking behaviour without a second code path.
- Visitor rate limits go through one locked database counter (rate_limits table + hit_rate_limit function, service role only) keyed by a SHA-256 of the visitor IP, with sliding windows per visitor and a UTC-day global AI cap. Why: limits survive stateless workers and raw IPs are never stored.

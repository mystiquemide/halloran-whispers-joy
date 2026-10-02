import { getRequestHeader } from "@tanstack/react-start/server";

export const MSG_REQUESTS = "You've sent a few requests already. Try again in an hour, or message Sam on WhatsApp.";
export const MSG_READS = "Too many reads in a short time. Try again in a few minutes.";
export const MSG_TRIES = "Too many tries. Wait a minute and try again.";

const HOUR = 3600;
export const DAY = 86400;

/** SHA-256 of the visitor IP (cf-connecting-ip, then first x-forwarded-for). Raw IPs are never stored. */
export async function visitorKey() {
  const ip =
    getRequestHeader("cf-connecting-ip")?.trim() ||
    getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Counts one hit; returns false when over the limit. Fails open if the counter is unreachable. */
export async function hit(key: string, windowSeconds: number, max: number) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await (supabaseAdmin as any).rpc("hit_rate_limit", {
    p_key: key,
    p_window_seconds: windowSeconds,
    p_max: max,
  });
  if (error) {
    console.error("rate limit check failed", key.split(":")[0], error.message);
    return true;
  }
  return data === true;
}

/** Per-IP limit for one action; throws the given message when exceeded. */
export async function limitIp(action: string, max: number, message: string, windowSeconds = HOUR) {
  const ip = await visitorKey();
  if (!(await hit(`${action}:${windowSeconds}:${ip}`, windowSeconds, max))) throw new Error(message);
}

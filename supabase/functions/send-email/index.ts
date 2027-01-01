/**
 * send-email Edge Function — disabled.
 * The app sends email through lib/email.ts (Resend). This endpoint accepted arbitrary
 * recipient/subject/html from any valid project JWT (including the public anon key),
 * so it now only answers 410. Remove it with: supabase functions delete send-email
 */
Deno.serve(() =>
  new Response(JSON.stringify({ error: 'gone' }), {
    status: 410,
    headers: { 'Content-Type': 'application/json' },
  }),
);

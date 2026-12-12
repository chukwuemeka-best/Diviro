// Public settings. The key below is the PUBLIC "anon" key: it is designed to be visible in the browser.
// Never put the service_role key, Paystack secret key or Backblaze keys in this repository.
export const CFG = {
  URL: 'https://ejxfektnwyzqfckqvhat.supabase.co',
  KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVqeGZla3Rud3l6cWZja3F2aGF0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYzNjM3ODcsImV4cCI6MjExMTkzOTc4N30.hyX8npYYqgkYOMb9BEX2ORjDxpFvKK9Zw-7KMjxPabM',
  VAPID_PUBLIC: 'BAIkaCw6Zm9gRYVyxKsPCW5O5KHwdcaoro4YGm6mZK9MmTcSEkMM6nF6HjV3MUiOM4dfB-2V4KnVSI9kHO3vRx8', // public notification key (safe to show)
  SUPPORT_PHONE: '', // shown in the app footer when filled in, e.g. '0803 000 0000'
  SUPPORT_EMAIL: 'contact.diviro@gmail.com', // official DIVIRO support inbox
};

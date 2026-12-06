# DIVIRO: how to put it online

Do these steps in order. Nothing here needs coding.

## 1. Put the website online (GitHub Pages)
1. On GitHub, open the **Diviro** repository, then **Settings**, then **Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**. Branch: **main**, folder: **/ (root)**. Save.
3. After a minute GitHub shows your address, for example `https://chukwuemeka-best.github.io/Diviro/`. Write it down. This is your **site address**.
4. Later you can attach your own domain in the same Pages screen.

## 2. Backblaze B2 (file storage, optional for now)
Files are kept in Supabase Storage (free 1 GB in total) until you add the Backblaze keys below. New uploads move to Backblaze as soon as all five `B2_` secrets exist. Files uploaded before that stay where they are and keep working.

1. Sign up at backblaze.com, open **B2 Cloud Storage**, then **Buckets**, then **Create a Bucket**.
   - Name: for example `diviro-files`. Files in bucket: **Private**. Encryption: on.
2. Open **Application Keys**, then **Add a New Application Key**.
   - Limit it to your bucket. Access: **Read and Write**. Copy the **keyID** and the **applicationKey** now. The key is shown only once.
3. Open your bucket and note the **Endpoint** (it looks like `s3.us-west-004.backblazeb2.com`) and the **region** (the `us-west-004` part).
4. Allow the website to talk to the bucket (CORS). In the bucket page choose **CORS Rules**, then **Share everything in this bucket with every origin**, or better use the file `tools/b2-cors.json`: replace `REPLACE-WITH-YOUR-SITE-ADDRESS` with your site address (for example `https://chukwuemeka-best.github.io`, no slash at the end and no folder name), then apply it with the B2 command line tool (`b2 bucket update --cors-rules "$(cat tools/b2-cors.json)" diviro-files allPrivate`).

## 3. Supabase secrets (the private keys)
Open Supabase, then your **Diviro.edu** project, then **Edge Functions**, then **Secrets**. Add these (names must match exactly):

| Name | Value |
| --- | --- |
| `B2_KEY_ID` | the Backblaze keyID |
| `B2_APP_KEY` | the Backblaze applicationKey |
| `B2_BUCKET` | your bucket name |
| `B2_ENDPOINT` | the endpoint, for example `s3.us-west-004.backblazeb2.com` |
| `B2_REGION` | the region, for example `us-west-004` |
| `SITE_URL` | your site address, for example `https://chukwuemeka-best.github.io/Diviro/` |
| `PAYSTACK_SECRET_KEY` | Paystack secret key (use the **test** key first) |

Never put these in GitHub or in any file.

## 4. Paystack (payments)
1. Create a Paystack account. Finish the business verification (needed to receive money).
2. In Paystack open **Settings**, then **API Keys & Webhooks**. Copy the **secret key** into the `PAYSTACK_SECRET_KEY` secret above.
3. In the same screen set the **Webhook URL** to:
   `https://ejxfektnwyzqfckqvhat.supabase.co/functions/v1/paystack-webhook`
4. Test with the Paystack **test** key and a test card before you switch to the live key.

## 5. Sign-in settings (Supabase, Authentication)
1. **URL Configuration**: set **Site URL** to your site address. Under **Redirect URLs** add the same address.
2. **Emails**: Supabase's built-in email sender is very limited (only a few emails an hour). Before real schools join, open **Authentication, SMTP Settings** and connect a sender such as Resend or Brevo.
3. **Google sign-in** (optional): Authentication, Providers, Google. Create a Google OAuth client and paste its ID and secret. Add the callback address Supabase shows you.

## 6. Make yourself the DIVIRO owner
1. Open your site, create your own account (**Create account**), and finish the school step with any test school or skip.
2. In Supabase open **SQL Editor** and run (use your own email):
   ```sql
   insert into platform_owners (user_id)
   select id from auth.users where email = 'YOUR-EMAIL-HERE';
   ```
3. Sign out and in again. You now see **DIVIRO console** in the menu.

## 7. Your contact details in the app
Open `js/config.js` on GitHub, press the pencil icon, and fill `SUPPORT_PHONE` and `SUPPORT_EMAIL`. Commit.

## 8. Keep the free Supabase project awake
On GitHub open **Settings, Secrets and variables, Actions, New repository secret**. Name: `SUPABASE_ANON_KEY`. Value: the long key after `KEY:` in `js/config.js`. The workflow in `.github/workflows/keepalive.yml` then pings the database twice a week.

## 9. Check that everything works
Open `your-site-address/#/diagnose`. Every line should say OK. "File storage" and "Online payment" say **Not set up yet** until steps 2 to 4 are done.

## Before real schools pay
- Have a lawyer read the Terms and Privacy pages in `js/auth.js` (they are plain drafts).
- Register the business and finish Paystack verification.
- The free Supabase plan has **no backups**. Export schools' data from the Plan page regularly, or move to the paid Supabase plan when you have paying schools. The database setup is saved in `supabase/migrations`.

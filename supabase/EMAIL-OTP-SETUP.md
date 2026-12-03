# WELLCOME email verification and password recovery

WELLCOME now uses Supabase email links for account confirmation and password recovery. Passwordless email-code sign-in has been removed from the login screen to avoid the unreliable code flow. Normal sign-in remains email + password.

## 1. Allow the app to receive email redirects

In Supabase Dashboard, open **Authentication → URL Configuration**. Add the exact app URL to **Redirect URLs**. The currently confirmed local development URL is:

```text
http://localhost:7700/wellcome-phase5/source/index.html
```

If the app is later hosted at a different URL, add that exact hosted URL as well. Do not replace it with an assumed domain.

## 2. Confirm signup email template

Open **Authentication → Email Templates → Confirm signup**. Keep the standard confirmation link using `{{ .ConfirmationURL }}`. WELLCOME passes the current app URL as the redirect destination, so after the user clicks the link, Supabase should return them to the app.

## 3. Password recovery email template

Open **Authentication → Email Templates → Reset Password**. Keep the standard recovery link using `{{ .ConfirmationURL }}`. From the WELLCOME login screen, the user enters their account email and chooses **Forgot password?**. The link returns to the app, where the user can set a new password.

## 4. Test the full flow

1. Create a test account and check that its confirmation email arrives.
2. Open the confirmation link on the same device/browser where WELLCOME is running.
3. Confirm that the app opens and the verified session enters the workspace.
4. Sign out, choose **Forgot password?**, and request a reset link.
5. Open the reset link and set a new password.
6. Sign in with the new password.

If Supabase reports a redirect URL error, check that the exact URL in the browser address bar is listed under **Redirect URLs**. Email delivery and redirect behavior still require a live test in the Supabase project.

## Getting emails into the inbox instead of spam
Supabase's built-in sender is shared and often lands in spam. To fix it: Supabase Dashboard -> Authentication -> SMTP Settings -> enable Custom SMTP (Resend, Brevo, Mailgun, etc.), send from an address on a domain you own, and add the SPF, DKIM and DMARC DNS records your provider gives you. Keep the email subject and body short and plain.

# Connect EcoPulse to Supabase

Supabase provides email/password sign-in and stores each member's reports in their account. Sign in with the same account on each device to load the reports there.

## 1. Create a Supabase project

Create a project at [supabase.com](https://supabase.com). In the project dashboard, open **Project Settings → API** (or **API Keys**) and copy the **Project URL** and the browser-safe **publishable key** (older projects may call this the `anon` key). Never use or publish a `service_role` or secret key in this website.

## 2. Set the website keys

Open `supabase-config.js` and replace the two placeholder values with your Project URL and publishable key. These values are meant to be used in browser code; database security comes from the SQL policies in the next step.

## 3. Create the profile and private reports tables

In Supabase, open **SQL Editor → New query**. Paste all of `supabase-setup.sql` and run it. It creates account profiles, private reports, an opt-in public posts table, and the public photo bucket. Row-level security keeps private reports account-only, makes public posts/photos visible to anyone, and lets signed-in members upload and delete only their own photos/posts. Re-running the setup refreshes the app policies.

## 4. Allow the deployed website in Auth

In Supabase, open **Authentication → URL Configuration**. Set the site URL to `https://ecoplusng.vercel.app` and add that same address to the allowed redirect URLs. Keep email confirmation enabled so new users verify they own their email address.

## 5. Publish the updates

Upload the changed `index.html`, `auth.js`, `feature.js`, and `data.js`, plus the new `supabase-config.js` and `supabase-setup.sql`, to the GitHub repository. Vercel will redeploy after the commit. The SQL file and setup guide are for setup; they do not need to be deployed as website pages.

After deployment, create an account from the site, confirm the email, and sign in with that same email and password on your phone and computer. Existing accounts from the old local-only version are not transferred automatically; create a new account in the updated site.

## Current limits

Reports are private to each account and sync across its devices. Members can separately opt in to publish a post; public posts and photos are visible to anyone on the internet. Photos are resized and re-encoded in the browser before upload to remove embedded image metadata. Video uploads, reactions, post review tools, leaderboards, and sponsored rewards are not connected. Do not post identifying details or photos of people without their permission. Rewards require sponsors and server-side verification.

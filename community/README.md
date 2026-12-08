# Crate-Digger Community: the online part

This folder is the small online service behind **Community packs** in Crate-Digger. It
runs on **Cloudflare** (a Worker, with R2 storage for the packs and a D1 database for the
list of packs, invite codes and reports) and emails you through **Resend**.

Only the person who runs Community needs these accounts. People digging packs need
nothing, and uploaders only need the invite code you give them.

## What it costs

At the start, nothing: everything below fits in the free plans.

- **Cloudflare Workers**: 100,000 requests a day free. Each sound someone plays is one or
  two requests.
- **Cloudflare R2** (the packs): 10 GB stored free, then about $0.015 per GB a month.
  Downloads are free, however many there are. Turning R2 on asks for a card, even on the
  free plan.
- **Cloudflare D1** (the list): free at this size.
- **Resend** (emails): 3,000 emails a month free.

## Setting it up (once)

Commands run in Terminal, inside this `community` folder, with the Node that's in
`../.tools` (Claude sets that up and can run the commands that don't need your login).

1. **Make a free Cloudflare account** at cloudflare.com. In its dashboard, open
   **R2 Object Storage** and turn it on (it asks for a card; the free amount isn't charged).
2. **Log this Mac in to Cloudflare** (you do this one, in a browser window it opens):

       npx wrangler login

3. **Make the storage and the database**:

       npx wrangler r2 bucket create crate-digger-packs
       npx wrangler d1 create crate-digger-community

   The second command prints a `database_id`. Put it in `wrangler.toml` in place of
   `REPLACE-AT-SETUP`. Then set up the database's tables:

       npx wrangler d1 migrations apply crate-digger-community --remote

4. **Make a free Resend account** at resend.com, with the email address you want the
   "new pack" emails to go to. In Resend, make an **API key** (Sending access is enough).
5. **Give the service its three secrets** (each command asks you to paste the value; they
   are kept by Cloudflare, never written in these files):

       npx wrangler secret put RESEND_API_KEY     # the key from Resend
       npx wrangler secret put ADMIN_EMAIL        # the email address of your Resend account
       npx wrangler secret put ADMIN_KEY          # a long password you make up: your reviewer key

   Without a domain of your own, Resend only sends to your own Resend address, which is
   all this needs.
6. **Put it online**:

       npx wrangler deploy

   It prints the service's address, like `https://crate-digger-community.NAME.workers.dev`.
   That address goes into `COMMUNITY_URL` at the top of `js/community.js`, then rebuild
   the Mac app, the Live device and the plugin so they all show Community.
7. In Crate-Digger, open **Settings** and paste your reviewer key (the `ADMIN_KEY`) into
   **Community reviewer key**. **Community › Review** now lets you make invite codes.

## Day to day

- **Inviting someone**: Community › Review › type their producer name › **Make invite code**,
  and send them the code. **Turn off** stops a code working (their live packs stay).
- **A new pack**: you get an email. Community › Review › **Listen**, then **Approve** or
  **Reject** (with a short note; the uploader sees it on their Upload screen).
- **A report**: you get an email. Community › Review › Reports: **Pause pack** takes it out
  of everyone's view until you put it live again.

## Changing the service

`src/worker.js` is the whole service. `migrations/` holds the database's tables (add a new
numbered file to change them, then run the migrations command again). To try changes on
your own Mac without touching the real one:

    npx wrangler d1 migrations apply crate-digger-community --local
    npx wrangler dev --port 8787

then, in Crate-Digger's browser version, run `localStorage.communityUrl = 'http://127.0.0.1:8787'`
in the console and reload. With `ADMIN_KEY=...` in a `.dev.vars` file here, that test copy
has a reviewer key too, and emails are written to the Terminal instead of sent.
`npx wrangler deploy` puts your changes online.

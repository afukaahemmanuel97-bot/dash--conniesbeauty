# Connie's Beauty_Gh - setup on Vercel

## What to upload
Upload the WHOLE folder to your Vercel project and redeploy. It must include the `api` folder:

    index.html  style.css  script.js  config.js  submissions.js
    dashboard.html  dashboard.css  dashboard.js
    api/submissions.js

- Applicants use your site link.
- The CEO opens the same link and clicks the **Dashboard** tab (or `/dashboard.html`) and enters the PIN.

## Make the dashboard show on EVERY device (one-time, free, about 3 minutes)

1. In Vercel open your project, then **Storage** > **Create Database** (or **Marketplace**) > **Upstash Redis** > pick the free plan > connect it to this project.
   Vercel adds the connection settings for you.
2. Go to **Settings > Environment Variables** and add:
   - Name: `DASHBOARD_PIN`  Value: the PIN the CEO will type (choose your own, not 1234)
3. Go to **Deployments**, open the latest one, click **Redeploy**.

That's it. Submit a test form on a phone, then open the Dashboard on a computer: it appears there.

## Good to know
- The PIN is set in Vercel (`DASHBOARD_PIN`). If you forget to set it, it is 1234.
- The applicant photo (small copy) is saved and shows on the dashboard on every device.
- The dashboard refreshes by itself every 20 seconds. Use **Refresh** to update at once.
- This version does not send an email. The CEO sees new applications on the dashboard,
  and the applicant can still send the PDF by WhatsApp or Email. If you also want an
  automatic email for every new application, tell me and I will add it.
- If the dashboard says "Online storage is not set up yet", step 1 or step 3 above was missed.
- apps-script.gs (Google Sheets) is optional and only needed if you prefer Google Sheets
  instead of the Vercel database. In that case, paste its Web App URL into `CLOUD_URL` in config.js.

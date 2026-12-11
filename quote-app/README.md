# Triple SR Quotes & Invoices

Double-click `Triple-SR-Quotes.html` and use it in Chrome. It works offline.

Documents are saved in the browser on this computer only. Use Saved > Download backup regularly.

After editing anything in `src/`, rebuild with `python3 quote-app/build.py`.

The online copy is at `/admin` on the website. Rebuild, then commit `triplesr-website/src/admin/app.generated.ts`.
It needs the `ADMIN_PASSWORD` env var (12+ characters) in Vercel. With an Upstash Redis database connected, devices share documents; without it each keeps its own.

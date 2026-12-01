# Airtel Payment Receipt

The Node service creates short receipt URLs and stores each receipt as a JSON file. No database is required, and the app does not expire or automatically delete receipt files. Set `RECEIPTS_DIR` to choose where receipt files are written; by default they are stored in `data/receipts` beside the app.

The generator is protected by HTTP Basic Authentication. Set `ADMIN_PASSWORD` to a strong private password in the service's environment settings; enter username `admin` and that password when prompted. Public `/r/<id>` receipt links do not require admin authentication.

## Deploy on Render

1. Create a **Web Service** from this repository (a Static Site cannot run the API).
2. Use `npm ci` as the build command and `npm start` as the start command.
3. Add `ADMIN_PASSWORD` with a strong private password in the service's environment settings.
4. For receipt files to survive service restarts and redeploys, attach a Render persistent disk mounted at `/var/data`, then set `RECEIPTS_DIR` to `/var/data/receipts`.
5. Deploy the service. No database or `DATABASE_URL` setting is needed.

With a persistent disk, receipt files remain available until the files or disk are removed. Without one, Render's filesystem is temporary and receipt links can stop working after a restart or redeploy. New links look like `https://your-service.onrender.com/r/AbCdEf123456`. Existing links containing `#receipt=` continue to work.

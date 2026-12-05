# Family dashboard on the Mac mini

The primary dashboard is at `https://192.168.1.62:7782/panel`. The Surface needs the dashboard's local certificate installed for HTTPS and microphone access. The Desktop's **Family Dashboard** shortcut opens this project.

From this folder, rebuild and restart the primary dashboard with:

```sh
docker compose -p family-dashboardv2-preview -f compose.preview.yml up -d --build
```

The project and container retain their original `preview` names so existing configuration continues to work. The persistent database, integration settings, and TLS files are in `var/family-migration`; keep that directory private and back it up. The gitignored `.env` file stores the home's weather coordinates and should also be backed up privately. The Hermes gateway, voice bridge, and Home Assistant relay also run as Mac launch agents.

The former dashboard remains in `~/Desktop/family-command-center`. Its address on port 8888 redirects to the primary dashboard, while `/admin` remains available for the old data. Its database is in that project's `data` folder. To restore the old home page, remove `PRIMARY_DASHBOARD_URL` from its Compose environment and restart that Compose service. Do not delete either data directory when cleaning up containers.

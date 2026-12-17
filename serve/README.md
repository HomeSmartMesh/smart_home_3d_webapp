# Home API deployment (branch `home-api`)

This branch serves the viewer on Silent at http://10.0.0.91:8093/ and reads the home from the Silent Home API instead of the Hue bridge and MQTT. The browser needs no Hue button pairing and no websocket broker.

- `home3d_server.py` serves the viewer files and forwards only `GET /api/home/v1/state`, `/events`, `/commands/<id>` and `POST /api/home/v1/lighting/commands` to the Home API at `127.0.0.1:8077`. It refuses commands whose `Origin` is not the viewer's own.
- `home-3d.service` runs it as a user service of `wass`.
- `deploy-silent.sh [host]` copies the viewer files to `~/apps/home-3d/site` (keeping the previous copy as `site.old`), installs the unit and restarts it.

`config.js` → `home_api` maps the model's heater topics to API heating rooms and the floor objects to API climate rooms. Model lights map to API lights by name, ignoring case. A model light group maps to the API group with the same lights, otherwise to the room holding them.

Rollback: `systemctl --user disable --now home-3d.service; rm ~/.config/systemd/user/home-3d.service; systemctl --user daemon-reload; rm -rf ~/apps/home-3d`, then remove the Home 3D entry from `~/apps/silent-dashboard/site/index.html`.

The `master` branch keeps the original browser Hue and MQTT clients for the public GitHub Pages demo.

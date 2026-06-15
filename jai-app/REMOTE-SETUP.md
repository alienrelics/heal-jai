# ฮีลใจ — Phone Access Setup (Tailscale + PWA)

The PC runs the server; the phone is a client over a private Tailscale network.
Nothing is exposed to the public internet.

## One-time, on the PC
1. Install Tailscale: https://tailscale.com/download/windows — sign in.
2. Make sure ฮีลใจ is running (start-jai.bat / desktop shortcut). It listens on 127.0.0.1:7333.
3. In a terminal, expose it over HTTPS on your tailnet:
   tailscale serve --bg 7333
   This prints an https URL like  https://<your-pc>.<tailnet>.ts.net
   (HTTPS is required — phones will not install a PWA or cache the offline page over plain http.)
4. Keep the PC awake: Settings > Power > Screen and sleep > "When plugged in, put my device to sleep" = Never.
   Also set ฮีลใจ to start on boot (Task Scheduler or a Startup shortcut to start-jai.bat).

## One-time, on her phone
1. Install Tailscale, sign in to the SAME account, so the phone joins the tailnet.
2. Get her deep link. In the server console (jai-server.log) it prints:
     example deep link: /app?profile=example&k=<TOKEN>
   Her full URL = the https tailnet URL + that path, e.g.
     https://<your-pc>.<tailnet>.ts.net/app?profile=example&k=<TOKEN>
3. Open that URL in her phone browser:
   - iPhone (Safari): Share > Add to Home Screen.
   - Android (Chrome): menu > Add to Home screen / Install app.
4. Launch from the home-screen icon — it opens full-screen, already signed in to her profile.

## Notes
- The deep link contains her token = it is a password. Only share it with her, over the tailnet.
- If the PC is asleep/off, her app shows a crisis-numbers page (1323 / 1669) instead of failing silently.
- Rotate a token: delete profiles/<id>/.access-token, restart the server, reinstall the app from the new link.
- Your own desktop use is unchanged — the local shortcut needs no token.

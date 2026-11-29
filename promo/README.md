# Promo video (فيديو تعريفي للإدارة العليا)
Recorded from the **real program** (index.html + app.js), not mock-ups:
- `promo.html` + `director.js`: the video page. The right column lists each point (highlighted in gold while it plays);
  the left side is the real program in a desktop frame (and real phone frames for the buffet-staff app and live sync).
  `director.js` drives the program on a fixed timeline (clicks, typing, camera zoom) and seeds realistic demo data
  (current-cycle issues per floor with the real staff names, asset counts, the staff list with the substitute).
- `fakefs.js`: in-memory stand-in for Firestore shared by the frames. The real Firebase SDK is blocked while recording,
  so nothing touches the real cloud workspace.
- `mobile.html` + `director_m.js`: the **portrait version for phones** (1080x1920). One big screen at a time: the program's
  phone layout (manager phone / buffet-staff phone) at 2.6x, and the computer zoomed in for the live-sync part; the current
  point is shown large at the top. Record with `PAGE=mobile.html node promo/render.js video 30 out_silent.mp4`.
- `render.js`: Playwright frame-by-frame recorder. From the repo root, with `python3 -m http.server 8765` running there:
  `node promo/render.js video 30 out_silent.mp4` (or `preview 1 frames_dir [from] [to]` for a quick check).
- `music.py`: original background music synthesised in numpy (`python3 promo/music.py <seconds> music.wav`),
  then `ffmpeg -i music.wav -af loudnorm=I=-18:TP=-1.5 ...` and mux with the silent video.
- No links, URLs or QR codes appear in the video (the facilities manager asked for that). The finished MP4 is not
  kept in this public repo; it was sent to the facilities manager directly.

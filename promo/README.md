# Promo video (فيديو تعريفي للإدارة العليا)
- `Facility_Manager_Promo.mp4`: 1920x1080, 91 s, no audio. Online: https://consultancygroup-eg.github.io/promo/Facility_Manager_Promo.mp4
- Source: `promo.html` (scenes driven by CSS animations; `seek(t)` sets the time). Needs `../assets/lucide.js` and `../assets/pwa_icon_192.png`.
- Re-render: `node render.js` from this folder (Playwright screenshots each frame → ffmpeg).

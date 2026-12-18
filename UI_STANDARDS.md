# UI standards (flowbee.io · DM Automation)

Keep every screen professional, neat and consistent with the flowbee.io theme.

**Popups & feedback**
- Never use browser `alert()` / `confirm()` / `prompt()`. Use `ask({...})` (confirm/info dialog) and `toast(msg, type)` in `public/app.js`.
- Destructive actions (delete, disconnect) always use a `danger` confirm dialog that names the item and says what happens.
- Every successful action shows a short toast; failures show an `error` toast with a human message (no raw error codes).
- Forms open in the modal sheet: title + ✕ close, Esc and backdrop click close, primary action stays visible in a sticky footer, first field is focused.
- Popups: white card, 2px black outline, hard black offset shadow, 24px radius; mobile: full-width, scrollable body.

**Look**
- Brand yellow `#FFC931`, ink `#111`, accent green `#23D466`, Poppins. Pill buttons: black outline + hard shadow.
- Layout follows the AutoDM pattern: dark sidebar, white rounded panel, pill tabs, empty states with illustration + one clear action.

**Quality bar**
- Check desktop (1440) and mobile (390) before shipping; no console errors; keyboard-accessible (focus rings, Esc).

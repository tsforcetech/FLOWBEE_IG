const { createApp, refreshTokens } = require('./app');
const port = Number(process.env.PORT) || 8787;
for (const k of ['IG_APP_ID', 'IG_APP_SECRET', 'IG_VERIFY_TOKEN', 'API_URL', 'APP_URL']) if (!process.env[k]) console.warn(`WARNING: ${k} is not set (see .env.example)`);
createApp().listen(port, () => console.log(`flowbee server listening on :${port}`));
refreshTokens().catch(console.error);
setInterval(() => refreshTokens().catch(console.error), 12 * 36e5); // twice a day

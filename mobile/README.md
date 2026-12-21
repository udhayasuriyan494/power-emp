# Android app

Capacitor wrapper that loads the live site (`server.url` in `capacitor.config.json`), so web updates reach the app without a rebuild. Its main benefit is that **Exit** on the back-button prompt really quits the app.

```bash
cd mobile
npm install
npx cap sync android
npx cap open android   # build / run from Android Studio (needs the Android SDK)
```

Change `server.url` if the site moves.

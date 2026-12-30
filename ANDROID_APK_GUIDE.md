# IKtunes — Android APK Build Guide

IKtunes is now fully Android-ready with **PNG app icons (`192×192`, `512×512`, and maskable)**, **`manifest.webmanifest`**, **`sw.js`**, **`capacitor.config.ts`**, and a **GitHub Actions APK builder** (`.github/workflows/build-android-apk.yml`).

Live HTTPS URL:
`https://ais-pre-rtl45naot6a3yrqh7bc2qj-1047661257856.asia-southeast1.run.app`

---

## Option 1 — Auto-Build Downloadable APK via GitHub Actions (Easiest, No Android Studio)

1. Push this project to your GitHub repo (`github.com/Iniyank2010/IKtunes`).
2. Open the **Actions** tab on GitHub — the **Build Android APK** workflow runs automatically on every push to `main` (or click **Run workflow** manually).
3. Wait ~3–4 minutes for it to finish.
4. Click the completed run and download **`IKtunes-debug-apk`** at the bottom to get your installable **`app-debug.apk`**.

> Tip: You can also pass a custom `server_url` when triggering the workflow manually if you later deploy to Render, Railway, or your own domain.

---

## Option 2 — Generate APK via PWABuilder (2 Minutes, No Code Tools)

1. Open [https://www.pwabuilder.com](https://www.pwabuilder.com).
2. Paste your live published HTTPS URL (republish first so the new PNG icons are live):
   `https://ais-pre-rtl45naot6a3yrqh7bc2qj-1047661257856.asia-southeast1.run.app`
3. Click **Package for stores → Android → Generate Package**.
4. Download the zip — it contains your installable **`.apk`** (and `.aab` for Google Play).

---

## Option 3 — Install Immediately from Chrome on Android

1. Open the live IKtunes URL in **Chrome** on your Android phone.
2. Tap **⋮ → Add to Home screen / Install app**.
3. It installs with the purple IKtunes icon and runs full-screen.

---

## Option 4 — Build Locally with Android Studio

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android --legacy-peer-deps
npm run build
CAPACITOR_SERVER_URL=https://ais-pre-rtl45naot6a3yrqh7bc2qj-1047661257856.asia-southeast1.run.app npx cap add android
CAPACITOR_SERVER_URL=https://ais-pre-rtl45naot6a3yrqh7bc2qj-1047661257856.asia-southeast1.run.app npx cap sync android
npx cap open android
```

Then in Android Studio click **Build → Build Bundle(s) / APK(s) → Build APK(s)** (`android/app/build/outputs/apk/debug/app-debug.apk`).

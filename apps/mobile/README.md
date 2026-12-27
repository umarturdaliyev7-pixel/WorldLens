# WorldLens for phones

The WorldLens app for Android and iPhone, made with Expo SDK 58 and React Native. The globe and the 360° photos are drawn with the phone's own graphics chip (`expo-gl`), not with a web page inside the app.

It shares its account, places, plans, reviews and notifications with the website: both use the same Supabase project. Search, dates of plans, panorama sources and the texts in nine languages come from `packages/shared` and `apps/web/messages`. Texts that only the app needs are in `src/messages`.

## Try it on a phone

1. Install **Expo Go** from Google Play or the App Store.
2. Copy `.env.example` to `.env` and fill in the address of the Supabase project and its publishable key.
3. Connect the phone and the computer to the same Wi-Fi.
4. Start the website and the app in two terminals, in the main folder of the project:

   ```
   npm start
   npm run mobile
   ```

   `npm start` shows the website as it was built last with `npm run build`. It needs far less memory than `npm run dev`, which is only for changing the website.

5. Scan the QR code: with the Expo Go app on Android, with the camera on an iPhone.

The first start takes about two minutes on a slow computer, later ones a few seconds.

If the phone cannot connect, look at the Wi-Fi settings of Windows: the network has to be marked as private. On a public network the firewall keeps the phone out.

The website has to run as well because the assistant, real roads and the PRO map layers go through it. In development the app looks for it on the computer that serves the app, on port 3100. Everything else works without it.

Push notifications do not work in Expo Go. They need a build of the app itself.

## Build the app

A build needs a free account at expo.dev. Run the commands in this folder:

```
npm run eas -- login
npm run eas -- init
npm run eas -- build --platform android --profile preview
```

`init` shows the project ID. Put it into `.env` as `EXPO_PROJECT_ID` before the first build.

Always use `npm run eas`, never `eas` alone. Alone it sends the whole Git repository to Expo, also what lies outside this project. `npm run eas` sends only this project, without the files named in [.easignore](../../.easignore).

The `preview` profile makes an APK that can be installed directly. `production` makes the files for the stores. Set `EXPO_PUBLIC_SITE_URL` to the address of the published website first: a build has no computer to ask.

`EXPO_PUBLIC_STORE=1` hides the purchase of PRO. Google Play and the App Store only allow their own payment for digital goods inside an app.

## Values

| Name | Meaning |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | Address of the Supabase project |
| `EXPO_PUBLIC_SUPABASE_KEY` | Publishable key. Everyone can read it in the app, so never put a secret key here |
| `EXPO_PUBLIC_SITE_URL` | Address of the website, needed in a build |
| `EXPO_PROJECT_ID` | The project at expo.dev, needed for builds and push notifications |
| `EXPO_PUBLIC_STORE` | `1` for builds that go to a store |

## Check it

```
npm run typecheck
npm test
```

The browser tests go through the whole app against a stand-in for Supabase. They never touch the real project:

```
node ../web/e2e/local-supabase.mjs
sh scripts/web-test.sh
node e2e/serve.mjs
node e2e/app.mjs
```

Tests whose names begin with `site-` also need the website, built and started with the values of `apps/web/e2e/test.env`. Name the tests to run only some of them: `node e2e/app.mjs globe plans`.

## Where things are

| Folder | Content |
| --- | --- |
| `src/app` | Screens. The file names are the addresses |
| `src/gl` | The globe and the panorama: tiles, camera, touch, shaders |
| `src/lib` | Account, lists, languages, notifications |
| `src/components` | Parts of the screens |
| `scripts` | Make the icons and the unit names, build for the browser tests |

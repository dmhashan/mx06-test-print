# MX06 test print

Expo / React Native app that connects to an MX06 mini printer over Bluetooth
and prints a receipt or a test pattern.

It needs a real phone and its own build. Expo Go does not include Bluetooth.

## Build a test APK on GitHub (nothing to install)

1. Create a GitHub repo and push the contents of this folder to `main`.
   Include the hidden `.github` folder.
2. Open the repo's **Actions** tab and wait for **Build test APK** to finish.
3. Download `mx06-test-print-apk` from the bottom of the run page and unzip it.
4. Open `app-release.apk` on an Android phone and allow the install.

## Run it from your computer

```sh
npm install
```

**Android** (Android Studio installed, phone plugged in with USB debugging on):

```sh
npm run android
```

**iPhone, with a Mac** (Xcode installed, phone plugged in):

```sh
npm run ios
```

**iPhone, without a Mac** (needs a paid Apple Developer account):

```sh
npx eas-cli@latest build --profile development --platform ios
npm start
```

Change `com.example.mx06testprint` in `app.json` to your own ID before building
for iPhone.

## Test it

1. Fully close the original printer app. The printer takes one connection at a time.
2. Turn the printer on and tap **Connect**.
3. Tap **Print test pattern** first. The solid square should be at the top left.
4. Then tap **Print receipt**.

## If something is wrong

| Problem | Try |
| --- | --- |
| Printer not found | Close the original app, then turn the printer off and on |
| Gaps or garbage | Raise `CHUNK_DELAY` in `src/printer.ts` to 40 |
| Too faint or too dark | Change Darkness in the app |
| Square is at the top right | Remove `reverseBits` in `buildPrintJob` in `src/protocol.ts` |

## Files

- `App.tsx`: the screen and the receipt layout
- `src/printer.ts`: scan, connect, send
- `src/protocol.ts`: MX06 commands
- `src/bitmap.ts`: turns the receipt into black and white dots

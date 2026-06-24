# Publishing HN Keyboard Boost

## Build Packages

Run:

```sh
npm run package
```

Outputs:

- `dist/hn-keyboard-boost-firefox-0.1.0.zip` for Firefox Add-ons.
- `dist/hn-keyboard-boost-chrome-0.1.0.zip` for Chrome Web Store.
- `dist/safari/` as the input directory for Safari's converter.

## Firefox First

Firefox Add-ons uses a free Mozilla account. If you do not already have one, create it at `https://addons.mozilla.org/developers/`.

Upload `dist/hn-keyboard-boost-firefox-0.1.0.zip` as a listed extension. The Firefox build adds a stable Gecko add-on ID, a minimum Firefox version, and Mozilla's built-in no-data-collection declaration.

Suggested listing notes:

- Single purpose: keyboard shortcuts for Hacker News.
- Permissions: none beyond running a content script on `https://news.ycombinator.com/*`.
- Data collection: none.

## Chrome Second

Chrome Web Store requires a Google developer registration. If you do not have one, create it at `https://chrome.google.com/webstore/devconsole/`; Google commonly requires a one-time developer registration fee.

Upload `dist/hn-keyboard-boost-chrome-0.1.0.zip`.

You will still need store listing assets, usually screenshots and promotional copy. The package includes generated extension icons.

## Safari Third

Safari publishing requires Xcode and usually an Apple Developer Program membership for distribution through the App Store.

Convert the Safari source package with:

```sh
xcrun safari-web-extension-converter dist/safari --project-location dist/safari-xcode --app-name "HN Keyboard Boost" --bundle-identifier com.jessesoo.hnkeyboardboost
```

Then open the generated Xcode project, set signing/team details, archive it, and submit through App Store Connect.

If you do not have an Apple developer account yet, you can still test locally with Xcode, but public distribution generally requires the paid Apple Developer Program.

## Before Each Release

- Update `version` in `manifest.json` and `package.json` together.
- Run `npm run package`.
- Smoke-test the unpacked builds on Hacker News before uploading.

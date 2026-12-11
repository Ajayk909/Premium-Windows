# Premium for Windows

A personal, open-source, ad-free YouTube client for Windows: the desktop version of the Premium iPhone and Android apps. Its default look is **Spatial Glass**: the whole app is one floating pane of frosted glass in a dim room, like YouTube on Apple Vision Pro, with a tab bar floating beside it and a grabber bar underneath. Pearl Glass, Classic, Daylight and Midnight Glass are also available as themes.

## What's in it
- **Home**: greeting, Continue watching, category chips, and a mixed feed from your subscriptions and what you watch. Rest the mouse on a thumbnail to flip through moments from the video.
- **Search**: suggestions as you type, recent searches, and filters (date, length, Live, Shorts). You can paste any YouTube link to open it.
- **Watch page**: quality up to 4K/8K, skipping anywhere in the video, chapters, SponsorBlock auto-skip, comments, captions, speed, queue, autoplay with an Up next countdown, theater mode, full screen, mini player, picture in picture, sleep timer, audio-only mode, ambient glow and Stats for nerds.
- **Shorts**: a full-height vertical feed (For you and Subscriptions).
- **Subscriptions**: new uploads from the channels you follow, stored on your PC. You can import them from Google Takeout (`subscriptions.csv`).
- **You**: watch time, History, Watch later, Liked videos and playlists.
- **Channel pages**: Videos, Shorts, Live and About.
- **Cast to Roku**: finds your Roku on the network, plays the video in the TV's YouTube app, and gives you a full remote.
- **YouTube sign-in in the player**: sign in once with Google's own page. This stops "confirm you're not a bot" checks, Home becomes your real YouTube Home, and autoplay and Up next follow your recommendations.
- **Smart Up next**: autoplay plays YouTube's own pick for the video you're watching, so a Harry Styles video leads to more Harry Styles. Search suggestions also lean toward what's playing.
- **Google sign-in**: works like the iPhone app. Sign in once in your browser and Premium imports your subscriptions, playlists and liked videos, then picks up new subscriptions once a day. Access is read-only, and the sign-in is encrypted with Windows data protection.
- **Spatial Glass**: the window floats in a living room (or a dim studio, or over your own desktop with Windows 11 acrylic). Hover the tab bar on the left to see its labels. Drag the bar under the window to move it, and click the dot beside it for minimize, maximize, keep on top and close. A soft light follows the mouse over buttons and cards.
- **Settings**: 5 themes, evening mode, feed rules (muted words, blocked channels, length limit), SponsorBlock categories, and backup and restore.
- **Updates itself**: it downloads new versions from GitHub Releases in the background and shows "Restart to update".
- **Taskbar and tray**: previous, play and next buttons on the taskbar preview, a tray icon with controls, an optional "keep running in the tray", and hotkeys that work in any app (media keys, Ctrl+Alt+Space, Ctrl+Alt+← / →, Ctrl+Alt+↑ / ↓).
- **Windows extras**: media keys, YouTube's keyboard shortcuts (K/J/L, F, T, I, M, C, arrows, 0–9), mouse back/forward buttons, and a title bar that matches the theme.

## Install
Open the **Releases** page, download the newest `Premium-Setup-x.y.z.exe` and run it. The installer lets you choose the install folder (for example `D:\Apps\Premium`). The app isn't code-signed, so Windows SmartScreen may warn you. Click **More info → Run anyway**.

## How it's built
Every push to `main` runs **GitHub Actions** on a cloud Windows machine. It builds the installer with electron-builder and publishes it as a GitHub Release.

- **Electron** for the app (`src/main` is the main process, `src/renderer` is the UI)
- **The video engine is YouTube's own web player.** It runs hidden in a `<webview>` under Premium's controls (`src/renderer/js/engine.js`). Because it's YouTube's player, seeking, 4K/8K, captions and live streams keep working when YouTube changes things.
- **Ads** are removed in two layers. `src/engine/preload.cjs` strips ad slots out of YouTube's player responses and skips anything that slips through. The **Ghostery ad blocker** blocks ad and tracking requests using EasyList and uBlock Origin filters, which it downloads and refreshes every 3 days.
- YouTube's web API handles search, feeds, channels and comments (`src/main/innertube.js`, ported from the iPhone app).

## Run it from source
```
npm install
npm start
```
In development, press F12 for DevTools. `PREMIUM_MOCK=1 npm start` runs the app with fake data and no network.

Your data is stored in `%APPDATA%\Premium\premium-data.json`. The backup format is the same one the iPhone app uses.

Personal use only. Not affiliated with YouTube or Google.

# Lyric Desk – step 2 (one-install version)

Users install ONE thing (Windows .exe / Mac .dmg). yt-dlp, ffmpeg and deno are bundled inside; yt-dlp self-updates daily.

## Develop
    npm install        # also downloads yt-dlp + deno + ffmpeg into ./bin for your OS
    npm start
If tools are missing: `npm run fetch-tools`.

## Build the installers
    npm run dist       # builds for the OS you are on -> ./dist
Windows installer needs a Windows machine, the Mac dmg needs a Mac. No Mac? Push the project to GitHub:
.github/workflows/build.yml builds both and you download them from the Actions tab.

## Notes
- Installers are unsigned. Windows SmartScreen: "More info" -> "Run anyway". Mac: right-click the app -> Open (first time only).
  Removing these warnings needs paid code-signing certificates.
- Apple Silicon dmg only by default (Intel Macs need an Intel build runner).
- desktopLevel.js on Mac is still untested.

## Use
Settings > Import > paste a YouTube link. ▶ in the library (or double-click the lyric box) plays/pauses.

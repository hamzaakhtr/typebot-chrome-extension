# TypeBot – Chrome Extension for Keyboard Input Simulation

A Manifest V3 Chrome extension that reads text from a web page and types it back
at an adjustable speed. I built it as a hands-on way to learn browser-extension
architecture, the Chrome DevTools Protocol, and how web pages handle keyboard input.

![TypeBot screenshot](docs/screenshot.png)

> **Educational project.** This is a learning experiment in browser automation
> and input simulation. Please don't use it on graded tests, competitions or
> leaderboards. Most typing sites prohibit bots and will flag or reject the results.

## Features

- Adjustable speed from 20 WPM up to "MAX"
- Optional random, human-like timing between keystrokes
- Click-to-pick text area, remembered per website
- Live word-by-word mode for sites that load words as you type (Monkeytype)
- Start/stop from the popup or with the keyboard shortcut `Alt+Shift+T`
- Runs fully locally: no servers, no tracking, no network requests

## Install (developer mode)

1. Clone or download this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the project folder.
4. Pin TypeBot to the toolbar.

## Usage

1. Open a typing page and click once on the page so it has focus.
2. For most sites, click the TypeBot icon → **Pick text area**, then click the text block
   (press `↑` to select the parent element).
3. Choose a speed in the popup.
4. Press `Alt+Shift+T` to start. Press it again to stop.

On Monkeytype no picking is needed; the extension detects it and types word by word.

Chrome will show a banner saying the extension is "debugging this browser" while it types.
That is expected (see *How it works*). Clicking **Cancel** stops the bot.

## How it works

| Part | File | Job |
|------|------|-----|
| Popup UI | `popup.html`, `popup.js` | Speed slider, buttons, status line; settings saved with `chrome.storage` |
| Content script | `content.js` | Element picker, stores a CSS selector per site, extracts the text, reads live words |
| Service worker | `background.js` | Coordinates everything and sends the keystrokes |

Some details I found interesting while building it:

- **Trusted key events.** Events created by page scripts (`dispatchEvent`) have
  `isTrusted = false`, and many sites ignore them. Using `chrome.debugger` and
  `Input.dispatchKeyEvent` produces real key events with correct `key`, `code`,
  key codes and Shift modifiers.
- **Reading text reliably.** Some sites put each letter in its own `<span>`, so plain
  `innerText` picks up stray whitespace. The extractor detects single-letter spans and
  reads them directly, adding word breaks where sites use CSS spacing instead of real spaces.
- **Dynamic pages.** Monkeytype adds words as you type, so a "live mode" reads the active
  word from the DOM, types it, and repeats.
- **Focus handling.** Opening the extension popup steals focus and makes some sites pause.
  `Emulation.setFocusEmulationEnabled` keeps the page "focused" while typing.

## Limitations

- Tested on Monkeytype and typing.com. Other sites may structure their text differently
  and need their own handling.
- Characters outside standard US-keyboard punctuation are sent as plain text without key codes.
- Typing speed is limited by Chrome's debugger round trips (a few hundred characters per second at most).

## Tech

JavaScript (ES2020), Chrome Extension Manifest V3, Chrome DevTools Protocol,
`chrome.scripting`, `chrome.storage`, `chrome.commands`, `chrome.debugger`.

## Project structure

```
typebot-chrome-extension/
├── manifest.json     # extension config and permissions
├── background.js     # service worker: typing engine
├── content.js        # page script: picker and text extraction
├── popup.html        # popup UI
├── popup.js          # popup logic
├── icons/            # extension icons
└── docs/             # screenshots
```

## Ideas for the future

- Per-site profiles for speed and text selectors
- Optional mistake simulation (accuracy slider)
- Options page and a proper test suite

## License

MIT – see [LICENSE](LICENSE).

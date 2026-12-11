# Baseline — caller browser support

**Plan task:** P0-T7. Results are added in P5 (exit) and P11-T2.
**Status:** Desktop Chrome on macOS tested (Phase 5, local). Everything else untested: it needs the device matrix.

The caller page needs a secure context, `RTCPeerConnection`, `getUserMedia` and Web Audio. Support is decided by feature detection in the page (P5-T7), not by reading the browser name. This table is the test plan and the record.

| Browser | Platform | Status | Minimum version | Tested (version, device, date) | Notes |
|---|---|---|---|---|---|
| Chrome | Android | Supported | Released in the last 2 years | | Most callers. Test on Tecno, Infinix, itel, Samsung A-series |
| Samsung Internet | Android | Supported | Released in the last 2 years | | Chromium-based |
| Opera (full browser) | Android | Supported | Released in the last 2 years | | Chromium-based. **Not** Opera Mini |
| Firefox | Android | Supported | Released in the last 2 years | | |
| Safari | iOS / iPadOS | Supported | iOS 15 | | Every iOS browser uses Safari's engine, so Chrome on iPhone is covered here |
| Chrome, Edge | Windows, macOS | Supported | Released in the last 2 years | Chrome 158, macOS, dev machine, 7 Dec 2026 (Chrome only; Edge untested) | Phase 5 browser tests and the 5-minute call, through local coturn |
| Firefox | Windows, macOS | Supported | Released in the last 2 years | | |
| Safari | macOS | Supported | 15 | | |
| **Opera Mini** | Android | **Unsupported** | — | — | Renders pages on Opera's servers. No WebRTC |
| **UC Browser (lite / mini)** | Android | **Unsupported** | — | — | No reliable WebRTC |
| In-app browsers (WhatsApp, Facebook, Instagram, X) | Android, iOS | **Untested** | — | | Often block the microphone. If a test fails, show the "open in browser" message |
| KaiOS browsers | Feature phones | **Unsupported** | — | — | |

## Phase 5 exit: 5-minute relay-only calls

| Caller ↓ / Agent → | Desktop Chrome | Desktop Firefox | Desktop Safari | Android Chrome | iOS Safari |
|---|---|---|---|---|---|
| Desktop Chrome | **Pass** (7 Dec 2026: 5 min through local coturn over UDP, about 15,180 audio packets each way, no ICE restart) | Untested | Untested | Untested | Untested |
| Desktop Firefox | Untested | Untested | Untested | Untested | Untested |
| Desktop Safari | Untested | Untested | Untested | Untested | Untested |
| Android Chrome | Untested | Untested | Untested | Untested | Untested |
| iOS Safari | Untested | Untested | Untested | Untested | Untested |

Firefox is not installed on the development machine and Safari cannot be driven by the test tools there. The other pairs need the device matrix.

## Message for unsupported browsers

Shown by the caller page (P6-T2). It goes through i18n with the rest of the page.

> **This browser can't make calls.**
> Open this page in **Chrome** (or Safari on iPhone) to call the command centre.
> [Copy link]

For in-app browsers, add one line: "Tap ⋮ and choose *Open in browser*."

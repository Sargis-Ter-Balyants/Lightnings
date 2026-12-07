# Performance verification

Measured on an Apple M2 Mac with 8 GB of memory using Playwright Chromium 159.0.8154.6 in headless mode. The baseline is repository revision `05724c56dbe5e0e1ef12860aed77e53eaf75cd8d`. The comparison uses a 1440 × 900 CSS viewport at device-pixel ratio 1, the default settings of each build, and approximately 30 seconds of frames after one second of warm-up. Mobile emulation uses Playwright’s Pixel 7 profile on the same Mac. The five-minute soak switches modes every 12 seconds at a High graphics ceiling.

The cadence probe records requestAnimationFrame callback gaps. Its frame rate includes time spent presenting and scheduling frames. It does not isolate Canvas drawing time. Heap samples are page JavaScript memory from Chromium’s DevTools Protocol. They exclude the native canvas backing store, GPU allocation, and whole-process memory. Forced collections at the listed checkpoints make retained heap readings comparable.

## Measured results

| Run                                         |     Time |   FPS | p95 frame | New intervals | Peak bolts / segments / sparks | JS heap after GC |
| ------------------------------------------- | -------: | ----: | --------: | ------------: | -----------------------------: | ---------------: |
| [Legacy desktop](baseline.json)             |  30.00 s | 60.00 |  16.80 ms |         1,801 |                   18 / 150 / 0 |  0.65 → 0.77 MiB |
| [Lightnings desktop](desktop.json)          |  30.00 s | 60.00 |  16.80 ms |             0 |                16 / 1,100 / 87 |  1.25 → 1.37 MiB |
| [Lightnings Pixel 7 emulation](mobile.json) |  30.00 s | 60.00 |  16.70 ms |             0 |                  18 / 752 / 91 |  1.08 → 1.27 MiB |
| [Lightnings mode-switching soak](soak.json) | 311.87 s | 58.24 |  16.80 ms |             0 |               18 / 1,648 / 102 |  2.35 → 2.63 MiB |

The new loop eliminated 1,801 interval creations in the matched 30-second desktop run. Both builds reached the observed 60 Hz cadence, and the richer renderer held that cadence with over seven times as many active lightning segments at peak. Modern desktop retained more JavaScript heap than legacy.

The soak recorded no page errors and stayed within the High limits of 30 bolts, 1,650 segments, and 340 sparks. Retained heap checkpoints in MiB were 2.35, 2.41, 2.56, 2.57, 2.54, and 2.63. This documents behavior over the measured session. Longer runs and physical hardware tests are still needed to characterize long-term and device-specific behavior.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run build

legacy_dir=$(mktemp -d)
git archive 05724c5 | tar -x -C "$legacy_dir"
LIGHTNINGS_SAMPLE=baseline LIGHTNINGS_LEGACY_PATH="$legacy_dir" npm run --silent measure
LIGHTNINGS_SAMPLE=desktop npm run --silent measure
LIGHTNINGS_SAMPLE=mobile npm run --silent measure
LIGHTNINGS_SAMPLE=soak npm run --silent measure
```

The script serves files through Playwright’s local request routing. Baseline, desktop, and mobile samples default to 30 seconds. The soak defaults to 300 seconds. Set `LIGHTNINGS_SECONDS` for a different duration.

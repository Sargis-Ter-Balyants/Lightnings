# Lightnings

**Procedural Electricity Lab.** Shape lightning in five interactive scenes. Attract discharges with a mouse, finger, or stylus, tune how the electricity behaves, and switch palettes in real time.

Lightnings is a browser-based creative simulator. Its branches, electrical fields, and storm strikes are artistic procedural effects. They do not model atmospheric physics or predict real lightning.

![Lightnings showing a luminous blue energy orb and branching discharges](docs/screenshots/energy-orb.jpg)

## Run locally

Use Node.js 22.13 or later in the 22 series, or Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. For a production preview, run `npm run build` followed by `npm run preview`.

## Scenes

| Mode         | Interaction                                                                                                                                                 | Screenshot                                        |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Energy Orb   | Move toward the sphere to attract it. Press to trigger a burst.                                                                                             | [Energy Orb](docs/screenshots/energy-orb.jpg)     |
| Plasma Globe | Point or touch to draw filaments toward the rim nearest your pointer.                                                                                       | [Plasma Globe](docs/screenshots/plasma-globe.jpg) |
| Thunderstorm | Move to guide strikes across the storm. Press to call down a strike.                                                                                        | [Thunderstorm](docs/screenshots/thunderstorm.jpg) |
| Tesla Arc    | Move above or below the electrodes to bend the arc.                                                                                                         | [Tesla Arc](docs/screenshots/tesla-arc.jpg)       |
| Freeform     | Drag the source or target, or select a node and then press where it should go. Focus a node and use the arrow keys to move it. Hold Shift for larger steps. | [Freeform](docs/screenshots/freeform.jpg)         |

[Mobile view](docs/screenshots/mobile.jpg)

## Controls and preferences

- **Discharge** adjusts intensity, frequency, branching, and glow. **Advanced settings** adds thickness, lifetime, orb movement speed, particles, background, graphics quality, and motion.
- **Color presets** combine a palette and discharge settings. Choose Electric Blue, Violet Storm, Crimson Energy, Emerald Plasma, Golden Arc, or Rainbow. Apply Low Intensity under Advanced settings for a calmer scene.
- **Playback and display** offer pause or resume (Space), reset (R), fullscreen (F), and hide or show controls (H). Shortcuts apply when focus is outside a control. Reset restarts the current scene. Restore Default Settings resets preferences and the scene together.
- **Reduced motion** follows the operating system by default. It keeps the scene still until you act and limits brightness. Enhanced effects require acknowledgment of the photosensitivity notice for each visit. Pause is available from the toolbar.
- Preferences live in browser storage for the current origin. There are no accounts, telemetry, network-based settings, or runtime service dependencies.

## Architecture

Vite builds a strict TypeScript app with a Canvas 2D renderer and native HTML controls. The production output is static HTML, JavaScript, CSS, fonts, and images.

| Module                                                                                          | Responsibility                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Simulation](src/simulation.ts), [geometry](src/geometry.ts), and [lightning](src/lightning.ts) | Seeded midpoint displacement, independently reflected axes, Euclidean hit tests, anchored endpoints, tapering branches, and bounded entity lifetimes                         |
| [Animation](src/animation.ts) and [entry point](src/main.ts)                                    | One animation frame loop with a fixed 60 Hz simulation step, at most five updates per frame, resize handling, visibility suspension, adaptive quality, and lifecycle cleanup |
| [Renderer](src/renderer.ts)                                                                     | Additive compositing, layered stroke batches, cached glow and orb sprites, color-batched sparks, and a capped high-DPI backing canvas                                        |
| [Controls](src/ui.ts), [input](src/input.ts), and [preferences](src/preferences.ts)             | HTML controls and keyboard shortcuts, Pointer Events and capture, validated settings, and storage                                                                            |

The lightning trunk connects exact endpoints. Seeded midpoint displacement adds progressively smaller cross-axis offsets. Branches subdivide from trunk vertices and taper toward their tips. Each discharge owns its color, lifetime, width, and fade phase. Endpoints stay attached to moving targets, and new discharges are admitted within per-quality budgets.

Canvas 2D supports grouped strokes and additive blending with a small implementation and broad browser support. A WebGL pipeline could offer programmable bloom with more shader and context management. A hybrid renderer could composite a separate bloom layer at lower resolution, with the added work of managing a second rendering surface. Canvas 2D met the measured browser workload with cached gradients and grouped drawing, so the implementation uses one canvas. Bounded sprite caches and entity budgets keep allocation bounded without an object pool.

## Performance and verification

| Graphics setting | Maximum bolts | Maximum lightning segments | Maximum sparks | DPR cap |
| ---------------- | ------------: | -------------------------: | -------------: | ------: |
| Low              |            14 |                        540 |            100 |     1.0 |
| Medium           |            23 |                      1,100 |            220 |     1.5 |
| High             |            30 |                      1,650 |            340 |     2.0 |

The backing canvas has an additional 3.85 million pixel and 4,096 pixel per-axis limit. During sustained slow frame delivery, graphics can step down and later recover up to the selected quality. The app suspends its animation loop when hidden and clears simulation resources when the page is left.

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

[Performance measurements and reproduction commands](docs/performance/README.md). To refresh the real browser captures, run `CAPTURE_LIGHTNINGS=1 npm run test:browser`. The browser suite uses the production preview and headless Chromium on desktop and emulated mobile. With the Playwright Firefox and WebKit binaries installed, set `CROSS_BROWSER=1` to include those desktop engines.

## Branding and assets

- [SVG logo](public/logo.svg), [SVG favicon](public/favicon.svg), and [1200 × 630 social preview](public/social-preview.jpg). The social image was captured from the simulator.
- [Storm cloud backdrop](public/storm-clouds.jpg) was created with built-in ImageGen as a dark night thunderstorm plate, with cloud layers, ground haze, and no drawn lightning. The original repository icon had no attribution or license in the checkout and was replaced with the new SVG.
- Inter and Space Grotesk are self-hosted. Their license notices ship with the app. [Inter OFL](public/licenses/inter.txt) · [Space Grotesk OFL](public/licenses/space-grotesk.txt)
- This repository currently has no project-wide license. Confirm reuse terms with the owner before redistributing the source as a separate product.

<details>
<summary>Storm backdrop generation prompt</summary>

```text
Use case: photorealistic-natural. Asset type: landscape background plate for a procedural lightning simulator. Very dark atmospheric night thunderstorm taken above low ground fog: heavy finely textured midnight blue and muted indigo thunderheads, a low horizon and thin luminous blue-grey haze above a silhouette of distant gently rolling hills. Deep near-black navy on the left and all outer edges, a little subtle cloud volume in the middle/right and near the horizon. Cinematic realism, low exposure and subdued contrast so bright procedurally drawn white-cyan lightning will read in front. Wide 3:2 composition. No actual lightning, no orb, no stars, no text, no bright white areas, no structures, no people, no rain drops in foreground.
```

</details>

## Deployment and AllMighties integration

Use Node.js 22, run `npm ci` and `npm run build`, then serve the entire `dist/` directory. The repository root contains the TypeScript entry point and development asset paths, which Vite resolves during the build. The included [Netlify configuration](netlify.toml) runs the build and publishes `dist/` for the production site. Vercel uses [vercel.json](vercel.json).

For social link previews on another host, set `VITE_SITE_URL` to the final public URL before building. That sets the canonical URL and absolute social image URL. For a static mount below the host root, set Vite’s base as well, for example `npm run build -- --base=/lightnings/`.

Lightnings can run as a standalone AllMighties product link or inside an iframe. For an iframe, give it a descriptive `title`, allow fullscreen if the host permits it, and give the frame a defined height. Preferences remain scoped to the simulator’s origin and may be session-only inside a restricted embed. An optional numeric `?seed=3182026` makes initial geometry reproducible for a given mode, viewport, and settings. The integration requires no APIs or credentials.

Verification covered Chromium desktop, Chromium with Pixel 7 emulation, Firefox, and WebKit. The Firefox run used an isolated scratch directory because of the Playwright launch issue on macOS 27. Mobile device and branded Safari testing remain open. The app uses an in-page immersive view when native fullscreen is unavailable. [Playwright Firefox issue](https://github.com/microsoft/playwright/issues/42768)

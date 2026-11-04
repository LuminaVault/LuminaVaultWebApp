# Web app static assets

Brand and navigation icons are copied from the iOS asset catalog at build/dev time.

## Source paths (LuminaVaultClient)

| Web destination          | iOS source                                                                  |
| ------------------------ | --------------------------------------------------------------------------- |
| `static/icons/tab/*.png` | `LuminaVaultClient/LuminaVaultClient/Assets.xcassets/Lumina/Tab/*.imageset` |

Tab icons: `home`, `spaces`, `think`, `settings`, `visualsearch`. The logo and
mascot are committed under `static/brand/` and are not copied.

## Copy script

```bash
npm run copy-assets
```

Implementation: `scripts/copy-assets.mjs` — picks the highest available scale (`@3x`, then `@2x`, then `@1x`) from each `.imageset`.

Prefer running the script over symlinks so Cloudflare Pages deploys self-contained static files.

## Memory Keeper art

`static/brand/` and `static/icons/pwa-*.png` come from
`LuminaAssets/memory-keeper/out/`, cut from the key art. Use `LogoMark.svelte` for
the logo; it swaps `mark.webp` and `mark-light.webp` by mode. `og.png` (1200×630)
is the share image. It has to stay PNG, because X/Twitter cards do not render `.webp`.

One logo and one mascot, everywhere:

- **Logo:** `LogoMark.svelte`. Do not point an `<img>` at a brand file directly.
- **Mascot:** `HermieMascot.svelte`, or `/brand/mascot.webp` for a plain image.
  Use `crop="head"` under about 96px and in the chat header, matching iOS.
- `get-started-hero.webp` and `splash-hero.webp` are key-art scenes, landing only.

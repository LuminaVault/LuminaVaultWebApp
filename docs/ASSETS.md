# Web app static assets

Brand and navigation icons are copied from the iOS asset catalog at build/dev time.

## Source paths (LuminaVaultClient)

| Web destination          | iOS source                                                                     |
| ------------------------ | ------------------------------------------------------------------------------ |
| `static/icons/tab/*.png` | `LuminaVaultClient/LuminaVaultClient/Assets.xcassets/Lumina/Tab/*.imageset`    |
| `static/brand/*.png`     | `LuminaVaultClient/LuminaVaultClient/Assets.xcassets/Lumina/Mascot/*.imageset` |

Tab icons: `home`, `spaces`, `think`, `settings`, `visualsearch`.

Mascots: `hermie-hero`, `winged-scroll-vault`.

## Copy script

```bash
npm run copy-assets
```

Implementation: `scripts/copy-assets.mjs` — picks the highest available scale (`@3x`, then `@2x`, then `@1x`) from each `.imageset`.

Prefer running the script over symlinks so Cloudflare Pages deploys self-contained static files.

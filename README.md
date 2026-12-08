# Jellyfin Apple TV Theme (`Jellyfin.Plugin.AppleTVTheme`)

Self-hosted native Apple TV (tvOS / Liquid Glass) UI theme for Jellyfin Web across **Desktop**, **Mobile**, and **TV** layouts, with integrated styling for **Better Group** (Watch Party), **Seerr Bridge**, **Media Bar**, **Home Screen Sections**, **Intro Skipper**, **DiscontinueWatching**, and **Jellyfin Enhanced**.

## Features

- **Two-Layer Liquid Glass UI:** Translucent frosted glass strictly on floating bars, navigation, sheets, and player transport controls; opaque `#0B0B0D` / `#16161A` surfaces for content cards and lists.
- **Cross-Platform Layouts:**
  - **Desktop:** Floating translucent header, keyboard `:focus-visible` outlines, grouped Settings rows.
  - **Mobile:** `≥44×44px` touch targets, safe-area padding, full-screen sheets, and a floating Liquid Glass bottom tab bar (`Home · Discover · Party · Search · Menu`).
  - **TV (`layout-tv`):** 10-foot typography scaling, crisp `3px` white focus halos with GPU scale elevation, and optional reduced full-width blur for smooth FPS on low-powered TVs.
- **Clean Posters & Details:** Hides technical badge clutter (resolution, codec, HDR, bitrate, file size, flags, corner tags) while keeping watched checkmarks, progress bars, Audio/Subtitle selectors, and Seerr status indicators.
- **First-Class Extension Support:** Seamless styling for Better Group (`#/bettergroup` + HUD), Seerr Bridge (`#/seerr` + modal sheets), Media Bar (`#slides-container`), and Intro Skipper.

## Installation

### 1. Via Jellyfin Plugin Repository (Recommended)

1. In Jellyfin, open **Dashboard → Plugins → Repositories** and add:
   ```text
   https://raw.githubusercontent.com/PandowLIVE/jellyfin-plugin-appletv-theme/main/manifest.json
   ```
2. Open **Catalog**, install **Apple TV Theme**, and restart Jellyfin.
3. Make sure you remove any conflicting Branding theme `@import` from **Dashboard → General → Custom CSS**.

### 2. Optional Wrapper Client Fallback

Standalone wrapper apps that bundle local HTML instead of loading server `/web/index.html` can add one line in **Dashboard → General → Custom CSS**:

```css
@import url("/AppleTVTheme/theme.css");
```

## Development

```bash
# Bundle modular CSS + JS into EmbeddedResource files and dist/
node scripts/build.mjs

# Build the Jellyfin plugin (.NET 9)
dotnet build Jellyfin.Plugin.AppleTVTheme/Jellyfin.Plugin.AppleTVTheme.csproj -c Release

# Non-destructive live preview & screenshot audit against a running Jellyfin server
JELLYFIN_URL="http://localhost:8096/web/index.html" JELLYFIN_USER="user" JELLYFIN_PASS="pass" node scripts/preview-audit.mjs
```

## License

GPL-3.0 — see [LICENSE](LICENSE).

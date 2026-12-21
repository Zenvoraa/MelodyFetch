# MelodyFetch

**A bilingual Telegram bot for authorized YouTube and SoundCloud media access.**

MelodyFetch is a standalone Telegram bot project designed to provide a simple Persian/English interface for working with YouTube and SoundCloud links. Its planned workflow includes link submission, media information, available-format selection where permitted, and delivery of authorized media files directly in Telegram.

> **Project status:** Initial documentation / project setup. Features described as planned are not yet a claim that a working downloader has been implemented.

## Overview

MelodyFetch is intended to provide:

- **Bilingual interface:** Persian and English menus and messages.
- **YouTube support:** Link recognition, video information, and quality choices (240p–1080p) only for media that the operator is authorized to download and redistribute, or where the platform has explicitly approved the workflow.
- **SoundCloud support:** Track information and file delivery only when the creator has enabled downloads or an authorized API provides a download asset.
- **Telegram delivery:** Send eligible media files back to the requesting user.
- **Standalone deployment:** Independent source code, configuration, database, service name, and installation workflow.
- **Operational safeguards:** Input validation, download limits, temporary-file cleanup, clear errors, and configurable file-size limits.

## Important platform and copyright notice

MelodyFetch is not affiliated with, endorsed by, or sponsored by YouTube, Google, or SoundCloud.

An API key does **not** grant permission to download platform media. YouTube's API policies prohibit API clients from downloading or storing copies of YouTube audiovisual content without prior written approval, and prohibit using the API to enable offline downloads or extract audio tracks outside permitted experiences. Therefore, the YouTube Data API is suitable for permitted metadata and platform operations, not as a general-purpose video-download API.

SoundCloud's official API can expose a `download_url` for tracks that are marked downloadable; the field may be absent or null for tracks that are not downloadable. The current developer documentation also describes registered-app credentials and OAuth 2.1, with API quotas and rate limits. This is not a guaranteed free, unlimited download service. The implementation must use the official download capability only when it is actually returned and permitted by the creator and SoundCloud's terms. The bot must not bypass DRM, paywalls, login restrictions, geographic restrictions, or other access controls.

Use MelodyFetch only with content you own, content for which you have permission, or content whose license and platform terms allow the requested download. Users are responsible for ensuring that their use complies with applicable law and platform terms.

References:
- [YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies/)
- [YouTube API Services Compliance Guide](https://developers.google.com/youtube/terms/developer-policies-guide)
- [yt-dlp project documentation](https://github.com/yt-dlp/yt-dlp) (a third-party media tool, not an official YouTube download API)

## Planned user flow

1. The user starts the bot with `/start`.
2. The user selects Persian or English.
3. The user chooses YouTube or SoundCloud.
4. The user sends a supported link.
5. The bot validates the URL and checks whether the requested operation is supported and authorized.
6. Where permitted, the bot presents available formats or quality options.
7. The bot processes the eligible media and sends the resulting file through Telegram.
8. Temporary files are removed after delivery or when a job fails.

## Technology direction

The implementation should favor maintained, well-documented components over unknown public "free downloader APIs". Unofficial public endpoints can be rate-limited, unreliable, change without notice, or collect submitted URLs. The preferred architecture is a provider/adapter layer so each platform integration can be replaced without rewriting the Telegram bot.

Candidate components (final selection depends on compatibility and platform permissions):

- **Telegram Bot API** for bot interaction and file delivery.
- **SoundCloud official API** for track resolution and creator-enabled downloads when the API returns an authorized download asset; API access requires registered app credentials (currently documented as requiring Artist Pro for app creation) and is rate-limited.
- **YouTube official API** for permitted metadata and platform operations only. It is not a general media-download API; downloading audiovisual content requires the platform's prior written approval or another explicitly permitted workflow.
- **FFmpeg** for permitted media processing and stream/container handling.
- **A maintained job queue and bounded concurrency** to prevent one request from exhausting server resources.
- **SQLite** for a lightweight standalone deployment, unless the final scale requires another database.

No API should be described as "free, unlimited, and guaranteed fast": public quotas, rate limits, file-size limits, and network conditions always apply.

## Configuration

The implementation will use environment variables and a sample configuration file. Never commit real bot tokens, API credentials, cookies, or private configuration.

Expected configuration categories:

- Telegram bot token
- Default language
- Database location
- Temporary download directory
- Maximum concurrent jobs
- Maximum permitted file size
- Per-user rate limits
- Optional credentials for officially supported platform APIs

A future release will include a complete `.env.example` with exact variable names and documented defaults.

## Installation

Installation instructions will be added alongside the first runnable release. The intended target is a clean Ubuntu VPS with a dedicated application directory and an independently managed service.

Do not run an installation command copied from an unverified source. Release-specific installation steps will be documented here when the installer and runtime have been tested.

## Security and privacy

- Keep credentials in environment variables or a protected secrets file.
- Validate URLs and allow only supported platform domains.
- Do not accept arbitrary filesystem paths or shell commands from users.
- Apply per-user quotas, bounded concurrency, and request timeouts.
- Clean up temporary media and failed jobs.
- Avoid logging bot tokens, private URLs, or unnecessary user data.
- Keep dependencies updated and review security advisories.

## Roadmap

- [ ] Create the standalone Telegram bot foundation.
- [ ] Add Persian and English localization.
- [ ] Add URL validation and platform detection.
- [ ] Implement authorized YouTube metadata and permitted media workflows.
- [ ] Implement authorized SoundCloud track/download workflows.
- [ ] Add quality/format selection where supported.
- [ ] Add safe processing, queue limits, and automatic cleanup.
- [ ] Add Ubuntu installer, service management, update, and uninstall scripts.
- [ ] Add tests and deployment documentation.

## Disclaimer

MelodyFetch is an independent open-source project and is not associated with YouTube, Google, or SoundCloud. Platform names and trademarks belong to their respective owners. The project does not grant users rights to any third-party content.

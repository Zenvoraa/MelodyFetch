#!/usr/bin/env python3
"""Instagram helper for authorized public media and account sessions.

This helper never logs in with passwords or bypasses private-account controls.
A user-supplied Netscape cookie jar is optional and is used only for content
that the authenticated account is already permitted to view.
"""
import argparse
import http.cookiejar
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

import instaloader


def emit(value):
    print(json.dumps(value, ensure_ascii=False))


def make_loader(cookie_path=None):
    loader = instaloader.Instaloader(
        dirname_pattern="{target}",
        filename_pattern="{date_utc}_UTC",
        download_pictures=True,
        download_videos=True,
        download_video_thumbnails=False,
        download_geotags=False,
        save_metadata=False,
        compress_json=False,
        post_metadata_txt_pattern="",
        storyitem_metadata_txt_pattern="",
        quiet=True,
    )
    if cookie_path:
        jar = http.cookiejar.MozillaCookieJar(cookie_path)
        jar.load(ignore_discard=True, ignore_expires=True)
        loader.context._session.cookies.update(jar)
    return loader


def profile_command(args):
    username = urlparse(args.url).path.strip("/").split("/")[0]
    if not re.fullmatch(r"[A-Za-z0-9._]{1,30}", username):
        raise ValueError("Invalid Instagram username in profile URL.")
    loader = make_loader(args.cookies)
    profile = instaloader.Profile.from_username(loader.context, username)
    emit({
        "username": profile.username,
        "name": profile.full_name or "",
        "biography": profile.biography or "",
        "followers": profile.followers,
        "following": profile.followees,
        "posts": profile.mediacount,
        "is_private": profile.is_private,
        "is_verified": profile.is_verified,
        "is_business": profile.is_business_account,
        "thumbnail": str(profile.profile_pic_url) if profile.profile_pic_url else None,
    })


def download_post(loader, shortcode, target):
    post = instaloader.Post.from_shortcode(loader.context, shortcode)
    loader.download_post(post, target=target)


def download_story(loader, username, story_id, target):
    profile = instaloader.Profile.from_username(loader.context, username)
    matched = False
    for story in loader.get_stories(userids=[profile.userid]):
        for item in story.get_items():
            if story_id and str(item.mediaid) != str(story_id):
                continue
            loader.download_storyitem(item, target=target)
            matched = True
    if not matched:
        raise RuntimeError("No accessible active Story matched this link. Stories expire and are only available to accounts with permission to view them.")


def download_highlight(loader, username, highlight_id, target):
    profile = instaloader.Profile.from_username(loader.context, username)
    matched = False
    for highlight in loader.get_highlights(profile):
        if highlight_id and str(highlight.unique_id) != str(highlight_id) and str(highlight.owner_id) != str(highlight_id):
            continue
        for item in highlight.get_items():
            loader.download_storyitem(item, target=target)
            matched = True
    if not matched:
        raise RuntimeError("No accessible Highlight matched this link.")


def download_command(args):
    parsed = urlparse(args.url)
    parts = [part for part in parsed.path.split("/") if part]
    target = Path(args.output)
    target.mkdir(parents=True, exist_ok=True)
    loader = make_loader(args.cookies)
    if parts and parts[0] == "stories" and len(parts) >= 2:
        if parts[1] == "highlights" and len(parts) >= 3:
            download_highlight(loader, parts[2], parts[3] if len(parts) >= 4 else "", str(target))
        elif len(parts) >= 3:
            download_story(loader, parts[1], parts[2], str(target))
        else:
            raise ValueError("Story URL must include an account and Story ID.")
    else:
        shortcode = ""
        if len(parts) >= 2 and parts[0] in ("p", "reel", "reels", "tv"):
            shortcode = parts[1]
        if not shortcode:
            raise ValueError("Unsupported Instagram media URL.")
        download_post(loader, shortcode, str(target))
    emit({"ok": True, "output": str(target)})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=("profile", "download"))
    parser.add_argument("--url", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--cookies")
    args = parser.parse_args()
    if args.cookies and not Path(args.cookies).is_file():
        raise ValueError("Instagram cookie file is missing.")
    if args.operation == "profile":
        profile_command(args)
    else:
        download_command(args)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)

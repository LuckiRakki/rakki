# Worldwide data: ListenBrainz and Last.fm

Rakki shows how the rest of the world listens: the **Popular** songs on an artist's page with
their play counts, **plays under each song** on album pages, the **similar artists** the smart
queue pulls songs from, and the genre tags, listeners and similar artists behind the
**Daily Mixes**. All of it comes from one of two services.

| | ListenBrainz (default) | Last.fm (second choice) |
|---|---|---|
| Cost | Free | Needs **Last.fm Pro** on the key owner's account (since December 2026) |
| Key | None | Your own API key |
| Data | Open ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)), run by the non-profit [MetaBrainz](https://metabrainz.org) | Last.fm's |
| Play counts | Listens by ListenBrainz users (smaller numbers than Last.fm's) | Scrobbles by Last.fm users |

## Why ListenBrainz is the default

Until December 2026 Rakki used Last.fm with a free API key. From December 1, 2026 Last.fm only
answers keys whose owner has a paid Last.fm Pro subscription; every other key gets
`403 Forbidden` (error 33, "Pro Required"). So since Rakki 2.3.0 (and plugin 0.6) the default is
[ListenBrainz](https://listenbrainz.org), which is free and needs no key, and Last.fm is the
second choice.

## Choosing

- **Phone:** Settings → Connections → Worldwide Data → Source.
- **Desktop:** Settings → Connections → Worldwide Data → Source.
- **Rakki plugin (Daily Mixes):** Dashboard → Plugins → Rakki → "Worldwide data from".

The one you pick answers first. When it can't (no key, Last.fm refuses the key, the service is
down, or it doesn't know the artist), **the other one fills in**. A Last.fm key that Last.fm
refuses isn't asked again for 6 hours, so it never slows Rakki down. A key without Pro is kept,
so it starts working again by itself if its owner gets Pro.

The Last.fm key is optional. It's shared between the phone, the desktop app and the plugin, so
it only needs entering once.

## How ListenBrainz knows your artists

ListenBrainz knows artists by their [MusicBrainz](https://musicbrainz.org) id, not by name.
Rakki finds the id:

1. from your library: Jellyfin reads it from the music files' tags (`MusicBrainzArtist`), which
   taggers such as [MusicBrainz Picard](https://picard.musicbrainz.org) and beets write;
2. otherwise from MusicBrainz's search by the artist's name, keeping the best match whose name
   is the same. MusicBrainz asks apps for at most one search a second, so Rakki keeps to that
   and keeps each id for a long time.

So **well-tagged music gets the best results**: an artist with its MusicBrainz id is never
mixed up with another of the same name.

Songs are matched by title within the artist, ignoring case, accents, punctuation, featuring
credits and edition notes ("(feat. X)", "- 2011 Remaster"). Versions of the same song count
together.

## What comes from where

| Rakki | ListenBrainz | Last.fm |
|---|---|---|
| Popular songs and their plays | `popularity/top-recordings-for-artist` | `artist.getTopTracks` |
| Plays under album songs | the artist's top recordings, matched by title | `track.getInfo` |
| Similar artists (smart queue, Daily Mixes) | ListenBrainz's similar-artists dataset (artists listened to in the same sittings) | `artist.getSimilar` |
| Similar songs (smart queue) | not available: similar artists' popular songs stand in | `track.getSimilar` |
| Genre tags (Daily Mixes) | `metadata/artist` tags (MusicBrainz's community tags) | `artist.getTopTags` |
| Listeners (Daily Mixes' "niche" bonus) | `popularity/artist` | `artist.getInfo` |

ListenBrainz has fewer users than Last.fm (about a thirteenth of the listeners for a big band), so
its counts are smaller. Order is what matters for Popular, and the Daily Mixes scale its
listener counts up before comparing.

## Kept on the device and the server

- **Phone and desktop:** answers are kept for a week, MusicBrainz ids for 30 days.
- **Plugin:** answers are kept 30 days in `listenbrainz-cache.json` in the plugin's data folder
  (`/config/data/plugins/Jellyfin.Plugin.Rakki/`), ids 90 days. Tags and listeners for many
  artists are asked for in a few big requests (25 and 100 artists at a time).

## When ListenBrainz doesn't answer (Daily Mixes)

The nightly Daily Mix build never stops because of it:

1. Each request is tried **3 times**, waiting longer each time, or as long as a busy server asks
   (setting: "Tries before saved data", 1 to 10).
2. After the last try the build uses the **saved answer**, however old it is, or goes without
   it (your genres and plays still make the mix).
3. It's flagged in the server log as **`SAVED DATA`**: a warning when it starts, and a warning at
   the end with how many answers came from saved data. The plugin's Preview shows the count too.
4. ListenBrainz is then left alone for 30 minutes (saved answers only), so an outage doesn't
   cost every artist the same wait.
5. MusicBrainz is apart (it's only asked for artists without an id in their tags): when it's
   busy for one artist, only that artist goes without that night. After 3 artists in a row it's
   left alone for 15 minutes, and ListenBrainz is still asked for every artist with an id
   (plugin 0.6.1).

Last.fm works the same way when it's the source: tried 3 times, then its saved answers.

## Privacy

Only artist names, MusicBrainz ids and song titles are sent to ListenBrainz and MusicBrainz,
never your account, server address or listening history. The apps send these requests
straight from your device; the plugin sends them from your server.

# Rakki for Google TV

## 1.6.0, update (2026-12-15)

- **Seeking really works now.** The server was converting every song the TV played (even
  320 kbps MP3s) into one long stream the TV's player can't move through, and 1.5.0's fallback
  never kicked in. At Original quality, songs in a format the TV plays (MP3, FLAC, M4A, AAC, Ogg,
  Opus, WAV) now come as the file itself: seekable anywhere, full quality, nothing converted.
  The rest still convert, and a seek there asks the server for the song from that point (with
  a new session, so it doesn't hand back the old conversion from the start). Lossless files
  aren't loaded ahead whole into memory (30 to 40 MB each).
- **Next Up is part of the lyrics,** like the desktop's: no box, just the cover, "Next Up", the
  title and the artist, lined up with the last line under the credits. It floats up once the
  lyrics are done and stays until they go.
- **Without lyrics, Next Up is a slim heads-up** in the top right for a few seconds near the end
  of the song, then it goes.
- **Look → Progress When Idle: Off, Bottom or Under Cover.** Under Cover keeps a thin line right
  under the album cover when the controls hide.
- **The side bar stays open while you move around in it.** Right no longer closes it (focus had
  already moved on the press, so every Right looked like a press with nowhere to go). It closes on
  Back, Up out of it, or Right from its right-hand edge (Open Player or the cover).

## 1.5.0, update (2026-12-15)

- **Seeking works on every song.** Songs the server converts arrive as one stream with no
  length, which the TV's player can't move through; a seek there now asks the server for the
  song from that point.
- **The cover glides** to the middle (when the lyrics go away) and up when the controls come
  back, even with fewer animations on.
- **Next Up sits right under the lyrics** (after the credits) and scrolls with them; when they're
  gone, or it wouldn't fit, it's in the corner as before.
- **Look → Progress When Idle:** a thin progress line stays at the bottom of the player when the
  controls hide.
- **Smoother lyrics:** the glide to the next lines is even and a little longer (it used to make
  most of the move in the first few frames, which looked choppy on the TV). A hiccup, such as a
  song loading, no longer drops the lyrics to 30 frames a second for good.
- **New side bar:** the mini player opens as a floating card washed in the album's colour, with
  the controls in one row. It slides in (it used to grow, which laid out the whole screen again
  on every frame).

## 1.4.0, update (2026-12-15)

- **Fixed whole silent songs while Rakki plays in the background** (behind the screensaver or
  another app) with Crossfade on: the next song started at volume 0 and the fade up never ran,
  because Android pauses Rakki's timers when it isn't in front. The fade now also steps with the
  player's own updates, which keep coming in the background.
- **No screensaver over the player.** The player keeps the screen on, and keeps it on after you
  come back from another app or input (Google TV's Backdrop came up 10 minutes after the last
  button press).
- **Next Up card in the lyrics**, like the desktop's: once the lyrics are done, or in a song's
  last 15 seconds, the next song shows in the corner with its cover.
- **The lyrics step aside when they're done.** 4 seconds after the last line, with 20 seconds or
  more of song left, the lyrics fade and the cover and song move to the middle (as for a song
  without lyrics). Seek back and they return.
- **Home and Your Library open with what they showed last time** instead of empty rows, then
  refresh as the server answers.

## 1.3.9, update (2026-12-15)

- Cleaner focus: the thick white square around the selected item is now a thin soft outline with
  a shadow.
- The tabs along the top no longer switch pages as you move across them. Press Select to go.
- Panels (like the crash report) now take focus as soon as they open, so OK is right there.

## 1.3.8, update (2026-12-12)

- Much smoother outside the player while a song plays: the progress lines (the mini player's and
  the player's) grew by resizing, which made the TV lay out the whole screen again on every
  frame (about 45 ms a frame). They slide now, which costs almost nothing.

## 1.3.7, update (2026-12-12)

- Fixed memory growing with every song: each song loaded ahead of time (so the next one starts
  at once) stayed in memory for good, 5 to 10 MB a song. Now only the next song is kept.

## 1.3.6, update (2026-12-12)

- Uses less memory day to day: Home and the last page you visited stay ready (it was the last
  two), sized for a TV whose memory is mostly taken by other apps.

## 1.3.5, update (2026-12-12)

- While the player is open, everything behind it is let go (the pages, their covers and rows),
  so the player has the TV's memory to itself; it all comes back as you leave the player.

## 1.3.4, update (2026-12-12)

- Fixed: Settings → Performance → Background → Still Blur didn't stop the player's background.

## 1.3.3, update (2026-12-12)

- Uses less memory: only Home and the last two pages you visited stay ready for quick switching
  (all five were kept, with every cover and row in them). On a TV with little memory to spare,
  Android was moving Rakki out to its swap space, which made even a still screen stutter.

## 1.3.2, update (2026-12-12)

- Fixed crashes on the lyrics screen (crash code N1). The TV's own crash record showed the
  lyrics' pictures being freed by the animation thread while it still used them. Each picture now
  goes straight to the screen from where it's drawn and never passes through the animation
  thread. This also saves that thread a copy of every picture, every frame.

## 1.3.1, update (2026-12-12)

- Smoother lyrics: lines that aren't changing are drawn once and reused, so each frame redraws
  only the line being sung (it redrew every line on screen, word by word, every frame), and a
  frame where nothing changed isn't redrawn at all.
- Settings → Performance, for TVs that can't keep up: Background (Still Blur keeps the blurred
  cover without the motion), Animations (Fewer), Lyrics Effects (Light: the words only sweep),
  Lyrics Edge Fade (off saves a full-screen layer every frame), and Frame Rate (moved here).
- After a song change, the last song's lyrics are let go a moment later instead of at once,
  while the screen could still be drawing them.
- Opening the player lets go of the covers the pages behind it had in memory (the TV has
  little to spare).
- The server log now names the TV's Android version instead of calling it iOS.

## 1.3.0, update (2026-12-12)

- New look for getting around: tabs across the top (Search, Home, Your Library, Radio, and
  Settings on the right). Pages slide in from the side of their tab instead of switching
  abruptly, and Down from the tabs goes into the page.
- The side bar is now the mini player: the song's cover and progress down the left. Move onto
  it and it opens into Now Playing (cover, song, Previous / Play / Next, the progress bar, Like
  and Open Player); Right goes back to the page.
- Home: a banner at the top that takes turns recommending something (Daily Mixes, new in your
  library, something to rediscover, your top artist, what you're playing on repeat; Left and
  Right flip through it, Select plays it), then wide tiles for Liked Songs and what you played
  last, then the shelves. Everything is a size smaller, so more fits and the greeting isn't cut
  off.
- Player: laid out like the desktop's full-screen lyrics, with the cover and the song on the
  left and the lyrics on the right. After a few seconds the buttons fade away and the cover grows
  into their space, so only the cover, the song and the lyrics stay; any button brings them back
  (that first press only wakes them, so it doesn't pause the song). A song without lyrics puts
  the cover in the middle. The lyrics' size and alignment moved to Settings → Look.
- Smoother lyrics: line changes now scroll at the TV's full frame rate even when the words
  animate at 30, and the glow around nearby lines (a blur on every word on screen, every frame)
  is off on TV. The moving background no longer pulses, which repainted the whole screen.
- The player opens once its moving background is ready, so it no longer flashes in a moment
  later, and the background fades in the first time instead of popping.
- Menus and pick-one panels slide in and settle instead of popping in.
- Crash reports: when Rakki closes by itself, the next open says what happened, with a crash
  code, where it was, what was playing and the version; it goes to the server's log too.
  J1 = a JavaScript error closed it (the error is shown). N1 = it stopped while on screen with
  no JavaScript error (Android, the player or the graphics crashed, or the TV ran out of memory
  or lost power).
- Settings → About → Frame Rate shows how many frames a second the TV draws (UI) and keeps up
  with (JS), in the bottom right corner.

## 1.2.1, update (2026-12-12)

- Fixed: every page (Home, Search, Your Library, Radio, Settings) showed on top of each other a
  couple of seconds after opening. The pages kept for quick switching weren't really hidden.

## 1.2.0, update (2026-12-12)

- Player: new buttons under the controls for Like, Add to Playlist, Sleep Timer (the moon shows
  the minutes left), Up Next and More (sleep timer, crossfade, radio, music video, album,
  artist).
- Add to Playlist: Liked Songs and every playlist, ticked when the song is already there. Select
  adds it (or takes it out again) at once, so it can go into several in a row. Also in every
  song's and album's menu.
- Sleep timer: 5 to 60 minutes (the music fades out over the last 10 seconds) or the end of the
  song.
- Crossfade: Off, 3, 5, 8 or 12 seconds (Settings → Playback, or the player's More menu).
- Up Next: Move Up, Move Down and Remove to the right of each song, and Clear.

## 1.1.0 (2026-12-11)

- Fixed: moving onto the side bar could leave you stuck there (Right did nothing and the bar
  stayed open). Each page is now its own area right of the bar, and Right always gets back in.
- Switching pages from the side bar is quick: pages are kept once shown (the rest are made in
  the background after launch); Your Library's tabs switch when you stop on one.
- Lyrics: lighter on TV chips (no per-line blur by default, a quarter-resolution moving
  background, and a steady 30 frames a second when the TV can't keep 60). Pick Compact,
  Default, Large or Huge, Left or Centered, and Spicy or Regular at the top right of the player.
  After a few seconds everything but the lyrics fades and they move to the middle.
- Music videos: a shelf on Home, a Videos tab in Your Library, on artist pages, in search and in
  a song's menu (Watch Music Video), with a full-screen player and Up next.
- Over-the-air updates like the phone's: new versions download when Rakki opens and it offers
  to restart (Settings → Check for Updates). A new .apk is only needed for native changes.
- Devices (Settings): bring music from your phone or computer to the TV, or send the TV's there.
  The TV names itself as a TV, so your phone and computer show it as one.

## 1.0.0 (2026-12-11)

- First version: sign in (Quick Connect or password, more than one account), Home shelves (Jump
  Back In, Daily Mixes, Radio, Your Playlists, Recently Added, Most Played, Rediscover, Your Top
  Artists), Search, Your Library (Playlists, Mixes, Albums, Artists, Songs, Genres), album,
  artist, playlist, Liked Songs and genre pages, radio stations, Now Playing on Kawarp with Spicy
  or Regular lyrics, Up Next, and Settings (account, streaming quality, loudness, autoplay, radio
  plays, lyrics, glass, moving background, pause button).
- The remote's media buttons and the TV's own media controls work everywhere; your phone or
  computer can see and control the TV like any other Rakki.

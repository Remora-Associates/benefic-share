# Settings: local first, cloud services if you want them

Benefic edits everything on this PC. Transcription is WhisperX on your graphics card, and nothing leaves the computer.
A few cloud services can be switched on if you want what they add. They are all **off** until you switch them on.

Open the Studio's **Settings** page (the gear at the bottom of the rail), or in a terminal:

```
benefic services                    # what is on, and what each one adds
benefic services --on elevenlabs    # switch one on
benefic services --off elevenlabs   # and off again
```

| Service | Adds | When it is off |
|---|---|---|
| ElevenLabs Scribe | speaker labels on calls, key terms (about $0.22 per hour of audio) | WhisperX large-v3 |
| AssemblyAI | verbatim fillers and restarts (about $0.15 per hour) | WhisperX large-v3 |
| Groq Whisper | faster transcripts of reference videos (free tier) | yt-dlp captions, then WhisperX |
| Pexels / Pixabay | more stock photos and clips (free) | your own library, then Openverse and Wikimedia |

## Adding a key

Keys are never typed into the chat and never saved in a file. Set them yourself as a Windows environment variable:

1. Make the key on the service's website. Give it the narrowest permission (for ElevenLabs, tick **Speech to Text** only).
2. In your own terminal (not the chat), run `setx ELEVENLABS_API_KEY <your key>`.
3. Close and reopen Claude Code and the Studio so they see it.

The Settings page then says **on, key found**. If a service is on but its key isn't found, Benefic uses the local way
and says so. It never stops the edit for that.

## Money

Before a paid call over $0.25, Benefic stops and Claude tells you the estimate ("about $0.44 for 2 hours of audio").
Say yes and it goes ahead. A call that fails (bad key, no credit, no internet) is never retried, because each retry
would cost again. Benefic falls back to the local way, and the report says why.

## Long recordings

If you drop a recording of 20 minutes or more, Claude asks one question first: find the best clips in it (each one
becomes its own short video), or edit it as one long video.

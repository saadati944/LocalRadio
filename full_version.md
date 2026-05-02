# Comprehensive Technical Report  
## Lightweight Python-Based Local Network Music Streaming Application  
Date: 2026‑05‑02 (Gregorian) | 1405/02/12 (Jalali)

---

# 1. Executive Summary

This report presents a **complete technical architecture and implementation plan** for a lightweight **Python-based local network music streaming application** designed for personal use on a Windows PC. The application will serve music stored in a local **`Music` directory** and stream synchronized playback to **up to 10 users** connected on the same network.

The system focuses on:

- **Low complexity**
- **Minimal dependencies**
- **Lightweight frontend technologies**
- **Browser-based audio playback**
- **Centralized playback control via an admin interface**

The recommended architecture uses:

- **Backend:** Python + Flask
- **Frontend:** Vanilla JavaScript + HTML5 Audio + Canvas
- **Streaming:** HTTP Range-based streaming
- **Metadata:** Mutagen
- **Audio processing:** FFmpeg + Pydub
- **Data storage:** JSON or SQLite

Synchronization accuracy of **~100–200 ms** is considered acceptable and achievable for a small local network environment.

Sources referenced in the research include documentation from:

- MDN Web Docs  
  https://developer.mozilla.org/en-US/docs/Web/API/HTMLAudioElement
- MDN Canvas API  
  https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API
- MDN SVG  
  https://developer.mozilla.org/en-US/docs/Web/SVG
- MDN HTML Drag and Drop API  
  https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API
- FFmpeg Official Website  
  https://ffmpeg.org/download.html#build-windows

---

# 2. Project Overview

## 2.1 Objective

Develop a **local network music streaming web application** that:

- Runs on a **Windows PC**
- Streams music to **up to 10 concurrent clients**
- Provides a **public listening page**
- Provides an **admin control panel**
- Supports **playlist control and upload**
- Maintains **simple synchronization between listeners**

## 2.2 Core System Capabilities

### Public Page `/`
Features:

- Displays **album artwork**
- Shows **animated randomized waveform**
- **Automatically plays current track**
- Synchronizes playback with server commands

### Admin Page `/admin`
Features:

- Login authentication (`admin/admin`)
- Playlist view
- Upload new tracks
- Play/pause/skip controls
- Playback status indicator
- Drag‑and‑drop playlist reordering

---

# 3. System Requirements

## 3.1 Functional Requirements

Public interface:

- Display current track metadata
- Display album art
- Visual waveform animation
- Automatic playback
- Receive playback synchronization updates

Admin interface:

- Authentication system
- Upload audio files
- View track list
- Control playback
- Reorder playlist
- Monitor playback status

Backend functionality:

- Serve music files
- Extract metadata
- Precompute waveform data
- Manage playlist state
- Handle streaming requests

---

# 4. Recommended Technology Stack

## 4.1 Programming Language

Python 3.10+

Reasons:

- Strong ecosystem for web development
- Extensive audio libraries
- Easy Windows compatibility

---

# 4.2 Backend Web Framework

### Recommended: Flask

Reasoning:

- Extremely lightweight
- Minimal configuration
- Simple routing
- Excellent for small personal services

Advantages:

- Easy static file serving
- Compatible with WebSockets (Flask‑SocketIO)
- Works well with Python audio libraries
- Low memory footprint

Alternative considered:

FastAPI

Pros:
- Async architecture
- High performance

Cons:
- More complex
- Not necessary for only ~10 clients

Conclusion: **Flask is sufficient and simpler.**

---

# 5. Audio Streaming Architecture

## 5.1 Selected Method: HTTP Range-Based Streaming

This approach uses the **HTML5 `<audio>` element** and standard HTTP file serving.

### How It Works

1. Client loads audio via `<audio src="/stream/song.mp3">`
2. Browser sends **HTTP Range requests**
3. Server returns requested byte segments
4. Browser buffers and plays audio progressively

Example header:

Range: bytes=0-1024

Browsers automatically handle:

- buffering
- seeking
- playback timing

Source:  
MDN HTMLAudioElement  
https://developer.mozilla.org/en-US/docs/Web/API/HTMLAudioElement

---

## 5.2 Synchronization Model

Perfect synchronization is unnecessary.

Target tolerance:

**100–200 ms delay**

Implementation strategy:

1. Server stores global playback state
2. Clients periodically fetch `/api/status`
3. Response includes:

- track id
- playback timestamp
- play/pause status

Example response:

{
track_id: 12,
playing: true,
timestamp: 52.3
}

Clients adjust playback accordingly.

---

## 5.3 Why HLS Was Not Chosen

HLS (HTTP Live Streaming) requires:

- segmenting audio
- generating `.m3u8` playlists
- using FFmpeg pipelines

This adds complexity unnecessary for a **10-user local network system**.

---

# 6. Frontend Technology Stack

## 6.1 Selected Frontend Architecture

Minimal stack:

- HTML5
- CSS
- Vanilla JavaScript
- HTML5 Audio API
- Canvas API
- HTML5 Drag & Drop

No framework required.

---

## 6.2 HTML5 Audio Playback

Playback handled by browser:

Example:

```
<audio id="player" autoplay></audio>
```

JS control:

```
audio.play()
audio.pause()
```

Source:  
MDN HTMLAudioElement  
https://developer.mozilla.org/en-US/docs/Web/API/HTMLAudioElement

---

## 6.3 Waveform Visualization

Randomized waveform generated using **Canvas API**.

Reason:

- fast rendering
- lightweight
- easy animation

Source:  
MDN Canvas API  
https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API

Example concept:

- generate random amplitude points
- draw vertical bars
- animate using requestAnimationFrame

---

## 6.4 Drag-and-Drop Playlist Reordering

Uses **HTML5 Drag and Drop API**

Events used:

- dragstart
- dragover
- drop

Source:  
MDN Drag and Drop API  
https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API

---

# 7. Audio Processing and Metadata

## 7.1 FFmpeg

Role:

- audio decoding
- format conversion
- sample extraction

Installation:

Download Windows build:

https://ffmpeg.org/download.html#build-windows

Add to PATH:

C:\ffmpeg\bin

---

## 7.2 Pydub

Purpose:

- simple audio manipulation
- integrates with FFmpeg

Install:

pip install pydub

Capabilities:

- convert formats
- slice audio
- export normalized audio

---

## 7.3 Mutagen

Purpose:

- read metadata tags

Install:

pip install mutagen

Supported formats:

- MP3
- FLAC
- OGG
- WAV

Extractable metadata:

- title
- artist
- album
- cover art

---

## 7.4 Python Wave Module

Built‑in module used for:

- reading raw WAV samples
- generating waveform data

No installation required.

---

# 8. Data Storage Design

Two lightweight options:

### Option A: JSON

Pros:

- simplest
- no database dependency

Cons:

- limited scalability

Example structure:

tracks.json

```
{
 "tracks":[
  {
   "id":1,
   "title":"Song",
   "artist":"Artist",
   "file":"song.mp3"
  }
 ]
}
```

---

### Option B: SQLite (Recommended)

Pros:

- reliable
- built into Python
- supports indexing

Tables:

Tracks

| id | title | artist | file_path | order |

PlaybackState

| current_track | position | playing |

---

# 9. System Architecture

High-level architecture:

```
Users (max 10)
       |
       v
Web Browser
HTML + JS + Audio
       |
HTTP Requests
       |
       v
Flask Server
-------------------------
API endpoints
Audio streaming
Playlist control
Metadata extraction
-------------------------
       |
       v
Music Directory
```

---

# 10. API Design

## Public APIs

GET /api/status

Returns playback state.

GET /api/track/{id}

Returns track metadata.

---

## Admin APIs

POST /api/login

POST /api/upload

POST /api/play

POST /api/pause

POST /api/reorder

---

# 11. Concurrency and Performance

Maximum clients: **10**

Workload type: **I/O bound**

Operations:

- file reads
- HTTP responses

Operating systems allow multiple concurrent reads from the same file.

Python releases the GIL during I/O operations, so concurrent streaming works effectively.

---

# 12. Project Directory Structure

Example structure:

```
music-streamer/
│
├── app.py
├── requirements.txt
│
├── Music/
│   ├── track1.mp3
│   └── track2.mp3
│
├── data/
│   └── tracks.db
│
├── static/
│   ├── css/
│   ├── js/
│   └── waveform.js
│
└── templates/
    ├── index.html
    └── admin.html
```

---

# 13. Implementation Roadmap

## Phase 1 – Core Backend

Tasks:

- Setup Flask
- Implement audio streaming
- Scan music directory

---

## Phase 2 – Admin Backend

- login system
- upload endpoint
- metadata extraction

---

## Phase 3 – Public Interface

- HTML audio player
- album art display
- waveform animation

---

## Phase 4 – Admin UI

- track list
- drag-and-drop
- playback control

---

## Phase 5 – Synchronization

- implement `/api/status`
- polling every 2 seconds
- timestamp alignment

---

# 14. Security Considerations

Minimal security due to local network use.

Recommendations:

- restrict server to LAN
- store hashed admin password
- validate uploads
- restrict file types

---

# 15. Key Takeaways

- **Flask** is the best backend framework for this lightweight project.
- **HTTP Range streaming with HTML5 audio** is the simplest and most reliable playback method.
- **Vanilla JavaScript + Canvas** provides all required UI functionality without heavy frameworks.
- **FFmpeg + Pydub + Mutagen** provide a complete audio processing toolchain.
- **SQLite** is recommended for playlist persistence.
- The system can easily support **10 concurrent listeners on a local network**.
- Expected playback synchronization accuracy is **~100–200 ms**, which is acceptable for casual listening.

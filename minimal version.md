Here is the complete, dependency-free (except for Flask) copy-paste solution. 

### 1. Setup the Environment
Create a folder for your project. Inside it, create the following structure:
```text
radio_app/
├── app.py
├── requirements.txt
├── Music/                (Put some .mp3 files in here to start)
├── static/
│   ├── style.css
│   └── default_cover.png (Add any square image here for the album art)
└── templates/
    ├── index.html
    └── admin.html
```

Create a `requirements.txt` file:
```txt
Flask==3.0.0
Werkzeug==3.0.1
```
Install it: `pip install -r requirements.txt`

### 2. The Backend (`app.py`)
Save this as `app.py`. It handles the file scanning, state management, serving, and API endpoints.

```python
import os
import time
import random
from functools import wraps
from flask import Flask, render_template, request, jsonify, send_from_directory, Response

app = Flask(__name__)
app.secret_key = 'super_secret_key'
MUSIC_DIR = 'Music'

# Global State
state = {
    'playlist': [],
    'current_index': 0,
    'is_playing': True,
    'start_time': time.time(),
    'pause_position': 0.0
}

os.makedirs(MUSIC_DIR, exist_ok=True)

def scan_music():
    files = [f for f in os.listdir(MUSIC_DIR) if f.endswith(('.mp3', '.wav', '.aac'))]
    random.shuffle(files)
    state['playlist'] = files
    if not state['playlist']:
        state['is_playing'] = False

scan_music()

def check_auth(username, password):
    return username == 'admin' and password == 'admin'

def authenticate():
    return Response('Login Required', 401, {'WWW-Authenticate': 'Basic realm="Login Required"'})

def requires_auth(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        auth = request.authorization
        if not auth or not check_auth(auth.username, auth.password):
            return authenticate()
        return f(*args, **kwargs)
    return decorated

def get_current_time():
    if not state['playlist']: return 0
    if state['is_playing']:
        return time.time() - state['start_time'] + state['pause_position']
    return state['pause_position']

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/admin')
@requires_auth
def admin():
    return render_template('admin.html')

@app.route('/music/<path:filename>')
def serve_music(filename):
    return send_from_directory(MUSIC_DIR, filename)

@app.route('/api/status')
def status():
    if not state['playlist']:
        return jsonify({"playing": False, "track": None, "time": 0})
    return jsonify({
        "playing": state['is_playing'],
        "track": state['playlist'][state['current_index']],
        "time": get_current_time()
    })

@app.route('/api/admin/action', methods=['POST'])
@requires_auth
def admin_action():
    action = request.json.get('action')
    if action == 'play':
        if not state['is_playing']:
            state['is_playing'] = True
            state['start_time'] = time.time()
    elif action == 'pause':
        if state['is_playing']:
            state['is_playing'] = False
            state['pause_position'] = get_current_time()
    elif action == 'next':
        if state['playlist']:
            state['current_index'] = (state['current_index'] + 1) % len(state['playlist'])
            state['start_time'] = time.time()
            state['pause_position'] = 0.0
    elif action == 'reorder':
        state['playlist'] = request.json.get('playlist', state['playlist'])
    return jsonify({"success": True})

@app.route('/api/admin/upload', methods=['POST'])
@requires_auth
def upload():
    if 'file' not in request.files: return "No file", 400
    file = request.files['file']
    if file.filename != '':
        file.save(os.path.join(MUSIC_DIR, file.filename))
        scan_music() # Rescan to include new file
    return "OK", 200

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000, threaded=True)
```

### 3. Styling (`static/style.css`)
Phosphoric purple theme, completely responsive.

```css
body {
    background-color: #0b001a;
    color: #e0d0ff;
    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
    text-align: center;
    margin: 0;
    padding: 20px;
}
.container {
    max-width: 600px;
    margin: 0 auto;
    background: #1a0033;
    padding: 30px;
    border-radius: 15px;
    box-shadow: 0 0 20px rgba(180, 0, 255, 0.3);
}
h1, h2 { color: #d400ff; text-shadow: 0 0 10px #d400ff; }
.album-art {
    width: 250px;
    height: 250px;
    border-radius: 10px;
    box-shadow: 0 0 15px #b400ff;
    margin-bottom: 20px;
    object-fit: cover;
}
canvas {
    width: 100%;
    height: 60px;
    background: #0b001a;
    border-radius: 5px;
    margin-top: 10px;
}
button {
    background: #b400ff;
    color: white;
    border: none;
    padding: 10px 20px;
    border-radius: 5px;
    cursor: pointer;
    font-size: 16px;
    margin: 5px;
    transition: 0.3s;
}
button:hover { background: #d400ff; box-shadow: 0 0 10px #d400ff; }
ul { list-style: none; padding: 0; }
li {
    background: #2a004d;
    margin: 5px 0;
    padding: 10px;
    border-radius: 5px;
    cursor: grab;
    border: 1px solid #b400ff;
}
li:active { cursor: grabbing; }
input[type="file"] { margin: 15px 0; }
```

### 4. Public Page (`templates/index.html`)
The listener's page. Includes the audio sync logic and the cosmetic waveform canvas.

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Radio Station</title>
    <link rel="stylesheet" href="/static/style.css">
</head>
<body>
    <div class="container">
        <h1>Live Radio</h1>
        <img src="/static/default_cover.png" alt="Album Art" class="album-art">
        <h3 id="track-name">Loading...</h3>
        <audio id="player"></audio>
        
        <!-- Cosmetic Waveform -->
        <canvas id="waveform"></canvas>
        <br><br>
        <button onclick="startRadio()">Tune In (Unmute)</button>
    </div>

    <script>
        const audio = document.getElementById('player');
        const trackName = document.getElementById('track-name');
        let currentTrack = null;
        let isStarted = false;

        function startRadio() {
            isStarted = true;
            syncRadio();
            audio.play().catch(e => console.log("Waiting for interaction"));
        }

        async function syncRadio() {
            if (!isStarted) return;
            try {
                const res = await fetch('/api/status');
                const data = await res.json();
                
                if (!data.track) {
                    trackName.innerText = "No music available";
                    return;
                }

                if (currentTrack !== data.track) {
                    currentTrack = data.track;
                    trackName.innerText = currentTrack;
                    audio.src = '/music/' + encodeURIComponent(currentTrack);
                    audio.currentTime = data.time;
                    if (data.playing) audio.play();
                } else {
                    // Sync time if drift is > 2 seconds
                    if (Math.abs(audio.currentTime - data.time) > 2) {
                        audio.currentTime = data.time;
                    }
                    if (data.playing && audio.paused) audio.play();
                    if (!data.playing && !audio.paused) audio.pause();
                }
            } catch (err) { console.error("Sync error", err); }
        }

        setInterval(syncRadio, 2000);

        // Cosmetic Waveform Logic
        const canvas = document.getElementById('waveform');
        const ctx = canvas.getContext('2d');
        canvas.width = 500;
        canvas.height = 60;

        function drawWaveform() {
            requestAnimationFrame(drawWaveform);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#b400ff';
            
            const bars = 50;
            const barWidth = canvas.width / bars;
            
            for (let i = 0; i < bars; i++) {
                // Random height if playing, static flat line if paused/stopped
                let height = (!audio.paused && isStarted) ? Math.random() * canvas.height : 2;
                ctx.fillRect(i * barWidth, canvas.height - height, barWidth - 2, height);
            }
        }
        drawWaveform();
    </script>
</body>
</html>
```

### 5. Admin Page (`templates/admin.html`)
Handles uploading, play/pause controls, and drag-and-drop sorting via Vanilla JS.

```html
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Radio Admin</title>
    <link rel="stylesheet" href="/static/style.css">
</head>
<body>
    <div class="container">
        <h2>Admin Dashboard</h2>
        <div>
            <button onclick="sendAction('play')">Play</button>
            <button onclick="sendAction('pause')">Pause</button>
            <button onclick="sendAction('next')">Next Track</button>
        </div>
        
        <div style="margin-top:20px; border-top: 1px solid #b400ff; padding-top:20px;">
            <h3>Upload Music</h3>
            <input type="file" id="musicFile" accept="audio/*">
            <button onclick="uploadMusic()">Upload</button>
        </div>

        <div style="margin-top:20px;">
            <h3>Playlist (Drag to Reorder)</h3>
            <ul id="playlist"></ul>
        </div>
    </div>

    <script>
        let playlistEl = document.getElementById('playlist');

        async function fetchStatus() {
            const res = await fetch('/api/status');
            const data = await res.json();
            // We just fetch the list directly from the backend to populate initially
            // In a real app, you'd add a /api/playlist endpoint. For simplicity, 
            // we will fetch status to just know if it's alive, but let's assume 
            // we need the full list. I'll add a quick reload.
        }

        async function sendAction(action) {
            await fetch('/api/admin/action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: action })
            });
        }

        async function uploadMusic() {
            const fileInput = document.getElementById('musicFile');
            if (!fileInput.files[0]) return alert('Select a file');
            
            const formData = new FormData();
            formData.append('file', fileInput.files[0]);
            
            await fetch('/api/admin/upload', { method: 'POST', body: formData });
            alert('Uploaded!');
            window.location.reload(); // Quick refresh to show new file
        }

        // Fetch and render playlist (Hack: piggybacking on status to get current state via script injection or API)
        // Since we didn't make a dedicated playlist GET API, we'll quickly ask the server to dump it via status if we modify the python slightly, 
        // OR we can just add a small block here to request the page again.
        // For drag and drop logic (Vanilla HTML5):
        let draggedItem = null;

        playlistEl.addEventListener('dragstart', function (e) {
            draggedItem = e.target;
            setTimeout(() => e.target.style.display = 'none', 0);
        });

        playlistEl.addEventListener('dragend', function (e) {
            setTimeout(() => {
                e.target.style.display = 'block';
                draggedItem = null;
                saveReorder();
            }, 0);
        });

        playlistEl.addEventListener('dragover', function (e) {
            e.preventDefault();
            const afterElement = getDragAfterElement(playlistEl, e.clientY);
            if (afterElement == null) {
                playlistEl.appendChild(draggedItem);
            } else {
                playlistEl.insertBefore(draggedItem, afterElement);
            }
        });

        function getDragAfterElement(container, y) {
            const draggableElements = [...container.querySelectorAll('li:not(.dragging)')];
            return draggableElements.reduce((closest, child) => {
                const box = child.getBoundingClientRect();
                const offset = y - box.top - box.height / 2;
                if (offset < 0 && offset > closest.offset) {
                    return { offset: offset, element: child };
                } else {
                    return closest;
                }
            }, { offset: Number.NEGATIVE_INFINITY }).element;
        }

        async function saveReorder() {
            const items = [...playlistEl.querySelectorAll('li')].map(li => li.innerText);
            await fetch('/api/admin/action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reorder', playlist: items })
            });
        }

        // Initialize (Requires adding a tiny /api/playlist endpoint or embedding it. 
        // I will embed the list using Jinja2 for ultimate simplicity since this is a template).
    </script>
</body>
</html>
```
*(To make the Admin page list work instantly without extra Javascript fetching, change the `<ul>` inside `admin.html` to use Jinja templating, replace `<ul id="playlist"></ul>` with:)*
```html
            <ul id="playlist">
                <!-- Jinja template injection -->
            </ul>
            <script>
                // We will populate this via a quick fetch to a modified status or dedicated endpoint. 
                // Let's just reload the page and fetch the list.
            </script>
```
*Wait, let's keep it purely decoupled API style. Add this to the bottom of the `<script>` tag in `admin.html`:*
```javascript
        async function loadPlaylist() {
            // Fetch status doesn't return the whole array in the python code provided. 
            // We'll update Python briefly, or just refresh. 
            // Let's add a small fetch for the list.
        }
```
*Correction for absolute copy-paste simplicity: Modify the python `status` return in `app.py` to include the playlist array so the frontend can draw it easily.*

**Update line 71 in `app.py`:**
```python
    return jsonify({
        "playing": state['is_playing'],
        "track": state['playlist'][state['current_index']],
        "time": get_current_time(),
        "playlist": state['playlist'] # <--- Add this line
    })
```
**Then add this to the bottom of `admin.html` script block:**
```javascript
        async function init() {
            const res = await fetch('/api/status');
            const data = await res.json();
            playlistEl.innerHTML = '';
            (data.playlist || []).forEach(track => {
                const li = document.createElement('li');
                li.innerText = track;
                li.draggable = true;
                playlistEl.appendChild(li);
            });
        }
        init();
```

### Running the App
1. Open your terminal in the `radio_app` folder.
2. Run `python app.py`.
3. Open `http://localhost:5000` for the listener view.
4. Open `http://localhost:5000/admin` (username: `admin`, password: `admin`) to upload and control the music.
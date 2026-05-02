import mimetypes
import os
import random
import re
import threading
import time
from pathlib import Path

from flask import Flask, Response, abort, jsonify, render_template, request
from werkzeug.utils import secure_filename

BASE_DIR = Path(__file__).resolve().parent
MUSIC_DIR = BASE_DIR / "Music"
SUPPORTED_EXTENSIONS = {".mp3", ".wav", ".aac", ".m4a", ".ogg", ".flac"}
CHUNK_SIZE = 1024 * 1024
ADMIN_USERNAME = os.environ.get("MUSIC_STREAMER_ADMIN_USER", "admin")
ADMIN_PASSWORD = os.environ.get("MUSIC_STREAMER_ADMIN_PASSWORD", "admin")

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 250 * 1024 * 1024
app.secret_key = os.environ.get("MUSIC_STREAMER_SECRET", "local-dev-secret-change-me")

MUSIC_DIR.mkdir(exist_ok=True)
state_lock = threading.Lock()
state = {
    "playlist": [],
    "current_index": 0,
    "playing": False,
    "started_at": time.time(),
    "paused_at": 0.0,
}


def is_audio_file(filename):
    return Path(filename).suffix.lower() in SUPPORTED_EXTENSIONS


def track_title(filename):
    stem = Path(filename).stem.replace("_", " ").replace("-", " ")
    return re.sub(r"\s+", " ", stem).strip() or filename


def track_payload(filename):
    return {
        "id": filename,
        "filename": filename,
        "title": track_title(filename),
        "url": f"/music/{filename}",
    }


def scan_music(preserve_current=True):
    files = sorted(
        path.name for path in MUSIC_DIR.iterdir()
        if path.is_file() and is_audio_file(path.name)
    )

    current_track = None
    if preserve_current and state["playlist"]:
        current_track = state["playlist"][state["current_index"]]

    if preserve_current:
        known_files = set(files)
        existing_order = [filename for filename in state["playlist"] if filename in known_files]
        new_files = [filename for filename in files if filename not in state["playlist"]]
        state["playlist"] = existing_order + new_files
    else:
        state["playlist"] = files

    if not files:
        state["current_index"] = 0
        state["playing"] = False
        state["paused_at"] = 0.0
        state["started_at"] = time.time()
        return

    if current_track in state["playlist"]:
        state["current_index"] = state["playlist"].index(current_track)
    else:
        state["current_index"] = min(state["current_index"], len(files) - 1)
        state["paused_at"] = 0.0
        state["started_at"] = time.time()


def current_position_unlocked():
    if not state["playlist"]:
        return 0.0
    if not state["playing"]:
        return state["paused_at"]
    return max(0.0, state["paused_at"] + (time.time() - state["started_at"]))


def reset_position_unlocked(playing=None):
    if playing is not None:
        state["playing"] = playing
    state["paused_at"] = 0.0
    state["started_at"] = time.time()


def seek_unlocked(offset):
    if not state["playlist"]:
        return
    state["paused_at"] = max(0.0, current_position_unlocked() + offset)
    state["started_at"] = time.time()


def advance_track_unlocked(step=1):
    if not state["playlist"]:
        return
    state["current_index"] = (state["current_index"] + step) % len(state["playlist"])
    reset_position_unlocked()


def status_payload_unlocked():
    playlist = [track_payload(filename) for filename in state["playlist"]]
    current = None
    if state["playlist"]:
        current = track_payload(state["playlist"][state["current_index"]])
    return {
        "playing": state["playing"],
        "position": current_position_unlocked(),
        "current_index": state["current_index"],
        "track": current,
        "playlist": playlist,
        "server_time": time.time(),
    }


def check_auth(username, password):
    return username == ADMIN_USERNAME and password == ADMIN_PASSWORD


def auth_required(view):
    def wrapped(*args, **kwargs):
        auth = request.authorization
        if not auth or not check_auth(auth.username, auth.password):
            return Response(
                "Login required",
                401,
                {"WWW-Authenticate": 'Basic realm="Music Streamer Admin"'},
            )
        return view(*args, **kwargs)

    wrapped.__name__ = view.__name__
    return wrapped


def safe_music_path(filename):
    candidate = (MUSIC_DIR / filename).resolve()
    try:
        candidate.relative_to(MUSIC_DIR.resolve())
    except ValueError:
        abort(404)
    if not candidate.is_file() or not is_audio_file(candidate.name):
        abort(404)
    return candidate


def file_iterator(path, start, length):
    with path.open("rb") as music_file:
        music_file.seek(start)
        remaining = length
        while remaining > 0:
            chunk = music_file.read(min(CHUNK_SIZE, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


def stream_file(path):
    file_size = path.stat().st_size
    range_header = request.headers.get("Range")
    mimetype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"

    if not range_header:
        headers = {
            "Content-Length": str(file_size),
            "Accept-Ranges": "bytes",
            "Content-Disposition": "inline",
        }
        return Response(file_iterator(path, 0, file_size), 200, headers=headers, mimetype=mimetype)

    match = re.match(r"bytes=(\d*)-(\d*)", range_header)
    if not match:
        abort(416)

    start_text, end_text = match.groups()
    if start_text == "" and end_text == "":
        abort(416)

    if start_text == "":
        suffix_length = int(end_text)
        start = max(file_size - suffix_length, 0)
        end = file_size - 1
    else:
        start = int(start_text)
        end = int(end_text) if end_text else file_size - 1

    if start >= file_size or end < start:
        return Response(status=416, headers={"Content-Range": f"bytes */{file_size}"})

    end = min(end, file_size - 1)
    length = end - start + 1
    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
        "Content-Disposition": "inline",
    }
    return Response(file_iterator(path, start, length), 206, headers=headers, mimetype=mimetype)


with state_lock:
    scan_music(preserve_current=False)
    state["playing"] = bool(state["playlist"])


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/admin")
@auth_required
def admin():
    return render_template("admin.html")


@app.route("/music/<path:filename>")
def music(filename):
    return stream_file(safe_music_path(filename))


@app.route("/api/status")
def status():
    with state_lock:
        scan_music()
        return jsonify(status_payload_unlocked())


@app.route("/api/track-ended", methods=["POST"])
def track_ended():
    data = request.get_json(silent=True) or {}
    ended_id = data.get("track_id")
    with state_lock:
        if state["playlist"] and ended_id == state["playlist"][state["current_index"]]:
            advance_track_unlocked()
        return jsonify(status_payload_unlocked())


@app.route("/api/admin/action", methods=["POST"])
@auth_required
def admin_action():
    data = request.get_json(silent=True) or {}
    action = data.get("action")

    with state_lock:
        scan_music()
        if action == "play":
            if state["playlist"] and not state["playing"]:
                state["playing"] = True
                state["started_at"] = time.time()
        elif action == "pause":
            if state["playing"]:
                state["paused_at"] = current_position_unlocked()
                state["playing"] = False
        elif action == "next":
            advance_track_unlocked(1)
        elif action == "previous":
            advance_track_unlocked(-1)
        elif action == "seek":
            try:
                offset = float(data.get("offset", 0))
            except (TypeError, ValueError):
                return jsonify({"success": False, "error": "Invalid seek offset"}), 400
            seek_unlocked(offset)
        elif action == "select":
            track_id = data.get("track_id")
            if track_id not in state["playlist"]:
                return jsonify({"success": False, "error": "Unknown track"}), 400
            state["current_index"] = state["playlist"].index(track_id)
            reset_position_unlocked(playing=True)
        elif action == "reorder":
            requested = data.get("playlist") or []
            if sorted(requested) != sorted(state["playlist"]):
                return jsonify({"success": False, "error": "Playlist mismatch"}), 400
            current_track = state["playlist"][state["current_index"]] if state["playlist"] else None
            state["playlist"] = requested
            if current_track in requested:
                state["current_index"] = requested.index(current_track)
        elif action == "shuffle":
            current_track = state["playlist"][state["current_index"]] if state["playlist"] else None
            upcoming_tracks = [filename for filename in state["playlist"] if filename != current_track]
            random.shuffle(upcoming_tracks)
            state["playlist"] = ([current_track] if current_track else []) + upcoming_tracks
            state["current_index"] = 0
        elif action == "delete":
            track_id = data.get("track_id")
            current_track = state["playlist"][state["current_index"]] if state["playlist"] else None
            if track_id == current_track:
                return jsonify({"success": False, "error": "Cannot delete the currently playing track"}), 400
            if track_id not in state["playlist"]:
                return jsonify({"success": False, "error": "Unknown track"}), 400

            safe_music_path(track_id).unlink()
            state["playlist"] = [filename for filename in state["playlist"] if filename != track_id]
            if current_track in state["playlist"]:
                state["current_index"] = state["playlist"].index(current_track)
            else:
                state["current_index"] = 0
            if not state["playlist"]:
                state["playing"] = False
                state["paused_at"] = 0.0
                state["started_at"] = time.time()
        else:
            return jsonify({"success": False, "error": "Unknown action"}), 400

        return jsonify({"success": True, "status": status_payload_unlocked()})


@app.route("/api/admin/upload", methods=["POST"])
@auth_required
def upload():
    uploaded_files = request.files.getlist("files") or request.files.getlist("file")
    if not uploaded_files:
        return jsonify({"success": False, "error": "No files uploaded"}), 400

    saved = []
    for uploaded_file in uploaded_files:
        if not uploaded_file.filename:
            continue
        filename = secure_filename(uploaded_file.filename)
        if not filename or not is_audio_file(filename):
            return jsonify({"success": False, "error": f"Unsupported file: {uploaded_file.filename}"}), 400

        destination = MUSIC_DIR / filename
        counter = 1
        while destination.exists():
            stem = Path(filename).stem
            suffix = Path(filename).suffix
            destination = MUSIC_DIR / f"{stem}-{counter}{suffix}"
            counter += 1

        uploaded_file.save(destination)
        saved.append(destination.name)

    with state_lock:
        scan_music()
        if state["playlist"] and not state["playing"]:
            state["playing"] = True
            state["started_at"] = time.time()
        return jsonify({"success": True, "saved": saved, "status": status_payload_unlocked()})


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, threaded=True)

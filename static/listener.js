const audio = document.getElementById('player');
const trackTitle = document.getElementById('track-title');
const statusLine = document.getElementById('status-line');
const tuneButton = document.getElementById('tune-button');
const muteButton = document.getElementById('mute-button');
const canvas = document.getElementById('waveform');
const context = canvas.getContext('2d');

let currentTrackId = null;
let tunedIn = false;
let lastStatus = null;
let endedTrackId = null;

function resizeCanvas() {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 640;
  const height = canvas.clientHeight || 150;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

function setStatus(message) {
  statusLine.textContent = message;
}

function trackName(track) {
  return track ? track.title || track.filename : 'Waiting for music';
}

async function fetchStatus() {
  const response = await fetch('/api/status', { cache: 'no-store' });
  if (!response.ok) {
    throw new Error('Unable to read radio status');
  }
  return response.json();
}

async function syncRadio() {
  try {
    const status = await fetchStatus();
    lastStatus = status;

    if (!status.track) {
      currentTrackId = null;
      audio.removeAttribute('src');
      trackTitle.textContent = 'No music available';
      setStatus('Ask the admin to upload a track.');
      return;
    }

    const trackChanged = currentTrackId !== status.track.id;
    if (trackChanged) {
      currentTrackId = status.track.id;
      endedTrackId = null;
      trackTitle.textContent = trackName(status.track);
      audio.src = status.track.url;
      audio.load();
    }

    if (!tunedIn) {
      setStatus(status.playing ? 'Live broadcast is ready.' : 'Broadcast is paused.');
      return;
    }

    if (Number.isFinite(status.position) && Math.abs(audio.currentTime - status.position) > 1.25) {
      audio.currentTime = Math.max(0, status.position);
    }

    if (status.playing) {
      await audio.play();
      setStatus('You are synced with the room.');
    } else if (!audio.paused) {
      audio.pause();
      setStatus('Broadcast paused by admin.');
    } else {
      setStatus('Broadcast paused by admin.');
    }
  } catch (error) {
    setStatus('Connection lost. Retrying...');
    console.error(error);
  }
}

async function reportTrackEnded() {
  if (!currentTrackId || endedTrackId === currentTrackId) {
    return;
  }
  endedTrackId = currentTrackId;
  try {
    const response = await fetch('/api/track-ended', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track_id: currentTrackId }),
    });
    if (response.ok) {
      await syncRadio();
    }
  } catch (error) {
    console.error(error);
  }
}

function drawWaveform() {
  requestAnimationFrame(drawWaveform);
  const width = canvas.clientWidth || 640;
  const height = canvas.clientHeight || 150;
  const bars = Math.max(32, Math.floor(width / 12));
  const gap = 4;
  const barWidth = width / bars - gap;
  const active = tunedIn && lastStatus && lastStatus.playing && !audio.paused;

  context.clearRect(0, 0, width, height);
  context.fillStyle = 'rgba(255, 246, 216, 0.09)';
  context.fillRect(0, height / 2 - 1, width, 2);

  for (let index = 0; index < bars; index += 1) {
    const wave = Math.sin(Date.now() / 190 + index * 0.55);
    const randomLift = active ? Math.random() * 0.42 : 0.04;
    const amplitude = active ? 0.18 + Math.abs(wave) * 0.42 + randomLift : 0.05;
    const barHeight = Math.max(6, height * Math.min(amplitude, 0.94));
    const x = index * (barWidth + gap);
    const y = (height - barHeight) / 2;
    const gradient = context.createLinearGradient(0, y, 0, y + barHeight);
    gradient.addColorStop(0, '#fff1b8');
    gradient.addColorStop(0.48, '#ef7d4f');
    gradient.addColorStop(1, '#49b7a8');
    context.fillStyle = gradient;
    context.fillRect(x, y, barWidth, barHeight);
  }
}

tuneButton.addEventListener('click', async () => {
  tunedIn = true;
  tuneButton.textContent = 'Synced';
  await syncRadio();
});

muteButton.addEventListener('click', () => {
  audio.muted = !audio.muted;
  muteButton.textContent = audio.muted ? 'Unmute' : 'Mute';
});

audio.addEventListener('ended', reportTrackEnded);
window.addEventListener('resize', resizeCanvas);

resizeCanvas();
drawWaveform();
syncRadio();
setInterval(syncRadio, 2000);

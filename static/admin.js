const playlistElement = document.getElementById('playlist');
const currentTrackElement = document.getElementById('current-track');
const playbackPositionElement = document.getElementById('playback-position');
const playbackStateElement = document.getElementById('playback-state');
const fileInput = document.getElementById('music-files');
const fileSummary = document.getElementById('file-summary');
const uploadButton = document.getElementById('upload-button');
const uploadMessage = document.getElementById('upload-message');
const refreshButton = document.getElementById('refresh-button');
const shuffleButton = document.getElementById('shuffle-button');

let playlist = [];
let currentTrackId = null;
let draggedItem = null;
let isDragging = false;
let suppressNextClick = false;

function formatPosition(seconds) {
  const safeSeconds = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = String(safeSeconds % 60).padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function setMessage(message, isError = false) {
  uploadMessage.textContent = message;
  uploadMessage.classList.toggle('error', isError);
}

async function api(path, options = {}) {
  const response = await fetch(path, options);
  const contentType = response.headers.get('content-type') || '';
  const payload = contentType.includes('application/json') ? await response.json() : null;
  if (!response.ok) {
    throw new Error((payload && payload.error) || 'Request failed');
  }
  return payload;
}

function renderPlaylist() {
  if (isDragging) {
    return;
  }

  playlistElement.innerHTML = '';
  if (!playlist.length) {
    const emptyItem = document.createElement('li');
    emptyItem.className = 'empty-item';
    emptyItem.textContent = 'No tracks yet. Upload music to begin.';
    playlistElement.appendChild(emptyItem);
    return;
  }

  playlist.forEach((track, index) => {
    const item = document.createElement('li');
    item.className = 'playlist-item';
    item.draggable = true;
    item.dataset.trackId = track.id;
    if (track.id === currentTrackId) {
      item.classList.add('active');
    }
    item.innerHTML = `<span class="track-number">${index + 1}</span><span class="track-title">${track.title}</span><span class="track-actions"></span>`;
    const actions = item.querySelector('.track-actions');
    if (track.id === currentTrackId) {
      actions.innerHTML = '<span class="drag-handle">Playing</span>';
    } else {
      const deleteButton = document.createElement('button');
      deleteButton.className = 'delete-track-button';
      deleteButton.type = 'button';
      deleteButton.textContent = 'Delete';
      deleteButton.addEventListener('click', (event) => {
        event.stopPropagation();
        deleteTrack(track);
      });
      actions.appendChild(deleteButton);
    }
    item.addEventListener('click', () => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      sendAction('select', { track_id: track.id });
    });
    playlistElement.appendChild(item);
  });
}

async function loadStatus() {
  if (isDragging) {
    return;
  }

  const status = await api('/api/status');
  if (isDragging) {
    return;
  }

  playlist = status.playlist || [];
  currentTrackId = status.track ? status.track.id : null;
  currentTrackElement.textContent = status.track ? status.track.title : 'Nothing loaded';
  playbackPositionElement.textContent = status.track ? formatPosition(status.position) : '0:00';
  playbackStateElement.textContent = status.playing ? 'Playing' : 'Paused';
  playbackStateElement.classList.toggle('is-playing', Boolean(status.playing));
  renderPlaylist();
}

async function sendAction(action, extra = {}) {
  try {
    const payload = await api('/api/admin/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...extra }),
    });
    playlist = payload.status.playlist || [];
    currentTrackId = payload.status.track ? payload.status.track.id : null;
    currentTrackElement.textContent = payload.status.track ? payload.status.track.title : 'Nothing loaded';
    playbackPositionElement.textContent = payload.status.track ? formatPosition(payload.status.position) : '0:00';
    playbackStateElement.textContent = payload.status.playing ? 'Playing' : 'Paused';
    playbackStateElement.classList.toggle('is-playing', Boolean(payload.status.playing));
    renderPlaylist();
  } catch (error) {
    setMessage(error.message, true);
  }
}

async function deleteTrack(track) {
  const confirmed = window.confirm(`Delete "${track.title}" from the Music folder? This cannot be undone.`);
  if (!confirmed) {
    return;
  }
  await sendAction('delete', { track_id: track.id });
}

async function saveReorder() {
  const orderedIds = [...playlistElement.querySelectorAll('.playlist-item')].map((item) => item.dataset.trackId);
  if (!orderedIds.length) {
    return;
  }
  await sendAction('reorder', { playlist: orderedIds });
}

function getDragAfterElement(container, y) {
  const draggableElements = [...container.querySelectorAll('.playlist-item:not(.dragging)')];
  return draggableElements.reduce((closest, child) => {
    const box = child.getBoundingClientRect();
    const offset = y - box.top - box.height / 2;
    if (offset < 0 && offset > closest.offset) {
      return { offset, element: child };
    }
    return closest;
  }, { offset: Number.NEGATIVE_INFINITY, element: null }).element;
}

document.querySelectorAll('[data-action]').forEach((button) => {
  button.addEventListener('click', () => sendAction(button.dataset.action));
});

document.querySelectorAll('[data-seek]').forEach((button) => {
  button.addEventListener('click', () => sendAction('seek', { offset: Number(button.dataset.seek) }));
});

playlistElement.addEventListener('dragstart', (event) => {
  const item = event.target.closest('.playlist-item');
  if (!item) {
    return;
  }
  draggedItem = item;
  isDragging = true;
  item.classList.add('dragging');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', item.dataset.trackId);
});

playlistElement.addEventListener('dragend', async () => {
  if (!draggedItem) {
    isDragging = false;
    return;
  }
  draggedItem.classList.remove('dragging');
  draggedItem = null;
  isDragging = false;
  suppressNextClick = true;
  await saveReorder();
  window.setTimeout(() => {
    suppressNextClick = false;
  }, 0);
});

playlistElement.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (!draggedItem) {
    return;
  }
  const afterElement = getDragAfterElement(playlistElement, event.clientY);
  if (!afterElement) {
    playlistElement.appendChild(draggedItem);
  } else {
    playlistElement.insertBefore(draggedItem, afterElement);
  }
});

fileInput.addEventListener('change', () => {
  const count = fileInput.files.length;
  fileSummary.textContent = count ? `${count} file${count === 1 ? '' : 's'} selected` : 'No files selected';
});

uploadButton.addEventListener('click', async () => {
  if (!fileInput.files.length) {
    setMessage('Choose at least one audio file first.', true);
    return;
  }

  const formData = new FormData();
  [...fileInput.files].forEach((file) => formData.append('files', file));

  uploadButton.disabled = true;
  setMessage('Uploading...');
  try {
    const payload = await api('/api/admin/upload', { method: 'POST', body: formData });
    setMessage(`Uploaded ${payload.saved.length} file${payload.saved.length === 1 ? '' : 's'}.`);
    fileInput.value = '';
    fileSummary.textContent = 'No files selected';
    await loadStatus();
  } catch (error) {
    setMessage(error.message, true);
  } finally {
    uploadButton.disabled = false;
  }
});

refreshButton.addEventListener('click', loadStatus);
shuffleButton.addEventListener('click', () => sendAction('shuffle'));

loadStatus();
setInterval(loadStatus, 1000);

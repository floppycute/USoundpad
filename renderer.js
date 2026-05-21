const { ipcRenderer } = require('electron');

const navButtons = document.querySelectorAll('.nav-btn');
const pages = document.querySelectorAll('.page');

navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        const targetPage = btn.dataset.page;
        navButtons.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        pages.forEach(page => page.classList.remove('active'));
        document.getElementById(`${targetPage}-page`).classList.add('active');
        if (targetPage === 'home') {
            loadTracks();
        }
    });
});

document.getElementById('minimize-btn').addEventListener('click', () => {
    ipcRenderer.send('window-minimize');
});

document.getElementById('maximize-btn').addEventListener('click', () => {
    ipcRenderer.send('window-maximize');
});

document.getElementById('close-btn').addEventListener('click', () => {
    ipcRenderer.send('window-close');
});

async function loadTracks() {
    const grid = document.getElementById('tracks-grid');
    grid.innerHTML = '<div class="loading">Загрузка треков...</div>';
    
    try {
        const tracks = await ipcRenderer.invoke('get-tracks');
        
        if (tracks.length === 0) {
            grid.innerHTML = '<div class="empty-state">Нет треков. Добавьте аудио файлы!</div>';
            return;
        }
        
        grid.innerHTML = '';
        
        tracks.forEach(track => {
            const card = createTrackCard(track);
            grid.appendChild(card);
        });
    } catch (error) {
        console.error('Error loading tracks:', error);
        grid.innerHTML = '<div class="empty-state">Ошибка загрузки треков</div>';
    }
}

function createTrackCard(track) {
    const card = document.createElement('div');
    card.className = 'track-card';
    
    const extension = track.filename.split('.').pop().toUpperCase();
    
    card.innerHTML = `
        <div class="track-icon">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2">
                <polygon points="5 3 19 12 5 21 5 3"/>
            </svg>
        </div>
        <div class="track-name" title="${track.name}">${track.name}</div>
        <div class="track-format">${extension}</div>
    `;

    card.addEventListener('click', async () => {
        playTrack(track);
        card.style.transform = 'scale(0.95)';
        setTimeout(() => {
            card.style.transform = '';
        }, 100);
    });
    
    return card;
}

async function playTrack(track) {
    try {
        const result = await ipcRenderer.invoke('play-audio', track.path);
        
        if (!result.success) {
            console.error('Failed to play:', result.error);
        }
    } catch (error) {
        console.error('Error playing track:', error);
    }
}

document.getElementById('open-folder-btn').addEventListener('click', async () => {
    await ipcRenderer.invoke('open-music-folder');
});

document.getElementById('select-files-btn').addEventListener('click', async () => {
    const files = await ipcRenderer.invoke('select-audio-file');
    
    if (files && files.length > 0) {
        for (const file of files) {
            await addAudioFile(file);
        }
    }
});

const dropzone = document.getElementById('dropzone');

dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.add('dragover');
});

dropzone.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove('dragover');
});

dropzone.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove('dragover');
    const files = Array.from(e.dataTransfer.files);
    const audioFiles = files.filter(file => {
        const ext = file.name.split('.').pop().toLowerCase();
        return ['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext);
    });
    
    for (const file of audioFiles) {
        await addAudioFile(file.path);
    }
});

async function addAudioFile(filePath) {
    const addedFilesContainer = document.getElementById('added-files');
    const fileElement = document.createElement('div');
    fileElement.className = 'added-file';
    
    const fileName = filePath.split(/[\\/]/).pop();
    
    fileElement.innerHTML = `
        <div class="added-file-icon">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2">
                <path d="M9 18V5l12-2v13"/>
                <circle cx="6" cy="18" r="3"/>
                <circle cx="18" cy="16" r="3"/>
            </svg>
        </div>
        <div class="added-file-info">
            <div class="added-file-name">${fileName}</div>
            <div class="added-file-status">Добавление...</div>
        </div>
    `;
    
    addedFilesContainer.insertBefore(fileElement, addedFilesContainer.firstChild);
    
    try {
        const result = await ipcRenderer.invoke('add-audio', filePath);
        
        if (result.success) {
            fileElement.querySelector('.added-file-status').textContent = '✓ Добавлено';
            fileElement.querySelector('.added-file-status').style.color = '#4caf50';
            setTimeout(() => {
                fileElement.style.opacity = '0';
                fileElement.style.transform = 'translateX(20px)';
                setTimeout(() => fileElement.remove(), 300);
            }, 2000);
        } else {
            fileElement.querySelector('.added-file-status').textContent = '✗ Ошибка';
            fileElement.querySelector('.added-file-status').style.color = '#f44336';
        }
    } catch (error) {
        console.error('Error adding file:', error);
        fileElement.querySelector('.added-file-status').textContent = '✗ Ошибка';
        fileElement.querySelector('.added-file-status').style.color = '#f44336';
    }
}

loadTracks();

document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target === document.body) {
        e.preventDefault();
        if (document.getElementById('home-page').classList.contains('active')) {
            loadTracks();
        }
    }
    if (e.ctrlKey && e.code === 'KeyO') {
        e.preventDefault();
        ipcRenderer.invoke('open-music-folder');
    }
});
const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const os = require('os');

let mainWindow;
const APP_DIR = path.join(os.homedir(), 'AppData', 'Local', 'Unix', 'Soundpad');
const MUSIC_DIR = path.join(APP_DIR, 'Music');
const CONFIG_FILE = path.join(APP_DIR, 'config.json');
const TRACKS_CONFIG = path.join(APP_DIR, 'tracks.json');

const defaultSettings = {
  language: 'ru',
  background: 'gradient',
  customBackground: '#0a0a0a'
};

const defaultTrackSettings = {
  repeatCount: 1,
  cooldown: 0,
  volume: 1.0
};

function ensureDirectories() {
  if (!fs.existsSync(APP_DIR)) {
    fs.mkdirSync(APP_DIR, { recursive: true });
  }
  if (!fs.existsSync(MUSIC_DIR)) {
    fs.mkdirSync(MUSIC_DIR, { recursive: true });
  }
}

function loadSettings() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return { ...defaultSettings, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
    }
  } catch (error) {
    console.error('Error loading settings:', error);
  }
  return defaultSettings;
}

function saveSettings(settings) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(settings, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving settings:', error);
    return false;
  }
}

function loadTracksConfig() {
  try {
    if (fs.existsSync(TRACKS_CONFIG)) {
      const config = JSON.parse(fs.readFileSync(TRACKS_CONFIG, 'utf8'));
      return config.tracks || [];
    }
  } catch (error) {
    console.error('Error loading tracks config:', error);
  }
  return [];
}

function saveTracksConfig(tracks) {
  try {
    const config = {
      tracks: tracks.map(track => ({
        path: track.path.replace(MUSIC_DIR, '%WorkingDir%\\Music'),
        settings: track.settings || defaultTrackSettings
      }))
    };
    fs.writeFileSync(TRACKS_CONFIG, JSON.stringify(config, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving tracks config:', error);
    return false;
  }
}

function scanAndSyncTracks() {
  const savedTracks = loadTracksConfig();
  const actualFiles = fs.existsSync(MUSIC_DIR) 
    ? fs.readdirSync(MUSIC_DIR).filter(file => 
        /\.(mp3|wav|ogg|flac|m4a)$/i.test(file))
    : [];

  const tracks = [];
  for (const file of actualFiles) {
    const fullPath = path.join(MUSIC_DIR, file);
    const configPath = fullPath.replace(MUSIC_DIR, '%WorkingDir%\\Music');
    const existingConfig = savedTracks.find(t => 
      t.path.toLowerCase() === configPath.toLowerCase());
    
    tracks.push({
      name: file.replace(/\.[^/.]+$/, ''),
      path: fullPath,
      filename: file,
      settings: existingConfig?.settings || defaultTrackSettings
    });
  }

  saveTracksConfig(tracks);  
  return tracks;
}

function createWindow() {
  const settings = loadSettings();
  
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    minWidth: 700,
    minHeight: 500,
    frame: false,
    transparent: false,
    backgroundColor: settings.customBackground,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      enableRemoteModule: true
    }
  });

  mainWindow.loadFile('index.html');
  
  ensureDirectories();
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('get-tracks', async () => {
  try {
    return scanAndSyncTracks();
  } catch (error) {
    console.error('Error getting tracks:', error);
    return [];
  }
});

ipcMain.handle('play-audio', async (event, audioPath, settings) => {
  try {
    const trackSettings = { ...defaultTrackSettings, ...settings };
    const pythonScript = path.join(__dirname, 'player.py');
    
    if (!fs.existsSync(pythonScript)) {
      const scriptContent = `import sys
import os
import time

def play_audio(file_path):
    try:
        try:
            import pygame
            pygame.mixer.init()
            sound = pygame.mixer.Sound(file_path)
            sound.play()
            while pygame.mixer.get_busy():
                time.sleep(0.1)
            return
        except ImportError:
            pass
        
        try:
            from playsound import playsound
            playsound(file_path)
            return
        except ImportError:
            pass
        
        if sys.platform == 'win32':
            import winsound
            winsound.PlaySound(file_path, winsound.SND_FILENAME)
            return
            
    except Exception as e:
        print(f"Error: {e}", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(1)
    play_audio(sys.argv[1])
`;
      fs.writeFileSync(pythonScript, scriptContent);
    }

    for (let i = 0; i < trackSettings.repeatCount; i++) {
      const child = spawn('python', [pythonScript, audioPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
      
      if (i < trackSettings.repeatCount - 1 && trackSettings.cooldown > 0) {
        await new Promise(resolve => setTimeout(resolve, trackSettings.cooldown * 1000));
      }
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error playing audio:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('update-track-settings', async (event, trackPath, settings) => {
  try {
    const tracks = scanAndSyncTracks();
    const track = tracks.find(t => t.path === trackPath);
    
    if (track) {
      track.settings = { ...defaultTrackSettings, ...settings };
      saveTracksConfig(tracks);
      return { success: true };
    }
    
    return { success: false, error: 'Track not found' };
  } catch (error) {
    console.error('Error updating track settings:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('add-audio', async (event, filePath) => {
  try {
    const fileName = path.basename(filePath);
    const destPath = path.join(MUSIC_DIR, fileName);
    
    if (!fs.existsSync(destPath)) {
      fs.copyFileSync(filePath, destPath);
    }
    
    const tracks = scanAndSyncTracks();
    const track = tracks.find(t => t.filename === fileName);
    
    return { success: true, track };
  } catch (error) {
    console.error('Error adding audio:', error);
    return { success: false, error: error.message };
  }
});

ipcMain.handle('select-audio-file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a'] }
    ]
  });
  
  return result.filePaths;
});

ipcMain.handle('open-music-folder', async () => {
  require('child_process').exec(`explorer "${MUSIC_DIR}"`);
});

ipcMain.handle('get-settings', async () => {
  return loadSettings();
});

ipcMain.handle('save-settings', async (event, settings) => {
  return saveSettings(settings);
});

ipcMain.on('window-minimize', () => {
  mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
});

ipcMain.on('window-close', () => {
  mainWindow.close();
});
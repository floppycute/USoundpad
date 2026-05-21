import sys
import os

def play_audio(file_path):
    try:
        try:
            import pygame
            pygame.mixer.init()
            sound = pygame.mixer.Sound(file_path)
            sound.play()

            import time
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
        print(f"Error playing audio: {e}", file=sys.stderr)
        sys.exit(1)
if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python player.py <audio_file>", file=sys.stderr)
        sys.exit(1)
    audio_path = sys.argv[1]
    if not os.path.exists(audio_path):
        print(f"File not found: {audio_path}", file=sys.stderr)
        sys.exit(1)
    play_audio(audio_path)
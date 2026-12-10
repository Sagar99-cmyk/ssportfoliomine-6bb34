export const GITIGNORE_CONTENT = `.venv
/.idea
__pycache__/
*.pyc
notes/
screenshots/
`;

export const REQUIREMENTS_CONTENT = `pyttsx3~=2.90
wikipedia~=1.4.0
PyAutoGUI~=0.9.54
SpeechRecognition~=3.10.4
pyjokes==0.6.0
`;

export const JARVIS_PYTHON_SCRIPT = `"""Jarvis Desktop Voice Assistant (Bilingual EN/FR).

Matches the modular STRINGS architecture and cross-platform Linux/Windows support.
"""

from __future__ import annotations

import datetime
import os
import platform
import random
import subprocess
import webbrowser
from pathlib import Path

import pyautogui
import pyjokes
import pyttsx3
import speech_recognition as sr
import wikipedia

STRINGS = {
    "en": {
        "morning": "Good morning! I am Jarvis. How may I assist you today?",
        "afternoon": "Good afternoon! I am Jarvis. How may I assist you?",
        "evening": "Good evening! I am Jarvis. What can I do for you?",
        "listening": "Listening...",
        "unknown": "I did not catch that. Please repeat your command.",
        "time": "The current time is {time}.",
        "date": "Today is {date}.",
        "wiki_searching": "Searching Wikipedia for {query}.",
        "wiki_none": "I could not find a Wikipedia summary for {query}.",
        "opening": "Opening {site}.",
        "note_prompt": "What should I write in your note?",
        "note_saved": "Note saved to {path}.",
        "screenshot_saved": "Screenshot saved to {path}.",
        "music_none": "No audio files were found in your Music folder.",
        "music_playing": "Playing {track}.",
        "goodbye": "Goodbye. Shutting down Jarvis assistant.",
        "shutdown": "Shutting down the system.",
        "restart": "Restarting the system.",
    },
    "fr": {
        "morning": "Bonjour ! Je suis Jarvis. Comment puis-je vous aider ?",
        "afternoon": "Bon après-midi ! Je suis Jarvis. Que puis-je faire pour vous ?",
        "evening": "Bonsoir ! Je suis Jarvis. En quoi puis-je vous être utile ?",
        "listening": "À l'écoute...",
        "unknown": "Je n'ai pas compris. Pouvez-vous répéter votre commande ?",
        "time": "Il est actuellement {time}.",
        "date": "Nous sommes le {date}.",
        "wiki_searching": "Recherche sur Wikipédia pour {query}.",
        "wiki_none": "Aucun résumé Wikipédia trouvé pour {query}.",
        "opening": "Ouverture de {site}.",
        "note_prompt": "Que dois-je écrire dans votre note ?",
        "note_saved": "Note enregistrée dans {path}.",
        "screenshot_saved": "Capture d'écran enregistrée dans {path}.",
        "music_none": "Aucun fichier audio trouvé dans votre dossier Musique.",
        "music_playing": "Lecture de {track}.",
        "goodbye": "Au revoir. Fermeture de Jarvis.",
        "shutdown": "Extinction du système en cours.",
        "restart": "Redémarrage du système en cours.",
    },
}

FRENCH_HINTS = (
    "bonjour",
    "heure",
    "date",
    "wikipédia",
    "wikipedia",
    "ouvre",
    "ouvrir",
    "musique",
    "blague",
    "capture",
    "note",
    "éteindre",
    "redémarrer",
    "au revoir",
    "quitter",
)


def detect_language(text: str, default_lang: str = "en") -> str:
    lowered = text.lower()
    if any(hint in lowered for hint in FRENCH_HINTS):
        return "fr"
    if any(word in lowered for word in ("hello", "time", "date", "open", "play", "joke", "note", "screenshot")):
        return "en"
    return default_lang


def create_tts_engine() -> pyttsx3.Engine:
    engine = pyttsx3.init()
    engine.setProperty("rate", 175)
    return engine


def speak(engine: pyttsx3.Engine, message: str) -> None:
    print(f"Jarvis: {message}")
    engine.say(message)
    engine.runAndWait()


def listen(recognizer: sr.Recognizer, lang: str = "en") -> str:
    locale = "fr-FR" if lang == "fr" else "en-US"
    with sr.Microphone() as source:
        print(STRINGS[lang]["listening"])
        recognizer.pause_threshold = 0.8
        recognizer.adjust_for_ambient_noise(source, duration=0.4)
        audio = recognizer.listen(source)
    try:
        query = recognizer.recognize_google(audio, language=locale)
        print(f"User: {query}")
        return query
    except sr.UnknownValueError:
        return ""
    except sr.RequestError as exc:
        print(f"Speech service error: {exc}")
        return ""


def greet_user(engine: pyttsx3.Engine, lang: str = "en") -> None:
    hour = datetime.datetime.now().hour
    if 5 <= hour < 12:
        key = "morning"
    elif 12 <= hour < 18:
        key = "afternoon"
    else:
        key = "evening"
    speak(engine, STRINGS[lang][key])


def open_media_file(file_path: Path) -> None:
    if platform.system() == "Windows":
        os.startfile(str(file_path))  # type: ignore[attr-defined]
    elif platform.system() == "Darwin":
        subprocess.Popen(["open", str(file_path)])
    else:
        subprocess.Popen(["xdg-open", str(file_path)])


def handle_power(action: str) -> None:
    system_name = platform.system()
    if system_name == "Windows":
        flag = "/s" if action == "shutdown" else "/r"
        subprocess.run(["shutdown", flag, "/t", "5"], check=False)
    else:
        cmd = "poweroff" if action == "shutdown" else "reboot"
        subprocess.run(["systemctl", cmd], check=False)


def main() -> None:
    engine = create_tts_engine()
    recognizer = sr.Recognizer()
    current_lang = "en"
    notes_dir = Path("notes")
    screenshots_dir = Path("screenshots")
    notes_dir.mkdir(exist_ok=True)
    screenshots_dir.mkdir(exist_ok=True)

    greet_user(engine, current_lang)

    while True:
        raw_query = listen(recognizer, current_lang)
        if not raw_query:
            continue

        current_lang = detect_language(raw_query, current_lang)
        query = raw_query.lower()

        if any(word in query for word in ("exit", "quit", "stop", "au revoir", "quitter")):
            speak(engine, STRINGS[current_lang]["goodbye"])
            break

        if any(word in query for word in ("time", "heure")):
            now = datetime.datetime.now().strftime("%H:%M")
            speak(engine, STRINGS[current_lang]["time"].format(time=now))
        elif any(word in query for word in ("date", "jour")):
            today = datetime.datetime.now().strftime("%A %d %B %Y")
            speak(engine, STRINGS[current_lang]["date"].format(date=today))
        elif "wikipedia" in query or "wikipédia" in query:
            topic = query.replace("wikipedia", "").replace("wikipédia", "").strip()
            wikipedia.set_lang(current_lang)
            speak(engine, STRINGS[current_lang]["wiki_searching"].format(query=topic))
            try:
                summary = wikipedia.summary(topic, sentences=2)
                speak(engine, summary)
            except Exception:
                speak(engine, STRINGS[current_lang]["wiki_none"].format(query=topic))
        elif "youtube" in query:
            speak(engine, STRINGS[current_lang]["opening"].format(site="YouTube"))
            webbrowser.open("https://www.youtube.com")
        elif "google" in query:
            speak(engine, STRINGS[current_lang]["opening"].format(site="Google"))
            webbrowser.open("https://www.google.com")
        elif any(word in query for word in ("joke", "blague")):
            speak(engine, pyjokes.get_joke(language="en"))
        elif any(word in query for word in ("screenshot", "capture")):
            timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
            target = screenshots_dir / f"jarvis_{timestamp}.png"
            pyautogui.screenshot(str(target))
            speak(engine, STRINGS[current_lang]["screenshot_saved"].format(path=target))
        elif any(word in query for word in ("note", "mémo")):
            speak(engine, STRINGS[current_lang]["note_prompt"])
            note_body = listen(recognizer, current_lang)
            if note_body:
                timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
                note_path = notes_dir / f"note_{timestamp}.txt"
                note_path.write_text(note_body, encoding="utf-8")
                speak(engine, STRINGS[current_lang]["note_saved"].format(path=note_path))
        elif any(word in query for word in ("music", "musique", "play")):
            music_dir = Path.home() / "Music"
            tracks = [p for p in music_dir.glob("*") if p.suffix.lower() in {".mp3", ".wav", ".ogg", ".flac"}]
            if tracks:
                choice = random.choice(tracks)
                speak(engine, STRINGS[current_lang]["music_playing"].format(track=choice.name))
                open_media_file(choice)
            else:
                speak(engine, STRINGS[current_lang]["music_none"])
        elif any(word in query for word in ("shutdown", "éteindre")):
            speak(engine, STRINGS[current_lang]["shutdown"])
            handle_power("shutdown")
            break
        elif any(word in query for word in ("restart", "redémarrer")):
            speak(engine, STRINGS[current_lang]["restart"])
            handle_power("restart")
            break
        else:
            speak(engine, STRINGS[current_lang]["unknown"])


if __name__ == "__main__":
    main()
`;

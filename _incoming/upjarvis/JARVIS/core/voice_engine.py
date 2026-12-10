"""Bilingual EN/FR voice recognition and TTS wrapper for JARVIS Virtual Computer."""

from __future__ import annotations

import logging
import threading

import pyttsx3
import speech_recognition as sr

logger = logging.getLogger(__name__)


class VoiceEngine:
    """Thread-safe speech recognition and offline pyttsx3 voice synthesis."""

    def __init__(self, rate: int = 175) -> None:
        self._engine = pyttsx3.init()
        self._engine.setProperty("rate", rate)
        self._recognizer = sr.Recognizer()
        self._speak_lock = threading.Lock()

    def speak(self, text: str) -> None:
        if not text:
            return
        with self._speak_lock:
            logger.info("JARVIS speaks: %s", text)
            self._engine.say(text)
            self._engine.runAndWait()

    def listen_once(self, language: str = "en-US", timeout: float = 6.0) -> str:
        with sr.Microphone() as source:
            self._recognizer.adjust_for_ambient_noise(source, duration=0.4)
            audio = self._recognizer.listen(source, timeout=timeout)
        try:
            return self._recognizer.recognize_google(audio, language=language)
        except sr.UnknownValueError:
            return ""
        except sr.RequestError as exc:
            logger.warning("Speech recognition request failed: %s", exc)
            return ""

# Voice Mirror 🎙️🪞

Voice Mirror is a real-time voice-to-voice "reflection" application. It listens to your speech, transcribes it using OpenAI's Whisper (via `faster-whisper`), and reflects it back to you using high-quality voice cloning powered by `Pocket TTS`.

## ✨ Features

- **Premium UI/UX**: Responsive glassmorphism design with an animated "Echo Orb" visualizer.
- **Dual-Model Intelligence**:
    - **Transcription (STT)**: Uses `faster-whisper` with multiple tiers (Tiny to Medium) and a "Force English Only" toggle.
    - **Voice Cloning (TTS)**: Uses `Pocket TTS` (Professional engine) for natural-sounding speech.
- **File Reflection**: Upload audio files (`.mp3`, `.wav`) to "reflect" their content in a different voice.
- **Iteration Mode**: Tweak settings like brain temperature, fluidity, and clarity, then "RE-REFLECT" without re-uploading.
- **Cross-Platform**: Designed for both mobile and desktop browsers.

## 🚀 Getting Started

### Prerequisites

- **Python 3.9+**
- **FFmpeg**: Required for audio processing. Make sure it's in your system PATH.
- **GTX 1050 Ti or better (Optional)**: For GPU acceleration. By default, it runs on CPU.

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/voice-mirror.git
   cd voice-mirror
   ```

2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate  # On Windows: venv\\Scripts\\activate
   ```

3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. (Optional) Set your HuggingFace token if required by specific models:
   ```bash
   set HF_TOKEN=your_token_here
   ```

### Running the App

```bash
python app.py
```
The application will be available at `http://localhost:5005`.

## 🧠 Configuration

- **Brain Temp**: Controls the creativity/hallucination level of the Whisper model.
- **Fluidity**: Controls the expression of the Pocket TTS engine.
- **Clarity**: Controls the number of decode steps (1-10) for speech generation.
- **English Only**: Prevents Whisper from hallucinating other languages when processing accented English.

## 🛠️ Technical Details

- **Backend**: Flask with Flask-SocketIO for real-time audio streaming.
- **STT**: `faster-whisper` (CTranslate2 backend).
- **TTS**: `Pocket TTS` (Professional variant `b6369a24`).
- **Frontend**: Vanilla JS, CSS (Glassmorphism), and HTML5 Canvas for the visualizer.

---
*Note: This project was developed as part of a high-performance voice reflection experiment.*

## 🙏 Acknowledgements & Credits

This project is made possible by the incredible work of the open-source AI community. Special thanks to:

- **[OpenAI Whisper](https://github.com/openai/whisper)**: For the groundbreaking speech-to-text models.
- **[Faster Whisper](https://github.com/SYSTRAN/faster-whisper)**: For the high-performance CTranslate2 implementation of Whisper.
- **[Pocket TTS](https://github.com/luciddreams-ai/pocket-tts)**: For the efficient and high-quality voice cloning engine.
- **[Flask](https://palletsprojects.com/p/flask/)** & **[Flask-SocketIO](https://flask-socketio.readthedocs.io/)**: For providing the backbone for real-time web interaction.
- **Google Fonts**: Specifically the [Outfit](https://fonts.google.com/specimen/Outfit) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) typefaces used in the UI.

Please ensure you follow the license agreements of these respective projects when using Voice Mirror.

import os
import time
import uuid
import torch
import numpy as np
import scipy.io.wavfile
from flask import Flask, render_template, request, jsonify, send_from_directory
from flask_socketio import SocketIO, emit
from faster_whisper import WhisperModel
from pocket_tts import TTSModel
from pydub import AudioSegment
import io
from werkzeug.utils import secure_filename

app = Flask(__name__)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

# Configuration
# It's recommended to set HF_TOKEN in your environment or a .env file
# os.environ["HF_TOKEN"] = "your_token_here"

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_FOLDER = os.path.join(BASE_DIR, 'outputs')
VOICES_FOLDER = os.path.join(BASE_DIR, 'voices')
MODELS_DIR = os.path.join(BASE_DIR, 'models')

for folder in [OUTPUT_FOLDER, VOICES_FOLDER, MODELS_DIR]:
    os.makedirs(folder, exist_ok=True)

# Global Models
whisper_models = {}
tts_model = None
selected_voice_id = "alba" # Default
cloning_enabled = True
device = "cuda" if torch.cuda.is_available() else "cpu"

def get_whisper_model(model_name="tiny"):
    global whisper_models
    if model_name in whisper_models:
        return whisper_models[model_name]
    
    print(f"--- Loading Whisper {model_name.capitalize()} ---")
    model = WhisperModel(
        model_name,
        device=device,
        compute_type="float16" if device == "cuda" else "int8",
        download_root=MODELS_DIR
    )
    whisper_models[model_name] = model
    return model

def load_models():
    global tts_model
    print("--- Loading Initial Models ---")
    print(f"Detected Device: {device}")
    
    # Pre-load tiny as default brain
    get_whisper_model("tiny")
    
    # Load Pocket TTS (Professional variant for cloning)
    print("Loading Pocket TTS (Professional b6369a24)...")
    tts_model = TTSModel.load_model(variant="b6369a24")
    if device == "cuda":
        tts_model.to("cuda")
    print(f"Pocket TTS Ready. Cloning: {tts_model.has_voice_cloning}")
    print("--- Models Ready ---")

# Cache for voice states
voice_state_cache = {}

def get_voice_state(voice_id):
    if voice_id in voice_state_cache:
        return voice_state_cache[voice_id]
    
    # Check if it's a file path or a default voice name
    if os.path.exists(voice_id):
        # Pass truncate=True for local files (from reference project)
        state = tts_model.get_state_for_audio_prompt(voice_id, truncate=True)
    else:
        state = tts_model.get_state_for_audio_prompt(voice_id)
        
    voice_state_cache[voice_id] = state
    return state

@app.route('/api/upload', methods=['POST'])
def upload_voice():
    if 'file' not in request.files:
        return jsonify({"error": "No file part"}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400
    
    filename = secure_filename(file.filename)
    name, ext = os.path.splitext(filename)
    unique_name = f"{name}_{uuid.uuid4().hex[:8]}"
    
    if ext.lower() == '.mp3':
        temp_mp3 = os.path.join(VOICES_FOLDER, unique_name + ".mp3")
        file.save(temp_mp3)
        try:
            audio = AudioSegment.from_mp3(temp_mp3)
            # Optimal for cloning: 24kHz, Mono
            audio = audio.set_frame_rate(24000).set_channels(1)
            final_wav = unique_name + ".wav"
            final_path = os.path.join(VOICES_FOLDER, final_wav)
            audio.export(final_path, format="wav")
            os.remove(temp_mp3)
            return jsonify({"success": True, "filename": final_wav})
        except Exception as e:
            if os.path.exists(temp_mp3): os.remove(temp_mp3)
            return jsonify({"error": f"Conversion failed: {str(e)}"}), 500
    else:
        final_wav = unique_name + ext
        file.save(os.path.join(VOICES_FOLDER, final_wav))
        return jsonify({"success": True, "filename": final_wav})

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/voices')
def list_voices():
    defaults = ["alba", "marius", "javert", "jean", "fantine", "cosette", "eponine", "azelma"]
    voices = [{"id": v, "name": v.capitalize(), "type": "default"} for v in defaults]
    
    if os.path.exists(VOICES_FOLDER):
        for f in os.listdir(VOICES_FOLDER):
            if f.endswith('.wav') or f.endswith('.mp3'):
                voices.append({
                    "id": os.path.join(VOICES_FOLDER, f),
                    "name": f.rsplit('_', 1)[0],
                    "type": "custom"
                })
    return jsonify(voices)

@socketio.on('process_voice')
def process_voice(data):
    audio_bytes = data['audio']
    voice_id = data.get('voice_id', selected_voice_id)
    
    # Pocket TTS Params
    temp = float(data.get('temp', 0.7))
    lsd_steps = int(data.get('lsd_steps', 1)) 
    
    # Whisper Params
    whisper_model_name = data.get('whisper_model', 'tiny')
    whisper_temp = float(data.get('whisper_temp', 0.0))
    english_only = data.get('english_only', False)

    start_time = time.time()
    
    # 0. Get selected brain (with .en variant if requested)
    actual_model_name = whisper_model_name
    if english_only and whisper_model_name in ["tiny", "base", "small", "medium"]:
        # medium doesn't have an official .en in faster-whisper usually, 
        # but tiny, base, small do. We'll try to append .en for them.
        if whisper_model_name != "medium":
            actual_model_name = f"{whisper_model_name}.en"

    brain = get_whisper_model(actual_model_name)

    # 1. Transcribe
    audio_file = io.BytesIO(audio_bytes)
    audio_seg = AudioSegment.from_file(audio_file)
    audio_seg = audio_seg.set_frame_rate(16000).set_channels(1)
    
    temp_wav = os.path.join(OUTPUT_FOLDER, f"temp_{uuid.uuid4().hex[:8]}.wav")
    audio_seg.export(temp_wav, format="wav")
    
    # Force language to English if english_only is on
    transcribe_lang = "en" if english_only else None
    
    # Transcribe with granular whisper temp
    segments, info = brain.transcribe(temp_wav, beam_size=5, temperature=whisper_temp, language=transcribe_lang)
    text = "".join([s.text for s in segments]).strip()
    
    if os.path.exists(temp_wav): os.remove(temp_wav)
    
    if not text:
        emit('result', {'error': 'No speech detected'})
        return

    print(f"[Mirror] Heard: '{text}' (Model: {whisper_model_name}, W-Temp: {whisper_temp})")
    
    # 2. Synthesize with Pocket TTS
    tts_model.temp = temp
    tts_model.lsd_decode_steps = lsd_steps
    
    voice_state = get_voice_state(voice_id)
    audio_tensor = tts_model.generate_audio(voice_state, text)
    
    # 3. Format Output
    sample_rate = getattr(tts_model, 'sample_rate', 24000)
    audio_data = audio_tensor.detach().cpu().numpy().flatten()
    
    # Peak normalize
    if np.max(np.abs(audio_data)) > 0:
        audio_data = audio_data / np.max(np.abs(audio_data))
    audio_int16 = (audio_data * 32767).astype(np.int16)
    
    out_buffer = io.BytesIO()
    scipy.io.wavfile.write(out_buffer, sample_rate, audio_int16)
    out_bytes = out_buffer.getvalue()
    
    total_time = time.time() - start_time
    print(f"[Mirror] Reflected in {total_time:.2f}s (TTS Temp: {temp}, Steps: {lsd_steps})")
    
    emit('reflection', {
        'text': text,
        'audio': out_bytes,
        'latency': f"{total_time:.2f}s"
    })

@app.route('/voices/<path:filename>')
def serve_voice(filename):
    return send_from_directory(VOICES_FOLDER, filename)

if __name__ == '__main__':
    load_models()
    socketio.run(app, debug=True, port=5005, allow_unsafe_werkzeug=True)

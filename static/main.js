document.addEventListener('DOMContentLoaded', () => {
    const socket = io();
    const voiceList = document.getElementById('voiceList');
    const recordBtn = document.getElementById('recordBtn');
    const statusIcon = document.getElementById('statusIcon');
    const statusText = document.getElementById('statusText');
    const lastHeard = document.querySelector('#lastHeard .content');
    const latencyDisplay = document.getElementById('latencyDisplay');
    const canvas = document.getElementById('visualizer');
    const ctx = canvas.getContext('2d');

    // UI Controls
    const tempSlider = document.getElementById('tempSlider');
    const tempVal = document.getElementById('tempVal');
    const lsdSlider = document.getElementById('lsdSlider');
    const lsdVal = document.getElementById('lsdVal');
    const whisperTempSlider = document.getElementById('whisperTempSlider');
    const whisperTempVal = document.getElementById('whisperTempVal');
    const whisperModelSelect = document.getElementById('whisperModel');
    const englishOnlyToggle = document.getElementById('englishOnly');

    // Uploads
    const voiceUpload = document.getElementById('voiceUpload');
    const processUpload = document.getElementById('processUpload');
    const processDropzone = document.getElementById('processDropzone');
    const reReflectBtn = document.getElementById('reReflectBtn');

    let selectedVoiceId = "alba";
    let lastAudioBuffer = null; // Store the last file-based audio
    let mediaRecorder;
    let audioChunks = [];
    let audioContext;
    let analyser;
    let dataArray;
    let animationId;

    // --- Update Sliders ---
    tempSlider.oninput = () => tempVal.innerText = tempSlider.value;
    lsdSlider.oninput = () => lsdVal.innerText = lsdSlider.value;
    whisperTempSlider.oninput = () => whisperTempVal.innerText = whisperTempSlider.value;

    // --- Load Voices ---
    async function loadVoices() {
        try {
            const resp = await fetch('/api/voices');
            const voices = await resp.json();
            voiceList.innerHTML = '';
            voices.forEach(voice => {
                const div = document.createElement('div');
                div.className = `voice-item ${selectedVoiceId === voice.id ? 'selected' : ''}`;
                div.innerHTML = `<span class="voice-name">${voice.name}</span><span class="voice-type">${voice.type}</span>`;
                div.onclick = () => {
                    document.querySelectorAll('.voice-item').forEach(v => v.classList.remove('selected'));
                    div.classList.add('selected');
                    selectedVoiceId = voice.id;
                };
                voiceList.appendChild(div);

                // Keep selection if it was already selected
                if (selectedVoiceId === voice.id) div.classList.add('selected');
            });
        } catch (err) { console.error("Error loading voices:", err); }
    }

    // --- Audio Visualizer ---
    function initVisualizer(stream) {
        if (!window.AudioContext && !window.webkitAudioContext) return;
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioContext.createMediaStreamSource(stream);
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const bufferLength = analyser.frequencyBinCount;
        dataArray = new Uint8Array(bufferLength);

        function draw() {
            animationId = requestAnimationFrame(draw);
            analyser.getByteFrequencyData(dataArray);

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            const centerX = canvas.width / 2;
            const centerY = canvas.height / 2;
            const radius = 60;

            // Subtle background ring
            ctx.beginPath();
            ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.stroke();

            for (let i = 0; i < bufferLength; i++) {
                const barHeight = dataArray[i] / 2.5;
                const angle = (i / bufferLength) * Math.PI * 2;
                const x1 = centerX + Math.cos(angle) * radius;
                const y1 = centerY + Math.sin(angle) * radius;
                const x2 = centerX + Math.cos(angle) * (radius + barHeight);
                const y2 = centerY + Math.sin(angle) * (radius + barHeight);

                ctx.beginPath();
                ctx.moveTo(x1, y1);
                ctx.lineTo(x2, y2);
                ctx.strokeStyle = `hsla(${200 + i * 2}, 70%, 65%, 0.6)`;
                ctx.lineWidth = 3;
                ctx.lineCap = 'round';
                ctx.stroke();
            }
        }
        draw();
    }

    // --- Handle Voice Cloning Upload ---
    voiceUpload.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        statusText.innerText = "Uploading Identity...";
        const formData = new FormData();
        formData.append('file', file);

        try {
            const resp = await fetch('/api/upload', { method: 'POST', body: formData });
            const data = await resp.json();
            if (resp.ok) {
                statusText.innerText = "Identity Cloned!";
                await loadVoices();
                // Select the new voice if it's the last one
                const items = voiceList.querySelectorAll('.voice-item');
                if (items.length > 0) items[items.length - 1].click();
            } else {
                alert("Error cloning voice: " + (data.error || "Unknown error"));
            }
        } catch (err) {
            console.error("Upload failed:", err);
            alert("Upload failed. Check console.");
        } finally {
            setTimeout(() => { if (statusText.innerText !== "Mirror is silent...") statusText.innerText = "Mirror is silent..."; }, 2000);
        }
    };

    // --- Handle File Processing Upload (Source) ---
    processDropzone.onclick = () => processUpload.click();
    processUpload.onchange = (e) => {
        const file = e.target.files[0];
        if (file) handleFileProcessing(file);
    };

    async function handleFileProcessing(file) {
        statusIcon.className = 'status-indicator processing';
        statusText.innerText = "Analyzing file source...";

        const reader = new FileReader();
        reader.readAsArrayBuffer(file);
        reader.onloadend = () => {
            lastAudioBuffer = reader.result;
            reReflectBtn.style.display = 'flex';
            emitProcess(lastAudioBuffer);
        };
    }

    function emitProcess(buffer) {
        socket.emit('process_voice', {
            audio: buffer,
            voice_id: selectedVoiceId,
            temp: tempSlider.value,
            lsd_steps: lsdSlider.value,
            whisper_model: whisperModelSelect.value,
            whisper_temp: whisperTempSlider.value,
            english_only: englishOnlyToggle.checked
        });
    }

    // --- Re-reflect Logic ---
    reReflectBtn.onclick = () => {
        if (!lastAudioBuffer) return;
        statusIcon.className = 'status-indicator processing';
        statusText.innerText = "Adjusting reflection...";
        emitProcess(lastAudioBuffer);
    };

    // --- Capture Logic ---
    async function startCapture() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            if (!audioContext) initVisualizer(stream);

            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (e) => {
                if (e.data.size > 0) audioChunks.push(e.data);
            };

            mediaRecorder.onstop = () => {
                const audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
                sendToMirror(audioBlob);
            };

            mediaRecorder.start();
            recordBtn.classList.add('active');
            statusIcon.className = 'status-indicator recording';
            statusText.innerText = "Listening...";
        } catch (err) {
            console.error("Microphone error:", err);
            alert("Could not access microphone.");
        }
    }

    function stopCapture() {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
            recordBtn.classList.remove('active');
            statusIcon.className = 'status-indicator processing';
            statusText.innerText = "Thinking...";
        }
    }

    function sendToMirror(blob) {
        const reader = new FileReader();
        reader.readAsArrayBuffer(blob);
        reader.onloadend = () => {
            // We don't overwrite lastAudioBuffer with mic input 
            // to keep the file-based re-reflect functionality separate
            emitProcess(reader.result);
        };
    }

    // --- Socket Events ---
    socket.on('reflection', (data) => {
        statusIcon.className = 'status-indicator';
        statusText.innerText = "Echoed!";
        lastHeard.innerText = `"${data.text}"`;
        latencyDisplay.innerText = data.latency;

        const audioBlob = new Blob([data.audio], { type: 'audio/wav' });
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        audio.play();

        setTimeout(() => {
            statusText.innerText = "Mirror is silent...";
        }, 3000);
    });

    socket.on('result', (data) => {
        if (data.error) {
            statusIcon.className = 'status-indicator';
            statusText.innerText = "Heard nothing.";
            alert(data.error);
        }
    });

    // --- Event Listeners ---
    recordBtn.onmousedown = startCapture;
    recordBtn.onmouseup = stopCapture;
    recordBtn.ontouchstart = (e) => { e.preventDefault(); startCapture(); };
    recordBtn.ontouchend = (e) => { e.preventDefault(); stopCapture(); };

    function resize() {
        canvas.width = canvas.offsetWidth * window.devicePixelRatio;
        canvas.height = canvas.offsetHeight * window.devicePixelRatio;
        ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    }
    window.addEventListener('resize', resize);
    resize();

    loadVoices();
});

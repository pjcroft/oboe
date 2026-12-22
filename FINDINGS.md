# Granola 7.971.4 – static findings (own reading of app.asar; REA run stopped at 302/673 files, no REA evidence retained)
- Electron app, main = dist-electron/main/index.js; heavy work in per-job utility processes (dist-electron/*_process).
- System audio: Electron setDisplayMediaRequestHandler -> audio:"loopback" (macOS, index.js @3736424); Windows loopback / "loopbackAllDevices". No dedicated audio-capture native module in Resources/native.
- Native modules (Resources/native/*.node): permissions (tcc), screen_capture, accessibility, ax_meeting_detector, mic_monitor, keychain, third_party_meeting_automation, etc. Not capture of audio.
- STT: Deepgram nova-3 via wss://api.deepgram.com/v1/listen (@2258637); local engine parakeet|whisper in local_asr_process.
- Notes/LLM: server side (api.granola.ai, stream.api.granola.ai @3469951); client MCP at mcp.granola.ai/mcp.
- Local store: AES-256-GCM encrypted cache (cache-v6.json.enc), better-sqlite3-multiple-ciphers.
Unknown: which LLM the server uses; server API shapes; any runtime behaviour.

const log = document.getElementById("log");
const status = document.getElementById("status");
const form = document.getElementById("form");
const input = document.getElementById("input");
const send = document.getElementById("send");
const stop = document.getElementById("stop");
const mic = document.getElementById("mic");
const speak = document.getElementById("speak");
document.getElementById("close").onclick = () => window.blobAgent.closeChat();

async function syncSpeakToggle() {
  speak.checked = await window.blobAgent.getSpeakReplies();
}

speak.addEventListener("change", () => {
  window.blobAgent.setSpeakReplies(speak.checked);
});

window.blobAgent.onSpeakReplies((enabled) => {
  speak.checked = enabled;
  if (!enabled && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    window.blobAgent.setState("standby");
  }
});

function append(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

async function refreshStatus() {
  const s = await window.blobAgent.status();
  status.textContent =
    s.hasApiKey || s.hasClaudeKey
      ? `Ready · MCP servers: ${s.mcpCount}`
      : "Add API keys to ~/.zshrc to enable the agent";
}

let agentBusy = false;
let speaking = false;

function updateChatActions() {
  const showStop = agentBusy || speaking;
  stop.hidden = !showStop;
  send.hidden = showStop;
}

async function stopChatAction() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  speaking = false;
  if (recognition) {
    try {
      recognition.abort();
    } catch {
      /* ignore */
    }
  }
  if (agentBusy) {
    await window.blobAgent.cancel();
    append("info", "Stopped.");
    agentBusy = false;
    send.disabled = false;
    mic.disabled = false;
    window.blobAgent.setState("standby");
  }
  updateChatActions();
  input.focus();
}

stop.addEventListener("click", () => stopChatAction());

function speakText(text) {
  if (!speak.checked || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  utterance.pitch = 1;
  speaking = true;
  updateChatActions();
  utterance.onstart = () => window.blobAgent.setState("talking");
  utterance.onend = () => {
    speaking = false;
    updateChatActions();
    window.blobAgent.setState("standby");
  };
  utterance.onerror = () => {
    speaking = false;
    updateChatActions();
    window.blobAgent.setState("standby");
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

async function sendPrompt() {
  const text = input.value.trim();
  if (!text || agentBusy) return;

  append("user", `You: ${text}`);
  input.value = "";
  agentBusy = true;
  send.disabled = true;
  mic.disabled = true;
  updateChatActions();

  const result = await window.blobAgent.prompt(text);
  agentBusy = false;

  if (result.cancelled) {
    send.disabled = false;
    mic.disabled = false;
    updateChatActions();
    input.focus();
    return;
  }

  if (result.ok) {
    if (result.fallback) append("info", "Used Cursor fallback");
    append("agent", result.text);
    speakText(result.text);
  } else {
    append("error", result.error);
  }

  send.disabled = false;
  mic.disabled = false;
  updateChatActions();
  input.focus();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  await sendPrompt();
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    mic.textContent = "🎙️ Listening...";
    mic.disabled = true;
    window.blobAgent.setState("talking");
  };
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript || "";
    input.value = transcript;
    append("info", `Heard: ${transcript}`);
    sendPrompt();
  };
  recognition.onerror = (event) => {
    append("error", `Voice error: ${event.error}`);
    window.blobAgent.setState("standby");
  };
  recognition.onend = () => {
    mic.textContent = "🎤 Talk";
    mic.disabled = false;
  };

  mic.onclick = () => recognition.start();
} else {
  mic.disabled = true;
  mic.textContent = "Mic unsupported";
  append("info", "Voice input is not available in this runtime.");
}

refreshStatus();
syncSpeakToggle();
input.focus();

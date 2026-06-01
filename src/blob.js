const blob = document.getElementById("blob");
const sprite = document.getElementById("sprite");
const bubble = document.getElementById("bubble");
const bubbleForm = document.getElementById("bubble-form");
const bubbleInput = document.getElementById("bubble-input");
const bubbleMic = document.getElementById("bubble-mic");
const bubbleSend = document.getElementById("bubble-send");
const bubbleStop = document.getElementById("bubble-stop");
const bubbleReply = document.getElementById("bubble-reply");

const sprites = {
  standby: "../assets/blob-standby.png",
  working: "../assets/blob-working.png",
  talking: "../assets/blob-talking.png",
};

const COLLAPSED = { width: 90, height: 90 };
const EXPANDED = { width: 320, height: 280 };

async function syncBubbleWindowSize() {
  if (!bubbleOpen) return;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const root = document.getElementById("root");
  const neededH = Math.ceil(root.scrollHeight) + 12;
  const neededW = Math.max(EXPANDED.width, Math.ceil(root.scrollWidth) + 16);
  await window.blobAgent.resizeWindow(
    neededW,
    Math.max(EXPANDED.height, neededH)
  );
}

let pointerDown = false;
let dragStarted = false;
let startScreenX = 0;
let startScreenY = 0;
let startWinX = 0;
let startWinY = 0;
let bubbleOpen = false;
let speakReplies = true;
let agentBusy = false;
let speaking = false;
let voiceRecording = false;

function updateActionButtons() {
  const showStop = agentBusy || speaking || voiceRecording;
  bubbleStop.classList.toggle("hidden", !showStop);
  bubbleSend.classList.toggle("hidden", showStop);
}

async function stopAction() {
  if (voiceRecording && recognition) {
    try {
      recognition.abort();
    } catch {
      recognition.stop();
    }
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  speaking = false;

  if (agentBusy) {
    await window.blobAgent.cancel();
    showReply("Stopped.");
    agentBusy = false;
    bubbleSend.disabled = false;
    bubbleMic.disabled = false;
    setState("talking");
  } else {
    setState("talking");
  }

  updateActionButtons();
  bubbleInput.focus();
}

async function loadSpeakSetting() {
  speakReplies = await window.blobAgent.getSpeakReplies();
}

window.blobAgent.onSpeakReplies((enabled) => {
  speakReplies = enabled;
  if (!enabled && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    if (bubbleOpen) setState("talking");
    else setState("standby");
  }
});

function setState(state) {
  const next = sprites[state] ? state : "standby";
  blob.classList.remove("standby", "working", "talking");
  blob.classList.add(next);
  sprite.src = sprites[next];
}

window.blobAgent.onState((state) => setState(state));

async function setBubbleOpen(open) {
  bubbleOpen = open;
  bubble.classList.toggle("hidden", !open);
  bubble.setAttribute("aria-hidden", open ? "false" : "true");
  const size = open ? EXPANDED : COLLAPSED;
  await window.blobAgent.resizeWindow(size.width, size.height);
  if (open) {
    setState("talking");
    await syncBubbleWindowSize();
    bubbleInput.focus();
  } else {
    setState("standby");
    bubbleReply.classList.add("hidden");
    bubbleReply.textContent = "";
  }
}

function toggleBubble() {
  setBubbleOpen(!bubbleOpen);
}

window.blobAgent.onToggleBubble(() => {
  setBubbleOpen(!bubbleOpen);
});

function showReply(text) {
  bubbleReply.textContent = text;
  bubbleReply.classList.remove("hidden");
  syncBubbleWindowSize();
}

async function sendPrompt() {
  const text = bubbleInput.value.trim();
  if (!text || agentBusy) return;

  bubbleInput.value = "";
  agentBusy = true;
  bubbleSend.disabled = true;
  bubbleMic.disabled = true;
  updateActionButtons();
  showReply("…");

  const result = await window.blobAgent.prompt(text);
  agentBusy = false;

  if (result.cancelled) {
    bubbleSend.disabled = false;
    bubbleMic.disabled = false;
    updateActionButtons();
    bubbleInput.focus();
    return;
  }

  if (result.ok) {
    showReply(result.text);
    speakText(result.text);
  } else {
    showReply(result.error || "Something went wrong.");
    setState("talking");
  }

  bubbleSend.disabled = false;
  bubbleMic.disabled = false;
  updateActionButtons();
  bubbleInput.focus();
}

function speakText(text) {
  if (!speakReplies || !("speechSynthesis" in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  speaking = true;
  updateActionButtons();
  utterance.onstart = () => setState("talking");
  utterance.onend = () => {
    speaking = false;
    updateActionButtons();
    setState(bubbleOpen ? "talking" : "standby");
  };
  utterance.onerror = () => {
    speaking = false;
    updateActionButtons();
    setState(bubbleOpen ? "talking" : "standby");
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

bubbleStop.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  stopAction();
});

bubbleForm.addEventListener("submit", (e) => {
  e.preventDefault();
  sendPrompt();
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    voiceRecording = true;
    updateActionButtons();
    bubbleMic.classList.add("recording");
    bubbleMic.disabled = true;
    setState("talking");
  };
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript || "";
    bubbleInput.value = transcript;
    sendPrompt();
  };
  recognition.onerror = () => {
    setState("talking");
  };
  recognition.onend = () => {
    voiceRecording = false;
    updateActionButtons();
    bubbleMic.classList.remove("recording");
    bubbleMic.disabled = false;
  };

  bubbleMic.addEventListener("click", (e) => {
    e.stopPropagation();
    recognition.start();
  });
} else {
  bubbleMic.disabled = true;
  bubbleMic.title = "Voice not supported";
}

bubble.addEventListener("mousedown", (e) => e.stopPropagation());

blob.addEventListener("mousedown", async (e) => {
  if (e.button !== 0) return;
  pointerDown = true;
  dragStarted = false;
  startScreenX = e.screenX;
  startScreenY = e.screenY;
  const pos = await window.blobAgent.getPosition();
  startWinX = pos.x;
  startWinY = pos.y;
  blob.classList.add("dragging");
});

window.addEventListener("mousemove", (e) => {
  if (!pointerDown) return;

  const dx = e.screenX - startScreenX;
  const dy = e.screenY - startScreenY;

  if (!dragStarted && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
    dragStarted = true;
  }

  if (dragStarted) {
    window.blobAgent.setPosition(startWinX + dx, startWinY + dy);
  }
});

window.addEventListener("mouseup", () => {
  if (!pointerDown) return;
  pointerDown = false;
  blob.classList.remove("dragging");

  if (!dragStarted) {
    toggleBubble();
  }
});

setState("standby");
loadSpeakSetting();

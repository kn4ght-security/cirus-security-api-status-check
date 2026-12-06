// Set this to your deployed Cloudflare Worker base URL.
const API_BASE = "https://cirus-security.cirus.workers.dev"; // Cirus Security Cloudflare Worker
const MAX_BYTES = 20 * 1024 * 1024;
const $ = id => document.getElementById(id);

const scriptBox = $("scriptBox");
const fileInput = $("fileInput");
const customToggle = $("customToggle");
const customIdWrap = $("customIdWrap");
const customId = $("customId");
const runButton = $("obfuscateBtn");
const statusBox = $("status");
const resultPanel = $("resultPanel");
const resultBox = $("resultBox");
const apiStatus = $("apiStatus");
const apiStatusText = $("apiStatusText");
const apiLastChecked = $("apiLastChecked");

function showApiStatus(state, message) {
  if (!apiStatus) return;
  apiStatus.dataset.state = state;
  apiStatusText.textContent = message;
  apiLastChecked.textContent = `Last checked: ${new Date().toLocaleTimeString()}`;
}

async function checkApiStatus() {
  if (!apiStatus) return;
  apiStatus.dataset.state = "checking";
  apiStatusText.textContent = "Checking API…";
  try {
    const response = await fetch(`${API_BASE}/health`, {
      method: "GET",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    if (response.status === 404) {
      showApiStatus("not-found", "Health endpoint not found");
      return;
    }
    if (!response.ok) {
      showApiStatus("offline", `API error (${response.status})`);
      return;
    }
    const data = await response.json();
    if (data && data.success === true && data.status === "online") {
      showApiStatus("online", "API Online");
    } else {
      showApiStatus("offline", "Unexpected API response");
    }
  } catch (error) {
    showApiStatus("offline", "API Offline / unreachable");
  }
}

checkApiStatus();
window.setInterval(checkApiStatus, 30000);

function setStatus(message, type = "") {
  statusBox.textContent = message;
  statusBox.className = `status ${type}`.trim();
}
function updateCount() {
  $("charCount").textContent = `${scriptBox.value.length.toLocaleString()} characters`;
}
function setBusy(busy) {
  runButton.disabled = busy;
  runButton.querySelector("span:first-child").textContent = busy ? "Obfuscating…" : "Obfuscate Script";
  scriptBox.disabled = busy;
  fileInput.disabled = busy;
  customToggle.disabled = busy;
  customId.disabled = busy;
}

customToggle.addEventListener("change", () => {
  customIdWrap.hidden = !customToggle.checked;
  if (!customToggle.checked) customId.value = "";
});
customId.addEventListener("input", () => {
  customId.value = customId.value.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 13);
});
scriptBox.addEventListener("input", updateCount);
fileInput.addEventListener("change", async () => {
  const file = fileInput.files && fileInput.files[0];
  if (!file) return;
  if (file.size > MAX_BYTES) {
    setStatus("That file is larger than the 20 MB limit.", "error");
    fileInput.value = "";
    return;
  }
  try {
    scriptBox.value = await file.text();
    updateCount();
    setStatus(`Loaded ${file.name}.`, "success");
  } catch {
    setStatus("Could not read that file.", "error");
  }
});

runButton.addEventListener("click", async () => {
  const source = scriptBox.value;
  if (!source.trim()) return setStatus("Your script is empty.", "error");
  if (new TextEncoder().encode(source).byteLength > MAX_BYTES) return setStatus("Your script exceeds the 20 MB limit.", "error");
  const id = customToggle.checked ? customId.value.trim() : "";
  if (customToggle.checked && !id) return setStatus("Enter a custom Script ID or turn the option off.", "error");
  if (id && !/^[A-Za-z0-9_-]{1,13}$/.test(id)) return setStatus("Use 1–13 letters, numbers, underscores, or hyphens.", "error");

  setBusy(true);
  resultPanel.hidden = true;
  setStatus("Sending script to Cirus Security…");
  try {
    const endpoint = `${API_BASE}/obfuscate${id ? `?Id=${encodeURIComponent(id)}` : ""}`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        script: source,
        options: { enableAntiTamper: true, enableAntiHook: true, enableAntiDump: true }
      })
    });
    const output = await response.text();
    if (!response.ok) throw new Error(output || `Request failed (${response.status})`);
    if (!output.includes("loadstring(game:HttpGet(")) throw new Error(output || "The API returned an unexpected response.");
    resultBox.value = output;
    resultPanel.hidden = false;
    setStatus("Obfuscation completed successfully.", "success");
    resultPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (error) {
    setStatus(error.message || "Could not reach the API. Check your Worker URL and deployment.", "error");
  } finally {
    setBusy(false);
  }
});

$("copyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(resultBox.value);
    setStatus("Loader copied to clipboard.", "success");
  } catch {
    resultBox.focus(); resultBox.select();
    setStatus("Select the loader and copy it manually.", "error");
  }
});
$("downloadBtn").addEventListener("click", () => {
  const blob = new Blob([resultBox.value], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = "cirus-loader.lua"; a.click();
  URL.revokeObjectURL(url);
});
updateCount();
    

/* tslint:disable */
/**
 * @license
 * Copyright 2025 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI } from '@google/genai';

// AIStudio interface for window.aistudio to resolve type conflict.
declare global {
  interface AIStudio {
    openSelectKey: () => Promise<void>;
  }
  interface Window {
    aistudio?: AIStudio;
  }
}

async function openApiKeyDialog() {
  if (window.aistudio?.openSelectKey) {
    await window.aistudio.openSelectKey();
  } else {
    showStatusError(
      'API key selection is not available. Please configure the API_KEY environment variable.',
    );
  }
}

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function downloadFile(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

// --- DOM Element Selection ---
const promptEl = document.querySelector('#prompt-input') as HTMLTextAreaElement;
const charCountEl = document.querySelector('#charCount') as HTMLSpanElement;
const styleSelectEl = document.querySelector(
  '#style-select',
) as HTMLSelectElement;
const voiceSelectEl = document.querySelector(
  '#voice-select',
) as HTMLSelectElement;
const generateButton = document.querySelector(
  '#generate-button',
) as HTMLButtonElement;
const buttonTextEl = document.querySelector('#button-text') as HTMLSpanElement;
const spinnerEl = document.querySelector('#spinner') as HTMLDivElement;
const statusEl = document.querySelector('#status') as HTMLDivElement;
const resultContainerEl = document.querySelector(
  '#result-container',
) as HTMLDivElement;
const videoEl = document.querySelector('#video') as HTMLVideoElement;
const newButton = document.querySelector('#new-button') as HTMLButtonElement;
const downloadLink = document.querySelector(
  '#download-link',
) as HTMLAnchorElement;

// --- State Variables ---
let videoObjectUrl: string | null = null;

// --- Functions ---
function showStatusError(message: string) {
  statusEl.innerHTML = `<span class="text-red-400">${message}</span>`;
}

function setControlsDisabled(disabled: boolean) {
  generateButton.disabled = disabled;
  promptEl.disabled = disabled;
  styleSelectEl.disabled = disabled;
  voiceSelectEl.disabled = disabled;

  if (disabled) {
    buttonTextEl.textContent = 'Generating…';
    spinnerEl.classList.remove('hidden');
  } else {
    buttonTextEl.textContent = 'Generate 1-Minute Cartoon';
    spinnerEl.classList.add('hidden');
  }
}

async function generateContent(fullPrompt: string, apiKey: string) {
  const ai = new GoogleGenAI({ apiKey });

  const params = {
    model: 'veo-3.1-fast-generate-preview',
    prompt: fullPrompt,
    config: {
      numberOfVideos: 1,
    },
  };

  let operation = await ai.models.generateVideos(params);

  statusEl.innerText = 'Generating video... this can take a few minutes.';

  let pollCount = 0;
  const maxPolls = 20;
  while (!operation.done && pollCount < maxPolls) {
    pollCount++;
    console.log(`Polling for completion (attempt ${pollCount}/${maxPolls})`);
    await delay(10000); // Poll every 10 seconds
    try {
      operation = await ai.operations.getVideosOperation({ operation });
    } catch (e) {
      console.error('Error polling for operation status:', e);
      throw new Error(
        'Failed to get video generation status. Please try again.',
      );
    }
  }

  if (!operation.done) {
    throw new Error(
      'Video generation timed out. Please try again with a simpler prompt.',
    );
  }

  const videos = operation.response?.generatedVideos;
  if (!videos || videos.length === 0) {
    throw new Error(
      'No videos were generated. The prompt may have been blocked.',
    );
  }

  statusEl.innerText = 'Processing video...';

  const video = videos[0];
  const url = decodeURIComponent(video.video.uri);
  // Append API key for access
  const res = await fetch(`${url}&key=${apiKey}`);
  const blob = await res.blob();

  if (videoObjectUrl) {
    URL.revokeObjectURL(videoObjectUrl); // Clean up previous blob
  }
  videoObjectUrl = URL.createObjectURL(blob);

  videoEl.src = videoObjectUrl;
  resultContainerEl.classList.remove('hidden');
}

async function generate() {
  const apiKey = process.env.API_KEY;

  if (!apiKey) {
    showStatusError('API key is not configured. Please add your API key.');
    await openApiKeyDialog();
    return;
  }

  const script = promptEl.value.trim();
  if (!script) {
    showStatusError('Please enter a prompt to generate a video.');
    return;
  }

  statusEl.innerText = 'Initializing video generation...';
  resultContainerEl.classList.add('hidden');
  if (videoObjectUrl) URL.revokeObjectURL(videoObjectUrl);
  videoEl.src = '';
  setControlsDisabled(true);

  const style = styleSelectEl.value;
  const voice = voiceSelectEl.value;
  const fullPrompt = `Create a 1-minute cartoon in a ${style} style. The story is about: "${script}". Narrate the story ${voice}.`;

  try {
    await generateContent(fullPrompt, apiKey);
    statusEl.innerText = '';
  } catch (e) {
    console.error('Video generation failed:', e);
    const errorMessage =
      e instanceof Error ? e.message : 'An unknown error occurred.';

    let userFriendlyMessage = `Error: ${errorMessage}`;
    let shouldOpenDialog = false;

    if (typeof errorMessage === 'string') {
      if (errorMessage.includes('Requested entity was not found.')) {
        userFriendlyMessage =
          'Model not found. This can be caused by an invalid API key or permission issues. Please check your API key.';
        shouldOpenDialog = true;
      } else if (
        errorMessage.includes('API_KEY_INVALID') ||
        errorMessage.includes('API key not valid') ||
        errorMessage.toLowerCase().includes('permission denied')
      ) {
        userFriendlyMessage =
          'Your API key is invalid. Please add a valid API key.';
        shouldOpenDialog = true;
      }
    }

    showStatusError(userFriendlyMessage);

    if (shouldOpenDialog) {
      await openApiKeyDialog();
    }
    // Re-enable controls on failure
    setControlsDisabled(false);
  }
}

// --- Event Listeners ---
promptEl.addEventListener('input', () => {
  charCountEl.textContent = String(promptEl.value.length);
});

generateButton.addEventListener('click', generate);

newButton.addEventListener('click', () => {
  // Hide result and clear old video data
  resultContainerEl.classList.add('hidden');
  if (videoObjectUrl) {
    URL.revokeObjectURL(videoObjectUrl);
    videoObjectUrl = null;
  }
  videoEl.src = '';

  // Reset form fields
  promptEl.value = '';
  charCountEl.textContent = '0';
  styleSelectEl.selectedIndex = 0;
  voiceSelectEl.selectedIndex = 0;

  // Re-enable controls
  setControlsDisabled(false);
});

downloadLink.addEventListener('click', () => {
  if (videoObjectUrl) {
    downloadFile(videoObjectUrl, 'cartoon.mp4');
  }
});

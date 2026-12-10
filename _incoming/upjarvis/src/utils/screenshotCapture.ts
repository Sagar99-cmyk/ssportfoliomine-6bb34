import { ScreenshotCapture } from "../types/jarvis";

function renderWorkspaceSnapshotCanvas(
  label: string,
  recentLines: string[],
  language: "en" | "fr"
): { dataUrl: string; width: number; height: number } {
  const width = 1280;
  const height = 720;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return { dataUrl: "", width, height };
  }

  // Background
  ctx.fillStyle = "#0B0F17";
  ctx.fillRect(0, 0, width, height);

  // Subtle grid
  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 1;
  for (let x = 0; x < width; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y < height; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Header strip
  ctx.fillStyle = "#111827";
  ctx.fillRect(48, 48, width - 96, 84);
  ctx.strokeStyle = "#1E293B";
  ctx.strokeRect(48, 48, width - 96, 84);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "600 28px Outfit, sans-serif";
  ctx.fillText("Jarvis Voice Assistant", 80, 98);

  ctx.fillStyle = "#94A3B8";
  ctx.font = "500 16px JetBrains Mono, monospace";
  const stamp = new Date().toLocaleString(language === "fr" ? "fr-FR" : "en-US");
  ctx.fillText(`${label}  ·  ${stamp}`, 420, 97);

  // Main panel
  ctx.fillStyle = "#111827";
  ctx.fillRect(48, 160, width - 96, height - 208);
  ctx.strokeStyle = "#1E293B";
  ctx.strokeRect(48, 160, width - 96, height - 208);

  ctx.fillStyle = "#38BDF8";
  ctx.font = "600 15px Plus Jakarta Sans, sans-serif";
  ctx.fillText(
    language === "fr" ? "Journal de session capturé" : "Captured Session Transcript",
    80,
    208
  );

  ctx.fillStyle = "#E2E8F0";
  ctx.font = "400 18px Plus Jakarta Sans, sans-serif";
  let cursorY = 256;
  const lines = recentLines.length > 0 ? recentLines.slice(-8) : ["Jarvis console active."];

  for (const line of lines) {
    const wrapped = line.slice(0, 96);
    ctx.fillText(wrapped, 80, cursorY);
    cursorY += 46;
    if (cursorY > height - 80) break;
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
  };
}

export async function captureScreenshot(
  label: string,
  recentLines: string[],
  language: "en" | "fr",
  preferDisplayCapture = false
): Promise<ScreenshotCapture> {
  if (preferDisplayCapture && navigator.mediaDevices?.getDisplayMedia) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 1 },
        audio: false,
      });
      const track = stream.getVideoTracks()[0];
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);

      track.stop();
      stream.getTracks().forEach((t) => t.stop());

      const dataUrl = canvas.toDataURL("image/png");
      return {
        id: `cap-${Date.now()}`,
        label,
        dataUrl,
        createdAt: new Date().toISOString(),
        width: canvas.width,
        height: canvas.height,
      };
    } catch {
      // Fall back cleanly to workspace snapshot canvas if screen permission is declined or blocked in iframe
    }
  }

  const snapshot = renderWorkspaceSnapshotCanvas(label, recentLines, language);
  return {
    id: `cap-${Date.now()}`,
    label,
    dataUrl: snapshot.dataUrl,
    createdAt: new Date().toISOString(),
    width: snapshot.width,
    height: snapshot.height,
  };
}

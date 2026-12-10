# Jarvis Separate Chat & Live Call UI + Modular Efficiency Architecture

Separating **Simple Chat** and **Live Call** into dedicated first-class views gives users an uncluttered messaging workspace on launch and a focused 3D voice experience on demand, while resolving the Vite HMR WebSocket error and upgrading Jarvis with a token-saving, low-latency modular orchestration pipeline.

## User Review & Critical Decisions

> [!IMPORTANT]
> The plan reflects your confirmed preferences from clarification and introduces zero breaking changes to existing notes, reminders, captures, or Virtual Computer features.

- **Confirmed Decision 1 (Initial View)**: App opens directly to **Simple Chat** on load instead of rendering the 3D orb above the chat thread.
- **Confirmed Decision 2 (View Separation & Navigation)**: Dedicated single-line top navigation tabs separate **Chat** and **Live Call** cleanly alongside Virtual PC, Notes, Media, and Desktop Setup.
- **Confirmed Decision 3 (Efficiency Visibility)**: Token optimization, memory retrieval, caching, privacy filtering, and approval checks run inside the central backend orchestrator and feed a compact slide-over **Efficiency Drawer** rather than cluttering the main canvas.

## 1. Overview & Core Concept

- **What It Does**: Splits Jarvis into two purpose-built primary workspaces—**Simple Chat** for rapid text/short-voice interactions with rich action cards and inline sensitive-action confirmations, and **Live Call** for full-stage bilingual voice calls framed around the Sapphire Blue 3D transparent glass sand orb—backed by a unified token-and-latency optimization engine and a clean WebSocket setup free of Vite HMR connection errors.
- **Target Audience / Persona**: Users interacting with Jarvis continuously across desktop or mobile browsers who want instant chat readability without heavy 3D GPU load during text sessions, plus effortless one-tap switching into full-duplex voice calls.
- **Key Value**: Cuts unnecessary WebGL GPU work during chat, eliminates browser console WebSocket errors, lowers response latency via deterministic pre-routing and faster voice interruption handling, and reduces API token consumption through sliding context windows, relevant memory retrieval, safe semantic caching, and privacy redaction.

## 2. User Experience & Visual Design

- **Key User Flows**:
  - **Simple Chat Flow**: Launches directly into a clean conversational stream (`Chat` tab active) showing a crisp header greeting, scrollable message history (with optional quick-command buttons when starting fresh), action cards, inline approval prompts whenever a sensitive command requires user confirmation, and a bottom glass composer pairing the moving-sand microphone button (`VoiceOrb`) with text submit and History / Efficiency drawer triggers.
  - **Live Call Flow**: Selecting **Live Call** in the top navigation—or tapping **Start Call** in the header—switches cleanly to the dedicated 3D orb stage. When idle, the Sapphire Blue moving-sand **Start Call** sphere anchors the center of the transparent glass sand orb; during an active call, live captions, audio-reactive particle movement, **Mute**, and **End Call** controls occupy the stage without chat thread clutter.
  - **Efficiency Drawer Flow**: Tapping the **Efficiency** trigger opens a compact slide-over panel displaying live metrics (`tabular-nums`): cumulative tokens saved, prompt compression ratio, cache hit rate, average model latency, active model routing breakdown, memory hits, and recent audit/checkpoint events, plus a toggle to clear cached responses safely.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Restrained dark liquid-glass instrumentation—deep obsidian canvas paired with translucent layered glass panels and tactile sapphire-blue / champagne-gold interactive focal points.
  - *Color Palette & Mood*: Obsidian background (`#070A10`), elevated translucent slate surfaces (`--jarvis-surface`, hairline borders `rgba(255,255,255,0.09)`), Sapphire Cobalt (`#38BDF8` / `#2563EB`) for live voice orb controls, Champagne Gold (`#F2B866` / `#F8DFB6`) for active chat accents, and Crimson (`#F43F5E`) reserved strictly for mute/stop/error alerts.
  - *Typography & Hierarchy*: `Outfit` for display titles and section headings, `Plus Jakarta Sans` for crisp prose and control labels, and `JetBrains Mono` (`tabular-nums`) for timers, token counts, and latency figures.
  - *Component Styling & Layout*: Strict three-zone top bar (`Jarvis` wordmark — single-line `whitespace-nowrap` nav links — `Start Call` / `End Call` primary button), single-elevation card depth, zero pill badges around static metadata, and zero `backdrop-filter` layered over the WebGL canvas.
- **Interactive Feedback & Motion**: Smooth `200ms` cubic-bezier transitions for tab switching and slide-over drawers, hover specular sweeps on glass buttons, real-time audio amplitude reactivity inside both the 3D orb and circular moving-sand controls, and explicit loading, empty, error, and approval-required states.

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: True Unmounting Separation of Chat vs. Live Call Views**
  - *Chosen Approach*: Render the 3D Three.js stage only when **Live Call** is active and keep **Simple Chat** lightweight without a background WebGL canvas.
  - *Why*: Eliminates GPU/CPU contention on integrated graphics during text chat, gives Simple Chat full vertical reading room, and lets the Live Call orb command the entire viewport.
  - *Alternatives Considered*: Keeping the 3D orb collapsed or pinned above chat, which wastes screen height and GPU frames during simple text sessions.
- **Decision 2: Root Fix for Vite Client WebSocket Unhandled Rejection**
  - *Chosen Approach*: Explicitly disable Vite HMR (`hmr: false`) in both Vite configuration and Express middleware setup while restricting HTTP `upgrade` handling cleanly to the `/api/live` voice WebSocket endpoint (and closing stray unhandled upgrade requests).
  - *Why*: Stops the injected `@vite/client` script from attempting doomed WebSocket handshakes through the reverse proxy while preserving full-duplex `/api/live` audio streaming.
  - *Alternatives Considered*: Catching client-side `unhandledrejection` events, which masks rather than eliminates the underlying failed network connection.
- **Decision 3: Deterministic Backend Efficiency Pipeline Inside One Central Orchestrator**
  - *Chosen Approach*: Extend the existing server orchestrator with ordinary TypeScript modules for **Privacy Filter**, **Memory Retriever**, **Semantic Cache (with freshness/personal guards)**, **Response Optimizer**, **Action Validator & Approval Manager**, **Retry & Task Checkpointer**, and **Usage / Latency / Audit Monitor**—extending existing modules rather than duplicating folders or calling extra LLMs for routing.
  - *Why*: Avoids multi-agent token multiplication, guarantees sensitive fields (passwords, keys, tokens) are scrubbed before reaching external models, and tracks real token/latency savings accurately.
  - *Alternatives Considered*: Adding LLM-based pre-classifiers or autonomous multi-agent loops, which multiply token costs and latency on every turn.
- **Decision 4: Voice Pipeline Responsiveness (Barge-In & Noise Gate)**
  - *Chosen Approach*: Enhance the live call audio hook with client-side voice activity & noise-floor gating, fast endpoint silence detection, and immediate local audio-queue interruption (`clearAudioQueue`) the moment sustained user speech begins over Jarvis playback.
  - *Why*: Natural conversation depends more on instant interruption recovery and clean audio turn-taking than visual effects.
  - *Alternatives Considered*: Relying solely on server-side `interrupted` frames, which introduces noticeable round-trip overlap before playback stops.

## 4. Technical Architecture & Data Strategy

- **Architecture & Component Diagram**:

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│                        Browser Workspace (React + Tailwind)                 │
│                                                                             │
│  ┌──────────────┐   ┌──────────────────┐   ┌─────────────────────────────┐  │
│  │ Simple Chat  │   │  Live Call Stage │   │  Drawers & Secondary Views  │  │
│  │ · Messages   │   │  · 3D Glass Orb  │   │  · Efficiency Drawer        │  │
│  │ · Composer   │   │  · Start Call    │   │  · History Drawer           │  │
│  │ · Approval   │   │  · Captions/Mute │   │  · Virtual PC / Notes/Media │  │
│  └──────┬───────┘   └────────┬─────────┘   └──────────────┬──────────────┘  │
└─────────┼────────────────────┼────────────────────────────┼─────────────────┘
          │ HTTP /api/jarvis/* │ WSS /api/live (16k/24k PCM)│ HTTP /api/jarvis/efficiency
          ▼                    ▼                            ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                 Express Server + Voice Pipeline (No Vite HMR WS)            │
│                                                                             │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │                         Central Orchestrator                          │  │
│  │                                                                       │  │
│  │  Input Router ──▶ Privacy Filter ──▶ Approval Manager & Validator     │  │
│  │       │                                        │                      │  │
│  │       ▼                                        ▼                      │  │
│  │  Memory Retriever + Token Optimizer ──▶ Semantic Cache (Safe-Only)    │  │
│  │                                                │                      │  │
│  │                                                ▼                      │  │
│  │  Model & Tool Router ◀──▶ Retry & Task Checkpointer                   │  │
│  │       │                                                               │  │
│  │       ▼                                                               │  │
│  │  Response Optimizer + Evidence / Audit Logger + Usage/Latency Monitor │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State**:
  - **Navigation & Call State**: Top-level tab defaults to `"chat"`; triggering **Start Call** from either the header or **Live Call** view routes smoothly to `"live"` and initiates microphone + WebSocket session setup.
  - **Efficiency Snapshot**: Server-side in-memory store aggregates cumulative input/output/saved tokens, cache hit/miss counts, per-model call distribution, average/last latency (ms), privacy redaction counts, active/completed checkpoints, and recent audit log entries.
  - **Memory & Cache Records**: User notes and extracted session preferences/facts are indexed via lightweight keyword/recency scoring in **Memory Retriever** (sending only top matching snippets instead of entire note stores); **Semantic Cache** computes normalized query keys while explicitly bypassing cache for time/date, live web/browser, schedule, and personal/sensitive intents.
  - **Checkpoints & Approvals**: Sensitive commands return `requiresConfirmation` with an action token so the user can approve or cancel directly from a clean inline confirmation card in Chat before execution; multi-step research/browser pipelines save stage checkpoints for clean retry recovery.
- **Interactive Component & State Mapping**:
  - **Top Navigation & Header CTA**: Clicking `Chat` renders the dedicated chat workspace; clicking `Live Call` mounts the 3D Sapphire Glass Orb stage; clicking header `Start Call` switches to `Live Call` and connects immediately (or ends an active call cleanly).
  - **Chat Composer & Quick Commands**: Submitting text or tapping `VoiceOrb` calls the command/transcription API, displays pending approval cards when gated, renders tool action cards, and updates the chat thread smoothly.
  - **Live Voice Pipeline**: Audio capture computes RMS energy against an adaptive noise floor, updates speaker/listening visual states, flushes output audio immediately on user barge-in, and commits clean transcripts back into shared conversation history.
  - **Efficiency Drawer**: Clicking **Efficiency** fetches live telemetry from the orchestrator metrics endpoint, renders formatted metric grids and recent audit rows, and supports one-click cache reset with toast confirmation.

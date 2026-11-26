# NecroSync Design System Steering Rules

## Brand & Aesthetics Rules (STRICT)
- DO NOT use generic SaaS hero sections, floating cards, or background blur gradients.
- DO NOT use colors like indigo, soft purple, or cyan-blue gradients.
- DO NOT use generic marketing copy containing "unlock", "supercharge", "streamline", or "seamless".
- Theme Concept: "1985 Mainframe Terminal meets 2026 Vector Space" (Dual-Zone Split).

## Color Palette
- Left Panel (Legacy Terminal): Background `#050D08`, Foreground Text `#00FF66`, Border `#004D1A`
- Right Panel (Vector Store): Background `#0D0E12`, Foreground Text `#E2E8F0`, Accents `#8B5CF6` (Solid)
- Frame / Structural Dividers: Solid `#1E2028` (1px solid borders, `rounded-none` or `rounded-sm`)

## Typography
- Mainframe Section: Monospace IBM/CRT terminal font (`font-mono`).
- Vector Section: Modern strict developer font (`Geist`, `Inter`, or `JetBrains Mono`).

## Layout Specifications
- Screen split into 2 primary operational zones separated by a high-density status column showing Kiro Agent pipeline steps.
- Density: High interface density. Display raw byte streams, field offsets, vector array chunks, and query latency metrics.
# Specification: NecroSync Legacy-to-Vector Middleware

## User Story
As an enterprise engineer stuck with legacy 1980s mainframe data, I want Kiro to ingest binary/fixed-width flat records, sanitize and chunk the data, generate vector embeddings, and store them into a Vector DB while presenting a high-tech Halloween UI dashboard.

## Architecture & Multi-Agent Workflow
1. **Agent 1: Legacy Reader (`/lib/legacyParser.ts`)**
   - Ingests fixed-width legacy string formats (e.g., `ID[10] NAME[30] TIMESTAMP[14] PAYLOAD[100]`).
   - Normalizes raw mainframe strings into clean JSON objects.

2. **Agent 2: Sanitizer & Embedder (`/lib/embedder.ts`)**
   - Sanitizes raw strings, strips null bytes/control chars.
   - Generates 1536-dim vector embeddings for the sanitized payload.

3. **Agent 3: Vector DB Sync (`/lib/vectorStore.ts`)**
   - Upserts embeddings and metadata into ChromaDB/Qdrant.
   - Exposes a semantic search endpoint to query legacy data using modern natural language.

4. **UI: Frankenstein Laboratory (`/app/page.tsx`)**
   - Dark mode, neon green/purple interface.
   - Left side: Raw retro ASCII mainframe terminal stream.
   - Middle: Stitching animation / Agent execution status.
   - Right side: Modern Vector DB state and semantic search query engine.
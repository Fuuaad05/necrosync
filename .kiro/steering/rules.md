# NecroSync Project Steering Guidelines

## Architecture Principles
- Language: TypeScript / Node.js
- Frontend: Next.js + Tailwind CSS (Spooky Gothic / Neon Cyberpunk Dark Theme)
- Legacy Engine: Node.js Stream Parser for Fixed-Width COBOL/Flat ASCII records
- Modern Engine: Vector Database Integration (e.g., ChromaDB / Qdrant) + OpenAI/Ollama Embeddings

## Code Quality Rules
- Always output strict TypeScript types.
- Ensure proper error handling for corrupted/malformed legacy mainframe records.
- Include Property-Based Testing (PBT) using `fast-check` to verify parsing resilience.
<div align="center">

# 🧠 NeuroVault AI
### Intelligent Knowledge Retrieval Platform

![Python](https://img.shields.io/badge/Python-3.11-blue?style=flat-square&logo=python)
![FastAPI](https://img.shields.io/badge/FastAPI-0.168-green?style=flat-square&logo=fastapi)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react)
![Pinecone](https://img.shields.io/badge/Pinecone-Vector_DB-purple?style=flat-square)
![Groq](https://img.shields.io/badge/Groq-LLM-orange?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)

**Upload PDF, DOCX or TXT files, ask questions, and see the passages each answer came from.**

[Live Demo](https://neurovault-vayuz.onrender.com) • [Features](#features) • [Tech Stack](#tech-stack) • [Quick Start](#quick-start) • [API](#api-documentation) • [Limitations](#limitations)

</div>

---

## What is NeuroVault AI?

NeuroVault AI is a full-stack web app for asking questions about your own documents.
It finds the most relevant passages with a Retrieval-Augmented Generation (RAG)
pipeline, streams an answer, and shows the source passages alongside it.

The [live demo](https://neurovault-vayuz.onrender.com) runs on Render's free plan, so the
first request can be slow while the API wakes up. Please don't upload confidential files.

---

## Features

| Feature | Description |
|---|---|
| 📂 Document Upload | PDF, DOCX, TXT — up to 50MB |
| 💬 AI Chat | ChatGPT-like streaming interface with citations |
| 🔍 Semantic Search | Natural language search across all documents |
| 🧠 RAG Pipeline | Chunk → Embed → Retrieve → Generate |
| 🏠 Home | Ask box, recent files and questions, weekly activity |
| ✨ AI Actions | One-click summarization and insight extraction |
| 🎙️ Voice Input | Speech-to-text via Web Speech API |
| 🌙 Dark Mode | Full dark/light theme support |
| 🔐 Auth | JWT authentication with bcrypt |
| 🚀 Streaming | Real-time streaming responses via SSE |

---

## How It Works (RAG Pipeline)
```
User uploads document
        ↓
Text extraction (PDF/DOCX/TXT)
        ↓
Smart chunking (recursive, overlapping)
        ↓
Vector embeddings (MiniLM, run locally)
        ↓
Store in Pinecone vector database
        ↓
User asks a question
        ↓
Question → embedding → Pinecone similarity search
        ↓
Top-5 relevant chunks retrieved
        ↓
Chunks + question → Groq LLM
        ↓
Streamed answer with source citations
```

---

## Tech Stack

### Frontend
- React 18 + Vite
- Tailwind CSS
- React Router
- React Markdown

### Backend
- Python FastAPI (async)
- SQLAlchemy 2.0 (async)
- JWT + bcrypt authentication
- Server-Sent Events (streaming)
- Rate limiting (SlowAPI)

### AI & Data
- Groq-hosted LLM (GPT-OSS 120B by default)
- all-MiniLM-L6-v2 through fastembed (embeddings)
- Pinecone (vector database)
- LangChain text splitters (chunking)
- pdfplumber + python-docx (extraction)

### Infrastructure
- PostgreSQL
- Docker + Docker Compose
- GitHub Actions CI/CD

---

## Quick Start

### Prerequisites
- Python 3.11+
- Node.js 20.19+
- PostgreSQL
- Groq API key (free at console.groq.com)
- Pinecone API key (free at pinecone.io)

### 1. Clone the repo
```bash
git clone https://github.com/Vayuz-M/Neurovault-AI.git
cd Neurovault-AI
```

### 2. Backend setup
```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows
source venv/bin/activate     # macOS or Linux
pip install -r requirements.txt
cp .env.example .env         # Fill in your API keys
uvicorn main:app --reload --port 8000
```

### 3. Frontend setup
```bash
cd frontend
npm install
echo VITE_API_URL=http://localhost:8000 > .env
npm run dev
```

### 4. Open the app
```
http://localhost:5173
```

---

## Environment Variables

Create `backend/.env` with:
```env
DATABASE_URL=postgresql+asyncpg://postgres:password@localhost:5432/neurovault
SECRET_KEY=              # python -c "import secrets; print(secrets.token_hex(32))"
GROQ_API_KEY=gsk_your-groq-key
GROQ_MODEL=openai/gpt-oss-120b
PINECONE_API_KEY=your-pinecone-key
PINECONE_ENVIRONMENT=us-east-1
PINECONE_INDEX_NAME=neurovault
UPLOAD_DIR=./uploads
ALLOWED_ORIGINS=["http://localhost:5173"]
```

---

## Project Structure
```
neurovault-ai/
├── frontend/                  # React + Vite app
│   └── src/
│       ├── pages/             # Login, Register, Dashboard, Chat, Documents, Search
│       ├── components/        # Layout, UI components
│       ├── context/           # Auth, Theme context
│       └── services/          # Axios API clients
├── backend/                   # FastAPI app
│   ├── routes/                # auth, documents, chat, search, dashboard
│   ├── services/              # RAG, embeddings, vector store, extractor
│   ├── models/                # SQLAlchemy ORM models
│   └── utils/                 # JWT auth helpers
├── database/                  # PostgreSQL schema
├── docker-compose.yml
└── README.md
```

---

## API Documentation

Interactive Swagger UI available at:
```
http://localhost:8000/docs
```

Key endpoints:

| Method | Endpoint | Description |
|---|---|---|
| POST | /auth/register | Create account |
| POST | /auth/login | Get JWT token |
| POST | /auth/password | Change password, sign out other devices |
| POST | /auth/delete-account | Delete the account and all its data |
| POST | /documents/upload | Upload document |
| GET | /documents/ | List documents |
| POST | /chat/message | Send message (streaming) |
| GET | /chat/sessions | List chat sessions |
| GET | /documents/{id}/file | Download the original file |
| GET | /search/ | Semantic search |
| GET | /dashboard/stats | Usage analytics |

---

## Docker Deployment
```bash
cp .env.example .env   # Fill in your keys
docker compose up --build
```

The app is then at http://localhost:5173 and the API at http://localhost:8000.

### Render

`render.yaml` sets up the database, API and website on Render's free plans. Enter `GROQ_API_KEY` and `PINECONE_API_KEY` when asked. If Render gives you different addresses, update `ALLOWED_ORIGINS` and `VITE_API_URL` to match.

Free plan limits: the API sleeps when idle, uploaded files are lost when it restarts (search, chat and summaries keep working), and the free database expires after 30 days.

### Before you deploy

- **Set `SECRET_KEY`.** Without it the backend picks a random key at startup and everyone is signed out on each restart.
- **Set `ALLOWED_ORIGINS`** to your frontend's URL, and build the frontend with `VITE_API_URL` pointing at your backend. Vite bakes it in at build time.
- **Keep `UPLOAD_DIR` on persistent storage.** Summaries, insights and downloads read the original file.
- **Run one backend process.** Uploads are processed in memory, and unfinished ones are marked as failed at startup.
- **Behind a reverse proxy**, set `FORWARDED_ALLOW_IPS` to its address. Otherwise all users share one rate limit.
- **There are no database migrations.** Tables are created on first start; later model changes must be applied by hand.

## Limitations

- Summaries and insights use only the first 12,000 characters of a document.
- Scanned PDFs without a text layer aren't supported, because there is no OCR.
- Uploads are processed in memory, so the backend must run as a single process.
- There are no database migrations yet.
- Answers come from a language model and can be wrong. Check them against the source passages.

---

## Tests

The tests need a PostgreSQL database, given by `DATABASE_URL`. They fake Pinecone, Groq and the embedding model.

```bash
cd backend
pip install -r requirements-dev.txt
python -m pytest tests
```

---

## License

Released under the [MIT License](LICENSE).

---

<div align="center">
Built with ❤️ using FastAPI, React, Groq, and Pinecone
</div>

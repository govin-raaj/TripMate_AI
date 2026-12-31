
# ✈️ TripMate AI – Multi-Agent Intelligent Travel Planner

<p align="center">
  <strong>An AI-powered multi-agent travel planning system built using LangGraph, MCP, and FastAPI.</strong>
  <br/>
  Plan trips, explore destinations, retrieve travel intelligence, and generate personalized itineraries through coordinated AI agents.
</p>

<p align="center">
  ![Python](https://img.shields.io/badge/Python-3.14-blue?logo=python)
  ![LangGraph](https://img.shields.io/badge/LangGraph-Multi--Agent-orange)
  ![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi)
  ![Redis](https://img.shields.io/badge/Redis-Caching-red?logo=redis)
  ![Docker](https://img.shields.io/badge/Docker-Containerized-2496ED?logo=docker)
  ![AWS](https://img.shields.io/badge/AWS-EC2%20%7C%20ECR-orange?logo=amazonaws)
</p>

---

## 🚀 Live Demo

| Component | Link |
|---|---|
| Frontend | https://travelagent-ebon.vercel.app |
| Backend API | https://13.203.217.103 |
| API Documentation | https://13.203.217.103/docs |

## 📌 Overview

TripMate AI is an intelligent travel planning application powered by a **Supervisor-based Multi-Agent Architecture** using LangGraph.

Instead of relying on a single LLM call, the system coordinates specialized AI agents to gather travel information, process user requirements, and generate contextual travel recommendations.

The application integrates external APIs through the **Model Context Protocol (MCP)**, uses Redis for distributed caching, and MongoDB for persistent trip management.

It also incorporates Human-in-the-Loop approval workflows, real-time agent execution updates, and structured travel-plan generation.

## ✨ Key Features

### 🤖 Multi-Agent AI Architecture
- Supervisor-based orchestration using LangGraph.
- Specialized agents for travel research and destination intelligence.
- Coordinated agent execution and shared conversational state.
- Structured travel-plan generation.
- Human-in-the-Loop (HITL) approval workflows.

### 🔌 MCP Tool Integration
- Model Context Protocol integration for external tool access.
- Weather and forecast information.
- Destination research using Tavily.
- Flight and aviation-related information through AviationStack.
- External API integration through specialized tools.

### ⚡ Redis Caching & Performance
- Distributed Redis caching for reusable API responses.
- TTL-based cache expiration:
  - Current weather: 300 seconds.
  - Weather forecast: 1,800 seconds.
  - Destination data: 86,400 seconds.
- Distributed locking to prevent cache stampedes.
- Cache failure handling and graceful fallback.
- Centralized cache and API metrics.
- Seven-day metrics retention using daily Redis buckets.

### 🔄 Real-Time Communication
- FastAPI REST APIs.
- Server-Sent Events (SSE) for streaming agent updates.
- Real-time execution status and progress events.
- Interactive travel-plan approval workflow.

### 💾 Persistent Trip Management
- MongoDB-backed trip persistence.
- Session-scoped saved trips.
- Create, retrieve, list and delete saved trips.
- Conversation and agent state persistence.

### ☁️ Cloud Deployment & DevOps
- Docker-based backend containerization.
- AWS EC2 deployment.
- Amazon ECR image registry.
- GitHub Actions CI/CD pipeline.
- AWS OIDC authentication.
- AWS Systems Manager-based remote deployment.
- Nginx reverse proxy.
- HTTPS with Let's Encrypt and automated certificate renewal.
- React frontend deployed on Vercel.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A[React Frontend - Vercel] --> B[Nginx Reverse Proxy - HTTPS]
    B --> C[FastAPI Backend - AWS EC2]

    C --> D[LangGraph Supervisor]

    D --> E[Travel Research Agent]
    D --> F[Weather Agent]
    D --> G[Flight and Hotel Research]
    D --> H[Budget and Planning]

    E --> I[MCP Tools and External APIs]
    F --> I
    G --> I
    H --> I

    C --> J[Redis Cache]
    C --> K[MongoDB]
    D --> L[Human-in-the-Loop Approval]

    M[GitHub Actions] --> N[Amazon ECR]
    N --> O[AWS SSM Deployment]
    O --> C
```

## 🧠 Multi-Agent Workflow

1. **User Input:** User submits travel requirements through the React interface.
2. **Supervisor:** LangGraph Supervisor interprets the request and coordinates specialized agents.
3. **Agent Execution:** Relevant agents gather destination, weather, flight, hotel and budget information.
4. **Tool Integration:** MCP tools interact with external services and APIs.
5. **State Management:** LangGraph maintains workflow state and conversation context.
6. **Plan Generation:** The system produces a structured travel plan.
7. **Human Approval:** Users can review and approve or provide feedback on generated plans.
8. **Persistence:** Trip information is stored for subsequent retrieval.

---

## 🛠️ Technology Stack

| Category | Technologies |
|---|---|
| Programming Languages | Python, TypeScript |
| AI / LLM | LangChain, LangGraph |
| Agent Architecture | Supervisor-based Multi-Agent System |
| Tool Integration | Model Context Protocol (MCP) |
| Backend | FastAPI, Uvicorn |
| Frontend | React, Vite |
| Database | MongoDB |
| Caching | Redis |
| Real-Time Communication | Server-Sent Events |
| Containerization | Docker, Docker Compose |
| Cloud | AWS EC2, Amazon ECR, AWS SSM |
| CI/CD | GitHub Actions, AWS OIDC |
| Reverse Proxy | Nginx |
| Security | HTTPS, Let's Encrypt |

---

## 📂 Project Structure

```text
TripMate_AI/
│
├── backend/
│   ├── agents/
│   ├── services/
│   ├── tests/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── app.py
│
├── frontend/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── pages/
│   │   └── types/
│   ├── package.json
│   └── vite.config.ts
│
├── .github/
│   └── workflows/
│       └── backend-ci.yml
│
├── compose.yaml
└── README.md
```

---

## ⚙️ Local Setup

### Prerequisites

- Python 3.14
- Node.js and npm
- Docker Desktop
- MongoDB connection
- Redis
- Required external API credentials

### 1. Clone the Repository

```bash
git clone https://github.com/govin-raaj/TripMate_AI.git
cd TripMate_AI
```

### 2. Configure Backend

```bash
cd backend

python -m venv .venv
```

Activate the virtual environment:

**Windows PowerShell**

```powershell
.venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Create a `.env` file inside the backend directory:

```env
MONGODB_URI=
REDIS_URL=redis://localhost:6379/0

GROQ_API_KEY=
OPENWEATHER_API_KEY=
TAVILY_API_KEY=
AVIATIONSTACK_API_KEY=
```

Add any other environment variables required by your backend configuration.

**Never commit actual API keys or credentials.**

### 3. Start Redis

From the project root:

```bash
docker compose up -d redis
```

### 4. Start Backend

From the backend directory:

```bash
uvicorn app:app --reload --host 0.0.0.0 --port 8000
```

Backend API:

```text
http://localhost:8000
```

Swagger documentation:

```text
http://localhost:8000/docs
```

### 5. Configure Frontend

Open a separate terminal:

```bash
cd frontend
npm install
```

Create a `.env` file:

```env
VITE_API_BASE_URL=http://localhost:8000
```

Start the frontend:

```bash
npm run dev
```

Frontend:

```text
http://localhost:5173
```

---

## 🔗 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/travel` | Generate travel plan |
| POST | `/api/travel/stream` | Stream agent execution events |
| POST | `/api/travel/approve` | Approve or provide feedback on a plan |
| GET | `/api/trips` | Retrieve saved trips |
| GET | `/api/trips/{trip_id}` | Retrieve a specific trip |
| DELETE | `/api/trips/{trip_id}` | Delete a saved trip |
| GET | `/health` | Backend health check |

---

## 🧪 Testing

The backend includes automated tests for core services and integrations.

Run the test suite:

```bash
pytest -m "not external and not outage"
```

**Verified test result: 17 tests passed**, with 4 tests deselected in the recorded test run.

Test coverage includes:

- Redis connection and caching.
- Cache TTL expiration.
- Cache key isolation.
- Distributed locking.
- Redis failure handling.
- Weather and external API integration.
- Metrics retention.

---

## 🚢 CI/CD and Deployment

TripMate AI uses an automated deployment pipeline:

```mermaid
flowchart TD
    A[Push to GitHub Main] --> B[GitHub Actions]
    B --> C[Run Backend Tests]
    C --> D[Build Docker Image]
    D --> E[Push Image to Amazon ECR]
    E --> F[Store Runtime Config in SSM]
    F --> G[Trigger EC2 Deployment via SSM]
    G --> H[Pull Docker Image]
    H --> I[Deploy with Docker Compose]
    I --> J[Health Check]
```

### Deployment Workflow

1. Code changes are pushed to the GitHub `main` branch.
2. GitHub Actions executes backend automated tests.
3. Docker builds the backend image.
4. The image is pushed to Amazon ECR with commit SHA and latest tags.
5. Production configuration is retrieved securely from AWS Systems Manager Parameter Store.
6. AWS SSM triggers the deployment script on EC2.
7. Docker Compose updates the backend container.
8. Health checks validate the deployed application.

The frontend is independently deployed through Vercel.

---

## 📊 Engineering Highlights

| Metric / Configuration | Implemented Value |
|---|---:|
| Automated backend tests passed | 17 |
| Current weather cache TTL | 300 seconds |
| Forecast cache TTL | 1,800 seconds |
| Destination cache TTL | 86,400 seconds |
| Metrics retention | 7 days |
| Redis memory limit | 128 MB |
| Redis eviction policy | noeviction |
| Backend container port | 8000 |
| Frontend hosting | Vercel |
| Backend hosting | AWS EC2 |

*These are implementation and configuration values, not claims of measured latency or performance improvement.*

---

## 🔐 Security Considerations

- Runtime secrets are stored in AWS Systems Manager Parameter Store as SecureString.
- GitHub Actions authenticates with AWS through OIDC instead of long-lived AWS access keys.
- Backend and Redis container ports are not publicly exposed.
- Nginx provides the public HTTPS entry point.
- Environment files and sensitive credentials are excluded from version control.
- Redis is configured with bounded memory and persistent storage.

---

## 🔮 Future Improvements

- Add comprehensive latency and throughput benchmarking.
- Implement observability dashboards for agent execution and external API performance.
- Add LLM token usage and cost monitoring.
- Introduce more specialized travel agents.
- Expand automated integration and end-to-end testing.
- Improve production infrastructure monitoring and alerting.

---

## 👨‍💻 Author

**Govin Raaj**

B.Tech – Artificial Intelligence and Data Science

- GitHub: [govin-raaj](https://github.com/govin-raaj)
- Project Repository: [TripMate AI](https://github.com/govin-raaj/TripMate_AI)

---

<p align="center">
  <strong>Built with Python, LangGraph, MCP and AWS 🚀</strong>
</p>

# Campus Hiring Evaluation - Notification System

## Project Overview
This project is a scalable notification backend built for the Campus Hiring Evaluation. It handles dynamic registration, robust caching, job queues, and priority-based notifications via a centralized logging middleware. It is designed to handle high loads securely while gracefully falling back during component failures.

## Features
- **Centralized Logging Middleware**: All actions are validated and pushed to the remote evaluation service.
- **Dynamic Registration & Authentication**: Automatic registration and JWT token retrieval.
- **Job Queues with Bull**: Scalable async processing for bulk notifications.
- **Priority Inbox Sorting**: Custom algorithms using recency and user preferences to rank notifications.
- **Robust Caching**: Redis-backed caching for instant notification retrieval.

## Tech Stack
- **Node.js** & **Express**
- **MongoDB** (Atlas)
- **Redis** (Upstash) & **Bull** for Queueing
- **Axios** for remote API interactions

## Folder Structure
```
/RA2311003020259
├── /notification_app_be              # Core Backend Application
│   ├── /src                          # Controllers, Services, Middleware
│   ├── app.js                        # App Entry Point
│   ├── .env.example                  # Environment Variables Template
│   └── package.json
├── /logging_middleware               # Centralized Remote Logger
├── /vehicle_maintenance_scheduler    # Future Extension Stub
├── /screenshots                      # Project Action Proofs
├── README.md                         # This Documentation
└── notification_system_design.md     # System Architecture Notes
```

## How to Run

1. Clone the repository and navigate to the backend folder:
   ```bash
   cd notification_app_be
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set up the environment variables:
   Copy `.env.example` to `.env` and fill in your MongoDB Atlas and Upstash Redis URIs.
   ```bash
   cp .env.example .env
   ```
4. Start the server:
   ```bash
   npm start
   ```

## Screenshots
Please check the `/screenshots` folder to view:
1. **server_running.png** - The server connecting flawlessly.
2. **auth_success.png** - The successful JWT token fetch.
3. **api_response.png** - An example of hitting the Priority Inbox endpoint.
4. **logging_output.png** - The remote evaluation logger in action.

## Design Decisions
- **Bull Queue**: Used over direct bulk DB inserts because it guarantees fault tolerance and retry mechanisms during sudden traffic spikes.
- **TLS over Redis**: Necessary to safely communicate with cloud-hosted Redis clusters (Upstash).
- **Decoupled Logger**: The logger runs independently and swallows its own errors so that temporary remote API failures never crash the main application.

## Future Improvements
- Implement WebSocket support for real-time notification pushes.
- Expand the vehicle maintenance scheduler microservice.
- Add comprehensive Jest unit testing for the priority weight algorithms.

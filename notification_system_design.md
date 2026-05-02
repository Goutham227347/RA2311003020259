# Notification System Design & Architecture

This document breaks down the thought process and implementation details of the Campus Hiring Notification Backend across six core stages.

## Stage 1: API Design
The REST API was built with Express.js to be fully decoupled and modular. Standard CRUD endpoints exist for notifications and vehicles. All requests are filtered through an authentication middleware that validates JWT Bearer tokens, rate-limited to prevent DDoS, and logged centrally. Error handling is centralized in an `errorHandler.js` middleware to ensure consistent JSON responses rather than raw stack traces.

## Stage 2: Database Design
MongoDB is used as the primary persistent data store. The collections are schematized using Mongoose with proper indexing.
- **Notifications**: Indexed by `recipientId` and `createdAt` to support fast queries for the Priority Inbox.
- **Vehicles**: Contains fields for scheduling and maintenance details. 
Mongoose connection pooling is tuned to support high concurrent connections during load spikes.

## Stage 3: Query Optimization
Queries heavily rely on compound indexes. For example, fetching a user's unread notifications uses a `{ recipientId: 1, read: 1, createdAt: -1 }` index. To prevent the database from being overwhelmed, Redis is used as an in-memory cache layer (`ioredis`). Frequently accessed but rarely modified data sits in Redis with a 60-second TTL.

## Stage 4: High Load Handling
Rate limiters (using `express-rate-limit`) ensure no single IP can flood the API. More importantly, expensive processes (like bulk notification dispatching) are offloaded to asynchronous background workers. The Node.js event loop remains unblocked, allowing the server to handle concurrent incoming HTTP connections effortlessly.

## Stage 5: Queue-based Processing
For bulk operations, we implemented Bull (backed by Redis) as our job queue. 
When an admin triggers a bulk notification broadcast:
1. The request is immediately acknowledged by the API.
2. A job is pushed onto the Bull queue.
3. Background workers pull jobs from the queue and perform the heavy DB inserts.
This guarantees fault tolerance. If the DB temporarily crashes, the job remains in the queue and exponential backoff retry mechanisms will process it later.

## Stage 6: Priority Inbox
The Priority Inbox algorithm dynamically scores notifications based on multiple weighted vectors:
- **Type Weight**: (e.g., 'alert' gets a higher score than 'info').
- **Recency**: Newer notifications receive an exponentially higher score.
- **User Preference**: Hardcoded/learned preferences modify the base weight.
These scores are calculated, and the notifications are sorted descending by their final composite score before being returned to the user, ensuring the most critical alerts are always at the top.

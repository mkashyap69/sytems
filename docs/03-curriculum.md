# 03 · Curriculum

The complete learning path: **13 Worlds**, about **200 levels**, **28 capstones**, **20 Grand Expeditions**, plus the **Interview Dojo** that runs alongside.

**How to read this document**
- **World → Chapter (X.Y) → Levels (bullets).** Each bullet is roughly one 5 to 8 minute lesson built with the 7 Story Beats ([Learning Design §2](02-learning-design.md#2-anatomy-of-a-lesson-the-7-story-beats)).
- **Unlocks:** canvas components that become available.
- **Gremlins:** failure modes the player experiences in that World.
- **Capstones:** World Boss designs, done with the Seven Doors framework.
- **Interview Card highlights:** the questions this World makes you ready for.
- Each World has a **Fast-Track Gate** per chapter for experienced players.

---

## Path overview

| # | World | District story | Core topics | Capstones |
|---|-------|----------------|-------------|-----------|
| W0 | **The Lemonade Stand** | Your tiny stand goes online | Foundations: client/server, hardware, latency, data sizes | Lemonade Online |
| W1 | **Roads & Addresses** | Letters keep getting lost | Networking: IP, TCP/UDP, DNS, HTTP, TLS, real-time | "What happens when you type a URL" |
| W2 | **The Shop Window** | The storefront is slow and ugly | Frontend & client systems | Typeahead UI, Infinite Feed client |
| W3 | **The Kitchen** | Orders are chaotic | Backend & APIs, auth, rate limiting | Rate Limiter, Food-Delivery API |
| W4 | **The Warehouse** | The ledger is a mess | Databases & storage | URL Shortener, Pastebin |
| W5 | **Rush Hour** | The stand goes viral | Scaling: LB, caching, CDN, replication, sharding | Photo Sharing App, 0 → 10M users |
| W6 | **The Post Office** | Work piles up | Queues, streams, events, async | Notification System, Web Crawler |
| W7 | **Many Minds** | Branches disagree about the truth | Distributed systems theory | Distributed KV Store, ID Generator, Distributed Cache |
| W8 | **The Kingdom Splits** | The empire is too big for one castle | Monolith vs microservices, platform, deploys | E-commerce Checkout, Break the Monolith |
| W9 | **The Watchtower** | Things break at 3 a.m. | Reliability, observability, performance, cost | Metrics & Alerting System, Region Down Day |
| W10 | **The Vault** | Thieves target the bank | Security, privacy, payments | Payment System, Auth/SSO Service, Digital Wallet |
| W11 | **The Refinery** | Data everywhere, insight nowhere | Data engineering, analytics, search | Ad Click Aggregator, Search Autocomplete, Top-K Trending |
| W12 | **The Oracle** | An AI arrives in town | AI/LLM systems, RAG, agents, evals | RAG Support Bot, AI Coding-Agent Platform, LLM Gateway |
| GE | **Grand Expeditions** | Famous systems of the world | Everything, combined | 20 classic designs + **Launch Day** finale |

---

## W0 · The Lemonade Stand: Foundations

*Story: your aunt's lemonade stand starts taking online orders. You're the only one who knows anything about computers. You know almost nothing.*

**0.1 What is a system?**
- Clients and servers: the customer and the shopkeeper. The request → response cycle.
- Frontend, backend, database: the shop window, the kitchen, the pantry.
- What "the cloud" means: renting someone else's kitchen (VMs, managed services, regions).

**0.2 Inside the machine**
- The four resources: CPU (the chef), memory/RAM (the countertop), disk (the pantry), network (the delivery roads).
- The speed ladder: latency numbers in human terms (countertop = 1 second, pantry = minutes, another continent = days). Memory vs SSD vs HDD vs same-datacenter vs cross-continent.
- Bottlenecks: whichever resource runs out first limits everything.

**0.3 Counting things**
- Bits and bytes. KB → MB → GB → TB → PB, powers of 2 vs 10.
- How big is...? A text message, a photo, a minute of video, a user profile.
- Latency vs throughput: how long one customer waits vs how many customers per hour.
- Requests per day ↔ requests per second (1M/day ≈ 12/s), average vs peak.

**0.4 Going live**
- Your first deploy: one server, one domain name, it's alive.
- Where data lives and what happens when the server reboots (persistence).
- When one server isn't enough. *Cliffhanger: the stand gets mentioned on a popular blog...*

**Unlocks:** Client, Server, Database (single)  ·  **Gremlins:** Server reboot loses in-memory orders; disk fills up
**Capstone:** **Lemonade Online:** design a single-server ordering site and narrate a request's journey in plain words.
**Interview Cards:** *Explain client-server architecture. What's the difference between latency and throughput? Roughly how fast is memory vs disk vs network?*

---

## W1 · Roads & Addresses: Networking

*Story: letters between the stand and its suppliers keep getting lost, delayed, or read by strangers. Pip gets lost a lot.*

**1.1 Addresses**
- IP addresses (house addresses), IPv4 vs IPv6, public vs private IPs.
- Ports (door numbers). Well-known ports.
- Packets: long letters cut into numbered postcards. Routers, hops, the path a packet takes.
- The layer cake: the simplified OSI / TCP-IP model (what each layer is responsible for).

**1.2 Delivery promises**
- TCP: registered mail. The 3-way handshake, acknowledgments, retransmission, ordering.
- TCP flow & congestion control in plain words (slow start, "don't flood the road").
- UDP: postcards. Fire-and-forget, when it's the right choice (video calls, games, DNS).
- Connection cost: round-trip time (RTT), keep-alive, connection pooling, head-of-line blocking.

**1.3 The City Directory (DNS)**
- The DNS lookup journey: browser cache → OS → recursive resolver → root → TLD → authoritative.
- Record types: A, AAAA, CNAME, MX, NS, TXT, SRV. TTLs and "propagation".
- DNS for traffic steering: round-robin DNS, GeoDNS, anycast. DNS as a single point of failure.

**1.4 Speaking HTTP**
- Anatomy of a request/response: method, URL, headers, body. Methods: GET, POST, PUT, PATCH, DELETE.
- Status codes that matter: 200, 201, 204, 301, 302, 304, 400, 401, 403, 404, 409, 429, 500, 502, 503, 504.
- Statelessness, cookies, sessions.
- HTTP/1.1 vs HTTP/2 (multiplexing, header compression) vs HTTP/3 (QUIC over UDP).

**1.5 Secret Letters (TLS/HTTPS)**
- Encryption: symmetric (shared lockbox key) vs asymmetric (public padlock, private key). Hashing.
- Certificates & Certificate Authorities: the notarized ID card and the chain of trust.
- The TLS handshake (1.2 vs 1.3 round trips), session resumption, mutual TLS (mTLS).

**1.6 Gatekeepers**
- Forward proxy vs reverse proxy. NAT. Firewalls. VPNs.
- Cloud networking: regions, availability zones, VPCs, public/private subnets, security groups.

**1.7 Live Conversations**
- Short polling → long polling → Server-Sent Events → WebSockets. When to use each.
- WebRTC and peer-to-peer basics (STUN/TURN in plain words).
- Bandwidth vs latency vs jitter, and why video calls care.

**Unlocks:** DNS, Reverse Proxy, Firewall, Region/AZ zones, WebSocket Gateway  ·  **Gremlins:** DNS misconfiguration, expired certificate, packet loss, high RTT
**Capstone:** **"What happens when you type a URL and press Enter?"** Follow Pip through the entire journey (DNS → TCP → TLS → HTTP → server → response → render) and explain every hop. The Gremlin breaks a different hop each attempt.
**Interview Cards:** *TCP vs UDP? How does DNS resolution work? HTTP/2 vs HTTP/3? WebSockets vs SSE vs long polling? Walk through a TLS handshake. What's a reverse proxy?*

---

## W2 · The Shop Window: Frontend & Client Systems

*Story: the stand's website takes 9 seconds to load on phones and customers leave. The shop window needs a redesign.*

**2.1 How browsers paint**
- HTML → DOM, CSS → CSSOM, render tree, layout, paint, composite. The critical rendering path.
- The main thread as a single cashier: the event loop, long tasks, why JavaScript can block rendering.

**2.2 Where pages are made**
- Multi-page vs single-page apps.
- Client-side rendering vs server-side rendering vs static generation vs incremental regeneration.
- Hydration, streaming SSR, islands / partial hydration, edge rendering. Choosing for SEO, speed, and interactivity.

**2.3 Fast feels**
- Core Web Vitals in plain words: LCP (main content shows), INP (responds to taps), CLS (nothing jumps). TTFB, FCP.
- Bundling, code splitting, tree shaking, lazy loading. Image formats and responsive images, fonts, compression (gzip/brotli).
- Resource hints (preload, prefetch, preconnect). Perceived performance: skeletons, optimistic UI.

**2.4 Remembering things**
- Browser storage: cookies, localStorage, sessionStorage, IndexedDB. What to store where.
- HTTP caching: Cache-Control (max-age, no-cache, no-store, immutable), ETag / Last-Modified revalidation, cache-busting with hashed filenames.
- Service workers, offline-first, Progressive Web Apps.

**2.5 Talking to servers (client side)**
- REST vs GraphQL vs gRPC-web from the client's view. Over-fetching and under-fetching.
- Pagination UX: offset vs cursor, infinite scroll, list virtualization.
- Debounce and throttle, request deduplication, race conditions, stale-while-revalidate client caching.
- State management at scale: local vs global vs server state.

**2.6 Guarding the window**
- Same-origin policy and CORS. XSS, CSRF, clickjacking.
- Content Security Policy. Cookie flags (HttpOnly, Secure, SameSite). Where to keep tokens.

**2.7 Mobile & multi-platform**
- Native vs cross-platform vs web. App store release cycles and over-the-air updates.
- Offline sync and conflicts, push notifications (the APNs/FCM path), battery and flaky networks, deep links.

**2.8 Big frontends**
- Design systems, component libraries, monorepos, micro-frontends.
- Feature flags and A/B tests on the client. Accessibility (a11y) and internationalization (i18n).
- Frontend observability: real-user monitoring, error tracking.

**Unlocks:** Browser, Mobile App, Static Host, Service Worker, Edge Function  ·  **Gremlins:** Giant bundle, layout shift, XSS injection, stale cached JS after deploy
**Capstone:** **Design a Typeahead/Autocomplete UI** (debouncing, caching, race conditions, keyboard and screen-reader support).
**Capstone:** **Design an Infinite News Feed client** (virtualization, pagination, optimistic likes, offline).
**Interview Cards:** *SSR vs CSR vs SSG? How would you make a slow page fast? Explain CORS. How do you prevent XSS and CSRF? How does browser caching work? Design a frontend for X.*

---

## W3 · The Kitchen: Backend & APIs

*Story: orders arrive by phone, text, and website, all in different formats. The kitchen is chaos. Time to build a proper ordering system.*

**3.1 Taking orders (APIs)**
- What an API is: the menu and the order form.
- REST: resources, verbs, status codes, safe vs idempotent methods.
- Good API design: naming, versioning, pagination (offset / cursor / keyset), filtering, sorting, error formats.
- RPC and gRPC (Protocol Buffers, streaming). GraphQL (schemas, resolvers, the N+1 problem, batching).
- Webhooks. An API gateway (first look).

**3.2 How the kitchen works**
- Processes vs threads. Concurrency vs parallelism.
- Blocking vs non-blocking I/O, event loops, thread pools, connection pools.
- Stateless vs stateful servers: where state should live, and why stateless scales.
- Serialization: JSON vs Protobuf vs Avro. Schema evolution (backward and forward compatibility).

**3.3 Who are you? (Authentication & Authorization)**
- AuthN vs AuthZ. Storing passwords: hashing + salt (bcrypt / scrypt / argon2). MFA.
- Server sessions vs tokens (JWT): structure, signing, expiry, refresh tokens, revocation trade-offs.
- OAuth 2.0 (authorization code + PKCE, client credentials), OpenID Connect, single sign-on.
- API keys. Access models: RBAC, ABAC, relationship-based access.

**3.4 Not so fast! (Protecting the kitchen)**
- Rate limiting algorithms: token bucket, leaky bucket, fixed window, sliding window log, sliding window counter.
- Where to rate limit (client, gateway, service), distributed counters, `429` + `Retry-After`.
- Timeouts, retries, idempotency keys, input validation.

**3.5 Work that can wait** *(teaser for W6)*
- Background jobs and cron. Why some work shouldn't happen during the request.

**Unlocks:** API Gateway, Auth Service, Rate Limiter, Background Worker (basic)  ·  **Gremlins:** Double-charged order on retry, brute-force login, a client hammering the API, leaked token
**Capstone:** **Design a Rate Limiter** (algorithms, storage, distributed counting, race conditions, headers, failure behavior: fail-open vs fail-closed).
**Capstone:** **Design the API for a food-delivery app** (resources, endpoints, pagination, idempotency, versioning, webhooks).
**Interview Cards:** *REST vs gRPC vs GraphQL? Sessions vs JWT? How does OAuth work? Design a rate limiter. What makes an API idempotent and why does it matter?*
**Interview Dojo opens:** the Seven Doors framework is introduced here.

---

## W4 · The Warehouse: Databases & Storage

*Story: the stand's records live in a messy notebook. Orders get lost and two people sell the last lemon. You build a proper warehouse.*

**4.1 Why not just files?**
- Files vs databases: what a database gives you (queries, durability, concurrency, integrity).

**4.2 Tables & relations**
- The relational model: tables, rows, columns, primary keys, foreign keys. SQL basics. Joins.
- Normalization in plain words (1NF to 3NF) and when to denormalize.

**4.3 Finding things fast (Indexes)**
- An index is a book's index. B-trees / B+trees. Hash indexes.
- Composite indexes and column order (leftmost prefix), covering indexes, selectivity.
- What indexes cost (slower writes, more storage). Reading query plans. Full table scans.

**4.4 Keeping promises (Transactions)**
- ACID in plain words. The write-ahead log and durability.
- Isolation levels and the anomalies they prevent: dirty reads, non-repeatable reads, phantoms, lost updates, write skew.
- MVCC. Pessimistic vs optimistic locking. Deadlocks.

**4.5 The NoSQL family**
- Key-value, document, wide-column, graph, time-series, search engines (inverted index), vector databases. Each with: data shape, best access patterns, trade-offs.
- Storage engines: B-tree vs LSM tree (memtable, SSTables, compaction, bloom filters). Read vs write amplification.
- Choosing SQL vs NoSQL: access patterns, consistency needs, scale, schema flexibility.

**4.6 Storing big stuff**
- Block vs file vs object storage. Object storage concepts: buckets, keys, multipart upload, presigned URLs, storage classes, lifecycle rules.
- The blob + metadata split (photo in object storage, details in the database).
- OLTP vs OLAP. Row vs column storage. *(Deeper in W11.)*

**4.7 Modeling for the questions you'll ask**
- Access-pattern-first modeling. Single-table design for key-value / wide-column stores.
- Time-based keys, soft deletes, audit columns.
- IDs: auto-increment vs UUID vs time-sortable IDs *(deeper in W7)*.

**Unlocks:** SQL DB, Key-Value Store, Document DB, Wide-Column DB, Object Storage, Search Index  ·  **Gremlins:** Missing index causes a full scan under load, lost update from concurrent writes, deadlock, disk full
**Capstone:** **Design a URL Shortener**: requirements, estimation, base62 vs hashing vs key-generation service, collisions, DB choice, 301 vs 302 redirects, caching hot links, analytics, expiry, custom aliases, abuse prevention.
**Capstone:** **Design Pastebin**: blob storage, metadata, expiry, rate limits, read-heavy caching.
**Interview Cards:** *SQL vs NoSQL? How does an index work and when does it hurt? Explain ACID and isolation levels. B-tree vs LSM tree? Design a URL shortener.*

---

## W5 · Rush Hour: Scaling

*Story: a celebrity posts about the lemonade. Traffic goes ×1000 overnight. The single server melts. Welcome to Rush Hour.*

**5.1 Bigger or more?**
- Vertical vs horizontal scaling. Why statelessness comes first. The scale cube in plain words.

**5.2 The traffic cop (Load balancing)**
- Layer 4 vs Layer 7 load balancers.
- Algorithms: round robin, weighted, least connections, least response time, IP hash, consistent hashing.
- Health checks, connection draining, sticky sessions (and why to avoid them).
- Load balancer redundancy. Global load balancing (GeoDNS, anycast).

**5.3 The ready shelf (Caching)**
- Where to cache: browser, CDN, reverse proxy, in-process, distributed cache, the database's own buffer.
- Patterns: cache-aside, read-through, write-through, write-behind, write-around, refresh-ahead.
- Eviction: LRU, LFU, FIFO, TTL. Sizing with the working set and 80/20 popularity.
- Invalidation and keeping cache and DB consistent. Versioned keys.
- Failure modes: stampede / thundering herd (locks, request coalescing, early refresh, TTL jitter), cache penetration (negative caching, bloom filters), avalanche, hot keys.
- Redis vs Memcached.

**5.4 Branches everywhere (CDN)**
- Edge locations, pull vs push CDNs, cache keys, TTLs, purges, origin shield, signed URLs, dynamic acceleration, edge compute.

**5.5 Copies of the ledger (Replication)**
- Leader–follower replication, read replicas. Sync vs async vs semi-sync.
- Replication lag and its anomalies (read-your-writes, monotonic reads) and their fixes.
- Failover and promotion. Multi-leader replication and write conflicts. *(Leaderless: W7.)*

**5.6 Splitting the ledger (Partitioning & sharding)**
- Vertical partitioning vs horizontal sharding. Choosing a shard key.
- Range vs hash vs directory vs geographic sharding.
- Hot partitions and the celebrity problem. Cross-shard queries and joins.
- Resharding and rebalancing. Consistent hashing with virtual nodes. Local vs global secondary indexes.

**5.7 Growing automatically**
- Autoscaling (metric-based, scheduled, predictive), cold starts, warm pools.
- Database connection limits and pooling. Read/write splitting.
- Capacity planning with back-of-envelope math.

**Unlocks:** Load Balancer (L4/L7), Cache, CDN, Read Replica, Shard Router, Autoscaling Group  ·  **Gremlins:** Viral spike, cache stampede, hot key, replica lag shows stale data, a shard melts
**Capstone:** **Design a Photo-Sharing App**: presigned uploads, object storage, thumbnails, CDN, metadata DB, basic feed, like counters.
**Capstone:** **Scale from 1 to 10 Million Users**: the classic step-by-step growth story, played live on the canvas.
**Interview Cards:** *How does a load balancer work? Explain caching strategies and invalidation. How would you shard this table? What's consistent hashing? How do you handle a hot key?*

---

## W6 · The Post Office: Async, Queues & Events

*Story: every order triggers emails, receipts, inventory updates and loyalty points, all during checkout. Customers wait forever. The Post Master offers a better way.*

**6.1 Don't make them wait**
- Sync vs async. Queues decouple, absorb spikes, and enable retries. Producers and consumers.

**6.2 Kinds of mailboxes**
- Point-to-point queues vs pub/sub topics vs log-based streams.
- Push vs pull consumers. Broker styles (traditional queue vs distributed log), by concept.
- Streams in depth: topics, partitions, offsets, consumer groups, retention, log compaction, ordering per partition, choosing a partition key, rebalancing.

**6.3 Delivery promises**
- At-most-once, at-least-once, exactly-once, and why "effectively once" = at-least-once + idempotent consumers.
- Deduplication, ordering guarantees, visibility timeouts and acknowledgments.
- Retries with exponential backoff and jitter. Dead-letter queues, poison messages. Backpressure. Consumer lag.

**6.4 Jobs & schedules**
- Task queues, worker pools, priorities, delayed jobs.
- Cron at scale: distributed schedulers, leader-elected schedulers. Fan-out / fan-in.

**6.5 Thinking in events**
- Event-driven architecture. Event notification vs event-carried state transfer.
- Event sourcing, CQRS, materialized views. Schema registry and event versioning.
- The dual-write problem, the transactional outbox, change data capture (CDC).

**6.6 Rivers of data (Stream processing basics)**
- Batch vs stream. Windows (tumbling, sliding, session). Event time vs processing time, watermarks, late data.
- Stateful stream processing, checkpoints, exactly-once in streams.

**Unlocks:** Queue, Pub/Sub Topic, Event Stream, Worker Pool, Scheduler, Dead-Letter Queue, Stream Processor  ·  **Gremlins:** Poison message blocks a queue, duplicate deliveries, consumer lag explodes, out-of-order events, lost event from dual writes
**Capstone:** **Design a Notification System**: push/SMS/email, templates, user preferences, priorities, rate limits, retries, deduplication, provider failover, delivery tracking.
**Capstone:** **Design a Web Crawler**: URL frontier, politeness, robots.txt, dedup (hashes, bloom filters), DNS caching, distributed workers, recrawl freshness.
**Interview Cards:** *Queue vs pub/sub vs stream? How do you get exactly-once processing? What's the outbox pattern? How do you handle a poison message? Event sourcing vs CRUD?*

---

## W7 · Many Minds: Distributed Systems

*Story: the business now has branches across the city. They disagree about stock levels, two branches both think they're in charge, and clocks don't match. Welcome to distributed systems.*

**7.1 Why it's hard**
- The fallacies of distributed computing. Partial failure. The Two Generals problem. "Slow" and "dead" look the same.

**7.2 Choosing what to give up**
- The CAP theorem, stated correctly (during a partition, choose consistency or availability). PACELC.
- The consistency spectrum: linearizable, sequential, causal, eventual.
- Session guarantees: read-your-writes, monotonic reads/writes, writes-follow-reads.

**7.3 What time is it?**
- Physical clocks, skew and drift, NTP. Why timestamps lie.
- Lamport clocks, vector clocks, hybrid logical clocks. Clocks with bounded uncertainty.

**7.4 Agreeing (Consensus)**
- Why consensus: leader election, configuration, locks.
- Raft in plain words: terms, elections, log replication, commit index. Paxos overview.
- Quorums (majority, R + W > N). Split brain. Fencing tokens. Coordination services (etcd/ZooKeeper-style).

**7.5 Names and numbers**
- Unique ID generation: UUID v4/v7, DB sequences, ticket servers, Snowflake-style IDs (timestamp + machine + sequence), ULIDs. Sortability and coordination trade-offs.

**7.6 Keeping copies in sync**
- Leaderless replication: sloppy quorums, hinted handoff, read repair, anti-entropy with Merkle trees.
- Gossip protocols and membership. Failure detection (heartbeats, phi accrual).
- Conflict resolution: last-write-wins (and its dangers), version vectors, application-level merges, CRDTs (counters, sets, registers), operational transformation.

**7.7 Transactions across machines**
- Two-phase commit (and why it blocks), three-phase commit overview.
- Sagas: choreography vs orchestration, compensating actions.
- Distributed locks and leases, and why they're trickier than they look.

**7.8 Clever little structures**
- Bloom & cuckoo filters, HyperLogLog, count-min sketch, Merkle trees, skip lists, tries. Consistent hashing revisited.

**Unlocks:** Coordinator (consensus cluster), Gossip Ring, Quorum settings, Clock (skew knob), Lock Service  ·  **Gremlins:** Network partition, split brain, clock skew reorders events, lost update under last-write-wins, stuck 2PC coordinator
**Capstone:** **Design a Distributed Key-Value Store**: partitioning, replication, tunable quorums, versioning, conflict resolution, gossip, failure handling, storage engine.
**Capstone:** **Design a Unique ID Generator** that works across data centers.
**Capstone:** **Design a Distributed Cache.**
**Interview Cards:** *Explain CAP and PACELC. Strong vs eventual consistency? How does Raft elect a leader? What is split brain and how do fencing tokens help? 2PC vs sagas? How do vector clocks work? What's a CRDT?*

---

## W8 · The Kingdom Splits: Architecture Styles & Platform

*Story: the business is now one giant department store run by 200 people. Every change risks breaking everything. Should it become a street of specialized shops?*

**8.1 One big castle (Monoliths)**
- Monoliths and modular monoliths. Layered and hexagonal (ports & adapters) architecture. When the monolith is the right answer.

**8.2 Many small houses (Microservices)**
- Benefits and real costs. Drawing boundaries with domain-driven design (bounded contexts, aggregates, ubiquitous language).
- Conway's law and team structure. Database per service. The distributed-monolith anti-pattern.
- SOA vs microservices. Serverless / functions-as-a-service (cold starts, limits, when it fits).

**8.3 Finding and talking**
- Service discovery (client-side vs server-side, registries). API gateway and Backend-for-Frontend.
- Service mesh and sidecars (mTLS, retries, telemetry). Sync vs async calls between services.

**8.4 Staying alive when neighbors fail (Resilience)**
- Timeouts, retries with budgets, circuit breakers (closed / open / half-open), bulkheads.
- Fallbacks, graceful degradation, load shedding, backpressure.
- Cascading failures and retry storms. Hedged requests.

**8.5 Moving out (Migration)**
- Strangler fig, anti-corruption layer, branch by abstraction, parallel runs.
- Data migration: dual writes, backfills, CDC. Expand-contract schema changes.

**8.6 Shipping it**
- Containers vs VMs. Kubernetes basics: pods, deployments, services, ingress, autoscaling, config maps, secrets.
- Infrastructure as code. CI/CD pipelines.
- Deployment strategies: rolling, blue-green, canary, shadow traffic. Feature flags, dark launches, rollbacks.
- Configuration and secrets management. Environments (dev / staging / prod).

**8.7 Many tenants**
- Multi-tenancy models (shared, schema-per-tenant, DB-per-tenant). Noisy neighbors, isolation, per-tenant limits.

**Unlocks:** Service (bounded context), Service Registry, Service Mesh, Circuit Breaker (wire property), Container Cluster, Function (serverless), Feature Flag  ·  **Gremlins:** Cascading failure, retry storm, bad deploy, schema change breaks consumers, noisy neighbor
**Capstone:** **Design an E-commerce Checkout**: cart, inventory reservation, orders, payment saga, idempotency, outbox, notifications.
**Capstone:** **Break the Monolith:** migrate the Lemonade Stand monolith *you built in W0* into services using the strangler fig, without downtime.
**Interview Cards:** *Monolith vs microservices: when and why? How do you draw service boundaries? What is a circuit breaker? Blue-green vs canary? How would you migrate a monolith?*

---

## W9 · The Watchtower: Reliability, Observability & Performance

*Story: the city never sleeps, and neither do the pagers. You build the Watchtower to see trouble before citizens do.*

**9.1 How reliable is reliable?**
- Availability math: nines, downtime per year, serial vs parallel availability.
- SLIs, SLOs, SLAs, error budgets. MTTR and MTBF.

**9.2 No single point of failure**
- Redundancy (N+1, N+2). Failover: active-passive vs active-active.
- Multi-AZ and multi-region (active-active, warm standby, pilot light).
- Disaster recovery: backups, RPO and RTO, restore testing. Durability: replication factor, erasure coding.

**9.3 Seeing inside (Observability)**
- Logs (structured, levels, aggregation). Metrics (counters, gauges, histograms, cardinality). Traces (spans, context propagation, sampling).
- RED and USE methods, the four golden signals. Dashboards.
- Alerting on symptoms (SLO burn rate) vs causes. On-call.

**9.4 When it breaks (Incidents)**
- Incident roles, runbooks, communication. Blameless postmortems. Root cause vs contributing factors.
- Chaos engineering, game days, fault injection.

**9.5 Speed science (Performance)**
- Percentiles and tail latency (p50 / p95 / p99 / p999), why averages lie, tail-at-scale fan-out.
- Little's Law. Queueing basics: the utilization "hockey stick".
- Load testing (load, stress, soak, spike). Profiling. Capacity planning.

**9.6 Money matters**
- Cost models, cost per request, right-sizing, reserved vs spot capacity, storage tiers, egress costs, FinOps basics.

**Unlocks:** Metrics Store, Log Pipeline, Tracer, Alert Manager, Multi-Region toggle, Backup Vault  ·  **Gremlins:** Silent failure (no alert), alert storm, region outage, backup that can't be restored, p99 spike from one slow dependency
**Capstone:** **Design a Metrics Monitoring & Alerting System**: push vs pull collection, time-series storage, downsampling, retention, queries, alert evaluation, notifications.
**Capstone:** **Boss Event: Region Down Day.** Keep the whole city running while an entire region goes dark.
**Interview Cards:** *What's an SLO and an error budget? How do you design for 99.99%? Logs vs metrics vs traces? Why p99 and not the average? Explain RPO/RTO. How would you load test this?*

---

## W10 · The Vault: Security, Privacy & Trust

*Story: the city now handles money and personal data, and thieves have noticed. The Vault must be built.*

**10.1 Thinking like an attacker**
- Threat modeling (assets, actors, entry points, STRIDE in plain words). Attack surface.
- Defense in depth, least privilege, zero trust, secure defaults.

**10.2 Locks & keys**
- Encryption in transit vs at rest. Key management (KMS, envelope encryption, rotation, HSMs).
- Hashing vs encryption vs encoding. Digital signatures. HMAC (e.g. webhook signing). Secrets management.

**10.3 Common break-ins**
- Injection (SQL, command), broken access control (IDOR), authentication failures, SSRF.
- Insecure deserialization, misconfiguration, vulnerable dependencies and supply-chain risk.
- XSS and CSRF recap. Enumeration and abuse.

**10.4 Walls & moats**
- DDoS (volumetric, protocol, application-layer) and mitigation: absorbing at the edge, rate limiting, WAF, challenges.
- Bot management. Network segmentation, bastions, private connectivity.

**10.5 People's data**
- PII and data classification. Minimization, retention, deletion ("right to be forgotten" across backups, logs, caches).
- Consent, data residency, audit logs. GDPR / CCPA / HIPAA / PCI DSS in plain words.
- Tokenization, anonymization vs pseudonymization.

**10.6 Trust in money**
- Ledgers and double-entry bookkeeping. Idempotent payments. Reconciliation. Fraud detection basics.

**Unlocks:** WAF, KMS, Secrets Vault, Audit Log, Ledger DB, Tokenizer  ·  **Gremlins:** SQL injection, IDOR leaks another user's data, DDoS, leaked secret in logs, double payment
**Capstone:** **Design a Payment System**: payment intents, payment-provider integration, idempotency, ledger, reconciliation, retries, webhooks, reducing PCI scope.
**Capstone:** **Design an Authentication / SSO Service.**
**Capstone:** **Design a Digital Wallet.**
**Interview Cards:** *How do you store passwords? Encryption at rest vs in transit? How would you protect against DDoS? Explain SSRF. How do payments avoid double charges? How do you delete a user's data everywhere?*

---

## W11 · The Refinery: Data Systems & Analytics

*Story: the city collects mountains of data but nobody can answer simple questions. You build the Refinery to turn raw data into insight.*

**11.1 Moving data**
- ETL vs ELT. Batch pipelines and orchestration (DAGs). Data quality checks. Idempotent backfills.

**11.2 Big batch**
- MapReduce and split-apply-combine. Shuffle, partitioning, data skew.
- File formats: CSV / JSON vs columnar (Parquet / ORC), compression. Table formats and the lakehouse idea.

**11.3 Warehouses & lakes**
- Data warehouse vs data lake vs lakehouse.
- Star and snowflake schemas, fact and dimension tables, slowly changing dimensions. Materialized views and OLAP cubes.

**11.4 Streams in depth**
- Lambda vs Kappa architectures. Real-time analytics.
- Approximate aggregation (HyperLogLog, count-min sketch). Exactly-once aggregation. Late events.

**11.5 Search**
- Inverted indexes, tokenization, stemming. Ranking in plain words (TF-IDF, BM25).
- Sharding and replicating a search cluster, near-real-time indexing. Tries and top-k for typeahead.

**11.6 Recommendations & experiments** *(high level)*
- Candidate generation → ranking → re-ranking. Feature stores. Offline vs online computation.
- A/B testing and experimentation platforms.

**Unlocks:** Batch Job, Orchestrator, Data Lake, Warehouse, Stream Processor (advanced), Search Cluster, Feature Store  ·  **Gremlins:** Data skew stalls a job, late events skew counts, duplicate clicks inflate billing, a bad backfill
**Capstone:** **Design an Ad Click Aggregator / Real-Time Analytics**: stream processing, dedup, windows, reconciliation with batch.
**Capstone:** **Design a Search Autocomplete System**: data collection, trie / top-k, caching, freshness.
**Capstone:** **Design a Top-K / Trending Topics System.**
**Interview Cards:** *Batch vs stream? Data lake vs warehouse? How does a search engine index documents? How do you count unique visitors at scale? Design autocomplete.*

---

## W12 · The Oracle: AI & LLM Systems

*Story: an Oracle arrives that can answer questions and do work. Everyone wants to use it, and it's slow, expensive, and sometimes confidently wrong. Very relevant to today's agent-driven development.*

**12.1 How the Oracle thinks** *(plain words)*
- What a large language model is. Tokens, context windows, embeddings. Training vs inference.
- Latency (time to first token, tokens per second) and cost per token.

**12.2 Serving the Oracle**
- Inference serving: GPUs, batching (continuous batching), KV cache, model routing.
- Streaming responses. Quotas and rate limits. Fallbacks across models. Prompt caching and semantic caching.

**12.3 Giving the Oracle a library (RAG)**
- Chunking, embeddings, vector databases and approximate nearest-neighbor indexes (HNSW / IVF in plain words).
- Hybrid search (keyword + vector), re-ranking, citations, freshness, permission-aware retrieval.

**12.4 Oracles that act (Agents)**
- Tool use / function calling, agent loops. Single-agent vs multi-agent (planner / workers).
- Memory, sandboxes, human-in-the-loop approvals, guardrails. Prompt injection.
- Idempotent tools, cost and time budgets, tracing agent runs.

**12.5 Is it any good? (Evals & safety)**
- Offline evals, golden sets, model-as-judge, online metrics and A/B tests, regression gates.
- Guardrails, PII redaction, abuse monitoring.

**Unlocks:** LLM Endpoint, Embedding Service, Vector DB, Agent Runner, Sandbox, Eval Harness, Prompt Cache  ·  **Gremlins:** Prompt injection via a retrieved document, runaway agent loop burns the budget, model provider outage, stale index
**Capstone:** **Design a Customer-Support Chatbot with RAG.**
**Capstone:** **Design an AI Coding-Agent Platform**: task queue, sandboxes, repo access, review gates, cost controls, observability. *(The very world the user described.)*
**Capstone:** **Design an LLM Inference Gateway**: routing, quotas, caching, fallbacks, metering.
**Interview Cards:** *How does RAG work and when does it fail? How would you serve an LLM at scale? How do you evaluate an LLM feature? How do you defend against prompt injection? Design an agent platform.*

---

## Grand Expeditions: Famous Systems (Endgame)

Each Expedition is a full **Seven Doors** design + 2 or 3 Gremlin incidents + an optional mock interview. They unlock as their prerequisite Worlds are completed. These are the classic interview questions, so completing them = interview-ready.

| # | Expedition | Key ideas exercised | Requires |
|---|-----------|---------------------|----------|
| 1 | **News Feed / Timeline** ("design Twitter's feed") | Fan-out on write vs read, the celebrity problem, ranking, pagination | W5, W6 |
| 2 | **Chat / Messaging App** ("design WhatsApp") | WebSocket gateways, presence, delivery receipts, ordering, offline sync, groups, end-to-end encryption overview | W1, W6, W7 |
| 3 | **Video Streaming Platform** ("design YouTube") | Resumable uploads, transcoding pipeline, adaptive bitrate (HLS/DASH), CDN, view counts | W5, W6, W11 |
| 4 | **Live Streaming & Live Comments** | Low-latency ingest, fan-out, comment storms | W1, W6 |
| 5 | **Cloud File Storage & Sync** ("design Dropbox") | Chunking, dedup by hash, delta sync, metadata service, conflicts, sharing | W4, W7 |
| 6 | **Ride-Hailing** ("design Uber") | Location updates, geospatial indexes (geohash, quadtree, cells), matching, ETA, surge, trip state machine | W5, W7 |
| 7 | **Proximity Service** ("design Yelp nearby") | Geo-indexing, read-heavy caching | W4, W5 |
| 8 | **Maps & Navigation** | Road graphs, routing, tiles, precomputation, traffic-aware ETA | W11 |
| 9 | **Ticket Booking / Hotel Reservation** | Inventory, holds with TTL, double-booking prevention, virtual waiting room | W4, W7 |
| 10 | **Distributed Message Queue** ("build a Kafka") | Log storage, partitions, replication, consumer groups | W6, W7 |
| 11 | **Distributed Job Scheduler** | Leader election, at-least-once execution, retries, priorities | W6, W7 |
| 12 | **Object Storage** ("design S3") | Metadata vs data nodes, erasure coding, durability, multipart | W4, W9 |
| 13 | **Collaborative Document Editor** ("design Google Docs") | OT vs CRDT, presence, cursors, versioning | W7 |
| 14 | **Gaming Leaderboard** | Sorted sets, sharded leaderboards, real-time updates | W5 |
| 15 | **Stock Exchange** | Order book, matching engine, sequencer, determinism, low latency | W7, W9 |
| 16 | **Email Service** | Mail protocols, storage, search, spam filtering | W1, W11 |
| 17 | **Online Coding Judge** | Sandboxing, queueing, isolation, fairness | W8, W10 |
| 18 | **Social Graph / "People You May Know"** | Graph storage, batch computation, ranking | W11 |
| 19 | **Flash Sale System** | Spikes, inventory contention, queues, fairness | W5, W6, W7 |
| 20 | **Q&A Forum with Voting** | Counters, ranking, caching, moderation | W4, W5 |

### Grand Finale: Launch Day, the Festival of a Billion
A multi-stage final Boss that brings everything together: design the city-wide platform for a billion visitors, then survive a gauntlet of Gremlin events (viral spike, region outage, DDoS, data corruption, a poisoned AI document) and finish with a full mock interview. Completing it awards the **Chief Architect** title and a shareable certificate.

---

## Interview Dojo (parallel track, opens after W3)

Skills that turn knowledge into interview performance, practiced in short drills.

| Module | Content |
|--------|---------|
| **The Seven Doors** | The framework ([Learning Design §9](02-learning-design.md#9-the-seven-doors-our-interview-framework)), with a drill per door |
| **Clarify drills** | Question banks for requirements, scope cutting, and quantifying non-functional needs |
| **Estimation gym** | Daily back-of-envelope drills: QPS, storage, bandwidth, cache size, servers needed |
| **Whiteboard clarity** | Drawing clean diagrams, naming boxes, showing data flow, narrating while drawing |
| **Trade-off talk** | Phrases and structures for comparing options ("I'd choose X because..., the cost is..., I'd revisit if...") |
| **Curveballs** | Handling "what if traffic is 100×?", "what if this region dies?", "what if consistency must be strong?" |
| **Time management** | Pacing a 45-minute and a 60-minute interview |
| **Red flags** | Common mistakes: no requirements, over-engineering, buzzword soup, ignoring failures |
| **Levels** | What's expected from junior, mid, senior, and staff candidates |
| **Talk about your work** | Structuring "tell me about a system you designed" with the same framework |
| **Mock interviews** | AI interviewer sessions on any unlocked system, with Seven Doors scorecards |

---

## Numbers to Remember (reference sheet, unlocked progressively)

Always approximate. The goal is the right order of magnitude.

| Category | Rule of thumb |
|----------|---------------|
| **Latency ladder** | Memory reference ~100 ns · SSD random read ~100 µs · same-datacenter round trip ~0.5 ms · disk seek ~10 ms · cross-continent round trip ~100–150 ms |
| **Time conversions** | 1 day ≈ 86,400 s ≈ 10⁵ s · 1M requests/day ≈ 12 req/s · 1B requests/day ≈ 12k req/s |
| **Peak vs average** | Peak is often 2–10× the average, depending on the product |
| **Data sizes** | Char ≈ 1 byte (ASCII) · short text post ≈ 1 KB with metadata · photo ≈ 200 KB–2 MB · 1 min of HD video ≈ 50–100 MB (varies by codec) |
| **Powers of two** | 2¹⁰ ≈ 1 thousand · 2²⁰ ≈ 1 million · 2³⁰ ≈ 1 billion · 2⁴⁰ ≈ 1 trillion |
| **Availability** | 99.9% ≈ 8.8 h/year down · 99.99% ≈ 53 min/year · 99.999% ≈ 5 min/year |
| **Ballpark capacities** *(vary widely by workload; taught as rough anchors)* | A web server: hundreds to a few thousand req/s · a cache node: ~100k ops/s · a relational DB primary: thousands of writes/s before you need to think hard about scaling |
| **Read/write ratios** | Social and content apps: often 10:1 to 100:1 reads to writes |
| **Base62 IDs** | 62⁶ ≈ 57 billion · 62⁷ ≈ 3.5 trillion |

*Each number is taught with a picture (e.g. "100 ns vs 150 ms is like a 1-second glance vs a 2-week trip") and drilled in the Estimation gym.*

---

## Content volume summary

| Item | Approx. count |
|------|---------------|
| Worlds | 13 |
| Chapters | ~80 |
| Levels (lessons) | ~200 |
| Concepts (graph nodes) | ~600 |
| Capstones (World Bosses) | 28 |
| Grand Expeditions | 20 + finale |
| Practice & review items | ~3,000+ (5+ per concept) |
| Interview Cards | ~600 (1+ per concept) + 1 per capstone/expedition |
| Gremlin incident scenarios | ~120 |

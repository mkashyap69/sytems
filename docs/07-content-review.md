# 07 · Content review list

All 13 worlds, the Fast-Track Gates, the capstone drills, the 20 Grand Expeditions and Launch Day are drafted (December 2026). The content passes the schema, the engine checks on every build beat and the coverage check. It has **not** yet been reviewed by a working system design expert. This page lists what the writers themselves were least sure of, so the review can start there.

## How to review
- Check each item against a current primary source (vendor docs, the paper, the RFC). Numbers are meant as rough anchors, so "right order of magnitude, labelled as rough" is a pass.
- Read the Plain layer aloud: sentences under 20 words, the city picture before the real term, a trade-off named.
- Where a build beat is marked "sim stand-in" below, decide whether the simplification teaches the wrong lesson. If it does, swap the build for a non-sim beat.

## Simulator stand-ins (decide: keep, reword, or replace)
| World | Level | Stand-in |
|---|---|---|
| W3 | front-desk-and-doorbells | API gateway drawn as a renamed load balancer |
| W3 | dont-stand-and-wait | Thread and connection pools modelled as a capacity setting |
| W3 | capstone-rate-limiter | The limit caps the whole crowd, not each caller; turned-away requests count as errors |
| W4 | read-the-plan | Index choice modelled as database capacity (120 / 450 / 1,200) |
| W5 | grow-on-demand, old-copy-surprise | Autoscaling as capacity; replication lag set directly instead of emerging |
| W5 | capstone-scale-to-ten-million | Kitchens wired straight to every shard instead of a shard router |
| W7 | capstone-distributed-kv-store | Teaches leaderless replication, but the sim writes to a leader per shard |
| W8 | the-fuse-box | Passes without the circuit breaker (the sim cannot show what a breaker prevents) |
| W9 | capstone-region-down-day | Two independent regional stacks; cross-region replication taught in text only |
| W12 | capstones | LLM provider drawn as a database node; token quotas counted as requests |

## Facts to verify, by world
- **W3:** OWASP Argon2id minimum (19 MiB, 2 passes) and bcrypt cost 10 to 12; Redis about 100k ops/s per node; Postgres default `max_connections` 100; Protobuf "2 to 5 times smaller than JSON"; Zanzibar-style checks per second; the CPython GIL wording; RFC 9457 problem details.
- **W4:** default isolation levels (Postgres READ COMMITTED, InnoDB REPEATABLE READ); S3 multipart limits and "11 nines"; UUIDv7 as RFC 9562; Bloom filter about 10 bits per key for 1 percent; URL shortener and Pastebin estimates; 301 vs 302 advice.
- **W5:** Redis Cluster 16,384 slots; failover 10 to 60 s; CDN round-trip anchors; Memcached multi-threaded vs Redis mostly single-threaded; GeoDNS failover bounded by TTL; DynamoDB GSIs eventually consistent.
- **W6:** SQS delay cap 15 min, visibility timeout default 30 s, FIFO dedup window 5 min; Bloom filter sizing for 10 billion URLs; Flink barrier checkpoints; Kafka exactly-once inside transactions only; crawler and notification estimates.
- **W7:** PACELC labels (Dynamo-style PA/EL, Spanner PC/EC); TrueTime uncertainty "a few ms"; Cassandra hint window about 3 h, phi threshold about 8; HyperLogLog 12 KB at about 0.81 percent; MongoDB and CockroachDB using hybrid logical clocks; Redlock described as debated.
- **W8:** Lambda price anchors and 15-minute limit; sidecar overhead about 1 ms per hop; hedging at p95 for about 5 percent extra load; 10 percent retry budget; 10 to 15 minute reservation hold; Break the Monolith effort figures.
- **W9:** reserved and spot discounts; egress 5 to 9 cents per GB; database failover 30 to 120 s; warm standby cost; M/M/1 multipliers; SRE burn-rate recipe (14.4x/1 h, 6x/6 h, 1x/3 d); metrics drill sizing.
- **W10:** chargeback threshold "about 1 percent"; Argon2id cost per login and the server count it implies; KMS calls per second; PCI SAQ A eligibility; IMDSv2 hop limit (AWS-specific).
- **W11:** count-min sketch sizing; A/B sample-size rule (n about 16 p(1-p)/d squared); object storage price per TB-month; Elasticsearch refresh and shard sizing; Parquet file-size guidance; BM25 defaults; capstone estimates.
- **W12:** about 4 characters per token; decode speed; token prices; chunk overlap; re-ranker latency; HNSW vs IVF thresholds; microVM vs container isolation; gateway cost totals.
- **Expeditions:** object storage 10 + 5 erasure coding; stock exchange latency budget; email volumes; geohash cell sizes; Kafka broker and partition throughput, ISR semantics; contraction hierarchies with live traffic; the chat encryption overview; Wilson interval and Adamic-Adar mentions; gVisor and Firecracker isolation.

## Known gaps
- Email service and People You May Know link only loosely to W11 concepts.
- Plain-layer sentence length was machine-checked in some worlds only (W5, W9, W11 concepts). Run one check across all levels.
- Two concepts cover sagas from different angles (`sagas` in W7, `saga-pattern` in W8). Merge or cross-link them.
- Pip's pronouns are not settled; content mostly avoids them. Pick one and apply it.

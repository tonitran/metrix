// System Design question bank (Sr. engineer level). Content lives in code, not JSON,
// so Vite hot-reloads edits. Your progress (status + notes) is saved separately in
// data/systemDesign.json via /api/system-design, keyed by question id — so ids must stay stable.
//
// Answers use the tiny Markdown subset in src/lib/markdown.js: "- " lists, **bold**, `code`, # headings.
// Avoid single * (it becomes italics).

export const SD_LEVELS = ['Core', 'Senior', 'Staff'];

export const SD_TOPICS = [
  {
    id: 'mq',
    title: 'Message Queues',
    blurb: 'Async messaging between services: what queues and logs are for, what they cost you, how they lose or duplicate data, and how they stay up.',
    cheatSheet: [
      '**Queue** (RabbitMQ, SQS): message is consumed and gone; competing consumers share work.',
      '**Log** (Kafka, Kinesis, Pulsar): append-only, retained; each consumer group tracks its own offset and can replay.',
      '**Why:** decoupling, load leveling, async latency, fan-out, retries, independent scaling.',
      '**Cost:** eventual consistency, duplicates, ordering limits, debugging across hops, another stateful system to run.',
      '**Delivery:** at-most-once (ack before work), at-least-once (ack after work, the default), effectively-once = at-least-once + idempotent consumer.',
      '**Ordering:** only within a partition / FIFO group. Pick the key that needs ordering (e.g. orderId).',
      '**Durability:** replicate (Kafka `acks=all`, `min.insync.replicas=2`, RF=3), fsync/quorum, spread across AZs.',
      '**Failure handling:** retries with backoff + jitter, DLQ for poison messages, visibility timeout / redelivery, backpressure via lag.',
      '**Dual-write problem:** use the transactional outbox (or CDC) so the DB write and the publish can\'t diverge.',
      '**Key metric:** consumer lag (and age of oldest message), not just queue depth.',
    ],
    questions: [
      // ── Fundamentals ─────────────────────────────────────
      {
        id: 'mq-what', category: 'Fundamentals', level: 'Core',
        q: 'What is a message queue, and what problem does it solve?',
        answer: `A durable buffer between **producers** and **consumers** that lets them communicate asynchronously.
- Producer hands off a message and moves on; it doesn't wait for (or even know about) the consumer.
- The broker stores the message until a consumer processes and acknowledges it.
- Solves: tight temporal coupling (both sides must be up at once), traffic spikes overwhelming downstream services, and slow work blocking user-facing requests.
**Senior framing:** "It trades immediate consistency for availability, elasticity and isolation between services."`,
        followUps: ['When would you NOT use one?', 'How is this different from just calling the service with retries?'],
      },
      {
        id: 'mq-queue-vs-log', category: 'Fundamentals', level: 'Core',
        q: 'Queue vs. log-based stream (RabbitMQ/SQS vs. Kafka): what is the actual difference?',
        answer: `- **Queue:** messages are deleted once acked. Multiple consumers **compete** for messages (work distribution). Per-message ack, redelivery, priorities, routing are first-class.
- **Log:** messages are **appended and retained** for a time/size window regardless of consumption. Consumers track an **offset**; many independent consumer groups each read everything; you can **replay**.
- Log ordering is per **partition**; parallelism is capped by partition count.
- Queue parallelism is just "add consumers", but ordering is weak unless you use FIFO groups.
**Rule of thumb:** task/job distribution → queue. Event streams, multiple readers, replay, audit, stream processing → log.`,
      },
      {
        id: 'mq-pubsub-vs-p2p', category: 'Fundamentals', level: 'Core',
        q: 'Point-to-point vs. publish/subscribe: explain both and give a use case for each.',
        answer: `- **Point-to-point:** each message goes to exactly one consumer from a pool. Use for jobs: "resize this image", "send this email".
- **Pub/sub:** each message is delivered to every subscriber. Use for events: "OrderPlaced" → billing, inventory, analytics, notifications all react independently.
- Common combo: **SNS → SQS fan-out** (one topic, a queue per subscribing service) or Kafka topic with one **consumer group per service** (pub/sub across groups, point-to-point within a group).`,
      },
      {
        id: 'mq-events-vs-commands', category: 'Fundamentals', level: 'Senior',
        q: 'Events vs. commands on a bus: why does the distinction matter?',
        answer: `- **Command** ("ChargeCard"): directed at one handler, expects it to happen, sender knows the receiver. Usually point-to-point.
- **Event** ("PaymentCaptured"): a fact about the past; publisher doesn't know or care who listens. Usually pub/sub.
- Mixing them causes hidden coupling: publishers start shaping events for one consumer, or commands get fanned out and executed twice.
- Events should be named in past tense, be immutable, and carry enough data (or an id + version) for consumers to act.`,
      },
      {
        id: 'mq-vs-rpc', category: 'Fundamentals', level: 'Core',
        q: 'When would you choose a synchronous API call over a queue?',
        answer: `- The caller **needs the result now** to respond (e.g. "is this username taken?", read paths).
- Strong consistency is required within the request.
- The interaction is simple and low volume; a queue would add latency, infra and failure modes for no gain.
- You need immediate, clear error feedback to the user.
**Hybrid:** accept synchronously, validate, persist, return 202 + job id; do the slow part async. Many "sync" flows become this.`,
      },
      {
        id: 'mq-anatomy', category: 'Fundamentals', level: 'Core',
        q: 'Walk through the lifecycle of a message from publish to ack.',
        answer: `- Producer serializes the payload (+ headers: id, type, schema version, trace id, timestamp) and publishes to a topic/exchange/queue.
- Broker persists it (and replicates) and confirms to the producer (publisher confirm / \`acks\`).
- Broker routes it to queue(s) / partition.
- Consumer receives it; the message becomes **in-flight** (SQS: hidden for the visibility timeout; RabbitMQ: unacked; Kafka: offset not yet committed).
- Consumer processes, then **acks** / deletes / commits the offset.
- If the consumer crashes or times out before acking → message is redelivered. This is why at-least-once and idempotency come up.`,
      },
      {
        id: 'mq-push-pull', category: 'Fundamentals', level: 'Senior',
        q: 'Push vs. pull consumption: trade-offs?',
        answer: `- **Push** (RabbitMQ, SNS, webhooks): low latency; broker must manage flow control (prefetch / QoS) or it can overwhelm slow consumers.
- **Pull** (Kafka, SQS long polling): consumers take work at their own pace, natural backpressure, easy batching; slightly more latency and polling overhead (mitigated with long polling).
- RabbitMQ's \`prefetch\` count is the key knob: too high → one consumer hoards messages and others idle; too low → throughput drops.`,
      },

      // ── Benefits ─────────────────────────────────────────
      {
        id: 'mq-benefits', category: 'Benefits', level: 'Core',
        q: 'List the main benefits of introducing a message queue.',
        answer: `- **Decoupling:** producer and consumer evolve, deploy and fail independently.
- **Load leveling / buffering:** absorb spikes; consumers drain at a sustainable rate.
- **Lower user-facing latency:** offload slow work (emails, video encoding, reports).
- **Independent scaling:** scale consumers on queue depth/lag.
- **Resilience:** downstream outage doesn't drop requests; work waits and resumes.
- **Fan-out:** one event, many reactions, without the producer knowing.
- **Retries** built in (redelivery, DLQs).
- **Replay / audit** (log-based): rebuild projections, backfill a new service.`,
      },
      {
        id: 'mq-load-leveling', category: 'Benefits', level: 'Senior',
        q: 'Explain load leveling with a concrete example and the math you would do.',
        answer: `Flash sale: 20k orders/sec for 5 min, fulfillment service handles 2k/sec.
- Without a queue: fulfillment falls over or you overprovision 10x for 5 minutes a year.
- With a queue: backlog grows by ~18k/sec → ~5.4M messages at peak; drain time at 2k/sec ≈ 45 min (more if traffic stays elevated).
- Questions to ask: is a 45 min delay OK for the business? Do messages fit retention (and broker disk)? Can we autoscale consumers on lag to cut drain time? Do downstream DBs survive the extra consumers?
**Key point:** queues trade latency for survivability; they don't create capacity.`,
      },
      {
        id: 'mq-fault-isolation', category: 'Benefits', level: 'Senior',
        q: 'How does a queue improve fault isolation? Where does that break down?',
        answer: `- A failing consumer no longer causes errors in the producer; work accumulates instead of being lost, and the outage is invisible to users (just delayed).
- Breaks down when:
- the **queue itself** fails (now it's a shared dependency for everyone);
- the backlog exceeds retention/disk and messages are dropped;
- the delay itself violates an SLA (e.g. password reset email after an hour);
- recovery causes a **thundering herd** on the downstream DB when consumers drain flat-out.`,
      },
      {
        id: 'mq-scaling', category: 'Benefits', level: 'Senior',
        q: 'How do you autoscale consumers off a queue? What metric?',
        answer: `- Scale on **backlog per consumer** or **lag in time** (age of oldest message), not CPU. Target: backlog / per-consumer throughput ≈ acceptable latency.
- SQS: \`ApproximateNumberOfMessagesVisible\` + \`ApproximateAgeOfOldestMessage\`. Kafka: consumer group lag (KEDA, Burrow).
- **Kafka cap:** consumers in a group > partitions sit idle. Plan partitions ahead (repartitioning is painful and breaks key ordering).
- Protect the downstream: cap max consumers so you don't DoS your database.
- Add scale-in cooldowns to avoid flapping; consumer rebalances are expensive in Kafka.`,
      },

      // ── Drawbacks ────────────────────────────────────────
      {
        id: 'mq-drawbacks', category: 'Drawbacks', level: 'Core',
        q: 'What are the drawbacks of adding a message queue?',
        answer: `- **Eventual consistency:** the user may not see the effect immediately; UX must handle it.
- **Duplicates & reordering:** consumers must be idempotent and tolerate out-of-order events.
- **Operational burden:** another stateful, distributed system to run, monitor, secure, upgrade, and capacity-plan.
- **Harder debugging:** a request now spans hops and time; you need correlation ids and tracing.
- **Hidden coupling:** schema changes in a message can break unknown consumers.
- **Latency:** extra network hops + queueing time.
- **Error handling moves:** no synchronous error to the caller; failures land in DLQs that someone must own.`,
      },
      {
        id: 'mq-eventual-consistency-ux', category: 'Drawbacks', level: 'Senior',
        q: 'A user places an order but the order page says "not found" for a second. How do you handle eventual consistency?',
        answer: `- Write the order synchronously to its own DB (source of truth), return its id; only side effects go async.
- **Read-your-writes:** route the user's reads to the primary / the write model for a short window, or include the created entity in the response.
- Show explicit pending state ("Processing payment…") and push updates (websocket/SSE) or poll.
- Version numbers in read models so the client can wait for "version ≥ N".
**Main point:** decide which parts must be consistent now and keep those synchronous.`,
      },
      {
        id: 'mq-debugging', category: 'Drawbacks', level: 'Senior',
        q: 'How do you make async flows debuggable?',
        answer: `- Every message carries a **message id**, **correlation id** (the original request) and **causation id** (the message that caused this one).
- Propagate **trace context** (W3C \`traceparent\`) in headers; OpenTelemetry has messaging semantic conventions; link producer and consumer spans.
- Structured logs keyed by those ids.
- Ability to **inspect and replay** a single message (DLQ tooling, Kafka offset seek).
- Dashboards per queue: rate in/out, lag, age of oldest, DLQ depth, processing latency, error rate.`,
      },
      {
        id: 'mq-overuse', category: 'Drawbacks', level: 'Staff',
        q: 'What are signs a team is overusing queues / event-driven architecture?',
        answer: `- Request/response tunneled over queues (reply queues everywhere) when the caller blocks anyway.
- Nobody can explain the end-to-end flow; behavior "emerges" from chains of events (**event spaghetti**).
- Events that are really commands in disguise, or carry the entire DB row and all consumers depend on its shape.
- Distributed transactions faked with events but no compensation design.
- Every bug postmortem includes "duplicate message" or "out-of-order event".
**Remedy:** orchestration (a saga orchestrator / workflow engine like Temporal) for business processes, events for notifications of facts, sync calls for queries.`,
      },

      // ── Delivery & Safety ────────────────────────────────
      {
        id: 'mq-delivery-semantics', category: 'Delivery & Safety', level: 'Core',
        q: 'Explain at-most-once, at-least-once, and exactly-once delivery.',
        answer: `- **At-most-once:** ack/commit **before** processing. A crash loses the message. Fine for metrics or telemetry.
- **At-least-once:** ack **after** processing. A crash after work but before ack → redelivery → duplicate. The common default.
- **Exactly-once:** impossible end-to-end in general over an unreliable network (Two Generals). What systems offer is **effectively-once processing**: at-least-once delivery + idempotent or transactional handling.
- Kafka EOS = idempotent producer + transactions, and it holds only for read-process-write **within Kafka**. Side effects to external systems (emails, payments) still need idempotency.`,
      },
      {
        id: 'mq-idempotency', category: 'Delivery & Safety', level: 'Core',
        q: 'How do you make a consumer idempotent? Give multiple techniques.',
        answer: `- **Natural idempotency:** "set status = SHIPPED" is safe to repeat; "increment balance by 10" is not. Prefer absolute state.
- **Dedup table:** store processed \`messageId\` with a unique constraint **in the same DB transaction** as the side effect; on conflict, skip.
- **Idempotency key** passed to downstream APIs (Stripe-style) so the third party dedups.
- **Conditional writes / versioning:** \`UPDATE … WHERE version = N\` or upserts keyed by event id.
- Dedup retention must cover the max redelivery window.
**Trap:** checking "seen?" in Redis, then doing the work in the DB isn't atomic. A crash in between still duplicates or drops.`,
      },
      {
        id: 'mq-dual-write', category: 'Delivery & Safety', level: 'Senior',
        q: 'What is the dual-write problem, and how does the transactional outbox solve it?',
        answer: `**Problem:** service writes to its DB **and** publishes to the broker. Either can fail independently: DB commits but publish fails (lost event), or publish succeeds but DB rolls back (phantom event).
**Outbox:**
- In the same DB transaction as the business write, insert a row into an \`outbox\` table.
- A relay (poller, or **CDC** like Debezium tailing the WAL/binlog) publishes outbox rows to the broker and marks them sent.
- Gives at-least-once publishing; consumers dedup by event id.
**Alternatives:** CDC directly on business tables (couples consumers to your schema), or event sourcing where the event store is the DB. Avoid 2PC/XA between DB and broker in most designs.`,
      },
      {
        id: 'mq-inbox', category: 'Delivery & Safety', level: 'Senior',
        q: 'What is the inbox pattern?',
        answer: `The consumer-side mirror of the outbox:
- On receive, insert \`(messageId, payload)\` into an \`inbox\` table with a unique key, **in the same transaction** as the state change (or store first, process later).
- Duplicates hit the unique constraint and are dropped; then ack.
- Gives effectively-once processing for consumers backed by a transactional DB.`,
      },
      {
        id: 'mq-producer-durability', category: 'Delivery & Safety', level: 'Senior',
        q: 'How can a producer lose messages, and how do you prevent it?',
        answer: `- Fire-and-forget publish with no confirm; the broker never got it.
- Broker acked from memory, then crashed before replicating/fsync.
- Client-side buffer (Kafka \`linger.ms\` batch) lost when the producer process dies.
- Retries without idempotence → duplicates (Kafka: enable \`enable.idempotence=true\`).
**Prevention:** publisher confirms / \`acks=all\`, \`min.insync.replicas=2\` with RF=3, retry with idempotent producer, outbox for crash safety, alert on publish errors.`,
      },
      {
        id: 'mq-consumer-loss', category: 'Delivery & Safety', level: 'Senior',
        q: 'How can a consumer lose messages?',
        answer: `- **Auto-ack / auto-commit** before processing finishes (Kafka \`enable.auto.commit\` commits on poll interval regardless of success).
- Processing async inside the handler (fire off a promise) and acking immediately.
- Committing a Kafka offset for a batch when only part of it succeeded (offsets are a high-water mark: committing 105 means "all ≤ 104 done").
- Catching exceptions and acking "to unstick" the queue without parking the message in a DLQ.
- Retention expiring before a lagging consumer catches up.`,
      },
      {
        id: 'mq-visibility-timeout', category: 'Delivery & Safety', level: 'Core',
        q: 'What is a visibility timeout (SQS) / ack deadline, and how do you tune it?',
        answer: `- After a consumer receives a message, it's hidden from others for the timeout. If not deleted in time, it reappears and gets redelivered.
- Too short → slow but healthy consumers cause duplicate processing.
- Too long → a crashed consumer delays the retry.
- Set to roughly p99 processing time × safety margin; **extend (heartbeat)** for long jobs via \`ChangeMessageVisibility\`.
- Kafka analog: \`max.poll.interval.ms\`. Exceed it and the consumer is kicked out of the group and its partitions rebalance.`,
      },
      {
        id: 'mq-security', category: 'Delivery & Safety', level: 'Senior',
        q: 'How do you secure a messaging system?',
        answer: `- **Encryption:** TLS in transit; encryption at rest (KMS); consider payload-level encryption for PII, since the broker and DLQs are long-lived copies of data.
- **AuthN/AuthZ:** mTLS/SASL/IAM; per-topic ACLs; producers can only write their topics, consumers only read theirs.
- **Data minimization:** send ids + needed fields, not full PII; consider retention and GDPR deletion (hard in immutable logs → crypto-shredding).
- **Validation:** consumers treat messages as untrusted input; schema validation; size limits.
- **Multi-tenant:** quotas per client to stop noisy neighbors.
- Audit who can replay/purge queues.`,
      },
      {
        id: 'mq-message-size', category: 'Delivery & Safety', level: 'Core',
        q: 'A message needs to carry a 50 MB file. What do you do?',
        answer: `**Claim-check pattern:** upload the blob to object storage (S3), send a message with the reference (key, size, checksum, content type).
- Brokers have limits (SQS 256 KB, Kafka default ~1 MB) and large messages hurt throughput and replication.
- Handle lifecycle: who deletes the blob, and when? Make sure the blob exists before the message is visible (upload first, then publish).
- Secure with scoped/presigned access.`,
      },

      // ── Ordering & Partitioning ──────────────────────────
      {
        id: 'mq-ordering', category: 'Ordering & Partitioning', level: 'Core',
        q: 'Do message queues guarantee ordering? How do you get ordering when you need it?',
        answer: `- Generally **no global ordering** at scale. Retries, multiple consumers and redelivery reorder things.
- Kafka: ordered **within a partition**. Use a **partition key** (e.g. \`accountId\`) so all events for one entity land in one partition.
- SQS FIFO: ordered per **MessageGroupId**; throughput limits apply.
- RabbitMQ: ordered per queue with a single consumer; multiple consumers or requeues break it.
- Order per entity, not globally. Global ordering means one partition, which means no parallelism.`,
      },
      {
        id: 'mq-ordering-retries', category: 'Ordering & Partitioning', level: 'Senior',
        q: 'How do retries break ordering, and how do you handle it?',
        answer: `- Message A fails, B succeeds, A retries later → B applied before A.
- Kafka: if you retry **in place** (block the partition) you keep order but one bad message stalls everything behind it (**head-of-line blocking**).
- If you send A to a retry topic, you unblock the partition but lose order for that key.
**Options:**
- Make consumers **order-tolerant:** use entity version / sequence numbers; ignore stale updates (last-writer-wins by version).
- Park the whole key: once a key has a message in retry, divert subsequent messages for that key too.
- Prefer state-carrying events (full new state + version) over deltas.`,
      },
      {
        id: 'mq-partition-key', category: 'Ordering & Partitioning', level: 'Senior',
        q: 'How do you choose a partition key, and what are hot partitions?',
        answer: `- Key = the entity whose events must be ordered (userId, orderId), with **high cardinality** and even distribution.
- **Hot partition:** one key dominates traffic (a celebrity user, a giant tenant) → one partition/consumer saturates while others idle; lag grows only there.
- Mitigation: salting/sub-keys for keys that don't need strict ordering, splitting big tenants out, dedicated topics, or ordering at a finer granularity.
- Changing partition count remaps keys (hash mod N) → temporary ordering violation; plan ahead or migrate to a new topic.`,
      },
      {
        id: 'mq-partition-count', category: 'Ordering & Partitioning', level: 'Senior',
        q: 'How many partitions should a Kafka topic have?',
        answer: `- Partitions = max consumer parallelism in a group. Estimate: target throughput / per-consumer throughput, then add headroom (2-3x) for growth.
- Too few → can't scale consumers; too many → more open files, slower leader election/recovery, more rebalance cost, end-to-end latency, controller metadata load.
- Increasing later is allowed but breaks key→partition mapping; decreasing isn't possible.
- Mention you'd load-test to measure per-partition throughput instead of guessing.`,
      },
      {
        id: 'mq-rebalance', category: 'Ordering & Partitioning', level: 'Staff',
        q: 'What happens during a Kafka consumer group rebalance, and why does it matter?',
        answer: `- Triggered by consumers joining/leaving/crashing or exceeding \`max.poll.interval.ms\`.
- Eager protocol: all consumers stop, give up partitions, and get reassigned → stop-the-world pause; uncommitted work gets redone (duplicates).
- **Cooperative/incremental rebalancing** (CooperativeStickyAssignor, KIP-848 in newer Kafka) only moves the partitions that need to move.
- **Static membership** (\`group.instance.id\`) avoids rebalances on rolling restarts.
- Commit offsets in the revoke callback to minimize duplicate work.`,
      },

      // ── Redundancy & Availability ────────────────────────
      {
        id: 'mq-replication', category: 'Redundancy & Availability', level: 'Core',
        q: 'How do brokers achieve redundancy so a node failure loses no messages?',
        answer: `- **Replication:** each partition/queue copied to N brokers (Kafka RF=3; RabbitMQ **quorum queues** use Raft; SQS replicates across AZs internally).
- Leader handles writes; followers replicate. On leader failure, an **in-sync** follower is elected.
- **Ack only after replication** (Kafka \`acks=all\` + \`min.insync.replicas=2\`): survives one broker loss without data loss and stays writable.
- Place replicas in **different AZs/racks** (rack awareness).
- Disable **unclean leader election** so an out-of-sync replica can't become leader and silently drop data.`,
      },
      {
        id: 'mq-isr', category: 'Redundancy & Availability', level: 'Senior',
        q: 'Explain Kafka ISR, acks, and min.insync.replicas. What happens when replicas fall behind?',
        answer: `- **ISR** = replicas caught up with the leader (within \`replica.lag.time.max.ms\`).
- \`acks=0\`: no wait. \`acks=1\`: leader wrote it (lost if the leader dies before followers copy). \`acks=all\`: all **ISR** members have it.
- \`min.insync.replicas=2\` with RF=3: writes need ≥2 in ISR; if ISR shrinks to 1, producers get \`NotEnoughReplicas\`, so **availability is traded for durability**.
- Classic production setting: RF=3, minISR=2, acks=all, unclean election off.`,
      },
      {
        id: 'mq-cap', category: 'Redundancy & Availability', level: 'Staff',
        q: 'How does CAP / consistency vs. availability show up in broker configuration?',
        answer: `- During a partition or broker loss you choose: refuse writes (consistent, durable) or accept writes that might be lost (available).
- Kafka: minISR + unclean election off = CP-leaning; \`acks=1\` + unclean election on = AP-leaning.
- RabbitMQ classic mirrored queues had split-brain issues → **quorum queues (Raft)** prefer consistency; need a majority to accept writes.
- Producer-side buffering/outbox lets you stay available to users while the broker is in CP mode refusing writes.`,
      },
      {
        id: 'mq-multi-region', category: 'Redundancy & Availability', level: 'Staff',
        q: 'How would you make messaging survive a full region outage?',
        answer: `- **Active-passive:** replicate topics to a DR region (Kafka MirrorMaker 2, Confluent Cluster Linking, Pulsar geo-replication). Replication is async → **RPO > 0**; some recent messages are lost or duplicated on failover.
- **Offsets don't map 1:1** across clusters; need offset translation (MM2 checkpoints) or idempotent consumers that tolerate replaying a window.
- **Active-active:** each region produces locally, replicates to others; need conflict handling, loop prevention (topic prefixes), and per-region ordering only.
- Define RPO/RTO with the business, practice failover (game days), and keep DNS/client config switchable.`,
      },
      {
        id: 'mq-broker-down', category: 'Redundancy & Availability', level: 'Senior',
        q: 'The broker cluster is completely down. What happens to producers, and how should they behave?',
        answer: `- Synchronous user requests that publish inline will fail or hang, so the broker is now on the critical path.
- Options: **outbox** (writes succeed; relay catches up later), bounded local buffering, or degrade the feature (accept order, delay email).
- Set **timeouts + circuit breakers** on publish so threads don't pile up.
- Avoid unbounded in-memory buffers (OOM, lost on restart).
- On recovery: relay drains backlog → watch for consumer thundering herd.`,
      },
      {
        id: 'mq-disk-full', category: 'Redundancy & Availability', level: 'Senior',
        q: 'Consumers are down for hours and the backlog is growing. What breaks first, and how do you prepare?',
        answer: `- **Kafka:** retention is time/size-based. Data older than retention is **deleted even if unconsumed**. Size retention for worst-case outage + recovery time.
- **RabbitMQ:** memory/disk alarms **block publishers** (flow control) when thresholds hit. That causes producer outages.
- **SQS:** max retention 14 days; then messages are gone.
- Prepare: alerts on lag/age far before limits, capacity headroom, queue length limits with overflow → DLQ (explicit policy, not accident), runbooks for scaling consumers.`,
      },

      // ── Failure Handling ─────────────────────────────────
      {
        id: 'mq-dlq', category: 'Failure Handling', level: 'Core',
        q: 'What is a dead-letter queue and how should it be operated?',
        answer: `- Destination for messages that fail processing after **N attempts** (or are rejected/expired), so they stop blocking or burning retries.
- **Operating it is the hard part:** alert on DLQ depth > 0, have an owner, store failure reason + stack trace + attempt count in headers.
- Tooling to **inspect, fix, and redrive** messages back to the main queue (SQS redrive, custom scripts for Kafka).
- Redrive only after the bug is fixed and consumers are idempotent.
- A DLQ nobody watches = silent data loss with extra steps.`,
      },
      {
        id: 'mq-poison', category: 'Failure Handling', level: 'Core',
        q: 'What is a poison message and how do you detect it?',
        answer: `- A message that **always** fails (bad schema, unexpected null, a bug), as opposed to transient failures (timeouts, 503s).
- Symptom: same message redelivered forever, consumer crash loops, partition stuck, lag growing on one partition.
- Handle: max delivery count (SQS \`maxReceiveCount\`, RabbitMQ quorum \`delivery-limit\`), classify errors: **non-retryable** (validation/deserialization) → DLQ immediately; **retryable** → backoff.
- Don't let a deserialization error crash the consumer before it can route the message somewhere.`,
      },
      {
        id: 'mq-retry-strategy', category: 'Failure Handling', level: 'Senior',
        q: 'Design a retry strategy for a consumer calling a flaky third-party API.',
        answer: `- Classify errors: 4xx validation → DLQ; 429/5xx/timeouts → retry.
- **Exponential backoff + jitter** to avoid synchronized retry storms.
- Don't sleep inside the consumer (blocks the partition / holds the message): use **delayed redelivery** (SQS visibility/delay, RabbitMQ TTL + DLX, Kafka retry topics like \`orders.retry.1m\`, \`orders.retry.10m\`, then \`orders.dlq\`).
- **Circuit breaker:** when the API is down, pause consumption entirely instead of DLQ-ing everything.
- Use an **idempotency key** with the third party so retries don't double-charge.
- Cap total attempts/time; alert when retry topics grow.`,
      },
      {
        id: 'mq-backpressure', category: 'Failure Handling', level: 'Senior',
        q: 'What is backpressure and how do messaging systems implement it?',
        answer: `- A way for a slow component to tell fast upstream to slow down instead of being overwhelmed.
- **Pull-based** consumers have it naturally: fetch only what you can handle.
- RabbitMQ: consumer \`prefetch\`; broker **flow control** blocks publishers under memory pressure.
- Bounded in-process queues/semaphores in consumers.
- Producers: rate limits, rejecting with 429/503, load shedding of low-priority work.
- Without it: unbounded buffers → memory blowups, latency explosion, cascading failure.`,
      },
      {
        id: 'mq-thundering-herd', category: 'Failure Handling', level: 'Senior',
        q: 'After an outage, consumers drain a huge backlog and take down the database. How do you prevent that?',
        answer: `- **Rate-limit consumers** (token bucket shared across instances) and cap autoscaling max.
- Batch writes to the DB.
- Prioritize: separate queues for urgent vs. bulk so recovery serves recent/important messages first.
- Consider skipping stale work (TTL: a "user is typing" event from 3 hours ago is worthless).
- Load test recovery scenarios, not just steady state.`,
      },
      {
        id: 'mq-ttl', category: 'Failure Handling', level: 'Core',
        q: 'When should messages expire (TTL), and what happens when they do?',
        answer: `- When value decays with time: OTP codes, notifications, price quotes, real-time presence.
- Expired messages are dropped or dead-lettered (RabbitMQ per-message/queue TTL + DLX; SQS retention; Kafka retention is topic-wide, so consumers check timestamps themselves).
- Be explicit in the contract: "if not processed within 5 min, discard". Measure how many expire, since it's a capacity signal.`,
      },

      // ── Schema & Evolution ───────────────────────────────
      {
        id: 'mq-schema', category: 'Schema & Evolution', level: 'Senior',
        q: 'How do you evolve message schemas without breaking consumers?',
        answer: `- Use a schema format with compatibility rules: **Avro / Protobuf / JSON Schema** + a **schema registry**.
- **Backward compatible** (new consumers read old messages) and **forward compatible** (old consumers read new messages): add optional fields with defaults; never remove/rename required fields or change types in place.
- Version in headers; for breaking changes, publish a **new topic/event type** (v2) and run both until consumers migrate.
- Consumers: tolerant reader. Ignore unknown fields.
- Remember logs retain history: consumers replaying must handle every version still in retention.`,
      },
      {
        id: 'mq-contract', category: 'Schema & Evolution', level: 'Staff',
        q: 'Who owns an event\'s schema, and how do you avoid leaking internal models?',
        answer: `- The **producer** owns the event as a **public API**, versioned and documented (AsyncAPI), with an owning team.
- Don't publish raw DB rows / CDC as the public contract; it couples every consumer to your table structure. Use CDC → outbox → a curated event.
- **Fat vs. thin events:** fat (state included) reduces callbacks and supports replay; thin (id only) avoids stale/oversized data but makes consumers call back (load + coupling). Choose deliberately.
- Contract tests between producer and consumers in CI.`,
      },

      // ── Technology Choices ───────────────────────────────
      {
        id: 'mq-kafka-vs-rabbit', category: 'Technology Choices', level: 'Senior',
        q: 'Kafka vs. RabbitMQ vs. SQS: how do you choose?',
        answer: `- **Kafka:** high-throughput event streaming, retention + replay, many consumer groups, stream processing (Kafka Streams/Flink), ordering per partition. Cost: operational complexity (or pay for MSK/Confluent), partition planning, weaker per-message features.
- **RabbitMQ:** flexible routing (direct/topic/fanout/headers exchanges), per-message ack, priorities, TTL, delayed retry; great for task queues and RPC-ish workflows. Lower throughput than Kafka; messages gone after ack.
- **SQS (+SNS):** fully managed, scales without thinking, cheap at moderate volume, DLQs built in. Limits: 256 KB messages, FIFO throughput caps, no replay, AWS lock-in.
- Also know: **Google Pub/Sub**, **Pulsar** (tiered storage, queue + stream semantics), **Redis Streams** (lightweight, durability depends on config), **NATS/JetStream**.
**Interview move:** tie the choice to requirements (throughput, replay, ordering, ops team size), not brand preference.`,
      },
      {
        id: 'mq-redis', category: 'Technology Choices', level: 'Senior',
        q: 'Can you use Redis or a database table as a queue?',
        answer: `- **DB table queue** (\`SELECT … FOR UPDATE SKIP LOCKED\` in Postgres): transactional with your data, no new infra, great at low-moderate volume. Watch for table bloat, polling load, and vacuum.
- **Redis lists/streams:** fast and simple; durability depends on AOF/fsync settings and failover can lose acknowledged writes (async replication). Streams add consumer groups and pending lists.
- Fine for small systems; graduate to a real broker when you need high throughput, fan-out, or strong durability guarantees.`,
      },
      {
        id: 'mq-stream-processing', category: 'Technology Choices', level: 'Staff',
        q: 'When does a queue become a stream-processing problem?',
        answer: `- When consumers need **state across messages**: windows, aggregations, joins between streams (e.g. fraud score over last 10 min of transactions).
- Tools: Kafka Streams, Flink, Spark Structured Streaming.
- New concerns: **event time vs. processing time**, watermarks, late data, state stores + checkpoints, exactly-once sinks.
- Log compaction (latest value per key) to keep changelog/state topics bounded.`,
      },

      // ── Operations & Observability ───────────────────────
      {
        id: 'mq-metrics', category: 'Operations', level: 'Core',
        q: 'What do you monitor on a messaging system?',
        answer: `- **Consumer lag** (messages and **time**), age of oldest message. This is the user-facing latency signal.
- Publish rate vs. consume rate; processing latency p50/p99; error/retry rate.
- DLQ depth (alert on > 0 or growth).
- Broker health: under-replicated partitions, ISR shrinks, disk usage vs. retention, network, controller/leader changes, memory alarms (RabbitMQ).
- Rebalance frequency (Kafka), redelivery counts.
- **SLO example:** "99% of OrderPlaced events processed within 30 s."`,
      },
      {
        id: 'mq-replay', category: 'Operations', level: 'Senior',
        q: 'A bug corrupted a downstream read model for 3 days. How do you recover using Kafka?',
        answer: `- Fix and deploy the consumer.
- Ensure the topic still retains the needed range (or restore from tiered storage/backup).
- Reset the consumer group offset to before the bug (\`kafka-consumer-groups --reset-offsets --to-datetime\`), or rebuild into a **new** read model from offset 0 and swap when caught up (safer: blue/green projection).
- Replay requires **idempotent and side-effect-free** handlers. Don't resend 3 days of emails! Separate projection consumers from side-effect consumers, or gate side effects on a "replay" flag.`,
      },
      {
        id: 'mq-testing', category: 'Operations', level: 'Senior',
        q: 'How do you test event-driven systems?',
        answer: `- Unit test handlers as pure functions: message in → state change/messages out.
- Test **duplicates** (deliver twice), **reordering**, and **poison** inputs explicitly.
- Integration tests with a real broker in containers (Testcontainers).
- Contract tests for schemas (registry compatibility checks in CI).
- Chaos/game days: kill brokers, pause consumers, fill disks, partition the network.`,
      },

      // ── Patterns ─────────────────────────────────────────
      {
        id: 'mq-saga', category: 'Patterns', level: 'Senior',
        q: 'How do you run a multi-service transaction (order → payment → inventory → shipping) with messaging?',
        answer: `**Saga:** a sequence of local transactions, each publishing an event/command; on failure, run **compensating actions** (refund payment, release inventory).
- **Choreography:** services react to each other's events. Simple to start, but flow is implicit and hard to change or debug.
- **Orchestration:** a central orchestrator (state machine / Temporal / Step Functions) sends commands and tracks state. Explicit, observable, easier timeouts.
- Each step must be idempotent; compensations too. Some actions can't be undone (sent email), so order steps to do irreversible ones last.
- Handle timeouts as failures; persist saga state.`,
      },
      {
        id: 'mq-cqrs-es', category: 'Patterns', level: 'Staff',
        q: 'How do event sourcing and CQRS relate to message queues?',
        answer: `- **Event sourcing:** the source of truth is the append-only event log per aggregate; state = fold over events.
- **CQRS:** separate write model from read models; read models are projections updated from events (often via a broker).
- Kafka is usually **not** the event store itself (no per-aggregate optimistic concurrency); use an event store/DB, then publish.
- Benefits: audit, temporal queries, rebuildable views. Costs: complexity, event versioning forever, eventual consistency of reads.`,
      },
      {
        id: 'mq-priority', category: 'Patterns', level: 'Senior',
        q: 'How do you implement priorities (e.g. paid users first)?',
        answer: `- RabbitMQ supports priority queues natively (keep priority levels small).
- Generally more robust: **separate queues/topics per priority** with dedicated or weighted consumers, so a bulk backlog can't starve urgent work.
- Kafka has no priorities; use separate topics.
- Guard against starvation of low priority (weighted fair consumption).`,
      },
      {
        id: 'mq-delayed', category: 'Patterns', level: 'Senior',
        q: 'How would you schedule a message for delivery in 24 hours?',
        answer: `- SQS delay max is 15 min; RabbitMQ has a delayed-message plugin or TTL + DLX; Kafka has no native delay.
- For long delays: a **scheduler** backed by a DB (\`run_at\` index, polled with \`SKIP LOCKED\`) or a timer service / workflow engine (Temporal timers, EventBridge Scheduler), which publishes at due time.
- Make cancellation possible (store schedule ids), and ensure idempotency if the scheduler fires twice.`,
      },

      // ── Scenarios ────────────────────────────────────────
      {
        id: 'mq-scn-notifications', category: 'Scenarios', level: 'Senior',
        q: 'Design a notification system (email/SMS/push) sending 100M notifications/day.',
        answer: `- ~1.2k/sec average; plan for 10x peaks (campaigns).
- API accepts a request → validate, persist, publish to \`notifications\` topic keyed by userId.
- Router consumer applies user preferences, quiet hours, rate limits, dedup → publishes to per-channel queues (email, sms, push) so one slow provider doesn't block others.
- Channel workers call providers with idempotency keys, retries with backoff, provider failover, circuit breakers.
- Priority split: transactional (OTP, password reset) vs. marketing queues.
- DLQ + status tracking table for delivery receipts; TTL for time-sensitive messages.
- Metrics: lag per channel, provider error rate, delivered/opened.`,
      },
      {
        id: 'mq-scn-checkout', category: 'Scenarios', level: 'Senior',
        q: 'Order placed must trigger payment, inventory, email, analytics. Where do queues go and where don\'t they?',
        answer: `- **Synchronous:** create order (DB), probably authorize payment (user needs to know if the card failed).
- Write order + \`OrderPlaced\` to an **outbox** in one transaction.
- **Async via events:** inventory reservation, confirmation email, analytics, recommendations: each its own consumer group.
- Payment capture + inventory + shipping coordination → saga with compensations (orchestrated).
- Idempotent consumers keyed by orderId; partition by orderId for per-order ordering.
- Analytics consumers can lag without affecting checkout.`,
      },
      {
        id: 'mq-scn-lag', category: 'Scenarios', level: 'Senior',
        q: 'On-call: consumer lag is climbing on one topic. Walk through your debugging.',
        answer: `- Is it **all partitions or one?** One → hot key, poison message, or stuck consumer on that partition. All → throughput problem.
- Did input rate spike (campaign, retry storm, upstream replay) or did processing slow down (deploy, downstream DB/API latency)?
- Check consumer errors, retry rate, DLQ, rebalance loops (\`max.poll.interval.ms\` exceeded → constant rebalancing → zero progress).
- Check consumer count vs. partitions, GC/CPU, downstream saturation.
- Mitigate: roll back deploy, scale consumers (up to partition count), skip/park a poison message, shed non-critical work. Then root-cause.`,
      },
      {
        id: 'mq-scn-duplicate-charge', category: 'Scenarios', level: 'Senior',
        q: 'Customers were charged twice. The payment consumer reads from a queue. What likely happened and how do you fix it?',
        answer: `Likely causes:
- Consumer charged the card, then crashed / timed out before ack → redelivered → charged again (at-least-once).
- Visibility timeout shorter than the payment API latency → second consumer picked it up concurrently.
- Producer retried a publish without idempotence → two messages.
Fixes:
- Pass a stable **idempotency key** (orderId/paymentId) to the payment provider.
- Record payment attempts in the DB with a unique constraint before/with the call (inbox / state machine: PENDING → CHARGED).
- Tune visibility timeout / heartbeat; enable idempotent producer.
- Reconciliation job against the provider to detect and refund duplicates.`,
      },
      {
        id: 'mq-scn-design-broker', category: 'Scenarios', level: 'Staff',
        q: 'Design a distributed message queue (like Kafka) from scratch.',
        answer: `- **Data model:** topics → partitions → append-only segment files on disk; messages addressed by offset. Sequential I/O + OS page cache + zero-copy (\`sendfile\`) = throughput.
- **Producers:** partition by key hash; batch + compress; idempotent sequence numbers per producer.
- **Replication:** leader per partition, followers pull; ISR; commit (high-water mark) when ISR has the record.
- **Metadata/coordination:** controller (Raft/KRaft or ZooKeeper) for leader election and partition assignment.
- **Consumers:** pull with offsets; consumer groups with a coordinator assigning partitions; committed offsets stored in an internal topic.
- **Retention:** delete old segments by time/size, or compaction by key.
- **Scaling:** add brokers, reassign partitions; rack-aware replica placement.
- Discuss trade-offs: latency vs. batching, durability (fsync vs. replication), ordering vs. parallelism.`,
      },
      {
        id: 'mq-scn-migrate', category: 'Scenarios', level: 'Staff',
        q: 'Migrate a monolith\'s synchronous calls to event-driven without downtime. How?',
        answer: `- Start with a non-critical side effect (emails, analytics) and add an outbox in the monolith.
- **Strangler fig:** new service consumes events in **shadow mode** (computes, doesn't act); compare outputs with the monolith.
- Flip via feature flag per tenant/percentage; keep the old path for rollback.
- Backfill historical state by replaying or snapshotting.
- Add observability (lag, trace ids) before cutover; define ownership of each event.
- Only move flows where async is acceptable to the business.`,
      },
    ],
  },
];

export const SD_STATUSES = ['New', 'Shaky', 'Confident'];

export const allQuestions = (topics = SD_TOPICS) => topics.flatMap(t => t.questions.map(q => ({ ...q, topicId: t.id })));

export const categoriesOf = (topic) => [...new Set(topic.questions.map(q => q.category))];

export const statusOf = (progress, id) => progress?.[id]?.status ?? 'New';

export function filterSD(questions, progress, { category = 'All', level = 'All', status = 'All', search = '' } = {}) {
  const term = search.trim().toLowerCase();
  return questions.filter(q =>
    (category === 'All' || q.category === category) &&
    (level === 'All' || q.level === level) &&
    (status === 'All' || statusOf(progress, q.id) === status) &&
    (!term || q.q.toLowerCase().includes(term) || q.answer.toLowerCase().includes(term) ||
      (progress?.[q.id]?.notes ?? '').toLowerCase().includes(term)),
  );
}

export function sdCounts(questions, progress) {
  const counts = Object.fromEntries(SD_STATUSES.map(s => [s, 0]));
  for (const q of questions) counts[statusOf(progress, q.id)]++;
  return counts;
}

// Immutable progress update; drops entries that are back to defaults so the JSON stays small.
export function setProgress(progress, id, patch) {
  const next = { ...(progress?.[id] ?? {}), ...patch };
  if (next.status === 'New') delete next.status;
  if (!next.notes) delete next.notes;
  const out = { ...progress };
  if (Object.keys(next).length) out[id] = next; else delete out[id];
  return out;
}

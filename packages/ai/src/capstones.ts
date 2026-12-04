/** Capstone systems Wren can interview about. Trusted, server-side content: ids come from the client, text never does. */
export interface Capstone {
  id: string;
  title: string;
  /** What Wren says to open the interview (shown to the player). */
  prompt: string;
  /** Hidden from the player. Wren uses it to judge answers and pick follow-ups. */
  referenceDesign: string;
}

import { GENERATED_CAPSTONES } from './capstones.generated';

const HAND_WRITTEN: readonly Capstone[] = [
  {
    id: 'url-shortener',
    title: 'Link shortener',
    prompt: 'Design a link shortening service, like the little stamps that turn a long street address into a short code.',
    referenceDesign: [
      'Requirements: create a short link, redirect fast, optional custom alias, optional expiry, click counts. Redirects are about 100 times more frequent than creates.',
      'Estimates: 100M new links a month is about 40 writes per second; 100:1 reads is about 4,000 reads per second average, 10,000 peak. 500 bytes per record over 5 years is about 30 TB at the high end; a hot-set cache of 20 percent of daily reads fits in tens of GB.',
      'Contract: POST /links {url, alias?, expiresAt?} returns the code (idempotent per client key); GET /{code} returns 301 or 302 (302 if you need click counts); errors for taken alias, bad URL.',
      'Data: key-value shape, code is the primary key; id generation by counter ranges or random 7-character base62 with collision check; no joins needed.',
      'Sketch: client, CDN or edge, load balancer, stateless app servers, cache (cache-aside) in front of a sharded key-value store; async queue for click analytics.',
      'Deep dives: code generation (collisions, predictability), cache hit ratio and hot links, analytics pipeline without slowing redirects.',
      'Stress: hot link spike, cache cold start, database shard loss, abuse and malware links (rate limiting), 10x growth by adding shards.',
    ].join('\n'),
  },
  {
    id: 'news-feed',
    title: 'News feed',
    prompt: 'Design the home feed of a social app: each person sees recent posts from the people they follow.',
    referenceDesign: [
      'Requirements: post, follow, read a ranked or reverse-chronological feed; feed loads under 300 ms p99; eventual consistency is fine for new posts (seconds).',
      'Estimates: 50M daily users, 10 feed reads each is about 5,800 reads per second average, ~15,000 peak; 1 post per user per day is about 600 writes per second; average 200 followers, some accounts with millions.',
      'Contract: POST /posts, GET /feed?cursor=&limit= (cursor pagination, not offset), POST /follow; idempotency key on post creation.',
      'Data: posts by author and time, follow edges both ways, per-user feed list in a cache or wide-column store.',
      'Sketch: fan-out on write for normal accounts into per-user feed lists, fan-out on read for celebrities (hybrid), queue and workers for fan-out, cache of hot feeds.',
      'Deep dives: the celebrity problem, feed ranking vs chronological, cache invalidation of feeds, pagination stability.',
      'Stress: fan-out backlog, hot partitions, replica lag causing a missing own post, 10x growth, graceful degradation to a stale feed.',
    ].join('\n'),
  },
  {
    id: 'chat',
    title: 'Chat app',
    prompt: 'Design a one-to-one and group chat app, like a post office that delivers messages the moment they arrive.',
    referenceDesign: [
      'Requirements: send and receive in real time, group chats up to 500, message history, delivery and read receipts, offline delivery via push; messages must not be lost or reordered within a chat.',
      'Estimates: 20M daily users, 40 messages each is 800M messages a day, about 9,300 per second average, ~25,000 peak; 100 bytes per message is about 80 GB a day; millions of concurrent connections.',
      'Contract: WebSocket events send {chatId, clientMsgId, body} with ack; clientMsgId makes retries idempotent; GET /chats/{id}/messages?before= for history.',
      'Data: messages partitioned by chat id and ordered by a per-chat sequence number; user and membership tables; presence in memory store.',
      'Sketch: client, connection gateways holding WebSockets, a routing layer that maps users to gateways, message service, durable log or queue, message store, push service for offline users.',
      'Deep dives: ordering per chat, delivery guarantees (at-least-once plus dedupe), group fan-out, presence at scale.',
      'Stress: gateway crash and reconnect storm, hot group, partition between regions, 10x connections, monitoring of delivery latency.',
    ].join('\n'),
  },
];

/** Hand-written capstones first; then one per content drill the hand-written list does not cover (see capstones.generated.ts). */
export const CAPSTONES: readonly Capstone[] = [...HAND_WRITTEN, ...GENERATED_CAPSTONES.filter((g) => !HAND_WRITTEN.some((h) => h.id === g.id))];

export const capstoneById = (id: string): Capstone | undefined => CAPSTONES.find((c) => c.id === id);

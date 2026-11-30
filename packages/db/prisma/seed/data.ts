// Sample data for local development and preview deploys. Everyone here is fictional:
// emails use the reserved example.com domain, and no links point at real accounts.
import type { ArticleStatus, ReactionType, Role } from "../../src/generated/prisma/enums";

export interface SeedUser {
  username: string;
  name: string;
  role: Role;
  bio?: string;
  location?: string;
  websiteUrl?: string;
  joinedAt: string;
}

export const users: SeedUser[] = [
  {
    username: "needcode",
    name: "needcode team",
    role: "ADMIN",
    bio: "The team behind needcode.in.",
    joinedAt: "2026-01-05",
  },
  {
    username: "meera",
    name: "Meera Iyer",
    role: "REVIEWER",
    bio: "Graphs, greedy algorithms and the occasional segment tree.",
    location: "Chennai",
    joinedAt: "2026-02-11",
  },
  {
    username: "riya",
    name: "Riya Menon",
    role: "USER",
    bio: "Backend engineer writing about distributed systems and the interviews that test them.",
    location: "Bengaluru",
    websiteUrl: "https://example.com/riya",
    joinedAt: "2026-03-02",
  },
  {
    username: "arjun",
    name: "Arjun Rao",
    role: "USER",
    bio: "Databases and storage engines.",
    location: "Hyderabad",
    joinedAt: "2026-04-19",
  },
  {
    username: "kabir",
    name: "Kabir Shah",
    role: "USER",
    bio: "Competitive programmer turned interviewer.",
    location: "Pune",
    joinedAt: "2026-05-07",
  },
  {
    username: "dev",
    name: "Dev Patel",
    role: "USER",
    bio: "Streaming systems and message queues.",
    location: "Ahmedabad",
    joinedAt: "2026-06-23",
  },
];

export const tags: { slug: string; name: string; description?: string }[] = [
  { slug: "systemdesign", name: "System Design", description: "Designing large-scale systems." },
  { slug: "dsa", name: "DSA", description: "Data structures and algorithms." },
  { slug: "databases", name: "Databases" },
  { slug: "caching", name: "Caching" },
  { slug: "graphs", name: "Graphs" },
  { slug: "dynamic-programming", name: "Dynamic Programming" },
  { slug: "arrays", name: "Arrays" },
  { slug: "apis", name: "APIs" },
  { slug: "messaging", name: "Messaging" },
  { slug: "interviews", name: "Interviews" },
  { slug: "sql", name: "SQL" },
];

export const badges: { slug: string; name: string; description: string }[] = [
  {
    slug: "featured-author",
    name: "Featured Author",
    description: "Wrote an article picked as a topic's featured article.",
  },
  {
    slug: "first-article",
    name: "First Article",
    description: "Published a first article on needcode.",
  },
  {
    slug: "top-commenter",
    name: "Top Commenter",
    description: "Among the most helpful commenters this month.",
  },
  {
    slug: "four-week-streak",
    name: "4-Week Streak",
    description: "Posted or reviewed every week for a month.",
  },
  {
    slug: "track-finisher",
    name: "Track Finisher",
    description: "Read every article in a learning track.",
  },
];

export interface SeedTopic {
  slug: string;
  title: string;
  summary: string;
  needsBetterArticle?: boolean;
}

export const tracks: { slug: string; title: string; description: string; topics: SeedTopic[] }[] = [
  {
    slug: "system-design",
    title: "System Design",
    description: "From a URL shortener to Uber: the classic interview designs, in order.",
    topics: [
      {
        slug: "url-shortener",
        title: "Design a URL shortener",
        summary: "IDs, redirects and read-heavy caching.",
        needsBetterArticle: true,
      },
      {
        slug: "twitter",
        title: "Design Twitter",
        summary: "Timelines, fan-out and the celebrity problem.",
      },
      { slug: "instagram", title: "Design Instagram", summary: "Photo storage, feeds and CDNs." },
      {
        slug: "uber",
        title: "Design Uber",
        summary: "Geospatial indexing, matching and surge pricing.",
      },
      {
        slug: "rate-limiter",
        title: "Design a rate limiter",
        summary: "Token buckets, sliding windows and distributed counters.",
      },
      {
        slug: "whatsapp",
        title: "Design WhatsApp",
        summary: "Delivery receipts, presence and end-to-end encryption.",
        needsBetterArticle: true,
      },
    ],
  },
  {
    slug: "dsa-patterns",
    title: "DSA Patterns",
    description:
      "Two pointers to dynamic programming: the patterns behind most interview problems.",
    topics: [
      {
        slug: "two-pointers",
        title: "Two pointers",
        summary: "Shrink the search space from both ends.",
      },
      {
        slug: "sliding-window",
        title: "Sliding window",
        summary: "Contiguous subarrays in linear time.",
      },
      {
        slug: "binary-search",
        title: "Binary search",
        summary: "Search sorted data and monotonic answers.",
      },
      {
        slug: "lru-cache",
        title: "LRU cache from scratch",
        summary: "A hash map plus a doubly linked list.",
        needsBetterArticle: true,
      },
      {
        slug: "shortest-paths",
        title: "Shortest paths",
        summary: "BFS, Dijkstra and when to use which.",
      },
      {
        slug: "dynamic-programming",
        title: "Dynamic programming",
        summary: "States, transitions and memoisation.",
      },
    ],
  },
];

export interface SeedArticle {
  key: string;
  author: string;
  /** "track/topic", or undefined for a standalone post. */
  topic?: string;
  slug: string;
  title: string;
  tags: string[];
  status: ArticleStatus;
  publishedAt?: string;
  /** Make this the topic's featured article. */
  featured?: boolean;
  rankInTopic?: number;
  body: string;
}

const fence = "```";

export const articles: SeedArticle[] = [
  {
    key: "twitter-riya",
    author: "riya",
    topic: "system-design/twitter",
    slug: "design-twitter-timelines-fan-out",
    title: "Design Twitter: timelines, fan-out and the celebrity problem",
    tags: ["systemdesign", "caching", "interviews"],
    status: "PUBLISHED",
    publishedAt: "2026-11-18T09:00:00Z",
    featured: true,
    body: `Every Twitter design interview turns on one question: when someone posts, do you write the tweet into every follower's timeline straight away, or build each timeline when it's read? This article walks through both, then the hybrid most real systems use.

## 1. Requirements and scale

Users post short tweets, follow others and read a home timeline. Reads outnumber writes by roughly 100 to 1, so the timeline read path is where the design lives or dies.

- 500M tweets a day, about 6k writes per second on average
- Home timeline reads at around 600k per second at peak
- A timeline shows the newest 800 tweets

## 2. Fan-out on write

${fence}mermaid
flowchart LR
  Client --> LB[Load balancer] --> TS[Tweet service]
  TS --> Q[(Fan-out queue)] --> W[Fan-out workers] --> C[(Timeline cache)]
${fence}

When a user tweets, workers push the tweet ID into each follower's cached timeline. Reads become a single cache lookup.

${fence}python
def fan_out(tweet_id, author_id):
    for follower in followers(author_id):
        redis.lpush(f"timeline:{follower}", tweet_id)
        redis.ltrim(f"timeline:{follower}", 0, 799)
${fence}

> **Interview tip.** Say the celebrity problem out loud before the interviewer does: one account with 100M followers turns a single write into 100M.

## 3. The hybrid approach

Fan out on write for normal accounts, and merge celebrity tweets in at read time. Pick the cutoff (say 10k followers) from fan-out queue lag, not a guess.

| Approach | Write cost | Read cost | Good for |
| --- | --- | --- | --- |
| Fan-out on write | O(followers) | O(1) | Most accounts |
| Fan-out on read | O(1) | O(following) | Celebrities |
| Hybrid | Bounded | Small merge | Real systems |

## 4. Storage

Tweets live in a sharded store keyed by tweet ID (Snowflake IDs sort by time). The timeline cache only holds IDs, so a cache miss rebuilds from the follow graph and the tweet store.
`,
  },
  {
    key: "twitter-arjun",
    author: "arjun",
    topic: "system-design/twitter",
    slug: "twitter-pull-only-cassandra",
    title: "Twitter with pull-only timelines and Cassandra",
    tags: ["systemdesign", "databases"],
    status: "PUBLISHED",
    publishedAt: "2026-11-10T09:00:00Z",
    rankInTopic: 1,
    body: `What if you never fan out at all? A pull-only design keeps writes trivial and pushes all the work to read time, which Cassandra handles better than you might expect.

## Data model

${fence}sql
CREATE TABLE tweets_by_user (
  user_id bigint,
  tweet_id timeuuid,
  body text,
  PRIMARY KEY (user_id, tweet_id)
) WITH CLUSTERING ORDER BY (tweet_id DESC);
${fence}

Reading a timeline means querying the newest tweets of everyone you follow and merging them, a k-way merge over sorted partitions.

## When it works

Pull-only is a good answer when the follow graph is small or reads are rare. At Twitter's read volume it needs an aggressive cache in front, at which point you are halfway to fan-out on write.
`,
  },
  {
    key: "twitter-kabir",
    author: "kabir",
    topic: "system-design/twitter",
    slug: "design-twitter-in-45-minutes",
    title: "Design Twitter in 45 minutes: an interview script",
    tags: ["systemdesign", "interviews"],
    status: "PUBLISHED",
    publishedAt: "2026-11-12T09:00:00Z",
    rankInTopic: 2,
    body: `An interview is a time-boxed conversation, not an essay. Here is how I split 45 minutes.

1. **Requirements (5 min).** Post, follow, home timeline. Ask about scale.
2. **Estimates (5 min).** Writes per second, reads per second, storage per year.
3. **API and data model (10 min).** \`POST /tweets\`, \`GET /timeline\`, tweets and follows tables.
4. **High-level design (15 min).** Fan-out on write, then raise the celebrity problem yourself.
5. **Deep dive (10 min).** Whatever the interviewer cares about: caching, IDs or search.

Leave the last minute to summarise the trade-offs you made.
`,
  },
  {
    key: "uber-riya",
    author: "riya",
    topic: "system-design/uber",
    slug: "design-uber-geohashes-matching-surge",
    title: "Design Uber: geohashes, matching and surge pricing",
    tags: ["systemdesign", "databases"],
    status: "PUBLISHED",
    publishedAt: "2026-10-02T09:00:00Z",
    featured: true,
    body: `Uber's core loop is simple to say and hard to build: find the nearest available drivers to a rider, fast, while millions of drivers move every few seconds.

## Location updates

Drivers send their position every 4 seconds. That is a write-heavy stream, so keep it in memory: a geospatial index keyed by geohash cell, updated in place.

## Finding nearby drivers

A geohash turns a latitude and longitude into a string where shared prefixes mean nearby cells. To find drivers near a rider, look up the rider's cell and its eight neighbours.

${fence}mermaid
flowchart LR
  Rider --> M[Matching service]
  M --> G[(Geo index by cell)]
  M --> D[Dispatch]
  D --> Driver
${fence}

## Surge pricing

Surge is a ratio of open requests to available drivers per cell, smoothed over a few minutes so prices don't flicker.
`,
  },
  {
    key: "instagram-needcode",
    author: "needcode",
    topic: "system-design/instagram",
    slug: "design-instagram-photos-feeds-cdns",
    title: "Design Instagram: photo storage, feeds and CDNs",
    tags: ["systemdesign", "caching"],
    status: "PUBLISHED",
    publishedAt: "2026-11-05T09:00:00Z",
    featured: true,
    body: `Instagram is Twitter with heavier payloads. The feed design carries over; the new problem is storing and serving billions of images.

## Upload path

Clients upload straight to object storage with a presigned URL, so image bytes never pass through your app servers. A worker then creates resized variants.

## Serving

Images are immutable, so cache them forever on a CDN and put a content hash in the URL. A new version gets a new URL.

## Feed

Reuse the hybrid fan-out from Design Twitter. Store post IDs in the timeline cache and hydrate them with metadata on read.
`,
  },
  {
    key: "rate-limiter-needcode",
    author: "needcode",
    topic: "system-design/rate-limiter",
    slug: "design-a-rate-limiter",
    title: "Design a rate limiter: token bucket vs sliding log",
    tags: ["systemdesign", "apis"],
    status: "PUBLISHED",
    publishedAt: "2026-11-20T09:00:00Z",
    featured: true,
    body: `A rate limiter answers one question per request: allow or reject? The interesting parts are the algorithm and keeping counts consistent across many servers.

## Token bucket

Each client has a bucket of N tokens that refills at a fixed rate. A request takes a token or is rejected. It allows short bursts, and it's cheap to store: two numbers per client.

${fence}ts
function allow(bucket: { tokens: number; updatedAt: number }, now: number, rate: number, capacity: number) {
  bucket.tokens = Math.min(capacity, bucket.tokens + ((now - bucket.updatedAt) / 1000) * rate);
  bucket.updatedAt = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}
${fence}

## Sliding log

Store a timestamp per request and count those in the last window. It's exact, but memory grows with traffic.

## Distributed counts

Keep counters in Redis and update them atomically with a Lua script, so two servers can't both spend the last token.
`,
  },
  {
    key: "two-pointers-needcode",
    author: "needcode",
    topic: "dsa-patterns/two-pointers",
    slug: "two-pointers-pattern",
    title: "Two pointers: shrink the search space from both ends",
    tags: ["dsa", "arrays"],
    status: "PUBLISHED",
    publishedAt: "2026-11-01T09:00:00Z",
    featured: true,
    body: `On a sorted array, two pointers turn an O(n²) pair search into O(n).

${fence}python
def two_sum_sorted(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo < hi:
        s = nums[lo] + nums[hi]
        if s == target:
            return lo, hi
        if s < target:
            lo += 1
        else:
            hi -= 1
    return None
${fence}

Each step discards one element that can't be part of any answer, so the loop runs at most n times.

## Practice

- Container with most water
- 3Sum
- Remove duplicates from a sorted array
`,
  },
  {
    key: "sliding-window-kabir",
    author: "kabir",
    topic: "dsa-patterns/sliding-window",
    slug: "sliding-window-one-pattern-twelve-problems",
    title: "Sliding window: one pattern, twelve LeetCode problems",
    tags: ["dsa", "arrays"],
    status: "PUBLISHED",
    publishedAt: "2026-11-21T09:00:00Z",
    featured: true,
    body: `If a problem asks about a contiguous subarray or substring, try a sliding window before anything else.

## The template

${fence}python
def longest_without_repeat(s):
    seen, left, best = {}, 0, 0
    for right, ch in enumerate(s):
        if ch in seen and seen[ch] >= left:
            left = seen[ch] + 1
        seen[ch] = right
        best = max(best, right - left + 1)
    return best
${fence}

Grow the window with \`right\`, shrink it with \`left\` until it is valid again, and record the answer. Both pointers only move forward, so it's O(n).

## Fixed or variable?

| Window | Shrinks when | Example |
| --- | --- | --- |
| Fixed size k | Always, after k | Max sum of k elements |
| Variable | The window breaks a rule | Longest substring without repeats |
`,
  },
  {
    key: "dijkstra-meera",
    author: "meera",
    topic: "dsa-patterns/shortest-paths",
    slug: "dijkstra-without-the-fear",
    title: "Dijkstra without the fear",
    tags: ["dsa", "graphs"],
    status: "PUBLISHED",
    publishedAt: "2026-11-19T09:00:00Z",
    featured: true,
    body: `Dijkstra is BFS with a priority queue. If you can write BFS, you can write Dijkstra.

${fence}python
import heapq

def dijkstra(graph, src):
    dist = {src: 0}
    heap = [(0, src)]
    while heap:
        d, u = heapq.heappop(heap)
        if d > dist.get(u, float("inf")):
            continue  # stale entry
        for v, w in graph[u]:
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                heapq.heappush(heap, (nd, v))
    return dist
${fence}

## When to use which

- **Unweighted edges:** plain BFS.
- **Non-negative weights:** Dijkstra, O((V + E) log V).
- **Negative weights:** Bellman-Ford.
`,
  },
  {
    key: "consistent-hashing-arjun",
    author: "arjun",
    slug: "consistent-hashing-explained",
    title: "Consistent hashing, explained with a ring you can draw",
    tags: ["systemdesign", "databases"],
    status: "PUBLISHED",
    publishedAt: "2026-11-22T09:00:00Z",
    body: `With \`hash(key) % n\`, adding one server moves almost every key. Consistent hashing moves only about 1/n of them.

Put servers and keys on the same ring of hash values. Each key belongs to the first server clockwise from it. Adding a server only takes keys from its clockwise neighbour.

Real systems give each server many **virtual nodes** on the ring, so load stays even when a server joins or leaves.
`,
  },
  {
    key: "kafka-ordering-dev",
    author: "dev",
    slug: "how-kafka-keeps-messages-in-order",
    title: "How Kafka keeps messages in order, and when it doesn't",
    tags: ["systemdesign", "messaging"],
    status: "PUBLISHED",
    publishedAt: "2026-11-17T09:00:00Z",
    body: `Kafka guarantees order **within a partition**, not across a topic. Choose the partition key so that messages which must stay in order share a key.

Order can still break when a producer retries a failed batch while the next one succeeds. Enable idempotent producers, or limit in-flight requests to one, to keep order across retries.
`,
  },
  {
    key: "wal-riya",
    author: "riya",
    slug: "write-ahead-logs-in-five-minutes",
    title: "Write-ahead logs in five minutes",
    tags: ["databases"],
    status: "PUBLISHED",
    publishedAt: "2026-09-14T09:00:00Z",
    body: `A database writes every change to an append-only log and flushes it to disk **before** changing its data files. After a crash, it replays the log to recover.

Appends are sequential and fast, while the data files can be updated lazily in the background.
`,
  },
  {
    key: "url-shortener-dev",
    author: "dev",
    topic: "system-design/url-shortener",
    slug: "design-a-url-shortener",
    title: "Design a URL shortener with base62 IDs",
    tags: ["systemdesign", "databases"],
    status: "SUBMITTED",
    body: `Generate a unique 64-bit ID, encode it in base62 and store the mapping. Redirects are read-heavy, so put a cache in front of the database.

Use a 301 if you want browsers to cache the redirect, or a 302 if you need click analytics.
`,
  },
  {
    key: "whatsapp-kabir",
    author: "kabir",
    topic: "system-design/whatsapp",
    slug: "design-whatsapp",
    title: "Design WhatsApp",
    tags: ["systemdesign", "messaging"],
    status: "CHANGES_REQUESTED",
    body: `Clients keep a WebSocket open to a gateway. Messages go to the recipient's gateway, or into an offline queue if they're not connected.
`,
  },
  {
    key: "binary-search-arjun",
    author: "arjun",
    topic: "dsa-patterns/binary-search",
    slug: "binary-search-on-the-answer",
    title: "Binary search on the answer",
    tags: ["dsa"],
    status: "DRAFT",
    body: `Draft: if you can check "is X good enough?" and the answer is monotonic, binary search over X.
`,
  },
];

/** Review notes for articles waiting on their authors. */
export const reviewNotes: {
  id: string;
  article: string;
  reviewer: string;
  decision: "CHANGES_REQUESTED";
  note: string;
}[] = [
  {
    id: "seed-review-whatsapp",
    article: "whatsapp-kabir",
    reviewer: "meera",
    decision: "CHANGES_REQUESTED",
    note: "Good start. Please add delivery receipts, group messaging and how you handle a user with several devices.",
  },
];

export const comments: {
  id: string;
  article: string;
  author: string;
  parent?: string;
  body: string;
  at: string;
}[] = [
  {
    id: "seed-comment-1",
    article: "twitter-riya",
    author: "meera",
    body: "How do you pick the follower threshold for switching a user to read-time merge?",
    at: "2026-11-19T08:00:00Z",
  },
  {
    id: "seed-comment-2",
    article: "twitter-riya",
    author: "riya",
    parent: "seed-comment-1",
    body: "Start with a fixed cutoff around 10k followers, then tune it from fan-out queue lag.",
    at: "2026-11-19T09:30:00Z",
  },
  {
    id: "seed-comment-3",
    article: "sliding-window-kabir",
    author: "arjun",
    body: "The fixed vs variable table is the bit I always forget. Thanks!",
    at: "2026-11-22T10:00:00Z",
  },
];

export const reactions: { user: string; article: string; type: ReactionType }[] = [
  { user: "meera", article: "twitter-riya", type: "LIKE" },
  { user: "meera", article: "twitter-riya", type: "INSIGHTFUL" },
  { user: "arjun", article: "twitter-riya", type: "LIKE" },
  { user: "kabir", article: "twitter-riya", type: "LIKE" },
  { user: "dev", article: "twitter-riya", type: "INSIGHTFUL" },
  { user: "riya", article: "sliding-window-kabir", type: "LIKE" },
  { user: "arjun", article: "sliding-window-kabir", type: "INSIGHTFUL" },
  { user: "riya", article: "consistent-hashing-arjun", type: "LIKE" },
  { user: "kabir", article: "dijkstra-meera", type: "LIKE" },
  { user: "riya", article: "rate-limiter-needcode", type: "INSIGHTFUL" },
];

export const commentLikes: { user: string; comment: string }[] = [
  { user: "kabir", comment: "seed-comment-1" },
  { user: "meera", comment: "seed-comment-2" },
  { user: "arjun", comment: "seed-comment-2" },
];

export const bookmarks: { user: string; article: string }[] = [
  { user: "kabir", article: "twitter-riya" },
  { user: "dev", article: "uber-riya" },
];

export const follows: { follower: string; following: string }[] = [
  { follower: "meera", following: "riya" },
  { follower: "arjun", following: "riya" },
  { follower: "kabir", following: "riya" },
  { follower: "riya", following: "arjun" },
  { follower: "dev", following: "kabir" },
];

export const tagFollows: { user: string; tag: string }[] = [
  { user: "riya", tag: "systemdesign" },
  { user: "kabir", tag: "dsa" },
  { user: "dev", tag: "messaging" },
];

/** "track/topic" keys each user has marked complete. */
export const progress: { user: string; topic: string }[] = [
  { user: "kabir", topic: "dsa-patterns/two-pointers" },
  { user: "kabir", topic: "dsa-patterns/sliding-window" },
  { user: "dev", topic: "system-design/url-shortener" },
];

/** Extra badges beyond Featured Author, which featureArticle() awards. */
export const extraBadges: { user: string; badge: string }[] = [
  { user: "riya", badge: "top-commenter" },
];

/** Series (#38): an author's published articles, as parts in this order. */
export const series: { author: string; title: string; parts: string[] }[] = [
  {
    author: "arjun",
    title: "Scaling reads and writes",
    parts: ["twitter-arjun", "consistent-hashing-arjun"],
  },
];

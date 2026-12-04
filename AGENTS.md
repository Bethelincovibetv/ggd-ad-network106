# Project Architecture Rules

- Keep GGD AI's model calls in authenticated Lovable Cloud Edge Functions and persist each user's separate conversations in owner-scoped database tables, so AI credentials stay server-side and chat history stays private across devices.
- Store advert motion as validated preset names and plain-text creative metadata on `ads`; share one renderer in previews and expose only those fields from ad-serving APIs so advertisers cannot inject scripts.
- Keep public ad state eligibility and contextual ranking in a dependency-free helper shared by the Edge Function and tests; use bounded current-page context only, never persistent cross-site visitor profiles, to protect privacy.
- Keep campaign funding allocations immutable and idempotent by provider reference; calculate the revenue split in protected database functions and lock shared reward pools before issuing linked task credits, so approved rewards cannot exceed the user pool.
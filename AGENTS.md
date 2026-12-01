# Project Architecture Rules

- Keep GGD AI's model calls in authenticated Lovable Cloud Edge Functions and persist each user's separate conversations in owner-scoped database tables, so AI credentials stay server-side and chat history stays private across devices.
- Store advert motion as validated preset names and plain-text creative metadata on `ads`; share one renderer in previews and expose only those fields from ad-serving APIs so advertisers cannot inject scripts.
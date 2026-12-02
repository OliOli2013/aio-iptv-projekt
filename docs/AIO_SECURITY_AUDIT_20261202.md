# AIO Security — 2026-12-02

Scope: post-login notice for password and OAuth UI; atomic Strict V4 ban/session revocation; VPN profile status and budget thresholds; owner-only new export sources and fixed journal cutoff; Intelligence review signals for Anti-Abuse V2, post-review IP activity and mobile-network collisions; 7/14/30 day metrics.

No destructive migration, no new automatic ban or unban, no raw IP export. Existing monthly quota, external gate, login network verification, owner exemptions and appeal flows remain unchanged. A VPN denial in enforce mode is a connection denial; permanent profile moderation remains a separate decision. Do not equate historical mobile classification with confirmed current CGNAT. Existing five-denial wave alert threshold is retained, and new post-review activity is visible independently.

Security export is not a transactional D1 snapshot. The journal cutoff excludes later timestamps; joined profiles and mutable tables may change during export. Export pagination completion is not proof of immutable completeness.

Existing transfer logs represent authorizations/handoffs, not completed files. Paced FREE streams report started, server-complete or incomplete and bytes enqueued; HTTP 206 is a fragment, not a whole file. No client-side receipt proof, no telemetry for unpaced/direct-provider transfers. Automatic cross-network sanctions are not part of this release. No changes to public AIO Panel exception or direct provider URLs after handoff.

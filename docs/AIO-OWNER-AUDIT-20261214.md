# Owner Audit V2
- User delete requests, including verified email and related-account appeals, require owner approval. Deletion log captures account name and ID for a rolling 90-day reporting window; old FK-detached rows cannot be reliably recovered. No raw email or IP added.
- Login network default enforce; explicit monitor remains an emergency setting, but positive VPN/proxy/Tor/relay always denied. Owner exemption remains to avoid self-lockout. Historical provider flags are not current login proof. Network cache expires independently; providers may miss VPNs.
- Additional hashed login failure buckets. No permanent account/IP bans.
- Delivery audit distinguishes request, server stream completion, partial response and interruption; no claim of completion for external redirects. Tuner user-agent is a heuristic only. Existing owner and post statistics preserved.
- Owner view reports unavailable sources; orphan records listed for review, not removed.
- Additive lazy D1 schema. No live D1 rows altered except on normal subsequent approved deletion, telemetry, retention and login throttle. No change to public/protected file policy.
- Verify CI, preview, owner view, real production D1 and Cloudflare configuration before treating deployment as confirmed.

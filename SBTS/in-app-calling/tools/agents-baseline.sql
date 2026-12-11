-- Plan P0-T6: who will take web calls, and which browsers they use. Read-only.
-- Run against production with a read-only role:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f agents-baseline.sql
-- The output contains staff names and emails. Do not commit it. In baseline/agents.md,
-- record each agent by SIP extension or initials only.

\echo '== 1. Call-centre staff, their softphone slot and last activity'
SELECT u.full_name,
       u.email,
       u.sip_agent_slot,
       CASE WHEN u.sip_agent_slot IS NULL THEN NULL ELSE 2000 + u.sip_agent_slot END AS extension,
       u.last_seen_at
FROM users u
WHERE u.role = 'Call Centre & Helpline Staff'
ORDER BY u.last_seen_at DESC NULLS LAST;

\echo '== 2. Browsers seen for those users in the last 30 days (from presence sessions)'
SELECT u.full_name,
       s.user_agent,
       count(*)          AS sessions,
       max(s.started_at) AS last_session,
       array_agg(DISTINCT s.ip) FILTER (WHERE s.ip IS NOT NULL) AS networks_seen
FROM user_sessions s
JOIN users u ON u.id::text = s.user_id  -- user_sessions.user_id is varchar, users.id is uuid
WHERE u.role = 'Call Centre & Helpline Staff'
  AND s.started_at > now() - interval '30 days'
GROUP BY u.full_name, s.user_agent
ORDER BY u.full_name, last_session DESC;

\echo '== 3. Who holds the 40 PSTN softphone slots, by role (analysis section 3, item 3)'
SELECT u.role, count(*) AS slots_held
FROM users u
WHERE u.sip_agent_slot IS NOT NULL
GROUP BY u.role
ORDER BY slots_held DESC;

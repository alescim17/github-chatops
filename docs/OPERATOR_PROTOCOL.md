# RepoRelay operator authority protocol

This is the normative contract for ChatGPT Web / Codex Web orchestration of configured RepoRelay targets. Native GitHub remains the preferred authoritative read path. RepoRelay is the normal fenced WRITE/control plane and an authoritative GitHub-backed READ **fallback**, not a peer read path.

Local trusted development with full `git`/`gh` access is outside this Web routing contract unless a task explicitly requires RepoRelay.

Active command transport is Issue #54; Issues #52, #50, #47, #44, #39 and #3 are saturated historical receipt sources. New commands must not be sent to saturated buses; rollover does not broaden owner, alias, check or merge permissions.

## Required priority model

READ PRIORITY:

1. native GitHub read;
2. exact native GitHub REST read;
3. RepoRelay read.freeze/read.query fallback;
4. only then declare read plane unavailable.

WRITE PRIORITY:

RepoRelay remains the normal fenced mutation plane for configured targets.

POST-WRITE PRIORITY:

1. new native GitHub read;
2. exact native GitHub REST read;
3. new independent RepoRelay read.freeze;
4. only then report inability to verify.

Do NOT call RepoRelay reads if native GitHub already produced sufficient fresh authority, except for contradiction/recovery diagnostics.

Mutation SUCCESS receipt != post-mutation state verification.

## Session-independent request recovery

A missing, Skipped, truncated or lost immediate tool payload does NOT prove that a submitted command failed or that no read/mutation occurred. Retain a ledger of request_id, public source/envelope comment ID, private staging comment ID when applicable, authoritative receipt ID/status, and independently observed target state. Never report NOT_VERIFIED as evidence of non-execution.

Discover the installed protocol using live `read.capabilities`. From read plane 1.1.0 it reports public_read_actions, private_read_actions, public_mutation_actions, private_mutation_actions and transport_actions from executable registration. Do not infer installed write capability from source code, a branch, a Draft PR or an old receipt. Discovery does not grant authority to execute any listed mutation.

When the receipt itself is unavailable to the session, use public `read.request` with a fresh request_id, exact lookup_request_id and the expected original repository alias. Its authoritative status is the current public receipt state, not a workflow conclusion: STARTED is in-flight/unknown completion, SUCCESS and FAILED are terminal receipt states. A replay of the lookup is suppressed and is not a fresh observation; polling requires a new lookup request_id. Never replay the original mutation to recover its result.

The first entry in `policy.control_issues` is the active command bus. `read.request` invoked from that active bus may scan all allowlisted historical command-bus histories and must fail closed on cross-bus request-id ambiguity. A `read.request` invocation from a historical bus remains scoped to that historical issue. This preserves old transport assumptions while allowing the active bus to recover pre-rollover receipts.

Receipt authority is RepoRelay-specific: new public receipts use the already-installed reporelay-control App. A generic github-actions writer is insufficient, because another workflow can have the same actor/App tuple. Legacy terminal comment-triggered requests require an immutable authorized source whose command hash matches, plus one exact status/request/action/alias record from the actual RepoRelay workflow on current-main ancestry. Legacy STARTED/dispatch receipts, edited source commands, expired/missing logs, incomplete proof pages or uncorroborated intent fail REQUEST_AUTHORITY_UNVERIFIED or a typed read error. This is not proof of failed execution and must never cause an automatic original-command retry. Legacy digest/delivery fields not bound by that evidence are omitted rather than represented as verified.

`found=false` means no matching authoritative receipt was observed in a stable complete scan of the bus history applicable to that invocation. It does NOT prove that an accepted command has not started, that a receipt was never deleted, or that the target was not modified. Inspect the source comment and workflow evidence and reconcile actual target state before any retry. API/network errors, invalid pagination, history movement, malformed matching receipts, target mismatch and request identity ambiguity are typed failures, never absence. See [READ_PLANE.md](READ_PLANE.md) for the exact schema and failure codes.

Until the rollover-capable read.request is installed, recover by exact native reads of the recorded source comment, active Issue #54 comments, historical Issues #52, #50, #47, #44, #39 and #3 comments when relevant, exact receipt comment IDs, and associated workflow run when needed. Search exact request_id; do not guess that an empty wrapper or one incomplete page proves absence. Do not scan source code to decide whether a lost command executed. Native recovery and the new typed lookup both preserve the normal requirement for independent post-mutation target verification.

## Native-first selection

Start with native GitHub for branches, commits, trees, files, Issues, PRs, reviews, comments, exact-head checks/statuses, workflow runs/jobs/logs and RepoRelay receipts. A complete, current, consultable native result is sufficient: use it without a redundant RepoRelay command or Actions run.

If a high-level wrapper rejects an argument, truncates data, returns ambiguous metadata or only a resource URI, inspect that resource and retry the exact native GitHub REST/resource GET where available. Do not confuse a wrapper's contract with a GitHub service outage.

Use the RepoRelay fallback only if the authority question remains operationally unanswerable: omitted/empty/Skipped output, no consultable payload, a result that cannot be propagated into the session, or incomplete SHA/tree/state after native retries. `read.capabilities` discovers the installed protocol; `read.freeze` supplies bounded metadata/fences; `read.query` via `relay.private` supplies private content and diagnostics.

Successful typed reads are fresh GitHub-backed observations made directly using the installation token for target reads and legacy authority proof or the control token for allowlisted command-bus history, not cached state, inferred state, or recycled mutation receipts. Request and result digests identify intent and result bytes respectively; neither is a Git object SHA.

A single Skipped message, discovery failure, wrapper failure, resource reference, truncated response or PRIVATE_RELAY_REQUIRED must never by itself become "GitHub unavailable". PRIVATE_RELAY_REQUIRED means use the private channel. READ_RESULT_TOO_LARGE means narrow the explicit page/range or freeze scope. READ_FREEZE_MOVED means re-observe, never weaken a fence.

Only declare READ_PLANE_BLOCKED after BOTH the native read paths and the required typed RepoRelay fallback have failed or are unavailable. Report the actual failed authority question and independent attempts, not an inferred global outage.

## Fresh observations and expected-state fences

Before a consequential mutation, follow READ PRIORITY and capture the default/target branch SHA and tree, PR head/base SHA and lifecycle, relevant Issue state, current exact-head checks/statuses/workflows, review decision/unresolved threads, and active command-bus OPEN/UNLOCKED state as needed.

`read.freeze` collects and re-collects the default branch, requested branches, PR head/base/lifecycle, Issue state/update marker and requested review/check/workflow evidence. If any observed authority differs it returns READ_FREEZE_MOVED and safe before/after snapshot digests. SUCCESS always has stable=true for that bounded observation interval. This is an optimistic double-read consistency check, not a GitHub transaction, lock, or guarantee against an unobserved change-and-revert. It does not imply that refs stay unchanged after observed_at_end.

Use a new request_id for every fresh observation. Duplicate suppression is not a new observation; use another ID rather than replaying a completed read. Never reuse a freeze after a mutation or material delay.

Use every supported expected-state fence: expected_parent_sha for atomic commits/patches, expected_head_sha for PR transitions/merge/merged-branch cleanup, expected_base_sha for merge, expected_sha for branch updates/deletion, and expected_blob_sha plus expected_count for exact patches. A fence failure requires re-freezing, not removing or changing a fence merely to make the action pass.

## RepoRelay write-surface preflight (ChatGPT web)

Before declaring RepoRelay write unavailable in a ChatGPT web/web-orchestrator session:

1. Discover GitHub actions matching `comment`.
2. Require a top-level Issue/PR comment creation action, normally `GitHub.add_comment_to_issue`.
3. If it is not exposed, repeat discovery matching `issue`.
4. Classify the failure precisely:
   - `WRITE_TOOL_NOT_EXPOSED`: no suitable comment-creation action exists in the current session tool surface;
   - `WRITE_PERMISSION_DENIED`: the comment action exists but GitHub rejects an actual invocation;
   - `REPORELAY_REJECTED`: staging succeeded, the command reached active permanent Issue #54, and RepoRelay returned `FAILED`.

A missing session tool is not a RepoRelay outage and does not invalidate `REPORELAY_GLOBAL_READY=YES`. Do not search for a separate RepoRelay plugin/tool: the normal RepoRelay write transport is GitHub comments. When comment creation is available, stage `/reporelay-private` on the target Issue/PR and post the matching `/reporelay` envelope to active Issue #54. Historical Issues #52, #50, #47, #44, #39 and #3 remain available for receipt recovery but must not receive new commands after rollover. If a submitted request's immediate payload is lost, recover the original `request_id` with `read.request` and fresh native GitHub state reads; never blindly replay the original mutation.

This rule applies to every configured target. This repository's own alias is `target/reporelay`. Active Issue #54 MUST remain OPEN and UNLOCKED. Historical Issues #52, #50, #47, #44, #39 and #3 should remain OPEN and readable as receipt authority.

## Writes and private transport

Native read degradation does NOT authorize native writes to configured targets. RepoRelay remains required for those mutations unless the owner explicitly authorizes a narrowly scoped recovery exception. A one-time RepoRelay self-upgrade exception must not be generalized to StreamForge, Aether, Home Assistant or other targets.

Use direct public commands only for allowlisted metadata-only actions. Use relay.private for content-bearing commands. Stage the complete `/reporelay-private` command in an Issue/PR conversation on the private target; post only its target alias, matching request_id and source_comment_id on the active public command bus. Staging and receipt comments are transport operations, not product changes. Never publish private repository mappings, bodies, source, paths, logs, tokens or credentials on active Issue #54 or historical Issues #52, #50, #47, #44, #39 and #3.

The runner authenticates the private comment author, checks envelope binding and same-target receipt destination. The read.query handler separately requires server-owned private-relay context and a private target repository. GET and one fixed GraphQL QUERY document are the only read-handler requests; no caller REST path, URL, HTTP method, GraphQL or generic proxy is accepted. Receipt writes are separate transport operations.

## Read-after-write verification

A mutation SUCCESS receipt proves execution evidence only. Follow POST-WRITE PRIORITY and verify the actual resulting target state independently: ref/commit/tree, PR lifecycle, merge on main, Issue state, deleted branch absence, or exact-head run/check state. An independent read.freeze must have a new request_id and observation interval after the mutation. Sensitive post-write file/log questions still require native content reads or a fresh private read.query.

Only a successful independent observation may be carried forward as the next fence. Do not report completion from a receipt alone, and do not automatically run both native and RepoRelay reads when native verification suffices.

## Contradiction handling

If valid native GitHub and RepoRelay typed observations disagree, STOP mutations. Do not choose native merely by preference and do not automatically trust the newest timestamp. Re-observe the authority-bearing refs and reconcile observation intervals, branch/PR movement, workflow timing, request IDs and receipts. Establish that the relevant refs were stable during the accepted observation before continuing.

An explicit contradiction/recovery diagnostic may intentionally compare both planes. Required commissioning live proofs are such diagnostics; this exception does not turn duplicate reads into routine policy.

## Codex Web recovery recipe

WHEN A GITHUB READ IS NEEDED:

1. Try native @GitHub read.
2. If insufficient, try exact native GitHub REST/resource read.
3. If still unusable, use RepoRelay read.freeze.
4. For private content/logs/diffs use RepoRelay read.query via relay.private.
5. Use a new request_id for every fresh observation.
6. Never reuse a mutation SUCCESS receipt as target-state verification.
7. After mutation, repeat the same read priority with a fresh observation.
8. Only if native reads AND RepoRelay reads fail may the task report
    READ_PLANE_BLOCKED.

WHEN NATIVE READ IS HEALTHY:

Do NOT call RepoRelay read fallback unnecessarily.

For the PUBLIC control repository only, direct public GitHub HTTPS/raw/API reads can recover protocol/code inspection when native output cannot be consulted. Do not depend on attachment paths or old local handoffs. This does not authorize public transport of private target content.

## Exact-authority branch synchronization

Use private-only `branch.merge.fenced` only when the owner authorized synchronization of an existing non-default branch. This does not authorize arbitrary product edits, PR Ready/merge, human approval, runner dispatch or deployment. Existing PR lifecycle and git.commit.atomic fences are unchanged. No App permission or PUBLIC_ACTIONS expansion is involved.

The closed command schema is v, request_id, action, repository (target alias), branch, expected_sha, head_ref, expected_head_sha and message. Both expected SHAs must be full 40-character hexadecimal values. Branch selectors are short names of at most 200 safe ASCII characters; refs/... and the reserved reporelay-merge namespace are rejected. The merge message is nonblank UTF-8, at most 1000 bytes. Unknown fields, including caller-specified temporary refs, force, method, parents, tree, API path, URL, GraphQL and shell, fail before target access. The handler separately requires server-owned private-relay context; caller JSON cannot grant it.

Freeze both refs and verify both existing commits in the canonical repository. Apply the existing branch write policy and always refuse default-branch targets. Before use, inspect push workflow filters in the target and head histories: internal temporary branches must not allocate expensive product runners. Do not assume an audit of main alone covers an older target history.

The server generates a dedicated internal temporary branch from expected_sha, using authenticated intent hashing and a server nonce. The caller cannot select it. GitHub's fixed repository merge endpoint materializes the exact expected_head_sha on that temporary branch; no JavaScript merge algorithm or generic API proxy is exposed. Fetch the produced commit by SHA in the canonical repository and require a valid tree and exactly two parents: expected_sha first, expected_head_sha second. Divergent histories are required; already-merged/no-op and fast-forward results are rejected, never silently substituted.

Delete the internal temporary ref and verify GET returns 404 before any real target mutation. On conflict or invalid merge, cleanup still runs. A cleanup failure fails closed and includes the generated temp_ref only in the private diagnostic for exact operator remediation. A failed creation never deletes a pre-existing colliding ref. Ambiguous API/network outcomes require independent read reconciliation rather than blind replay.

After cleanup, reread the target and head_ref independently. Refuse movement with BRANCH_MERGE_TARGET_MOVED or BRANCH_MERGE_HEAD_MOVED. Then update the target to the verified merge SHA with force=false and verify it again. These are optimistic fences, not a cross-ref transaction or an atomic compare-and-swap guarantee. Concurrent movement after the final observations remains possible; non-force protects history, and independent post-write authority is mandatory. Never roll back or force a ref in response to a race.

Follow POST-WRITE PRIORITY to inspect the actual commit parents/tree, target ref and current-main ancestry. Mutation SUCCESS alone is insufficient. The private result supplies branch, from, head_ref, head_sha, merge_sha, tree_sha and parents; the public mutation receipt exposes no source or detailed target data. If legitimately authorized main movement requires another sync, obtain new fences and a new request_id; never silently merge a newer ref or weaken an old fence. Keep active command-bus Issue #54 OPEN and UNLOCKED and preserve historical Issues #52, #50, #47, #44, #39 and #3 for recovery.

## Final-state reporting

Derive the final state from the latest successful independent observation selected through the required priorities. Preserve target alias, operation, request ID, pre-state SHA/tree, fence values, terminal receipt, post-state SHA/tree, observation times and result digest. Earlier transient failures must not override later verified state.

For ordered work, proceed only after the preceding item is verified complete and any required cleanup is independently verified. Keep active permanent command-bus Issue #54 OPEN and UNLOCKED; preserve historical Issues #52, #50, #47, #44, #39 and #3 as readable receipt authority and do not route new commands to them.

See [READ_PLANE.md](READ_PLANE.md) for strict schemas, bounds, pagination, public/private result policy and examples.

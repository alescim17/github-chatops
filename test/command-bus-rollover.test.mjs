import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadPolicy, authorize } from '../src/core.mjs';
import { lookupRequest } from '../src/request-recovery.mjs';
import { control, alias, requestId, receiptId, r2Views } from './fixtures/r2-receipt.mjs';
import { receiptBodyProof, assertBodyProofRequest } from './fixtures/receipt-body-proof.mjs';

const policy = await loadPolicy();
const command = { lookup_request_id: requestId };
const baseContext = {
  controlRepository: control,
  controlIssue: 54,
  controlToken: 'rollover-control-token',
  targetAlias: alias,
};

function onIssue(comment, issue) {
  const copy = structuredClone(comment);
  copy.issue_url = `https://api.github.com/repos/${control}/issues/${issue}`;
  copy.html_url = `https://github.com/${control}/issues/${issue}#issuecomment-${copy.id}`;
  return copy;
}

function distinctReceipt(comment, issue) {
  const copy = onIssue(comment, issue);
  copy.id += issue;
  copy.node_id = `fixture-distinct-${issue}`;
  copy.url = `https://api.github.com/repos/${control}/issues/comments/${copy.id}`;
  copy.html_url = `https://github.com/${control}/issues/${issue}#issuecomment-${copy.id}`;
  copy.body = copy.body.replace(/source_comment_id=(\d+)/, (_, id) => `source_comment_id=${Number(id) + issue}`);
  return copy;
}

function install(t, { issue54 = [], issue52 = [], issue50 = [], issue47 = [], issue44 = [], issue39 = [], issue3 = [], exact }) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(input);
    assert.equal(url.origin, 'https://api.github.com');
    calls.push(`${init.method || 'GET'} ${url.pathname}`);
    if (url.pathname === '/graphql') {
      assertBodyProofRequest(init, exact);
      return new Response(JSON.stringify({ data: receiptBodyProof(exact) }));
    }
    assert.equal(init.method, 'GET');
    assert.equal(init.headers.Authorization, 'Bearer rollover-control-token');
    for (const [issue, items] of [[54, issue54], [52, issue52], [50, issue50], [47, issue47], [44, issue44], [39, issue39], [3, issue3]]) {
      if (url.pathname === `/repos/${control}/issues/${issue}/comments`) {
        assert.equal(url.searchParams.get('per_page'), '100');
        const page = Number(url.searchParams.get('page'));
        calls.push(`GET ${url.pathname}?page=${page}`);
        return new Response(JSON.stringify(items.slice((page - 1) * 100, page * 100)));
      }
    }
    if (exact && url.pathname === `/repos/${control}/issues/comments/${exact.id}`) {
      return new Response(JSON.stringify(exact));
    }
    throw new Error(`unexpected request ${init.method || 'GET'} ${url.pathname}`);
  });
  return calls;
}

test('policy makes Issue #54 active while preserving historical Issues #52, #50, #47, #44, #39 and #3', () => {
  assert.deepEqual(policy.control_issues, [54, 52, 50, 47, 44, 39, 3]);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.doesNotThrow(() => authorize({
      policy,
      actor: 'alescim17',
      controlRepository: control,
      controlIssue: issue,
      command: { repository: alias },
    }));
  }
  assert.throws(() => authorize({
    policy,
    actor: 'alescim17',
    controlRepository: control,
    controlIssue: 40,
    command: { repository: alias },
  }), { code: 'CONTROL_ISSUE_FORBIDDEN' });
  assert.throws(() => authorize({
    policy,
    actor: 'mallory',
    controlRepository: control,
    controlIssue: 54,
    command: { repository: alias },
  }), { code: 'ACTOR_FORBIDDEN' });
});

test('workflow trigger accepts new commands only on #54; retired buses are read history', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/reporelay.yml', import.meta.url), 'utf8');
  const gate = workflow.replace(/\r\n/g, '\n').match(/^  execute:\n    if: >-\n([\s\S]*?)^    runs-on:/m)?.[1];
  assert.ok(gate, 'execute job condition exists');
  assert.equal(gate.trim().replace(/\s+/g, ' '),
    "(github.event_name == 'issue_comment' && github.event.comment.user.login == 'alescim17' && github.event.issue.number == 54 && startsWith(github.event.comment.body, '/reporelay')) || (github.event_name == 'workflow_dispatch' && github.actor == 'alescim17')");
  assert.deepEqual(policy.control_issues, [54, 52, 50, 47, 44, 39, 3]);
});

test('read.request invoked from successor #54 recovers a successor receipt', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 54);
  const exact = onIssue(views.exact, 54);
  const calls = install(t, { issue54: [collection], issue39: [], issue3: [], exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  assert.ok(calls.includes(`GET /repos/${control}/issues/54/comments`));
  assert.ok(calls.includes(`GET /repos/${control}/issues/44/comments`));
  assert.ok(calls.includes(`GET /repos/${control}/issues/39/comments`));
  assert.ok(calls.includes(`GET /repos/${control}/issues/3/comments`));
});

test('read.request invoked from successor #54 still recovers historical #3 receipts', async t => {
  const views = r2Views();
  const calls = install(t, { issue39: [], issue3: [views.collection], exact: views.exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  assert.ok(calls.includes(`GET /repos/${control}/issues/39/comments`));
  assert.ok(calls.includes(`GET /repos/${control}/issues/3/comments`));
});

test('read.request on active #54 recovers historical #39 receipts', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 39);
  const exact = onIssue(views.exact, 39);
  const calls = install(t, { issue39: [collection], exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.ok(calls.includes(`GET /repos/${control}/issues/${issue}/comments`));
  }
});

test('read.request on historical #39 stays scoped to #39 only', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 39);
  const exact = onIssue(views.exact, 39);
  const calls = install(t, { issue39: [collection], exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 39 });
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.ok(calls.includes(`GET /repos/${control}/issues/39/comments`));
  assert.equal(calls.includes(`GET /repos/${control}/issues/44/comments`), false);
  assert.equal(calls.includes(`GET /repos/${control}/issues/3/comments`), false);
});

test('active #54 refuses duplicate request identity across #54 and historical #39', async t => {
  const views = r2Views();
  const active = onIssue(views.collection, 54);
  const old = distinctReceipt(views.collection, 39);
  assert.notEqual(active.id, old.id);
  install(t, { issue54: [active], issue39: [old] });
  await assert.rejects(
    lookupRequest(policy, command, baseContext),
    { code: 'REQUEST_ID_AMBIGUOUS' },
  );
});

test('read.request invoked from historical #3 stays scoped to historical #3', async t => {
  const views = r2Views();
  const calls = install(t, { issue39: [], issue3: [views.collection], exact: views.exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 3 });
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  assert.ok(calls.includes(`GET /repos/${control}/issues/3/comments`));
  assert.equal(calls.includes(`GET /repos/${control}/issues/44/comments`), false);
  assert.equal(calls.includes(`GET /repos/${control}/issues/39/comments`), false);
});

test('the same authoritative request identity on historical #39 and #3 fails closed', async t => {
  const views = r2Views();
  const successor = distinctReceipt(views.collection, 39);
  assert.notEqual(successor.id, views.collection.id);
  install(t, { issue39: [successor], issue3: [views.collection], exact: null });
  await assert.rejects(
    lookupRequest(policy, command, baseContext),
    { code: 'REQUEST_ID_AMBIGUOUS' },
  );
});

test('read.request refuses a context from an unallowlisted control issue', async () => {
  await assert.rejects(
    lookupRequest(policy, command, { ...baseContext, controlIssue: 40 }),
    { code: 'READ_REQUEST_CONTEXT_INVALID' },
  );
});

test('active #54 recovers historical #44 receipt at end of 2500 comments', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 44);
  const exact = onIssue(views.exact, 44);
  const history = Array.from({ length: 2499 }, (_, i) => ({ id: i + 1, body: 'ordinary historical comment' }));
  history.push(collection);
  const calls = install(t, { issue44: history, exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.ok(calls.includes(`GET /repos/${control}/issues/${issue}/comments`));
  }
  const pages = Array.from({ length: 26 }, (_, i) => `GET /repos/${control}/issues/44/comments?page=${i + 1}`);
  assert.deepEqual(calls.filter(call => call.startsWith(`GET /repos/${control}/issues/44/comments?page=`)), [...pages, ...pages]);
});
test('historical #44 stays scoped after rollover to #54', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 44);
  const exact = onIssue(views.exact, 44);
  const calls = install(t, { issue44: [collection], exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 44 });
  assert.equal(result.found, true);
  for (const issue of [54, 52, 50, 47, 39, 3]) {
    assert.equal(calls.includes(`GET /repos/${control}/issues/${issue}/comments`), false);
  }
});
test('active #54 fails closed on duplicate request identity with #44', async t => {
  const views = r2Views();
  const active = onIssue(views.collection, 54);
  const old = distinctReceipt(views.collection, 44);
  assert.notEqual(active.id, old.id);
  install(t, { issue54: [active], issue44: [old] });
  await assert.rejects(lookupRequest(policy, command, baseContext), { code: 'REQUEST_ID_AMBIGUOUS' });
});

test('active #54 recovers historical #47 receipt at end of 2500 comments', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 47);
  const exact = onIssue(views.exact, 47);
  const history = Array.from({ length: 2499 }, (_, i) => ({ id: i + 1, body: 'ordinary historical comment' }));
  history.push(collection);
  const calls = install(t, { issue47: history, exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.ok(calls.includes(`GET /repos/${control}/issues/${issue}/comments`));
  }
  const pages = Array.from({ length: 26 }, (_, i) => `GET /repos/${control}/issues/47/comments?page=${i + 1}`);
  assert.deepEqual(calls.filter(call => call.startsWith(`GET /repos/${control}/issues/47/comments?page=`)), [...pages, ...pages]);
});
test('historical #47 stays scoped after rollover to #54', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 47);
  const exact = onIssue(views.exact, 47);
  const calls = install(t, { issue47: [collection], exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 47 });
  assert.equal(result.found, true);
  for (const issue of [54, 52, 50, 44, 39, 3]) {
    assert.equal(calls.includes(`GET /repos/${control}/issues/${issue}/comments`), false);
  }
});
test('active #54 fails closed on duplicate request identity with #47', async t => {
  const views = r2Views();
  const active = onIssue(views.collection, 54);
  const old = distinctReceipt(views.collection, 47);
  assert.notEqual(active.id, old.id);
  install(t, { issue54: [active], issue47: [old] });
  await assert.rejects(lookupRequest(policy, command, baseContext), { code: 'REQUEST_ID_AMBIGUOUS' });
});

test('active #54 recovers historical #50 receipt at end of 2500 comments', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 50);
  const exact = onIssue(views.exact, 50);
  const history = Array.from({ length: 2499 }, (_, i) => ({ id: i + 1, body: 'ordinary historical comment' }));
  history.push(collection);
  const calls = install(t, { issue50: history, exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.ok(calls.includes(`GET /repos/${control}/issues/${issue}/comments`));
  }
  const pages = Array.from({ length: 26 }, (_, i) => `GET /repos/${control}/issues/50/comments?page=${i + 1}`);
  assert.deepEqual(calls.filter(call => call.startsWith(`GET /repos/${control}/issues/50/comments?page=`)), [...pages, ...pages]);
});
test('historical #50 stays scoped after rollover to #54', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 50);
  const exact = onIssue(views.exact, 50);
  const calls = install(t, { issue50: [collection], exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 50 });
  assert.equal(result.found, true);
  for (const issue of [54, 52, 47, 44, 39, 3]) {
    assert.equal(calls.includes(`GET /repos/${control}/issues/${issue}/comments`), false);
  }
});
test('active #54 fails closed on duplicate request identity with #50', async t => {
  const views = r2Views();
  const active = onIssue(views.collection, 54);
  const old = distinctReceipt(views.collection, 50);
  assert.notEqual(active.id, old.id);
  install(t, { issue54: [active], issue50: [old] });
  await assert.rejects(lookupRequest(policy, command, baseContext), { code: 'REQUEST_ID_AMBIGUOUS' });
});

test('active #54 recovers historical #52 receipt at end of 2500 comments', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 52);
  const exact = onIssue(views.exact, 52);
  const history = Array.from({ length: 2499 }, (_, i) => ({ id: i + 1, body: 'ordinary historical comment' }));
  history.push(collection);
  const calls = install(t, { issue52: history, exact });
  const result = await lookupRequest(policy, command, baseContext);
  assert.equal(result.found, true);
  assert.equal(result.status, 'SUCCESS');
  assert.equal(result.receipt_comment_id, receiptId);
  for (const issue of [54, 52, 50, 47, 44, 39, 3]) {
    assert.ok(calls.includes(`GET /repos/${control}/issues/${issue}/comments`));
  }
  const pages = Array.from({ length: 26 }, (_, i) => `GET /repos/${control}/issues/52/comments?page=${i + 1}`);
  assert.deepEqual(calls.filter(call => call.startsWith(`GET /repos/${control}/issues/52/comments?page=`)), [...pages, ...pages]);
});
test('historical #52 stays scoped after rollover to #54', async t => {
  const views = r2Views();
  const collection = onIssue(views.collection, 52);
  const exact = onIssue(views.exact, 52);
  const calls = install(t, { issue52: [collection], exact });
  const result = await lookupRequest(policy, command, { ...baseContext, controlIssue: 52 });
  assert.equal(result.found, true);
  for (const issue of [54, 50, 47, 44, 39, 3]) {
    assert.equal(calls.includes(`GET /repos/${control}/issues/${issue}/comments`), false);
  }
});
test('active #54 fails closed on duplicate request identity with #52', async t => {
  const views = r2Views();
  const active = onIssue(views.collection, 54);
  const old = distinctReceipt(views.collection, 52);
  assert.notEqual(active.id, old.id);
  install(t, { issue54: [active], issue52: [old] });
  await assert.rejects(lookupRequest(policy, command, baseContext), { code: 'REQUEST_ID_AMBIGUOUS' });
});

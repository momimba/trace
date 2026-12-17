"""Audit captured ER bytes independently. No JS client or Rust code is imported."""
import base64
import csv
import json
import re
import struct
from datetime import datetime, timezone
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'evidence'
run = json.loads((OUT / 'run.json').read_text())
deployment = json.loads((OUT / 'deployment.json').read_text())
delegation = json.loads((OUT / 'delegation.json').read_text())
if not __debug__:
    raise RuntimeError('Assertions must be enabled')
assert run['finished'] and run['program'] == deployment['program'] == delegation['program']
assert run['state'] == delegation['state']
assert run['feed'] == 'ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu'
assert run['before']['hash'] == run['after']['hash'] == deployment['sha256']
assert run['before']['deployedSlot'] == run['after']['deployedSlot']


def state(account):
    assert account['value']['owner'] == run['program']
    data = base64.b64decode(account['value']['data'][0], validate=True)
    assert len(data) == 1152 and data[:8] == b'DRAWv001'
    assert data[40:48].hex() == delegation['nonce']
    return data


def words(data, j):
    return struct.unpack_from('<46Q', data, 48 + 368*j)


def event(tx, label):
    lines = tx['receipt']['meta']['logMessages']
    prefix = 'Program log: ' + label + ' |'
    pos, = (i for i, line in enumerate(lines) if line.startswith(prefix))
    values = re.findall(r'0x[0-9a-f]+', lines[pos+1])
    assert len(values) == 5
    return tuple(int(v, 16) for v in values)


def transaction(j, point):
    tx, = (t for t in run['transactions'] if t['round'] == j and t['checkpoint'] == point
           and t.get('receipt') and t['receipt']['meta']['err'] is None)
    assert tx['receipt']['transaction']['signatures'][0] == tx['signature']
    assert f"Program {run['program']} success" in tx['receipt']['meta']['logMessages']
    return tx


def iso(t):
    return datetime.fromtimestamp(t, timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def usd(value):
    return f'{Decimal(value)/10**8:.8f}'


def bps(change, opening):
    return f'{Decimal(change) * 10000 / opening:.6f}'


def movement(prices):
    start = prices[0]
    distance = sum(abs(a-b) for a,b in zip(prices, prices[1:]))
    return dict(net_bps=bps(prices[-1]-start, start),
                range_bps=bps(max(prices)-min(prices), start),
                path_bps=bps(distance, start))


def horizon(j, t0, seconds):
    pair = run['paired'][j]
    assert pair['t0'] == t0
    prices, prev = [], 0
    for t in range(0, seconds+1, seconds//5):
        row = pair['points'].get(str(t))
        if not row:
            return None
        info = row['rpc']['value']
        assert info['owner'] == 'PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd'
        raw = base64.b64decode(info['data'][0], validate=True)
        assert raw[41:73].hex() == 'c6ad3e841d9c0f248adff90cf776f839fd59f1cbd8ffbc8f9402883ea16e8420'
        value, = struct.unpack_from('<q',raw,73)
        publish, = struct.unpack_from('<q',raw,93)
        posted, = struct.unpack_from('<Q',raw,125)
        assert value == row['price'] > 0 and publish == row['ts'] == t0+t
        assert prev < posted == row['postedSlot'] and abs(row['at']-publish*1000) <= 1000
        prev = posted
        prices.append(value)
    return dict(prices=list(map(usd, prices)), **movement(prices))


data = state(run['final'])
assert state(run['initial'])[48:] == bytes(1104)
rows, summary = [], []
last_slot = 0
for j in range(3):
    w = words(data, j)
    status, count, formula, score, reason, locked_at, t0, anchor, pub, slot, posted = w[:11]
    predicted, actual, published = w[11:16], w[16:22], w[22:28]
    executions, slots, posted_slots = w[28:34], w[34:40], w[40:46]
    lock = transaction(j, None)
    initial = words(state(lock['account']), j)
    assert initial[2:3] == (1,) and initial[5:16] == w[5:16]
    assert initial[3] == 65535 and initial[1] == 0 and not any(initial[16:])
    assert locked_at + 3 == t0 and formula == 1
    assert event(lock,'LOCK') == (j, locked_at, t0, anchor, formula)
    assert event(lock,'PREDICTION') == predicted
    assert event(lock,'ORACLE') == (locked_at, slot, posted, pub, anchor)
    assert lock['receipt']['slot'] == slot > last_slot
    assert status in (2,3) and count <= 6
    if status == 2:
        assert count == 6 and reason == 0 and 0 <= score <= 10000
        assert anchor > 0 and abs(locked_at-pub) <= 1 and posted <= slot
    else:
        assert reason != 0 and score == 65535
    good = status == 2
    rejected = status == 3 and initial[0] == 1
    last_slot = slot
    previous_publish, previous_posted = pub, posted
    observed = count + int(rejected)
    result = dict(round=j+1, status='SCORED' if good else 'VOID', reason=reason,
                  locked_at=locked_at, t0=t0, lock_price=usd(anchor), lock_raw=anchor,
                  lock_signature=lock['signature'], valid_observations=count)
    for i in range(observed):
        tx = transaction(j, i)
        target = t0 + i*4
        price = actual[i]
        timestamp = published[i]
        offset = (timestamp-target)*1000
        assert tx['target'] == target
        assert event(tx,'SAMPLE') == (j,i,target,timestamp,price)
        assert event(tx,'ORACLE') == (executions[i],slots[i],posted_slots[i],timestamp,price)
        assert tx['receipt']['slot'] == slots[i] > last_slot
        assert words(state(tx['account']),j)[5:16] == w[5:16]
        last_slot = slots[i]
        if i < count:
            assert -1000 <= offset <= 1000 and price > 0
            assert previous_publish < timestamp and abs(executions[i]-timestamp) <= 1
            assert previous_posted < posted_slots[i] <= slots[i]
            previous_publish,previous_posted = timestamp,posted_slots[i]
        else:
            assert rejected and event(tx,'VOID') == (j,reason,count,executions[i],timestamp)
        rows.append(dict(round=j+1, checkpoint=i, target_utc=iso(target),target_ts=target,
                         publish_ts=timestamp,offset_ms=offset,executed_ts=executions[i],
                         prediction_usd=usd(predicted[i-1]) if i else '',
                         actual_usd=usd(price), raw=price,accepted=i<count,
                         net_from_t0_bps=bps(price-actual[0],actual[0]) if i<count else '',
                         cumulative_path_bps=movement(actual[:i+1])['path_bps'] if i<count else '',
                         score_pct=f'{score/100:.2f}' if good else 'VOID',
                         posted_slot=posted_slots[i],er_slot=slots[i],signature=tx['signature']))
    if good:
        final = transaction(j,5)
        assert event(final,'SCORE') == (j,1,5,score,t0)
        # Exact rationals, derived from the definition of mean absolute
        # basis-point error. Integer division truncates the penalty only once.
        errors = [abs(p-a) for p,a in zip(predicted, actual[1:])]
        mean_bps = sum(Fraction(error*10_000, anchor) for error in errors) / 5
        penalty = int(mean_bps / 5 * 10_000)
        independent = max(0, 10_000 - penalty)
        assert independent == score, (j+1, independent, score)
        result.update(score_signature=final['signature'], error_sum_raw=sum(errors),
                      mean_error_bps=f'{float(mean_bps):.8f}', score_units=score,
                      independent_units=independent, exact_match=True,
                      **movement(actual), scored_offsets_ms=[(published[k]-t0-4*k)*1000 for k in range(1,6)])
    result['unscored_20s'] = horizon(j,t0,20)
    result['unscored_30s'] = horizon(j,t0,30)
    summary.append(result)
    print(json.dumps(result, indent=2))

if rows:
    with (OUT / 'checkpoints.csv').open('w', newline='') as stream:
        writer=csv.DictWriter(stream, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
(OUT / 'verification.json').write_text(json.dumps(summary, indent=2)+'\n')

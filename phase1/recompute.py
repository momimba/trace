"""Independently verify historical and multi-asset account snapshots."""
import base64
import csv
import json
import struct
import sys
from pathlib import Path
from datetime import datetime, timezone

source = Path(sys.argv[1] if len(sys.argv)>1 else 'phase1/evidence/verified.json')
report = json.loads(source.read_text())
output = []
for item in report['entries']:
    raw = base64.b64decode(item['er']['value']['data'][0])
    assert raw == base64.b64decode(item['base']['value'][0]['data'][0])
    assert (len(raw),raw[:8]) in ((640,b'RELIC002'),(800,b'RELIC003'))
    asset_id = struct.unpack_from('<Q',raw,640)[0] if len(raw)==800 else 6
    symbol = {1:'BTC',2:'ETH',6:'SOL',110:'HYPE'}[asset_id]
    assert asset_id == item['state'].get('assetId',6)
    timings = struct.unpack_from('<7Q',raw,648) if len(raw)==800 else (0,)*7
    if len(raw)==800:
        assert list(timings) == item['state']['roundMs']
        assert list(struct.unpack_from('<8Q',raw,736)) == item['state']['transferMs']
    serial = struct.unpack_from('<Q', raw, 8)[0]
    (transfers, center, status, accepted, formula, threshold, score, grade,
     reason, locked_at, t0, lock_price, lock_publish, lock_slot, lock_post) = struct.unpack_from('<15Q', raw, 112)
    assert (status, accepted, formula, threshold, reason) == (2, 6, 2, 12, 0)
    assert raw[16:48] != raw[80:112] and raw[48:80] != raw[80:112]
    assert (raw[16:48] == raw[48:80]) == (transfers == 0)
    assert struct.unpack_from('<Q', raw, 632)[0] == transfers+1
    assert t0 == locked_at + 2 and abs(locked_at-lock_publish)<=1
    stroke=struct.unpack_from('<20Q',raw,232)
    assert all(abs(p-center)<=(center*12+5000)//10000 for p in stroke)
    actual,published,executed,slots,posted = (struct.unpack_from('<6Q',raw,x) for x in range(392,632,48))
    assert serial==item['slot']['id']
    abs_error=0
    distance=0
    before=lock_publish
    previous=lock_post
    elapsed=[]
    current=None
    for i,price in enumerate(actual):
        target=t0+4*i
        offset=(published[i]-target)*1000
        elapsed.append(offset)
        assert price>0 and abs(offset)<=1000 and published[i]>before
        assert target<=executed[i] and abs(executed[i]-published[i])<=1
        assert previous<posted[i]<=slots[i] and slots[i]>lock_slot
        before=published[i]
        previous=posted[i]
        pred = stroke[i*4-1] if i else None
        if i:
            distance += abs(price-actual[i-1])
            abs_error += abs(pred-price)
            current = max(0, 10000 - (abs_error * 100000000)//(i*12*lock_price))
        tx=next(t for t in item['txs'] if t['slot']==slots[i] and 'SAMPLE' in t['meta']['logMessages'][1])
        if i:
            logs=tx['meta']['logMessages']
            label='PROGRESS' if i<5 else 'SCORE'
            j=next(j for j,v in enumerate(logs) if v.startswith('Program log: '+label+' |'))
            assert int(logs[j+1].split(', ')[3],16)==current
        output.append(dict(view=item['label'],id=serial,asset=symbol,shape=item['shape'],step_seconds=i*4,
            lock_ms=timings[0] or '',confirmation_ms=timings[i+1] or '',
            target_utc=datetime.fromtimestamp(target,timezone.utc).isoformat(),target_unix=target,
            publish_ts=published[i],offset_ms=offset,executed_unix=executed[i],posted_slot=posted[i],er_slot=slots[i],
            frozen_center_usd=f'{center/1e8:.8f}',lock_usd=f'{lock_price/1e8:.8f}',predicted_usd=f'{pred/1e8:.8f}' if pred else '',
            actual_usd=f'{price/1e8:.8f}',path_bps=f'{distance*1e4/actual[0]:.5f}',
            mean_error_bps=f'{abs_error*1e4/lock_price/i:.5f}' if i else '',
            score_pct=f'{current/100:.2f}' if i else '',signature=tx['transaction']['signatures'][0]))
    assert score==current==item['state']['score']
    assert grade==(4 if score>=8500 else 3 if score>=7000 else 2 if score>=4500 else 1)
    label=['','REKT','SHAKY','CLEAN','SNIPER'][grade]
    assert item['state']['grade']==label
    print(f"{item['label']:12s} #{serial:04d}  {item['shape']:20s}  MAE {abs_error*2000/lock_price:6.3f} bps  path {distance*1e4/actual[0]:6.3f} bps  score {current/100:6.2f}%  {label}  offsets {elapsed}")
assert output
if '--csv' in sys.argv:
    with source.with_name('checkpoints.csv').open('w',newline='') as csv_file:
        writer=csv.DictWriter(csv_file,fieldnames=output[0].keys())
        writer.writeheader()
        writer.writerows(output)
print('Verified',len(output),'observations and',5*len(report['entries']),'on-chain progress/final scores')

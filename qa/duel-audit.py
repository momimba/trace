"""Recompute the evidence directly from the 800-byte RELIC003 accounts.

Independent of the JS decoder, ranking and UI. Transaction signatures are
checked separately by duel-verify.mjs. Only --write replaces the CSV.
"""
import base64
import csv
import io
import json
import struct
import sys
from fractions import Fraction
from pathlib import Path

ROOT = Path(__file__).parent / "duel-evidence"
PROGRAM = "FVkSfK2aQP9UhDNnK6aNCprSPzVSdK1JTR6LDfmRpHH4"
FEED = "ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu"
ER = "?cluster=custom&customUrl=https%3A%2F%2Fdevnet-eu.magicblock.app"


def decode(account, slot, offsets):
    assert account["owner"] == PROGRAM
    data = base64.b64decode(account["data"][0], validate=True)
    assert len(data) == 800 and data[:8] == b"RELIC003"
    assert struct.unpack_from("<Q", data, 8)[0] == slot["id"]
    assert data[16:48] == data[48:80]
    fields = struct.unpack_from("<67Q", data, 112)
    transfers, center, status, count, formula, cap, score, grade, reason = fields[:9]
    assert (transfers, center, formula, cap, fields[66]) == (0, 100000000, 3, 12, 6)
    clock, t0, price, publish, executed, posted = fields[9:15]
    assert t0 == clock + 2 and abs(publish - clock) <= 1 and posted <= executed
    stroke = fields[15:35]
    assert list(x-center for x in stroke) == offsets and max(map(abs, offsets)) <= 120000
    observations = [(clock, clock, publish, price, posted, executed)]
    errors = []
    assert (status, count, reason) in [(2, 6, 0), (3, 3, 4)]
    for i in range(count + (status == 3)):
        target = t0 + i * 4
        x, pub, now, execution_slot, posted_slot = fields[35+i:65:6]
        assert 0 < x <= 100000000000000
        assert pub > publish and posted_slot > posted and execution_slot > executed
        assert now >= target and abs(pub-now) <= 1 and posted_slot <= execution_slot
        observations.append((target, now, pub, x, posted_slot, execution_slot))
        publish, posted, executed = pub, posted_slot, execution_slot
        if i == count:
            assert abs(pub-target) > 1 and now > target + 2
            continue
        assert abs(pub-target) <= 1
        if i:
            market = Fraction(x, fields[35])
            call = Fraction(stroke[4*i-1], center)
            errors.append(abs(market-call) * 10000)
    if status == 2:
        mean = sum(errors) / 5
        assert score == max(0, 10000-int(mean*10000/12))
        assert grade == 1 + sum(score >= bound for bound in [4500, 7000, 8500])
        assert fields[65] == 1
    else:
        assert (score, grade, fields[65]) == (65535, 0, 0)
    return data[16:48], data[80:112], observations, errors, score


def audit(path, writer):
    name = path.name.removesuffix("-receipt.json")
    c = json.loads(path.read_text())
    assert c["program"] == PROGRAM
    a, b = [decode(ac, s, k["offsets"]) for ac, s, k in zip(c["accounts"], c["slots"], c["locks"])]
    assert a[0] != b[0] and a[1] == b[1] and a[2] == b[2]
    assert len(a[2]) == len(c["txs"])
    totals = [Fraction(), Fraction()]
    for j, (tx, obs) in enumerate(zip(c["txs"], a[2])):
        target, now, published, price, posted, executed = obs
        assert tx["slot"] == executed and tx["meta"]["err"] is None
        msg = tx["transaction"]["message"]
        for ix in msg["instructions"][-2:]:
            assert msg["accountKeys"][ix["programIdIndex"]] == PROGRAM
            assert msg["accountKeys"][ix["accounts"][2]] == FEED
        point = "lock" if j == 0 else "T0" if j == 1 else str((j-1)*4)+"s"
        detail = [""] * 7
        valid = j <= len(a[3])+1
        if j >= 2 and valid:
            delta = [p[3][j-2] for p in (a, b)]
            totals = [u+v for u, v in zip(totals, delta)]
            leader = "tie" if totals[0] == totals[1] else "AB"[int(totals[1] < totals[0])]
            margin = abs(totals[0]-totals[1])/(j-1)
            detail = [f"{float(delta[0]):.9f}", f"{float(delta[1]):.9f}", leader,
                      f"{float(margin):.9f}", *delta, margin]
        tx_link = "https://explorer.solana.com/tx/"+tx["transaction"]["signatures"][0]+ER
        writer.writerow([name, c["scope"]["id"], point, 6, "valid" if valid else "void",
                         target, now, published, price, posted, executed, *detail, tx_link])
    ranking = c["ranking"]
    if ranking is None:
        assert name == "missing" and a[4] == b[4] == 65535
        return
    winner = None if totals[0] == totals[1] else int(totals[1] < totals[0])
    assert winner == ranking["winner"]
    for i, player in enumerate(ranking["players"]):
        mean = totals[i]/5
        assert mean == Fraction(int(player["numerator"]), int(ranking["denominator"]))
        assert abs(float(mean)-player["mean"]) < 1e-12
        assert player["score"] == [a[4], b[4]][i]
    assert abs(float(abs(totals[0]-totals[1])/5)-ranking["margin"]) < 1e-12


if __name__ == "__main__":
    buffer = io.StringIO()
    rows = csv.writer(buffer, lineterminator="\n")
    rows.writerow(["capture", "room", "point", "lazer_id", "state", "target_unix", "executed_unix",
                   "publish_unix", "usd_x_1e8", "posted_slot", "execution_slot", "a_abs_bps", "b_abs_bps",
                   "leader", "lead_bps", "a_abs_bps_exact", "b_abs_bps_exact", "lead_bps_exact", "paired_er_receipt"])
    paths = sorted(ROOT.glob("*-receipt.json"))
    if not paths or not __debug__:
        raise RuntimeError("Run Python without optimization from a checkout containing the captures")
    for path in paths:
        audit(path, rows)
    target = ROOT / "checkpoints.csv"
    if sys.argv[1:] == ["--write"]:
        target.write_text(buffer.getvalue())
    assert target.read_text() == buffer.getvalue()
    print(len(paths), "pairs checked from raw bytes using fractions,", len(buffer.getvalue().splitlines())-1, "shared receipts")

//! Single-use Chart Relic. All prices are USD × 10^8. Timestamps are ER seconds.
pub const TAG: [u8; 8] = *b"RELIC003";
pub const EMPTY: u64 = 0;
pub const LOCKED: u64 = 1;
pub const SCORED: u64 = 2;
pub const VOID: u64 = 3;
pub const NO_SCORE: u64 = 65_535;
pub const FORMULA: u64 = 3;
pub const ZERO_BPS: u64 = 12;
pub const LEAD: u64 = 2;
pub const STEP: u64 = 4;
pub const TOLERANCE: u64 = 1;
// Includes BTC above $100k. Even 5 * PRICE_CAP² * 10^8 fits in u128.
const PRICE_CAP: u64 = 100_000_000_000_000;
pub const INVALID_FEED: u64 = 1;
pub const REPEATED: u64 = 2;
pub const STALE: u64 = 3;
pub const MISSED: u64 = 4;

#[repr(C)]
#[derive(Default)]
pub struct Relic {
    pub tag: [u8; 8],
    pub serial: u64,
    pub creator: [u8; 32],
    pub owner: [u8; 32],
    pub session: [u8; 32],
    pub transfers: u64,
    pub center: u64,
    pub status: u64,
    pub accepted: u64,
    pub formula: u64,
    pub threshold: u64,
    pub score: u64,
    pub grade: u64,
    pub reason: u64,
    pub locked_at: u64,
    pub t0: u64,
    pub lock_price: u64,
    pub lock_publish: u64,
    pub lock_slot: u64,
    pub lock_posted_slot: u64,
    pub stroke: [u64; 20], // v3 signed ratios stroke[k] / center, each fourth vertex scored
    pub actual: [u64; 6], // T0, +4s, +8s, +12s, +16s, +20s
    pub published: [u64; 6],
    pub executed: [u64; 6],
    pub slots: [u64; 6],
    pub posted_slots: [u64; 6],
    pub committed_version: u64,
    // Keep the entire v2 prefix at its original offsets.
    pub asset_id: u64, // Pyth Lazer ID, derived from the whitelisted PDA
    pub round_ms: [u64; 7], // client observations: lock, T0, then +4..+20
    pub transfer_signer: [u8; 32],
    pub transfer_ms: [u64; 8], // last eight transfers in sequence order modulo 8
}
const _: () = assert!(core::mem::size_of::<Relic>() == 800);

#[derive(Clone, Copy)]
pub struct Observation {
    pub now: u64,
    pub slot: u64,
    pub price: u64,
    pub publish: u64,
    pub posted_slot: u64,
    pub valid: bool,
}
impl Observation {
    fn reason(&self, prev: Option<(u64, u64)>, target: Option<u64>) -> u64 {
        if !self.valid || self.price == 0 || self.price > PRICE_CAP || self.publish == 0 {
            return INVALID_FEED;
        }
        if let Some((ts, slot)) = prev {
            if self.publish <= ts || self.posted_slot <= slot { return REPEATED; }
        }
        if self.now.abs_diff(self.publish) > TOLERANCE || self.posted_slot > self.slot {
            return STALE;
        }
        if let Some(t) = target {
            if self.publish.abs_diff(t) > TOLERANCE { return MISSED; }
        }
        0
    }
}

impl Relic {
    pub fn lock(&mut self, player: [u8;32], crank: [u8;32], center: u64,
                stroke: [u64;20], obs: Observation) -> Result<(), u32> {
        if self.status != EMPTY || player == crank || crank == [0;32] ||
           center == 0 || center > PRICE_CAP ||
           stroke.iter().any(|&p| p == 0 || p > PRICE_CAP ||
              p.abs_diff(center) > (center * 12 + 5000) / 10_000) {
            return Err(10);
        }
        self.creator = player;
        self.owner = player;
        self.session = crank;
        self.center = center;
        self.stroke = stroke;
        self.formula = FORMULA;
        self.threshold = ZERO_BPS;
        self.score = NO_SCORE;
        self.locked_at = obs.now;
        self.t0 = obs.now + LEAD;
        self.lock_price = obs.price;
        self.lock_publish = obs.publish;
        self.lock_slot = obs.slot;
        self.lock_posted_slot = obs.posted_slot;
        self.reason = obs.reason(None, None);
        self.status = if self.reason == 0 { LOCKED } else { VOID };
        Ok(())
    }

    pub fn sample(&mut self, signer: &[u8;32], i: usize, obs: Observation) -> Result<(), u32> {
        if self.status != LOCKED || i > 5 || self.accepted != i as u64 ||
           !matches!(self.formula, 2 | FORMULA) || self.threshold != ZERO_BPS { return Err(11); }
        let target = self.t0 + STEP * i as u64;
        if obs.now < target { return Err(12); }
        // Only this round's session may sample. Once even the newest possible
        // valid publication is stale, anyone can persist the overdue VOID.
        if signer != &self.session && obs.now <= target + TOLERANCE * 2 { return Err(13); }
        let prev = if i == 0 { (self.lock_publish, self.lock_posted_slot) }
                   else { (self.published[i-1], self.posted_slots[i-1]) };
        self.actual[i] = obs.price;
        self.published[i] = obs.publish;
        self.executed[i] = obs.now;
        self.slots[i] = obs.slot;
        self.posted_slots[i] = obs.posted_slot;
        self.reason = obs.reason(Some(prev), Some(target));
        if self.reason != 0 {
            self.status = VOID;
            self.score = NO_SCORE;
            self.grade = 0;
            return Ok(()); // A transaction error would roll back the VOID.
        }
        self.accepted += 1;
        if i > 0 {
            // T0 is sample 0, two seconds AFTER lock. The prediction is the
            // signed ratio stroke/center applied to this verified price.
            // Cross-multiply to retain sub-tick precision until the final
            // division. Only already-locked v2 accounts use the old rule.
            let (center, t0, basis) = if self.formula == 2 {
                (1, 1, self.lock_price as u128)
            } else {
                let center = self.center as u128;
                let t0 = self.actual[0] as u128;
                (center, t0, center * t0)
            };
            let sum = (1..=i).map(|k| {
                let prediction = self.stroke[4*k-1] as u128 * t0;
                (self.actual[k] as u128 * center).abs_diff(prediction)
            }).sum::<u128>();
            self.score = accuracy(sum, basis, i as u64);
        }
        if i == 5 {
            self.status = SCORED;
            self.grade = match self.score { 8500.. => 4, 7000.. => 3, 4500.. => 2, _ => 1 };
        }
        Ok(())
    }

    pub fn transfer(&mut self, signer: &[u8;32], receiver: [u8;32], sequence: u64) -> Result<(), u32> {
        if self.status != SCORED || signer != &self.owner || self.transfers != sequence ||
           self.owner == receiver || receiver == [0;32] || receiver == self.session {
            return Err(14);
        }
        self.owner = receiver;
        self.transfer_ms[(sequence % 8) as usize] = 0;
        self.transfer_signer = *signer;
        self.transfers += 1;
        Ok(())
    }

    // Optional latency annotations are signed by the exact key that sent the
    // samples or transfer. They are never used to validate or score a round.
    // A background snapshot can always omit them. Zero means unobserved.
    pub fn annotate(&mut self, signer: &[u8;32], version: u64, values: &[u64]) -> Result<(), u32> {
        if self.status != SCORED || version != self.transfers + 1 ||
           self.committed_version >= version || values.iter().any(|&v| v > 60_000) {
            return Err(16);
        }
        if version == 1 && signer == &self.session && values.len() == 7 {
            self.round_ms.copy_from_slice(values);
        } else if version > 1 && signer == &self.transfer_signer && values.len() == 1 {
            self.transfer_ms[((version - 2) % 8) as usize] = values[0];
        } else {
            return Err(16);
        }
        Ok(())
    }
}

/// sum / basis is the sum of absolute fractional errors. As in v2,
/// truncate the penalty once, in hundredths of a percentage point.
pub fn accuracy(sum: u128, basis: u128, count: u64) -> u64 {
    let denominator = basis * (ZERO_BPS * count) as u128;
    if sum * 10_000 >= denominator { 0 }
    else { 10_000 - (sum * 100_000_000 / denominator) as u64 }
}

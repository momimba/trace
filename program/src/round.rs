//! On-chain state machine. All prices are positive SOL/USD integers scaled by 10^8.
//! All times in the ABI are Unix seconds, the feed's native resolution.
pub const N: usize = 5;
pub const POINTS: usize = N + 1; // Also observe T0 for the movement measurement.
pub const EMPTY: u64 = 0;
pub const LOCKED: u64 = 1;
pub const SCORED: u64 = 2;
pub const VOID: u64 = 3;
pub const NO_SCORE: u64 = 65_535;
pub const FORMULA: u64 = 1;
const PRICE_CAP: u64 = 10_000_000_000_000;
pub const INVALID_FEED: u64 = 1;
pub const REPEATED: u64 = 2;
pub const STALE: u64 = 3;
pub const MISSED: u64 = 4;
pub const LEAD: u64 = 3;
pub const STEP: u64 = 4;
pub const TOLERANCE: u64 = 1;

#[repr(C)]
pub struct Series {
    pub tag: [u8; 8],
    pub authority: [u8; 32],
    pub nonce: [u8; 8],
    pub rounds: [Round; 3],
}

#[repr(C)]
#[derive(Default)]
pub struct Round {
    pub status: u64,
    pub accepted: u64,
    pub formula: u64,
    pub score: u64,
    pub reason: u64,
    pub locked_at: u64,
    pub t0: u64,
    pub lock_price: u64,
    pub lock_publish: u64,
    pub lock_slot: u64,
    pub lock_posted_slot: u64,
    pub predicted: [u64; N],
    pub actual: [u64; POINTS],
    pub published: [u64; POINTS],
    pub executed: [u64; POINTS],
    pub slots: [u64; POINTS],
    pub posted_slots: [u64; POINTS],
}
const _: () = assert!(core::mem::size_of::<Series>() == 1152);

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
    fn invalid_reason(&self, prev: Option<(u64, u64)>, target: Option<u64>) -> u64 {
        if !self.valid || self.price == 0 || self.price > PRICE_CAP || self.publish == 0 {
            return INVALID_FEED;
        }
        if let Some((ts, slot)) = prev {
            if self.publish <= ts || self.posted_slot <= slot {
                return REPEATED;
            }
        }
        if self.now.abs_diff(self.publish) > TOLERANCE || self.posted_slot > self.slot {
            return STALE;
        }
        if let Some(t) = target {
            if self.publish.abs_diff(t) > TOLERANCE {
                return MISSED;
            }
        }
        0
    }
}

impl Round {
    pub fn lock(&mut self, predicted: [u64; N], obs: Observation) -> Result<(), u32> {
        if self.status != EMPTY || predicted.iter().any(|&p| p == 0 || p > PRICE_CAP) {
            return Err(10);
        }
        self.predicted = predicted;
        self.formula = FORMULA;
        self.score = NO_SCORE;
        self.locked_at = obs.now;
        self.t0 = obs.now + LEAD;
        self.lock_price = obs.price;
        self.lock_publish = obs.publish;
        self.lock_slot = obs.slot;
        self.lock_posted_slot = obs.posted_slot;
        self.reason = obs.invalid_reason(None, None);
        self.status = if self.reason == 0 { LOCKED } else { VOID };
        Ok(())
    }

    pub fn sample(&mut self, i: usize, obs: Observation) -> Result<(), u32> {
        if self.status != LOCKED || i >= POINTS || self.accepted != i as u64 || self.formula != FORMULA {
            return Err(11);
        }
        let target = self.t0 + STEP * i as u64;
        // An early instruction cannot choose a price or invalidate a future checkpoint.
        if obs.now + TOLERANCE < target {
            return Err(12);
        }
        let prev = if i == 0 {
            (self.lock_publish, self.lock_posted_slot)
        } else {
            (self.published[i-1], self.posted_slots[i-1])
        };
        // Preserve the first rejected observation for diagnostics, outside the accepted prefix.
        self.actual[i] = obs.price;
        self.published[i] = obs.publish;
        self.executed[i] = obs.now;
        self.slots[i] = obs.slot;
        self.posted_slots[i] = obs.posted_slot;
        self.reason = obs.invalid_reason(Some(prev), Some(target));
        if self.reason != 0 {
            self.status = VOID;
            return Ok(()); // returning an error would roll back the void!
        }
        self.accepted += 1;
        if i == N {
            // v1: equal-weight MAE across the five future samples. 5 bps mean
            // absolute error costs 100%. Truncate the penalty to 0.01 percent.
            let mut error = 0_u64;
            for k in 0..N {
                error += self.predicted[k].abs_diff(self.actual[k+1]);
            }
            // Saturate before multiplying. With the price cap above, both
            // branches are safe even with checked u64 arithmetic.
            self.score = if error * 400 >= self.lock_price {
                0
            } else {
                10_000 - (error * 4_000_000 / self.lock_price)
            };
            self.status = SCORED;
        }
        Ok(())
    }
}

#[path = "../relic/src/round.rs"]
mod round;

use round::*;
const CREATOR: [u8;32] = [1;32];
const SESSION: [u8;32] = [2;32];
const OTHER: [u8;32] = [3;32];

struct Recorded {
    center: u64,
    stroke: [u64;20],
    obs: [Observation;7],
    scores: [u64;6],
}

impl Recorded {
    fn captured(bytes: &[u8;496]) -> Self {
        let n = |i: usize| u64::from_le_bytes(bytes[i*8..i*8+8].try_into().unwrap());
        Self {
            center:n(0), stroke:core::array::from_fn(|i| n(1+i)),
            obs:core::array::from_fn(|i| {
                let j=21+i*5;
                Observation {now:n(j),slot:n(j+1),price:n(j+2),publish:n(j+3),posted_slot:n(j+4),valid:true}
            }),
            scores:core::array::from_fn(|i| n(56+i)),
        }
    }
    fn lock(&self) -> Relic {
        let mut r=Relic {tag:TAG,..Relic::default()};
        r.lock(CREATOR,SESSION,self.center,self.stroke,self.obs[0]).unwrap();
        assert_eq!((r.status,r.score,r.grade,r.t0),(LOCKED,NO_SCORE,0,self.obs[0].now+2));
        r
    }
}
fn run() -> Recorded { Recorded::captured(include_bytes!("../build/relic-1.bin")) }

#[test]
fn t0_rebases_the_exact_signed_drawing_on_real_btc_and_sol_receipts() {
    for (bytes,old,progress) in [
        (include_bytes!("../build/relic-187.bin"),2913,[9033,9048,8471,8266,8339]),
        (include_bytes!("../build/relic-189.bin"),5161,[6185,7009,7282,6816,6451]),
    ] {
        let tape=Recorded::captured(bytes);
        assert_eq!(tape.scores[5],old);
        assert_ne!(tape.center,tape.obs[0].price);
        assert_ne!(tape.obs[0].price,tape.obs[1].price);
        let mut r=tape.lock();
        for i in 0..=5 {
            r.sample(&SESSION,i,tape.obs[i+1]).unwrap();
            if i>0 {assert_eq!(r.score,progress[i-1]);}
        }
        assert_eq!(r.formula,3);
        assert_eq!(r.grade,if old==2913 {3} else {2});
        assert_eq!(r.stroke,tape.stroke);
    }
}

#[test]
fn signing_drift_cannot_change_a_flat_prediction() {
    let mut tape=Recorded::captured(include_bytes!("../build/relic-187.bin"));
    let mut scores=Vec::new();
    for center in [tape.center,tape.obs[0].price,tape.obs[1].price] {
        tape.center=center;
        tape.stroke=[center;20];
        let mut r=tape.lock();
        for i in 0..6 {r.sample(&SESSION,i,tape.obs[i+1]).unwrap();}
        scores.push(r.score);
    }
    assert_eq!(scores,[8172;3]);
}

#[test]
fn replay_captured_er_progress_and_final_grade() {
    let tape=run();
    let mut r=tape.lock();
    assert_eq!((r.formula,r.threshold),(3,12));
    // A round locked under v2 just before an upgrade can finish under v2.
    r.formula=2;
    for i in 0..6 {
        r.sample(&SESSION,i,tape.obs[1+i]).unwrap();
        assert_eq!(r.accepted,i as u64 + 1);
        assert_eq!(r.score,tape.scores[i]);
        if i<5 { assert_eq!((r.status,r.grade),(LOCKED,0)); }
    }
    assert_eq!((r.status,r.score,r.grade),(SCORED,1411,1));
}

#[test]
fn recorded_plus_three_seconds_is_terminal_void_even_for_permissionless_cleanup() {
    let tape=Recorded::captured(include_bytes!("../build/relic-2.bin"));
    let mut r=tape.lock();
    assert_eq!(tape.obs[1].publish,r.t0+3);
    r.sample(&OTHER,0,tape.obs[1]).unwrap();
    assert_eq!((r.status,r.score,r.grade,r.accepted,r.reason),(VOID,NO_SCORE,0,0,MISSED));
    assert!(r.sample(&SESSION,0,tape.obs[1]).is_err());
    assert!(r.transfer(&CREATOR,OTHER,0).is_err());
    assert!(r.lock(CREATOR,SESSION,tape.center,tape.stroke,tape.obs[0]).is_err());
}

#[test]
fn cannot_relock_skip_replay_or_override_the_session() {
    let t=run();
    let mut r=t.lock();
    assert!(r.lock(OTHER,SESSION,t.center,t.stroke,t.obs[0]).is_err());
    assert!(r.sample(&SESSION,1,t.obs[2]).is_err());
    assert!(r.sample(&SESSION,0,t.obs[0]).is_err());
    assert!(r.sample(&CREATOR,0,t.obs[1]).is_err());
    assert!(r.sample(&OTHER,0,t.obs[1]).is_err());
    assert!(r.transfer(&CREATOR,OTHER,0).is_err());
    r.sample(&SESSION,0,t.obs[1]).unwrap();
    assert!(r.sample(&SESSION,0,t.obs[1]).is_err());
    assert_eq!((r.accepted,r.score),(1,NO_SCORE));
    assert_eq!(r.stroke,t.stroke);
}

#[test]
fn stale_and_repeated_observations_erase_partial_score() {
    let t=run();
    for reason in [INVALID_FEED,REPEATED,STALE] {
        let mut r=t.lock();
        for i in 0..2 { r.sample(&SESSION,i,t.obs[1+i]).unwrap(); }
        assert_eq!(r.score,8934);
        let mut obs=t.obs[3];
        match reason {
            INVALID_FEED => obs.valid=false,
            REPEATED => obs=Observation{now:obs.now,slot:obs.slot,..t.obs[2]},
            STALE => obs.now+=2,
            _=>unreachable!()
        }
        r.sample(&SESSION,2,obs).unwrap();
        assert_eq!((r.status,r.reason,r.accepted,r.score,r.grade),(VOID,reason,2,NO_SCORE,0));
        assert!(r.sample(&SESSION,2,t.obs[3]).is_err());
    }
}

#[test]
fn owner_only_and_sequence_bound_even_after_round_trip() {
    let t=run();
    let mut r=t.lock();
    for i in 0..6 {r.sample(&SESSION,i,t.obs[i+1]).unwrap();}
    let initial=(r.actual,r.stroke,r.published,r.score,r.grade,r.creator);
    assert!(r.transfer(&SESSION,OTHER,0).is_err());
    assert!(r.transfer(&OTHER,CREATOR,0).is_err());
    assert!(r.transfer(&CREATOR,SESSION,0).is_err());
    assert!(r.transfer(&CREATOR,CREATOR,0).is_err());
    assert!(r.transfer(&CREATOR,[0;32],0).is_err());
    r.transfer(&CREATOR,OTHER,0).unwrap();
    assert!(r.transfer(&CREATOR,OTHER,1).is_err());
    r.transfer(&OTHER,CREATOR,1).unwrap();
    assert!(r.transfer(&CREATOR,OTHER,0).is_err());
    assert_eq!(r.transfers,2);
    assert_eq!(initial,(r.actual,r.stroke,r.published,r.score,r.grade,r.creator));
}

#[test]
fn threshold_is_always_twelve_bps_of_t0() {
    // Formula boundary arithmetic only. No generated feed data.
    for scale in [1,100,10000,1_000_000_000] {
        let reference=10_000*scale;
        assert_eq!(accuracy(0,reference,5),10_000);
        assert_eq!(accuracy(30*scale,reference,5),5_000);
        assert_eq!(accuracy(60*scale,reference,5),0);
        assert_eq!(accuracy(61*scale,reference,5),0);
        assert_eq!(accuracy(6*scale,reference,1),5_000);
    }
    let t=run();
    let mut r=t.lock();
    // Rescaling the signed numerator and denominator preserves the drawing.
    r.center*=2;
    for p in &mut r.stroke {*p*=2;}
    for i in 0..6 {r.sample(&SESSION,i,t.obs[i+1]).unwrap();}
    assert_eq!(r.score,5611);
}

#[test]
fn large_btc_quotes_do_not_overflow_scaled_error() {
    let btc=100_000_000_000_000u128.pow(2);
    assert_eq!(accuracy(btc*30/10_000,btc,5),5000);
    assert_eq!(accuracy(btc*60/10_000-1,btc,5),1);
    assert_eq!(accuracy(btc*60/10_000,btc,5),0);
    assert_eq!(accuracy(btc*5,btc,5),0);
}

#[test]
fn timing_annotations_are_bounded_versioned_and_never_part_of_scoring() {
    let t=run();
    let mut r=t.lock();
    assert!(r.annotate(&SESSION,1,&[120;7]).is_err());
    for i in 0..6 {r.sample(&SESSION,i,t.obs[i+1]).unwrap();}
    let initial=(r.actual,r.stroke,r.published,r.score,r.grade,r.creator);
    assert!(r.annotate(&OTHER,1,&[120;7]).is_err());
    assert!(r.annotate(&SESSION,1,&[60_001;7]).is_err());
    assert!(r.annotate(&SESSION,1,&[120;6]).is_err());
    r.annotate(&SESSION,1,&[120;7]).unwrap();
    r.committed_version=1;
    assert!(r.annotate(&SESSION,1,&[150;7]).is_err());
    r.transfer(&CREATOR,OTHER,0).unwrap();
    assert!(r.annotate(&OTHER,2,&[120]).is_err());
    assert!(r.annotate(&CREATOR,3,&[120]).is_err());
    r.annotate(&CREATOR,2,&[134]).unwrap();
    assert_eq!(r.round_ms,[120;7]);
    assert_eq!(r.transfer_ms[0],134);
    assert_eq!(initial,(r.actual,r.stroke,r.published,r.score,r.grade,r.creator));
}

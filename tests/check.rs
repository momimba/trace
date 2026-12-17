// Regression checks on the exact Rust state machine. All readings here are
// decoded from a stored live MagicBlock EU probe. Never inject test data on ER.
#[path = "../program/src/round.rs"]
mod round;
use round::*;

fn observations() -> Vec<Observation> {
    let source = std::fs::read("build/test-readings.bin").unwrap();
    source.chunks_exact(174).map(|row| {
        let u64_at = |i| u64::from_le_bytes(row[i..i+8].try_into().unwrap());
        Observation { now:u64_at(134+32), slot:u64_at(134), price:u64_at(73),
                      publish:u64_at(93), posted_slot:u64_at(125), valid:true }
    }).collect()
}

fn locked(readings: &[Observation]) -> Round {
    let mut r = Round::default();
    r.lock([readings[0].price;N],readings[0]).unwrap();
    assert_eq!(r.status,LOCKED);
    assert_eq!(r.score,NO_SCORE);
    assert_eq!(r.t0,readings[0].now+3);
    r
}

#[test]
fn locks_are_final_and_ticks_must_be_sequential() {
    let f=observations();
    let mut r=locked(&f);
    assert_eq!(r.lock([f[1].price;N],f[1]),Err(10));
    assert_eq!(r.predicted,[f[0].price;N]);
    assert_eq!(r.sample(0,f[2]),Err(12));
    assert_eq!(r.sample(1,f[15]),Err(11));
    assert_eq!(r.accepted,0);
    r.sample(0,f[6]).unwrap();
    assert_eq!(r.sample(0,f[8]),Err(11));
    assert_eq!(r.accepted,1);
}

#[test]
fn both_one_second_edges_are_inclusive() {
    let f=observations();
    for (index,offset) in [(4,-1i64),(8,1i64)] {
        let mut r=locked(&f);
        assert_eq!(f[index].publish as i64-r.t0 as i64,offset);
        r.sample(0,f[index]).unwrap();
        assert_eq!(r.status,LOCKED);
        assert_eq!(r.accepted,1);
    }
}

#[test]
fn late_published_update_permanently_voids() {
    let f=observations();
    let mut r=locked(&f);
    assert_eq!(f[11].publish,r.t0+2);
    r.sample(0,f[11]).unwrap();
    assert_eq!((r.status,r.reason,r.score,r.accepted),(VOID,MISSED,NO_SCORE,0));
    assert_eq!(r.published[0],f[11].publish);
    assert_eq!(r.sample(0,f[6]),Err(11)); // No backfill after a void.
    assert_eq!(r.lock([f[15].price;N],f[15]),Err(10));
}

#[test]
fn newer_slot_with_same_publish_time_is_rejected() {
    let f=observations();
    let mut r=locked(&f);
    r.sample(0,f[6]).unwrap();
    assert_eq!(f[6].publish,f[7].publish);
    assert!(f[7].posted_slot>f[6].posted_slot);
    // Evaluate the repeated real feed update against the next observed clock.
    r.sample(1,Observation{now:f[15].now,slot:f[15].slot,..f[7]}).unwrap();
    assert_eq!((r.status,r.reason,r.accepted,r.score),(VOID,REPEATED,1,NO_SCORE));
}

#[test]
fn stale_even_if_newer_is_void() {
    let f=observations();
    let mut r=locked(&f);
    r.sample(0,f[6]).unwrap();
    r.sample(1,Observation{now:f[15].now,slot:f[15].slot,..f[11]}).unwrap();
    assert_eq!((r.status,r.reason,r.score),(VOID,STALE,NO_SCORE));
}

#[test]
fn equal_prices_on_distinct_updates_are_allowed() {
    let f=observations();
    let mut r=Round::default();
    r.lock([f[4].price;N],f[4]).unwrap();
    assert_eq!(f[4].price,f[8].price);
    assert!(f[4].publish<f[8].publish);
    r.sample(0,f[8]).unwrap();
    assert_eq!((r.status,r.accepted),(LOCKED,1));
}

#![no_std]

mod round;

use core::mem::{align_of, size_of};
use ephemeral_rollups_pinocchio::{instruction::delegate_account, types::DelegateConfig, ID as DLP};
use pinocchio::{
    cpi::{Seed, Signer}, error::ProgramError, no_allocator, nostd_panic_handler,
    program_entrypoint, syscalls::{sol_log_, sol_log_64_}, sysvars::clock::Clock,
    AccountView, Address, ProgramResult,
};
use pinocchio_system::instructions::CreateAccount;
use round::*;

program_entrypoint!(process, 9);
no_allocator!();
nostd_panic_handler!();

const ORACLE: Address = Address::from_str_const("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
const SOL_USD: Address = Address::from_str_const("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu");
const TAG: [u8; 8] = *b"DRAWv001";
const SEED: &[u8] = b"draw";

fn log(label: &'static [u8], a: u64, b: u64, c: u64, d: u64, e: u64) {
    // SAFETY: the string literal is valid for label.len() bytes.
    unsafe {
        sol_log_(label.as_ptr(), label.len() as u64);
        sol_log_64_(a, b, c, d, e);
    }
}

fn read_u64(bytes: &[u8], start: usize) -> u64 {
    u64::from_le_bytes(bytes[start..start+8].try_into().unwrap())
}

fn observation(feed: &AccountView, clock: &AccountView) -> Result<Observation, ProgramError> {
    if feed.address() != &SOL_USD || feed.is_writable() {
        return Err(ProgramError::InvalidArgument);
    }
    let clock = Clock::from_account_view(clock)?;
    let bytes = feed.try_borrow()?;
    // MagicBlock's PriceUpdateV2-compatible account. The price scale for
    // Lazer 6 is -8 from the feed list, not the account's +8 field.
    let valid = feed.owned_by(&ORACLE)
        && bytes.len() == 134
        && bytes[..8] == [0xea, 0xa1, 0x0e, 0x24, 0xac, 0xef, 0x0f, 0xe8]
        && bytes[40] == 1
        && &bytes[41..73] == SOL_USD.as_ref();
    Ok(Observation {
        now: clock.unix_timestamp as u64, slot: clock.slot, valid,
        price: if valid {read_u64(&bytes,73)} else {0},
        publish: if valid {read_u64(&bytes,93)} else {0},
        posted_slot: if valid {read_u64(&bytes,125)} else {0},
    })
}

fn series(bytes: &mut [u8]) -> Result<&mut Series, ProgramError> {
    if bytes.len() != size_of::<Series>() || bytes.as_ptr().align_offset(align_of::<Series>()) != 0 {
        return Err(ProgramError::InvalidAccountData);
    }
    // SAFETY: exact size and alignment checked, exclusive account borrow,
    // repr(C) fields consist solely of byte arrays and u64s, all bit patterns valid.
    Ok(unsafe { &mut *bytes.as_mut_ptr().cast::<Series>() })
}

// A fresh series PDA is created and delegated atomically on Solana devnet.
// Exactly three append-only rounds fit in it. The signer cannot reset a lock.
#[inline(never)]
fn initialize(id: &Address, accounts: &[AccountView], nonce: &[u8]) -> ProgramResult {
    let [payer,state,program,buffer,record,metadata,dlp,system,validator] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !payer.is_signer() || program.address() != id || dlp.address() != &DLP
        || system.address() != &pinocchio_system::ID || nonce.len() != 8 {
        return Err(ProgramError::InvalidArgument);
    }
    let seeds: &[&[u8]] = &[SEED, payer.address().as_ref(), nonce];
    let (address, bump) = Address::find_program_address(seeds, id);
    if state.address() != &address { return Err(ProgramError::InvalidSeeds); }
    let bump_bytes = [bump];
    let signing_seeds = [Seed::from(SEED), Seed::from(payer.address().as_ref()),
                         Seed::from(nonce), Seed::from(&bump_bytes)];
    CreateAccount::with_minimum_balance(payer, state, size_of::<Series>() as u64, id, None)?
        .invoke_signed(&[Signer::from(&signing_seeds)])?;
    {
        let mut bytes = state.try_borrow_mut()?;
        let s = series(&mut bytes)?;
        s.tag = TAG;
        s.authority = payer.address().to_bytes();
        s.nonce.copy_from_slice(nonce);
    }
    delegate_account(
        &[payer,state,program,buffer,record,metadata,system], seeds, bump,
        DelegateConfig { validator: Some(*validator.address()), commit_frequency_ms: u32::MAX },
    )?;
    log(b"DELEGATED | bytes, version, lead, interval, tolerance",size_of::<Series>() as u64,FORMULA,LEAD,STEP,TOLERANCE);
    Ok(())
}

#[inline(never)]
fn play(id: &Address, accounts: &[AccountView], data: &[u8]) -> ProgramResult {
    let [player,state,feed,clock] = accounts else {return Err(ProgramError::NotEnoughAccountKeys)};
    if !player.is_signer() || !state.is_writable() || !state.owned_by(id) || data.len() < 2 {
        return Err(ProgramError::InvalidArgument);
    }
    let mut bytes = state.try_borrow_mut()?;
    let s = series(&mut bytes)?;
    if s.tag != TAG || &s.authority != player.address().as_array() {
        return Err(ProgramError::InvalidAccountData);
    }
    let index = data[1] as usize;
    if index >= s.rounds.len() || (index > 0 && !matches!(s.rounds[index-1].status, SCORED | VOID)) {
        return Err(ProgramError::Custom(13));
    }
    let round = &mut s.rounds[index];
    let obs = observation(feed,clock)?;
    match data[0] {
        1 if data.len() == 42 => {
            let mut predicted = [0;N];
            for (i,p) in predicted.iter_mut().enumerate() { *p = read_u64(data,2+i*8); }
            round.lock(predicted,obs).map_err(ProgramError::Custom)?;
            log(b"LOCK | round, clock, T0, anchor, formula",index as u64,obs.now,round.t0,obs.price,round.formula);
            log(b"PREDICTION | +4,+8,+12,+16,+20",predicted[0],predicted[1],predicted[2],predicted[3],predicted[4]);
        }
        2 if data.len() == 3 => {
            let i = data[2] as usize;
            round.sample(i,obs).map_err(ProgramError::Custom)?;
            log(b"SAMPLE | round, checkpoint, target, publish, actual",index as u64,i as u64,
                round.t0 + STEP * i as u64,obs.publish,obs.price);
        }
        _ => return Err(ProgramError::InvalidInstructionData),
    }
    log(b"ORACLE | clock, exec_slot, posted_slot, publish, raw",obs.now,obs.slot,obs.posted_slot,obs.publish,obs.price);
    if round.status == VOID {
        log(b"VOID | round, reason, accepted, clock, publish",index as u64,round.reason,round.accepted,obs.now,obs.publish);
    } else if round.status == SCORED {
        log(b"SCORE | round, formula, points, hundredths_pct, T0",index as u64,round.formula,N as u64,round.score,round.t0);
    }
    Ok(())
}

fn process(id: &Address, accounts: &[AccountView], data: &[u8]) -> ProgramResult {
    match data.split_first() {
        Some((0, nonce)) => initialize(id, accounts, nonce),
        Some(_) => play(id, accounts, data),
        None => Err(ProgramError::InvalidInstructionData),
    }
}

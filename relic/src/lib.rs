#![no_std]

mod authorization;
mod round;

use authorization::{verified_owner, Action};
use core::mem::{align_of, size_of};
use ephemeral_rollups_pinocchio::{instruction::delegate_account, types::DelegateConfig, ID as DLP};
use pinocchio::{
    cpi::{Seed, Signer}, error::ProgramError, no_allocator, nostd_panic_handler,
    program_entrypoint, syscalls::{sol_log_, sol_log_64_},
    sysvars::{clock::Clock, instructions::Instructions},
    AccountView, Address, ProgramResult,
};
use pinocchio_system::instructions::CreateAccount;
use round::*;

program_entrypoint!(process, 9);
no_allocator!();
nostd_panic_handler!();

const ORACLE: Address = Address::from_str_const("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
// MagicBlock pyth_lazer_list.json. Its USD exponent is -8. The account
// stores the positive decimal count, which must agree with this pinned scale.
// The signed account meta selects the market. No client-supplied ticker or
// price can override this binding on lock or on any later sample.
const FEEDS: [(Address, u64); 4] = [
    (Address::from_str_const("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu"), 6),   // SOL
    (Address::from_str_const("71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr"), 1),   // BTC
    (Address::from_str_const("5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG"), 2),   // ETH
    (Address::from_str_const("CxEkVoCUwSAprvAhdWRPH63JeioQVNDtyZYEMRXuLu6x"), 110), // HYPE
];
const SEED: &[u8] = b"relic";
const ED25519: Address = Address::from_str_const("Ed25519SigVerify111111111111111111111111111");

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

fn observation(feed: &AccountView, clock: &AccountView) -> Result<(u64, Observation), ProgramError> {
    let (_, asset_id) = FEEDS.iter().find(|f| &f.0 == feed.address())
        .ok_or(ProgramError::InvalidArgument)?;
    if feed.is_writable() {
        return Err(ProgramError::InvalidArgument);
    }
    let clock = Clock::from_account_view(clock)?;
    let bytes = feed.try_borrow()?;
    // PriceUpdateV3 adds an optional millisecond watermark after the same
    // verified prefix. Scoring still uses publish_time (seconds) and posted_slot.
    let valid = feed.owned_by(&ORACLE)
        && matches!(bytes.len(), 134 | 144)
        && bytes[..8] == [0xea, 0xa1, 0x0e, 0x24, 0xac, 0xef, 0x0f, 0xe8]
        && bytes[40] == 1
        && bytes[89..93] == 8_i32.to_le_bytes()
        && &bytes[41..73] == feed.address().as_ref();
    Ok((*asset_id, Observation {
        now: clock.unix_timestamp as u64, slot: clock.slot, valid,
        price: if valid {read_u64(&bytes,73)} else {0},
        publish: if valid {read_u64(&bytes,93)} else {0},
        posted_slot: if valid {read_u64(&bytes,125)} else {0},
    }))
}

fn relic(bytes: &mut [u8]) -> Result<&mut Relic, ProgramError> {
    if bytes.len() != size_of::<Relic>() || bytes.as_ptr().align_offset(align_of::<Relic>()) != 0 {
        return Err(ProgramError::InvalidAccountData);
    }
    // SAFETY: exact size and alignment checked, exclusive account borrow,
    // repr(C) fields consist solely of byte arrays and u64s, all bit patterns valid.
    Ok(unsafe { &mut *bytes.as_mut_ptr().cast::<Relic>() })
}

// Delegate one empty, single-use PDA per round. No reset or rewrite instruction.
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
    CreateAccount::with_minimum_balance(payer, state, size_of::<Relic>() as u64, id, None)?
        .invoke_signed(&[Signer::from(&signing_seeds)])?;
    {
        let mut bytes = state.try_borrow_mut()?;
        let s = relic(&mut bytes)?;
        s.tag = TAG;
        s.serial = read_u64(nonce, 0);
    }
    delegate_account(
        &[payer,state,program,buffer,record,metadata,system], seeds, bump,
        DelegateConfig { validator: Some(*validator.address()), commit_frequency_ms: u32::MAX },
    )?;
    log(b"DELEGATED | bytes, version, lead, interval, tolerance",size_of::<Relic>() as u64,FORMULA,LEAD,STEP,TOLERANCE);
    Ok(())
}

// Only accept a direct, two-instruction transaction. The first instruction
// must have verified the owner's signature before TRACE runs. The second
// must be TRACE itself, so no unrelated program can consume the approval via CPI.
#[inline(never)]
fn approved(id: &Address, signer: &AccountView, sysvar: &AccountView, now: u64,
            expires: u64, action: Action<'_>) -> Result<[u8;32], ProgramError> {
    let instructions = Instructions::try_from(sysvar)?;
    if instructions.num_instructions() != 2 || instructions.load_current_index() != 1
        || instructions.load_instruction_at(1)?.get_program_id() != id {
        return Err(ProgramError::InvalidInstructionData);
    }
    let proof = instructions.load_instruction_at(0)?;
    if proof.get_program_id() != &ED25519 || proof.num_account_metas() != 0 {
        return Err(ProgramError::InvalidInstructionData);
    }
    verified_owner(proof.get_instruction_data(), id.as_array(), signer.address().as_array(),
                   now, expires, action).ok_or(ProgramError::MissingRequiredSignature)
}

#[inline(never)]
fn play(id: &Address, accounts: &[AccountView], data: &[u8]) -> ProgramResult {
    let [signer,state,feed,clock,extra @ ..] = accounts else {return Err(ProgramError::NotEnoughAccountKeys)};
    if !signer.is_signer() || !state.is_writable() || !state.owned_by(id) {
        return Err(ProgramError::InvalidArgument);
    }
    let mut bytes = state.try_borrow_mut()?;
    let r = relic(&mut bytes)?;
    if r.tag != TAG { return Err(ProgramError::InvalidAccountData); }
    let (asset_id, obs) = observation(feed,clock)?;
    match (data[0], data.len(), extra) {
        (1, 201, []) | (5, 209, [_]) => {
            let owner = if let [sysvar] = extra {
                approved(id, signer, sysvar, obs.now, read_u64(data,201), Action::Lock)?
            } else { signer.address().to_bytes() };
            let session = data[1..33].try_into().unwrap();
            let center = read_u64(data,33);
            let mut stroke = [0;20];
            for (i,p) in stroke.iter_mut().enumerate() { *p = read_u64(data,41+i*8); }
            r.lock(owner,session,center,stroke,obs).map_err(ProgramError::Custom)?;
            r.asset_id = asset_id;
            log(b"LOCK | serial, ER clock, T0, lock_quote, threshold_bps",r.serial,obs.now,r.t0,r.lock_price,ZERO_BPS);
            log(b"PREDICTION | +4,+8,+12,+16,+20",stroke[3],stroke[7],stroke[11],stroke[15],stroke[19]);
        }
        (2, 2, []) => {
            if asset_id != r.asset_id { return Err(ProgramError::InvalidArgument); }
            let i = data[1] as usize;
            r.sample(signer.address().as_array(),i,obs).map_err(ProgramError::Custom)?;
            log(b"SAMPLE | serial, checkpoint, target, publish, actual",r.serial,i as u64,
                r.t0 + STEP * i as u64,obs.publish,obs.price);
        }
        _ => return Err(ProgramError::InvalidInstructionData),
    }
    log(b"ORACLE | clock, exec_slot, posted_slot, publish, raw",obs.now,obs.slot,obs.posted_slot,obs.publish,obs.price);
    if r.status == VOID {
        log(b"VOID | serial, reason, accepted, clock, publish",r.serial,r.reason,r.accepted,obs.now,obs.publish);
    } else if r.status == SCORED {
        log(b"SCORE | serial, grade, points, hundredths_pct, T0",r.serial,r.grade,5,r.score,r.t0);
    } else if r.accepted > 1 {
        log(b"PROGRESS | serial, formula, points, hundredths_pct, T0",r.serial,r.formula,r.accepted-1,r.score,r.t0);
    }
    Ok(())
}

#[inline(never)]
fn transfer(id: &Address, accounts: &[AccountView], data: &[u8]) -> ProgramResult {
    let [signer,state,receiver,extra @ ..] = accounts else {return Err(ProgramError::NotEnoughAccountKeys)};
    if !signer.is_signer() || !state.is_writable() || !state.owned_by(id)
        || receiver.address() == state.address() {
        return Err(ProgramError::InvalidArgument);
    }
    let mut bytes = state.try_borrow_mut()?;
    let r = relic(&mut bytes)?;
    if r.tag != TAG { return Err(ProgramError::InvalidAccountData); }
    let owner = match (data[0], data.len(), extra) {
        (3, 9, []) => signer.address().to_bytes(),
        (6, 17, [clock,sysvar]) => approved(id, signer, sysvar,
            Clock::from_account_view(clock)?.unix_timestamp as u64, read_u64(data,9),
            Action::Transfer { relic: state.address().as_array(), serial: r.serial,
                               receiver: receiver.address().as_array(), sequence: read_u64(data,1) })?,
        _ => return Err(ProgramError::InvalidInstructionData),
    };
    r.transfer(&owner,receiver.address().to_bytes(),read_u64(data,1))
        .map_err(ProgramError::Custom)?;
    // For a message-approved transfer this is the one-time relay key.
    r.transfer_signer = signer.address().to_bytes();
    log(b"TRANSFER | serial, sequence, grade, hundredths_pct, T0",r.serial,r.transfers,r.grade,r.score,r.t0);
    Ok(())
}

// An explicit snapshot is separate from scoring and transfers. A failed
// base-chain commit must never roll back a checkpoint or an ownership change.
// Only bounded, signed timing annotations may be added at snapshot time.
// No caller can rewrite the scoring payload or repeatedly charge a version.
#[inline(never)]
fn commit(id: &Address, accounts: &[AccountView], timings: &[u8]) -> ProgramResult {
    use ephemeral_rollups_pinocchio::{consts::{MAGIC_CONTEXT_ID,MAGIC_PROGRAM_ID},instruction::commit_accounts};
    let [payer,state,context,magic] = accounts else {return Err(ProgramError::NotEnoughAccountKeys)};
    if !payer.is_signer() || !state.is_writable() || !state.owned_by(id)
        || context.address() != &MAGIC_CONTEXT_ID || magic.address() != &MAGIC_PROGRAM_ID {
        return Err(ProgramError::InvalidArgument);
    }
    {
        let mut bytes = state.try_borrow_mut()?;
        let r = relic(&mut bytes)?;
        if r.tag != TAG || r.status != SCORED || r.committed_version > r.transfers {
            return Err(ProgramError::Custom(15));
        }
        if !timings.is_empty() {
            if !matches!(timings.len(), 16 | 64) { return Err(ProgramError::InvalidInstructionData); }
            let mut values = [0; 7];
            let n = timings.len() / 8 - 1;
            for (i, ms) in values[..n].iter_mut().enumerate() {
                *ms = read_u64(timings, (i+1)*8);
            }
            r.annotate(payer.address().as_array(), read_u64(timings,0), &values[..n])
                .map_err(ProgramError::Custom)?;
        }
        r.committed_version = r.transfers + 1;
        log(b"COMMIT | serial, version, grade, hundredths_pct, T0",
            r.serial,r.committed_version,r.grade,r.score,r.t0);
    }
    commit_accounts(payer,&accounts[1..2],context,magic,None,None)
}

fn process(id: &Address, accounts: &[AccountView], data: &[u8]) -> ProgramResult {
    match data.split_first() {
        Some((0, nonce)) => initialize(id, accounts, nonce),
        Some((1 | 2 | 5, _)) => play(id, accounts, data),
        Some((3 | 6, _)) => transfer(id, accounts, data),
        Some((4, timings)) => commit(id, accounts, timings),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

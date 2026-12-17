//! A wallet signs readable UTF-8. The runtime verifies Ed25519, and TRACE
//! matches the *entire* verified message to the requested authority here.
type Key = [u8; 32];

pub enum Action<'a> {
    Lock,
    Transfer { relic: &'a Key, serial: u64, receiver: &'a Key, sequence: u64 },
}

// Match fields without allocating or accepting alternative key/number encodings.
struct Text<'a>(&'a [u8]);

impl Text<'_> {
    fn take(&mut self, field: &[u8]) -> Option<()> {
        self.0 = self.0.strip_prefix(field)?;
        Some(())
    }

    #[inline(never)]
    fn key(&mut self, address: &Key) -> Option<()> {
        let mut buf = [0; 44];
        let len = five8::encode_32(address, &mut buf);
        self.take(&buf[..len as usize])
    }

    fn number(&mut self, mut value: u64) -> Option<()> {
        let mut buf = [0; 20];
        let mut i = buf.len();
        loop {
            i -= 1;
            buf[i] = b'0' + (value % 10) as u8;
            value /= 10;
            if value == 0 { break; }
        }
        self.take(&buf[i..])
    }
}

#[inline(never)]
pub fn verified_owner(ed: &[u8], program: &Key, signer: &Key, now: u64,
                      expires: u64, action: Action<'_>) -> Option<Key> {
    // Exactly one signature, public key at 16, signature at 48, text at 112.
    // All three offsets MUST reference this same Ed25519 instruction (0xffff).
    // Never inspect a copy of the message outside the verified byte range.
    if ed.len() < 112 || ed[..12] != [1,0,48,0,255,255,16,0,255,255,112,0]
        || ed[14..16] != [255,255] || u16::from_le_bytes([ed[12],ed[13]]) as usize != ed.len()-112 {
        return None;
    }
    let owner: Key = ed[16..48].try_into().ok()?;
    let ttl = match action { Action::Lock => 900, Action::Transfer {..} => 120 };
    if &owner == signer || owner == [0;32] || expires <= now || expires - now > ttl {
        return None;
    }
    let mut text = Text(&ed[112..]);
    text.take(b"TRACE | Solana devnet | MagicBlock EU | v1\n")?;
    match action {
        Action::Lock => {
            text.take(b"Allow this session to lock predictions and assign checkpoint keys for 15 minutes. No transfers.\nSession: ")?;
        }
        Action::Transfer { relic, serial, receiver, sequence } => {
            text.take(b"Transfer Relic #")?;
            text.number(serial)?;
            text.take(b" to:\n")?;
            text.key(receiver)?;
            text.take(b"\nRelic: ")?;
            text.key(relic)?;
            text.take(b"\nSequence: ")?;
            text.number(sequence)?;
            text.take(b"\nRelay: ")?;
        }
    }
    text.key(signer)?;
    text.take(b"\nOwner: ")?;
    text.key(&owner)?;
    text.take(b"\nProgram: ")?;
    text.key(program)?;
    text.take(b"\nExpires (Unix): ")?;
    text.number(expires)?;
    text.0.is_empty().then_some(owner)
}

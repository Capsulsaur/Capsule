use super::*;

fn purpose() -> SealPurpose {
    SealPurpose::AccountIdentity {
        user_id: Uuid::from_u128(1),
    }
}

#[test]
fn seal_open_round_trip() {
    let mk = MasterKey::generate();
    let secret = b"device signing key seeds";
    let blob = mk.seal(purpose(), secret);
    assert_ne!(&blob[12..], secret, "ciphertext must not equal plaintext");
    assert_eq!(mk.open(purpose(), &blob).unwrap(), secret);
}

#[test]
fn open_rejects_wrong_key_and_tamper() {
    let mk = MasterKey::generate();
    let blob = mk.seal(purpose(), b"x");
    assert!(MasterKey::generate().open(purpose(), &blob).is_err());

    let mut t = blob.clone();
    *t.last_mut().unwrap() ^= 0x01;
    assert!(mk.open(purpose(), &t).is_err());
}

#[test]
fn default_album_id_is_deterministic_per_master() {
    let mk = MasterKey::from_bytes([5u8; 32]);
    let id1 = mk.derive_default_album_id();
    let id2 = MasterKey::from_bytes([5u8; 32]).derive_default_album_id();
    assert_eq!(
        id1, id2,
        "same master must recompute the same default album id"
    );
    // Different master → different id.
    assert_ne!(
        id1,
        MasterKey::from_bytes([6u8; 32]).derive_default_album_id()
    );
    // It is a well-formed v8 UUID.
    assert_eq!(id1.get_version(), Some(uuid::Version::Custom));
}

#[test]
fn seal_uses_fresh_nonce() {
    let mk = MasterKey::generate();
    assert_ne!(mk.seal(purpose(), b"same"), mk.seal(purpose(), b"same"));
}

/// A blob opens only under the purpose and the id it was sealed for.
#[test]
fn a_seal_opens_only_for_its_own_purpose_and_context() {
    let mk = MasterKey::generate();
    let (a, b) = (Uuid::from_u128(1), Uuid::from_u128(2));
    let purposes = |id| {
        [
            SealPurpose::AccountIdentity { user_id: id },
            SealPurpose::IdentityEscrow { user_id: id },
            SealPurpose::DeviceSigning { device_id: id },
            SealPurpose::DeviceEncryption { device_id: id },
            SealPurpose::DeviceSignerSeed { device_id: id },
            SealPurpose::AlbumStore { device_id: id },
            SealPurpose::AlbumEscrow { album_id: id },
            SealPurpose::DropKey { link_id: id },
        ]
    };
    let all: Vec<SealPurpose> = [purposes(a), purposes(b)].concat();
    for sealed_for in &all {
        let blob = mk.seal(*sealed_for, b"secret");
        for opened_as in &all {
            assert_eq!(
                mk.open(*opened_as, &blob).is_ok(),
                sealed_for == opened_as,
                "{sealed_for:?} opened as {opened_as:?}"
            );
        }
    }
}

/// The associated data is authenticated, and the sealing key is a subkey, never the master key.
#[test]
fn the_associated_data_authenticates_the_purpose_and_context() {
    let mk = MasterKey::from_bytes([7; 32]);
    let blob = mk.seal(purpose(), b"secret");
    let (nonce, ct) = blob.split_at(NONCE_LEN);
    let sealed_under = |cipher: Aes256Gcm, aad: &[u8]| {
        cipher
            .decrypt(Nonce::from_slice(nonce), Payload { msg: ct, aad })
            .is_ok()
    };
    assert!(sealed_under(mk.cipher(purpose()), &purpose().aad()));
    assert!(!sealed_under(mk.cipher(purpose()), b""));
    let bare = Aes256Gcm::new(Key::<Aes256Gcm>::from_slice(mk.as_bytes()));
    assert!(!sealed_under(bare, &purpose().aad()));
}

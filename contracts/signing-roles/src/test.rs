#![cfg(test)]
extern crate std;

use super::*;
use ed25519_dalek::{Signer as _, SigningKey};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Deployer as _, Events as _, Ledger as _},
    xdr, Address, BytesN, Env, Event as _, Vec,
};

const T0: u64 = 1_762_560_000;

struct Setup<'a> {
    env: Env,
    client: SigningContractClient<'a>,
    sender: Address,
    /// Wallets of the people who end up signing.
    w: std::vec::Vec<Address>,
    /// Invite secrets, one per slot (the app emails these in the links).
    keys: std::vec::Vec<SigningKey>,
}

fn setup() -> Setup<'static> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(T0);
    let id = env.register(SigningContract, ());
    let client = SigningContractClient::new(&env, &id);
    let w = (0..6).map(|_| Address::generate(&env)).collect();
    let keys = (0..(MAX_SIGNERS as u8 + 1))
        .map(|i| SigningKey::from_bytes(&[100 + i; 32]))
        .collect();
    Setup {
        sender: Address::generate(&env),
        w,
        keys,
        client,
        env,
    }
}

fn h(env: &Env, n: u8) -> BytesN<32> {
    BytesN::from_array(env, &[n; 32])
}

/// `n` slots that are all Signers, with no witness bindings.
fn all_signers(env: &Env, n: usize) -> (Vec<Role>, Vec<Option<u32>>) {
    let mut roles = Vec::new(env);
    let mut targets = Vec::new(env);
    for _ in 0..n {
        roles.push_back(Role::Signer);
        targets.push_back(None);
    }
    (roles, targets)
}

/// Build roles from a short spec: "A" is an Approver, "S" a Signer and
/// "W<slot>" a Witness bound to that slot, e.g. ["A", "S", "W1"].
fn roles_of(env: &Env, spec: &[&str]) -> (Vec<Role>, Vec<Option<u32>>) {
    let mut roles = Vec::new(env);
    let mut targets = Vec::new(env);
    for item in spec {
        match &item[..1] {
            "A" => {
                roles.push_back(Role::Approver);
                targets.push_back(None);
            }
            "S" => {
                roles.push_back(Role::Signer);
                targets.push_back(None);
            }
            "W" => {
                roles.push_back(Role::Witness);
                targets.push_back(Some(item[1..].parse::<u32>().unwrap()));
            }
            _ => panic!("bad role spec"),
        }
    }
    (roles, targets)
}

impl Setup<'_> {
    fn invites(&self, n: usize) -> Vec<BytesN<32>> {
        let mut v = Vec::new(&self.env);
        for k in &self.keys[..n] {
            v.push_back(BytesN::from_array(&self.env, &k.verifying_key().to_bytes()));
        }
        v
    }

    fn create(&self, n: usize, in_order: bool) {
        let (roles, targets) = all_signers(&self.env, n);
        self.client.create(
            &self.sender,
            &h(&self.env, DOC),
            &h(&self.env, ORIGINAL),
            &self.invites(n),
            &roles,
            &targets,
            &in_order,
        );
    }

    /// Create with roles from a `roles_of` spec; one slot per entry.
    fn try_create_roles(&self, spec: &[&str], in_order: bool) -> Result<(), Error> {
        let (roles, targets) = roles_of(&self.env, spec);
        self.try_create_with(&roles, &targets, spec.len(), in_order)
    }

    /// Create with explicit roles and bindings, and `n` invite keys.
    fn try_create_with(
        &self,
        roles: &Vec<Role>,
        targets: &Vec<Option<u32>>,
        n: usize,
        in_order: bool,
    ) -> Result<(), Error> {
        match self.client.try_create(
            &self.sender,
            &h(&self.env, DOC),
            &h(&self.env, ORIGINAL),
            &self.invites(n),
            roles,
            targets,
            &in_order,
        ) {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(_)) => panic!("host error"),
        }
    }

    /// What the invitee's browser does: sign the contract's message with the
    /// invite secret from their link.
    fn proof(&self, key: &SigningKey, slot: u32, wallet: &Address) -> BytesN<64> {
        let msg = self
            .client
            .invite_message(&h(&self.env, DOC), &slot, wallet);
        let bytes: std::vec::Vec<u8> = msg.iter().collect();
        BytesN::from_array(&self.env, &key.sign(&bytes).to_bytes())
    }

    /// Same as `proof`, for any document id.
    fn proof_for(&self, doc: u8, key: &SigningKey, slot: u32, wallet: &Address) -> BytesN<64> {
        let msg = self
            .client
            .invite_message(&h(&self.env, doc), &slot, wallet);
        let bytes: std::vec::Vec<u8> = msg.iter().collect();
        BytesN::from_array(&self.env, &key.sign(&bytes).to_bytes())
    }

    /// Create another document with its own id and original fingerprint.
    fn create_doc(&self, doc: u8, original: u8, n: usize, in_order: bool) {
        let (roles, targets) = all_signers(&self.env, n);
        self.client.create(
            &self.sender,
            &h(&self.env, doc),
            &h(&self.env, original),
            &self.invites(n),
            &roles,
            &targets,
            &in_order,
        );
    }

    fn try_decline(&self, slot: u32) -> Result<(), Error> {
        let wallet = &self.w[slot as usize];
        let proof = self.proof(&self.keys[slot as usize], slot, wallet);
        match self
            .client
            .try_decline(wallet, &h(&self.env, DOC), &slot, &proof)
        {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(_)) => panic!("host error"),
        }
    }

    fn sign(&self, slot: u32, final_hash: Option<u8>) {
        let wallet = &self.w[slot as usize];
        let proof = self.proof(&self.keys[slot as usize], slot, wallet);
        self.client.sign(
            wallet,
            &h(&self.env, DOC),
            &slot,
            &proof,
            &h(&self.env, IMG + slot as u8),
            &final_hash.map(|n| h(&self.env, n)),
        );
    }

    fn create_roles(&self, spec: &[&str], in_order: bool) {
        self.try_create_roles(spec, in_order).unwrap();
    }

    fn approve(&self, slot: u32) {
        let wallet = &self.w[slot as usize];
        let proof = self.proof(&self.keys[slot as usize], slot, wallet);
        self.client
            .approve(wallet, &h(&self.env, DOC), &slot, &proof);
    }

    fn try_approve(&self, slot: u32) -> Result<(), Error> {
        let wallet = &self.w[slot as usize];
        let proof = self.proof(&self.keys[slot as usize], slot, wallet);
        match self
            .client
            .try_approve(wallet, &h(&self.env, DOC), &slot, &proof)
        {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(_)) => panic!("host error"),
        }
    }

    fn try_sign(&self, slot: u32, final_hash: Option<u8>) -> Result<(), Error> {
        let wallet = &self.w[slot as usize];
        let proof = self.proof(&self.keys[slot as usize], slot, wallet);
        match self.client.try_sign(
            wallet,
            &h(&self.env, DOC),
            &slot,
            &proof,
            &h(&self.env, IMG + slot as u8),
            &final_hash.map(|n| h(&self.env, n)),
        ) {
            Ok(_) => Ok(()),
            Err(Ok(e)) => Err(e),
            Err(Err(_)) => panic!("host error"),
        }
    }
}

const DOC: u8 = 1;
const ORIGINAL: u8 = 10;
const FINAL: u8 = 20;
const IMG: u8 = 30;

#[test]
fn full_flow_in_order_completes_and_is_findable() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);

    let doc = s.client.get_document(&h(e, DOC));
    assert_eq!(doc.status, Status::Pending);
    assert_eq!(doc.invite_keys.len(), 2);

    s.sign(0, None);
    e.ledger().set_timestamp(T0 + 600);
    s.sign(1, Some(FINAL));

    let doc = s.client.get_document(&h(e, DOC));
    assert_eq!(doc.status, Status::Completed);
    assert_eq!(doc.signed_count, 2);
    assert_eq!(doc.final_hash, Some(h(e, FINAL)));
    assert_eq!(doc.completed_at, Some(T0 + 600));

    let sigs = s.client.get_signatures(&h(e, DOC));
    let first = sigs.get(0).unwrap().unwrap();
    let second = sigs.get(1).unwrap().unwrap();
    assert_eq!(first.signer, s.w[0]);
    assert_eq!(first.image_hash, h(e, IMG));
    assert_eq!(first.signed_at, T0);
    assert_eq!(second.signer, s.w[1]);
    assert_eq!(second.signed_at, T0 + 600);

    assert_eq!(
        s.client.find_by_hash(&h(e, FINAL)),
        HashMatch::Final(h(e, DOC))
    );
    assert_eq!(
        s.client.find_by_hash(&h(e, ORIGINAL)),
        HashMatch::Original(h(e, DOC))
    );
    assert_eq!(s.client.find_by_hash(&h(e, 99)), HashMatch::None);
}

#[test]
fn create_needs_sender_approval_and_sign_needs_signer_approval() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.sender);

    s.sign(1, None);
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.w[1]);
}

#[test]
#[should_panic]
fn create_without_wallet_approval_fails() {
    let env = Env::default();
    let id = env.register(SigningContract, ());
    let client = SigningContractClient::new(&env, &id);
    let sender = Address::generate(&env);
    let mut keys = Vec::new(&env);
    keys.push_back(h(&env, 1));
    keys.push_back(h(&env, 2));
    // No mock_all_auths: the sender never approved.
    let (roles, targets) = all_signers(&env, 2);
    client.create(
        &sender,
        &h(&env, DOC),
        &h(&env, ORIGINAL),
        &keys,
        &roles,
        &targets,
        &true,
    );
}

#[test]
fn signer_count_must_be_within_limits() {
    let s = setup();
    let (r1, t1) = all_signers(&s.env, 1);
    assert_eq!(
        s.try_create_with(&r1, &t1, 1, true),
        Err(Error::InvalidSignerCount)
    );
    let over = MAX_SIGNERS as usize + 1;
    let (r2, t2) = all_signers(&s.env, over);
    assert_eq!(
        s.try_create_with(&r2, &t2, over, true),
        Err(Error::InvalidSignerCount)
    );
    s.create(MAX_SIGNERS as usize, true);
}

#[test]
fn duplicate_invites_ids_and_hashes_are_rejected() {
    let s = setup();
    let e = &s.env;
    let (roles, targets) = all_signers(e, 2);
    let mut dup = s.invites(2);
    dup.set(1, dup.get(0).unwrap());
    assert_eq!(
        s.client.try_create(
            &s.sender,
            &h(e, DOC),
            &h(e, ORIGINAL),
            &dup,
            &roles,
            &targets,
            &true
        ),
        Err(Ok(Error::DuplicateInvite))
    );
    s.create(2, true);
    assert_eq!(
        s.client.try_create(
            &s.sender,
            &h(e, DOC),
            &h(e, 11),
            &s.invites(2),
            &roles,
            &targets,
            &true
        ),
        Err(Ok(Error::AlreadyExists))
    );
    assert_eq!(
        s.client.try_create(
            &s.sender,
            &h(e, 2),
            &h(e, ORIGINAL),
            &s.invites(2),
            &roles,
            &targets,
            &true
        ),
        Err(Ok(Error::HashInUse))
    );
}

#[test]
fn in_order_blocks_later_slots_until_their_turn() {
    let s = setup();
    s.create(3, true);
    assert_eq!(s.try_sign(1, None), Err(Error::NotYourTurn));
    assert_eq!(s.try_sign(2, None), Err(Error::NotYourTurn));
    s.sign(0, None);
    assert_eq!(s.try_sign(2, None), Err(Error::NotYourTurn));
    s.sign(1, None);
    s.sign(2, Some(FINAL));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Completed
    );
}

#[test]
fn all_at_once_allows_any_order() {
    let s = setup();
    s.create(3, false);
    s.sign(2, None);
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    let sigs = s.client.get_signatures(&h(&s.env, DOC));
    assert!(sigs.iter().all(|x| x.is_some()));
}

#[test]
fn proof_from_the_wrong_invite_is_rejected() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    // Slot 0's invitee tries to sign slot 1 with their own invite secret.
    let proof = s.proof(&s.keys[0], 1, &s.w[0]);
    let res = s
        .client
        .try_sign(&s.w[0], &h(e, DOC), &1, &proof, &h(e, IMG), &None);
    assert!(res.is_err());
    // Nothing was recorded; the real invitee can still sign.
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 0);
    s.sign(1, None);
}

#[test]
fn a_copied_proof_is_useless_to_another_wallet() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    // An attacker sees slot 0's proof (made for wallet w0) and replays it
    // from their own wallet.
    let attacker = Address::generate(e);
    let stolen = s.proof(&s.keys[0], 0, &s.w[0]);
    let res = s
        .client
        .try_sign(&attacker, &h(e, DOC), &0, &stolen, &h(e, IMG), &None);
    assert!(res.is_err());
    s.sign(0, None);
    assert_eq!(
        s.client
            .get_signatures(&h(e, DOC))
            .get(0)
            .unwrap()
            .unwrap()
            .signer,
        s.w[0]
    );
}

#[test]
fn one_wallet_cannot_fill_two_slots() {
    let s = setup();
    let e = &s.env;
    s.create(3, false);
    s.sign(0, None);
    // w0 also holds slot 1's invite (e.g. forwarded email) but already signed.
    let proof = s.proof(&s.keys[1], 1, &s.w[0]);
    assert_eq!(
        s.client
            .try_sign(&s.w[0], &h(e, DOC), &1, &proof, &h(e, IMG), &None),
        Err(Ok(Error::WalletAlreadyUsed))
    );
}

#[test]
fn bad_slots_repeats_and_unknown_docs_are_rejected() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let proof = s.proof(&s.keys[0], 7, &s.w[0]);
    assert_eq!(
        s.client
            .try_sign(&s.w[0], &h(e, DOC), &7, &proof, &h(e, IMG), &None),
        Err(Ok(Error::NoSuchSlot))
    );
    s.sign(0, None);
    assert_eq!(s.try_sign(0, None), Err(Error::AlreadySigned));
    assert_eq!(
        s.client
            .try_sign(&s.w[1], &h(e, 77), &0, &proof, &h(e, IMG), &None),
        Err(Ok(Error::NotFound))
    );
}

#[test]
fn final_hash_only_and_always_on_last_signature() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    assert_eq!(s.try_sign(0, Some(FINAL)), Err(Error::FinalHashNotExpected));
    s.sign(0, None);
    assert_eq!(s.try_sign(1, None), Err(Error::FinalHashRequired));
    // The final copy can't reuse the original's fingerprint.
    assert_eq!(s.try_sign(1, Some(ORIGINAL)), Err(Error::HashInUse));
    // Failed attempts left nothing behind.
    s.sign(1, Some(FINAL));
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 2);
    assert_eq!(s.try_sign(1, None), Err(Error::NotPending));
}

#[test]
fn decline_needs_the_invite_and_stops_the_document() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let wrong = s.proof(&s.keys[0], 1, &s.w[1]);
    assert!(s
        .client
        .try_decline(&s.w[1], &h(e, DOC), &1, &wrong)
        .is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Pending);

    let right = s.proof(&s.keys[1], 1, &s.w[1]);
    s.client.decline(&s.w[1], &h(e, DOC), &1, &right);
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Declined);
    assert_eq!(s.try_sign(0, None), Err(Error::NotPending));
}

#[test]
fn only_the_sender_can_cancel_a_pending_document() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    assert_eq!(
        s.client.try_cancel(&s.w[0], &h(e, DOC)),
        Err(Ok(Error::NotSender))
    );
    s.client.cancel(&s.sender, &h(e, DOC));
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Cancelled);
    assert_eq!(
        s.client.try_cancel(&s.sender, &h(e, DOC)),
        Err(Ok(Error::NotPending))
    );
    assert_eq!(s.try_sign(0, None), Err(Error::NotPending));
}

#[test]
fn every_step_emits_an_event() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    assert_eq!(e.events().all().events().len(), 1);
    s.sign(0, None);
    assert_eq!(e.events().all().events().len(), 1);
    s.sign(1, Some(FINAL));
    // signed + completed
    assert_eq!(e.events().all().events().len(), 2);
}

/// The second topic of each event from the last call, e.g. "declined".
fn event_names(e: &Env) -> std::vec::Vec<std::string::String> {
    e.events()
        .all()
        .events()
        .iter()
        .map(|ev| match &ev.body {
            xdr::ContractEventBody::V0(b) => match &b.topics[1] {
                xdr::ScVal::Symbol(sym) => std::string::String::from_utf8(sym.0.to_vec()).unwrap(),
                _ => std::string::String::new(),
            },
        })
        .collect()
}

// ---- Decline ----

#[test]
fn declining_an_already_signed_slot_fails() {
    let s = setup();
    s.create(3, false);
    s.sign(0, None);
    assert_eq!(s.try_decline(0), Err(Error::AlreadySigned));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Pending
    );
}

#[test]
fn declining_a_finished_document_fails() {
    // Completed
    let s = setup();
    s.create(2, true);
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    assert_eq!(s.try_decline(1), Err(Error::NotPending));

    // Cancelled
    let s = setup();
    s.create(2, true);
    s.client.cancel(&s.sender, &h(&s.env, DOC));
    assert_eq!(s.try_decline(0), Err(Error::NotPending));

    // Already declined
    let s = setup();
    s.create(2, false);
    s.try_decline(0).unwrap();
    assert_eq!(s.try_decline(1), Err(Error::NotPending));
}

#[test]
fn declining_a_missing_slot_or_document_fails() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let proof = s.proof(&s.keys[0], 7, &s.w[0]);
    assert_eq!(
        s.client.try_decline(&s.w[0], &h(e, DOC), &7, &proof),
        Err(Ok(Error::NoSuchSlot))
    );
    assert_eq!(
        s.client.try_decline(&s.w[0], &h(e, 77), &0, &proof),
        Err(Ok(Error::NotFound))
    );
}

#[test]
fn a_copied_decline_proof_is_useless_to_another_wallet() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let attacker = Address::generate(e);
    let stolen = s.proof(&s.keys[1], 1, &s.w[1]);
    assert!(s
        .client
        .try_decline(&attacker, &h(e, DOC), &1, &stolen)
        .is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Pending);
}

#[test]
fn declining_needs_the_invitee_to_approve_in_their_wallet() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    s.try_decline(1).unwrap();
    let auths = e.auths();
    assert_eq!(auths.len(), 1);
    assert_eq!(auths[0].0, s.w[1]);
}

// ---- Cancel ----

#[test]
fn cancelling_a_finished_document_fails() {
    // Completed
    let s = setup();
    s.create(2, true);
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    assert_eq!(
        s.client.try_cancel(&s.sender, &h(&s.env, DOC)),
        Err(Ok(Error::NotPending))
    );

    // Declined
    let s = setup();
    s.create(2, false);
    s.try_decline(0).unwrap();
    assert_eq!(
        s.client.try_cancel(&s.sender, &h(&s.env, DOC)),
        Err(Ok(Error::NotPending))
    );
}

#[test]
fn the_sender_can_cancel_after_some_signatures_and_no_one_signs_after() {
    let s = setup();
    let e = &s.env;
    s.create(3, true);
    s.sign(0, None);
    s.client.cancel(&s.sender, &h(e, DOC));
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Cancelled);
    assert_eq!(s.try_sign(1, None), Err(Error::NotPending));
    // The signature made before cancelling is kept.
    let sigs = s.client.get_signatures(&h(e, DOC));
    assert_eq!(sigs.get(0).unwrap().unwrap().signer, s.w[0]);
    assert!(sigs.get(1).unwrap().is_none());
}

#[test]
fn cancelling_a_missing_document_fails() {
    let s = setup();
    assert_eq!(
        s.client.try_cancel(&s.sender, &h(&s.env, 77)),
        Err(Ok(Error::NotFound))
    );
}

// ---- Invite proofs ----

#[test]
fn a_proof_with_one_changed_byte_is_rejected() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    let mut bytes = s.proof(&s.keys[0], 0, &s.w[0]).to_array();
    bytes[10] ^= 0x01;
    let tampered = BytesN::from_array(e, &bytes);
    assert!(s
        .client
        .try_sign(&s.w[0], &h(e, DOC), &0, &tampered, &h(e, IMG), &None)
        .is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 0);
    s.sign(0, None);
}

#[test]
fn a_proof_made_for_another_document_is_rejected() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    s.create_doc(2, 12, 2, false);
    // Same invite key, slot and wallet, but signed for document 2.
    let other = s.proof_for(2, &s.keys[0], 0, &s.w[0]);
    assert!(s
        .client
        .try_sign(&s.w[0], &h(e, DOC), &0, &other, &h(e, IMG), &None)
        .is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 0);
}

#[test]
fn a_proof_made_for_another_deployment_is_rejected() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    // A second copy of the contract at a different address.
    let other_id = e.register(SigningContract, ());
    let other = SigningContractClient::new(e, &other_id);
    let msg = other.invite_message(&h(e, DOC), &0, &s.w[0]);
    let bytes: std::vec::Vec<u8> = msg.iter().collect();
    let proof = BytesN::from_array(e, &s.keys[0].sign(&bytes).to_bytes());
    assert!(s
        .client
        .try_sign(&s.w[0], &h(e, DOC), &0, &proof, &h(e, IMG), &None)
        .is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 0);
}

// ---- Signing ----

#[test]
fn the_final_copy_cannot_reuse_a_fingerprint_from_another_document() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    s.sign(0, None);
    s.sign(1, Some(FINAL));

    s.create_doc(2, 12, 2, true);
    let p0 = s.proof_for(2, &s.keys[0], 0, &s.w[2]);
    s.client.sign(&s.w[2], &h(e, 2), &0, &p0, &h(e, IMG), &None);
    let p1 = s.proof_for(2, &s.keys[1], 1, &s.w[3]);
    // Another document's final copy, then another document's original.
    for taken in [FINAL, ORIGINAL] {
        assert_eq!(
            s.client
                .try_sign(&s.w[3], &h(e, 2), &1, &p1, &h(e, IMG), &Some(h(e, taken))),
            Err(Ok(Error::HashInUse))
        );
    }
    s.client
        .sign(&s.w[3], &h(e, 2), &1, &p1, &h(e, IMG), &Some(h(e, 21)));
    assert_eq!(s.client.get_document(&h(e, 2)).status, Status::Completed);
}

#[test]
fn one_wallet_can_sign_different_documents() {
    let s = setup();
    let e = &s.env;
    s.create(2, false);
    s.create_doc(2, 12, 2, false);
    s.sign(0, None);
    let proof = s.proof_for(2, &s.keys[0], 0, &s.w[0]);
    s.client
        .sign(&s.w[0], &h(e, 2), &0, &proof, &h(e, IMG), &None);
    assert_eq!(s.client.get_document(&h(e, 2)).signed_count, 1);
}

#[test]
fn the_sender_can_also_be_a_signer() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    let proof = s.proof(&s.keys[0], 0, &s.sender);
    s.client
        .sign(&s.sender, &h(e, DOC), &0, &proof, &h(e, IMG), &None);
    s.sign(1, Some(FINAL));
    let sigs = s.client.get_signatures(&h(e, DOC));
    assert_eq!(sigs.get(0).unwrap().unwrap().signer, s.sender);
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Completed);
}

// ---- Storage and events ----

#[test]
fn every_stored_entry_lives_about_30_days() {
    let s = setup();
    let e = &s.env;
    s.create(2, true);
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    let keys = [
        DataKey::Doc(h(e, DOC)),
        DataKey::OriginalHash(h(e, ORIGINAL)),
        DataKey::FinalHash(h(e, FINAL)),
        DataKey::Sig(h(e, DOC), 0),
        DataKey::Sig(h(e, DOC), 1),
        DataKey::Wallet(h(e, DOC), s.w[0].clone()),
        DataKey::Wallet(h(e, DOC), s.w[1].clone()),
    ];
    e.as_contract(&s.client.address, || {
        for key in keys.iter() {
            assert_eq!(e.storage().persistent().get_ttl(key), BUMP_TO);
        }
    });
}

// ---- Storage lifetime ----

#[test]
fn creating_a_document_extends_the_contract_instance_and_code() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    let id = &s.client.address;
    assert_eq!(s.env.deployer().get_contract_instance_ttl(id), BUMP_TO);
    assert_eq!(s.env.deployer().get_contract_code_ttl(id), BUMP_TO);
}

/// Move the ledger forward by less than 30 days, so nothing archives.
fn advance(e: &Env) {
    e.ledger()
        .with_mut(|l| l.sequence_number += BUMP_TO - BUMP_THRESHOLD + 1);
}

#[test]
fn every_write_extends_the_instance_again() {
    let s = setup();
    let e = &s.env;
    let id = &s.client.address;
    s.create_roles(&["A", "S", "S"], false);

    advance(e);
    assert!(e.deployer().get_contract_instance_ttl(id) < BUMP_THRESHOLD);
    s.approve(0);
    assert_eq!(e.deployer().get_contract_instance_ttl(id), BUMP_TO);

    advance(e);
    s.sign(1, None);
    assert_eq!(e.deployer().get_contract_instance_ttl(id), BUMP_TO);

    // Decline on a second document.
    s.create_doc(2, 12, 2, false);
    advance(e);
    let proof = s.proof_for(2, &s.keys[0], 0, &s.w[0]);
    s.client.decline(&s.w[0], &h(e, 2), &0, &proof);
    assert_eq!(e.deployer().get_contract_instance_ttl(id), BUMP_TO);

    // Cancel on a third document.
    s.create_doc(3, 13, 2, false);
    advance(e);
    s.client.cancel(&s.sender, &h(e, 3));
    assert_eq!(e.deployer().get_contract_instance_ttl(id), BUMP_TO);
    assert_eq!(e.deployer().get_contract_code_ttl(id), BUMP_TO);
}

#[test]
fn approvals_signatures_and_role_entries_live_about_30_days() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    s.sign(1, Some(FINAL));
    let keys = [
        DataKey::Doc(h(e, DOC)),
        DataKey::OriginalHash(h(e, ORIGINAL)),
        DataKey::FinalHash(h(e, FINAL)),
        DataKey::Approval(h(e, DOC), 0),
        DataKey::Sig(h(e, DOC), 1),
        DataKey::Wallet(h(e, DOC), s.w[0].clone()),
        DataKey::Wallet(h(e, DOC), s.w[1].clone()),
    ];
    e.as_contract(&s.client.address, || {
        for key in keys.iter() {
            assert_eq!(e.storage().persistent().get_ttl(key), BUMP_TO);
        }
    });
}

// ---- Events and reads ----

#[test]
fn created_event_counts_each_role() {
    let s = setup();
    s.create_roles(&["A", "S", "W1", "W1"], true);
    let want = DocCreated {
        doc_id: h(&s.env, DOC),
        sender: s.sender.clone(),
        original_hash: h(&s.env, ORIGINAL),
        participant_count: 4,
        signer_count: 1,
        witness_count: 2,
        approver_count: 1,
        in_order: true,
    };
    let events = s.env.events().all();
    assert_eq!(events.events().len(), 1);
    assert_eq!(events.events()[0], want.to_xdr(&s.env, &s.client.address));
}

#[test]
fn signed_and_declined_events_carry_the_role() {
    let s = setup();
    s.create_roles(&["S", "W0"], false);
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    let want = DocSigned {
        doc_id: h(&s.env, DOC),
        slot: 1,
        signer: s.w[1].clone(),
        role: Role::Witness,
        image_hash: h(&s.env, IMG + 1),
        signed_count: 2,
    };
    let events = s.env.events().all();
    assert_eq!(events.events()[0], want.to_xdr(&s.env, &s.client.address));

    let s = setup();
    s.create_roles(&["A", "S"], false);
    s.try_decline(0).unwrap();
    let want = DocDeclined {
        doc_id: h(&s.env, DOC),
        slot: 0,
        signer: s.w[0].clone(),
        role: Role::Approver,
    };
    let events = s.env.events().all();
    assert_eq!(events.events()[0], want.to_xdr(&s.env, &s.client.address));
}

#[test]
fn get_approvals_lists_one_entry_per_slot() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S", "A"], false);
    let none = s.client.get_approvals(&h(e, DOC));
    assert_eq!(none.len(), 3);
    assert!(none.iter().all(|a| a.is_none()));

    s.approve(0);
    let got = s.client.get_approvals(&h(e, DOC));
    assert_eq!(
        got.get(0).unwrap(),
        Some(Approval {
            approver: s.w[0].clone(),
            approved_at: T0
        })
    );
    assert!(got.get(1).unwrap().is_none());
    assert!(got.get(2).unwrap().is_none());

    assert_eq!(
        s.client.try_get_approvals(&h(e, 77)),
        Err(Ok(Error::NotFound))
    );
}

#[test]
fn get_signatures_leaves_approver_slots_empty() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    s.sign(1, Some(FINAL));
    let sigs = s.client.get_signatures(&h(&s.env, DOC));
    assert!(sigs.get(0).unwrap().is_none());
    assert_eq!(sigs.get(1).unwrap().unwrap().signer, s.w[1]);
}

#[test]
fn decline_and_cancel_each_emit_their_event() {
    let s = setup();
    s.create(2, false);
    s.try_decline(1).unwrap();
    assert_eq!(event_names(&s.env), ["declined"]);

    let s = setup();
    s.create(2, false);
    s.client.cancel(&s.sender, &h(&s.env, DOC));
    assert_eq!(event_names(&s.env), ["cancelled"]);
}

// ---- Roles ----

#[test]
fn create_stores_roles_and_witness_bindings() {
    let s = setup();
    s.try_create_roles(&["A", "S", "W1", "W1"], true).unwrap();
    let doc = s.client.get_document(&h(&s.env, DOC));
    let (roles, targets) = roles_of(&s.env, &["A", "S", "W1", "W1"]);
    assert_eq!(doc.roles, roles);
    assert_eq!(doc.witness_targets, targets);
    assert_eq!(doc.approved_count, 0);
    assert_eq!(doc.signed_count, 0);
}

#[test]
fn roles_and_targets_must_match_the_invite_count() {
    let s = setup();
    let (roles3, targets3) = all_signers(&s.env, 3);
    let (roles2, targets2) = all_signers(&s.env, 2);
    assert_eq!(
        s.try_create_with(&roles3, &targets2, 2, true),
        Err(Error::InvalidRoles)
    );
    assert_eq!(
        s.try_create_with(&roles2, &targets3, 2, true),
        Err(Error::InvalidRoles)
    );
    assert_eq!(
        s.try_create_with(&roles2, &targets2, 3, true),
        Err(Error::InvalidRoles)
    );
    s.try_create_with(&roles2, &targets2, 2, true).unwrap();
}

#[test]
fn a_document_needs_at_least_one_signer() {
    let s = setup();
    assert_eq!(
        s.try_create_roles(&["A", "A"], true),
        Err(Error::InvalidRoles)
    );
}

#[test]
fn a_witness_must_be_bound_to_a_signer() {
    let s = setup();
    // Bound to an Approver.
    assert_eq!(
        s.try_create_roles(&["A", "S", "W0"], true),
        Err(Error::InvalidRoles)
    );
    // Bound to another Witness.
    assert_eq!(
        s.try_create_roles(&["S", "W0", "W1"], true),
        Err(Error::InvalidRoles)
    );
    // Bound to itself.
    assert_eq!(
        s.try_create_roles(&["S", "W1"], true),
        Err(Error::InvalidRoles)
    );
    // Bound to a slot that does not exist.
    assert_eq!(
        s.try_create_roles(&["S", "W5"], true),
        Err(Error::InvalidRoles)
    );
}

#[test]
fn a_witness_needs_a_target_and_others_must_not_have_one() {
    let s = setup();
    // A Witness with no target.
    let (mut roles, mut targets) = roles_of(&s.env, &["S", "W0"]);
    targets.set(1, None);
    assert_eq!(
        s.try_create_with(&roles, &targets, 2, true),
        Err(Error::InvalidRoles)
    );
    // A Signer with a target.
    targets.set(0, Some(1));
    targets.set(1, Some(0));
    assert_eq!(
        s.try_create_with(&roles, &targets, 2, true),
        Err(Error::InvalidRoles)
    );
    // An Approver with a target.
    roles.set(0, Role::Approver);
    targets.set(0, Some(1));
    targets.set(1, None);
    roles.set(1, Role::Signer);
    assert_eq!(
        s.try_create_with(&roles, &targets, 2, true),
        Err(Error::InvalidRoles)
    );
}

#[test]
fn a_witness_can_be_bound_to_a_later_signer() {
    let s = setup();
    s.try_create_roles(&["W1", "S"], true).unwrap();
    let doc = s.client.get_document(&h(&s.env, DOC));
    assert_eq!(doc.witness_targets.get(0), Some(Some(1)));
}

// ---- Approvals ----

#[test]
fn approvals_unlock_signing() {
    let s = setup();
    s.create_roles(&["A", "S", "S"], true);
    assert_eq!(s.try_sign(1, None), Err(Error::ApprovalPending));
    s.approve(0);
    s.sign(1, None);
    s.sign(2, Some(FINAL));
    let doc = s.client.get_document(&h(&s.env, DOC));
    assert_eq!(doc.status, Status::Completed);
    assert_eq!(doc.approved_count, 1);
}

#[test]
fn signers_wait_for_every_approval_even_all_at_once() {
    let s = setup();
    s.create_roles(&["A", "A", "S"], false);
    s.approve(1);
    assert_eq!(s.try_sign(2, Some(FINAL)), Err(Error::ApprovalPending));
    s.approve(0);
    s.sign(2, Some(FINAL));
}

#[test]
fn approvers_go_in_slot_order_when_in_order() {
    let s = setup();
    s.create_roles(&["A", "A", "S"], true);
    assert_eq!(s.try_approve(1), Err(Error::NotYourTurn));
    s.approve(0);
    s.approve(1);
    assert_eq!(s.client.get_document(&h(&s.env, DOC)).approved_count, 2);
}

#[test]
fn approvers_any_order_when_all_at_once() {
    let s = setup();
    s.create_roles(&["A", "A", "S"], false);
    s.approve(1);
    s.approve(0);
    assert_eq!(s.client.get_document(&h(&s.env, DOC)).approved_count, 2);
}

#[test]
fn approvers_go_first_wherever_they_sit() {
    let s = setup();
    s.create_roles(&["S", "A"], true);
    assert_eq!(s.try_sign(0, Some(FINAL)), Err(Error::ApprovalPending));
    s.approve(1);
    s.sign(0, Some(FINAL));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Completed
    );
}

#[test]
fn signers_keep_their_order_around_approvers() {
    let s = setup();
    s.create_roles(&["S", "A", "S"], true);
    s.approve(1);
    assert_eq!(s.try_sign(2, Some(FINAL)), Err(Error::NotYourTurn));
    s.sign(0, None);
    s.sign(2, Some(FINAL));
}

#[test]
fn only_approvers_approve_and_approvers_cannot_sign() {
    let s = setup();
    s.create_roles(&["A", "S"], false);
    assert_eq!(s.try_approve(1), Err(Error::WrongRole));
    assert_eq!(s.try_sign(0, None), Err(Error::WrongRole));
}

#[test]
fn approving_twice_fails() {
    let s = setup();
    s.create_roles(&["A", "S"], false);
    s.approve(0);
    assert_eq!(s.try_approve(0), Err(Error::AlreadySigned));
}

#[test]
fn one_wallet_cannot_be_approver_and_signer() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S"], false);
    s.approve(0);
    // w0 also holds slot 1's invite but already approved slot 0.
    let proof = s.proof(&s.keys[1], 1, &s.w[0]);
    assert_eq!(
        s.client.try_sign(
            &s.w[0],
            &h(e, DOC),
            &1,
            &proof,
            &h(e, IMG),
            &Some(h(e, FINAL))
        ),
        Err(Ok(Error::WalletAlreadyUsed))
    );
}

#[test]
fn approval_needs_the_right_invite() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "A", "S"], false);
    // Slot 0's invitee tries to approve slot 1 with their own invite secret.
    let proof = s.proof(&s.keys[0], 1, &s.w[0]);
    let res = s.client.try_approve(&s.w[0], &h(e, DOC), &1, &proof);
    assert!(res.is_err());
    // Nothing was recorded; the real invitee can still approve.
    assert_eq!(s.client.get_document(&h(e, DOC)).approved_count, 0);
    s.approve(1);
}

#[test]
#[should_panic]
fn approval_needs_the_approver_to_approve_in_their_wallet() {
    let s = setup();
    s.create_roles(&["A", "S"], false);
    let proof = s.proof(&s.keys[0], 0, &s.w[0]);
    // Take back the mocked approvals: the approver never approved.
    s.env.set_auths(&[]);
    s.client.approve(&s.w[0], &h(&s.env, DOC), &0, &proof);
}

#[test]
fn approving_a_closed_missing_or_unknown_document_fails() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S"], false);
    let proof = s.proof(&s.keys[0], 7, &s.w[0]);
    assert_eq!(
        s.client.try_approve(&s.w[0], &h(e, DOC), &7, &proof),
        Err(Ok(Error::NoSuchSlot))
    );
    assert_eq!(
        s.client.try_approve(&s.w[0], &h(e, 77), &0, &proof),
        Err(Ok(Error::NotFound))
    );
    s.client.cancel(&s.sender, &h(e, DOC));
    assert_eq!(s.try_approve(0), Err(Error::NotPending));
}

#[test]
fn approvals_never_count_toward_completion() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    assert_eq!(s.try_sign(1, None), Err(Error::FinalHashRequired));
}

#[test]
fn approving_emits_an_event() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    assert_eq!(event_names(&s.env), ["approved"]);
}

// ---- Witnesses ----

#[test]
fn a_witness_signs_only_after_their_signer() {
    let s = setup();
    s.create_roles(&["S", "W0"], true);
    assert_eq!(s.try_sign(1, Some(FINAL)), Err(Error::WitnessTooEarly));
    s.sign(0, None);
    s.sign(1, Some(FINAL));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Completed
    );
}

#[test]
fn witness_binding_applies_even_all_at_once() {
    let s = setup();
    s.create_roles(&["S", "W0"], false);
    assert_eq!(s.try_sign(1, Some(FINAL)), Err(Error::WitnessTooEarly));
}

#[test]
fn a_witness_bound_to_a_later_signer_waits_for_them() {
    let s = setup();
    s.create_roles(&["W1", "S"], true);
    assert_eq!(s.try_sign(0, None), Err(Error::WitnessTooEarly));
    s.sign(1, None);
    s.sign(0, Some(FINAL));
}

#[test]
fn a_witness_does_not_wait_for_other_signers() {
    let s = setup();
    s.create_roles(&["S", "W0", "S"], true);
    s.sign(0, None);
    s.sign(1, None);
    s.sign(2, Some(FINAL));
}

#[test]
fn signers_do_not_wait_for_witnesses() {
    let s = setup();
    s.create_roles(&["S", "W0", "S"], true);
    s.sign(0, None);
    s.sign(2, None);
    s.sign(1, Some(FINAL));
}

#[test]
fn two_witnesses_for_one_signer_sign_in_any_order() {
    let s = setup();
    s.create_roles(&["S", "W0", "W0"], true);
    s.sign(0, None);
    s.sign(2, None);
    s.sign(1, Some(FINAL));
}

#[test]
fn a_witness_waits_for_approvals_first() {
    let s = setup();
    s.create_roles(&["A", "S", "W1"], true);
    assert_eq!(s.try_sign(2, Some(FINAL)), Err(Error::ApprovalPending));
}

#[test]
fn the_signer_cannot_be_their_own_witness() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["S", "W0"], false);
    s.sign(0, None);
    // w0 also holds slot 1's invite but already signed slot 0.
    let proof = s.proof(&s.keys[1], 1, &s.w[0]);
    assert_eq!(
        s.client.try_sign(
            &s.w[0],
            &h(e, DOC),
            &1,
            &proof,
            &h(e, IMG),
            &Some(h(e, FINAL))
        ),
        Err(Ok(Error::WalletAlreadyUsed))
    );
}

#[test]
fn the_last_witness_completes_the_lease() {
    let s = setup();
    s.create_roles(&["A", "S", "W1", "W1"], true);
    s.approve(0);
    s.sign(1, None);
    s.sign(2, None);
    s.sign(3, Some(FINAL));
    let doc = s.client.get_document(&h(&s.env, DOC));
    assert_eq!(doc.status, Status::Completed);
    assert_eq!(doc.signed_count, 3);
    assert_eq!(doc.approved_count, 1);
}

// ---- Decline and cancel with roles ----

#[test]
fn an_approver_can_decline_before_approving() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.try_decline(0).unwrap();
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Declined
    );
    assert_eq!(s.try_approve(0), Err(Error::NotPending));
    assert_eq!(s.try_sign(1, Some(FINAL)), Err(Error::NotPending));
}

#[test]
fn an_approver_cannot_decline_after_approving() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    assert_eq!(s.try_decline(0), Err(Error::AlreadySigned));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Pending
    );
}

#[test]
fn a_witness_can_decline() {
    let s = setup();
    s.create_roles(&["S", "W0"], true);
    s.sign(0, None);
    s.try_decline(1).unwrap();
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Declined
    );
}

#[test]
fn signing_after_a_decline_fails() {
    let s = setup();
    s.create_roles(&["A", "S", "S"], false);
    s.approve(0);
    s.try_decline(1).unwrap();
    assert_eq!(s.try_sign(2, Some(FINAL)), Err(Error::NotPending));
}

#[test]
fn the_sender_can_cancel_after_approvals() {
    let s = setup();
    s.create_roles(&["A", "S"], true);
    s.approve(0);
    s.client.cancel(&s.sender, &h(&s.env, DOC));
    assert_eq!(
        s.client.get_document(&h(&s.env, DOC)).status,
        Status::Cancelled
    );
    assert_eq!(s.try_sign(1, Some(FINAL)), Err(Error::NotPending));
}

// ---- Rejected paths by role ----

#[test]
fn a_witness_cannot_sign_twice() {
    let s = setup();
    s.create_roles(&["S", "W0", "W0"], true);
    s.sign(0, None);
    s.sign(1, None);
    assert_eq!(s.try_sign(1, Some(FINAL)), Err(Error::AlreadySigned));
}

#[test]
fn a_signer_cannot_sign_twice_with_roles() {
    let s = setup();
    s.create_roles(&["A", "S", "S"], false);
    s.approve(0);
    s.sign(1, None);
    assert_eq!(s.try_sign(1, None), Err(Error::AlreadySigned));
    assert_eq!(s.client.get_document(&h(&s.env, DOC)).signed_count, 1);
}

#[test]
#[should_panic]
fn a_witness_needs_to_approve_in_their_wallet() {
    let s = setup();
    s.create_roles(&["S", "W0"], true);
    s.sign(0, None);
    let proof = s.proof(&s.keys[1], 1, &s.w[1]);
    // Take back the mocked approvals: the witness never approved.
    s.env.set_auths(&[]);
    s.client.sign(
        &s.w[1],
        &h(&s.env, DOC),
        &1,
        &proof,
        &h(&s.env, IMG + 1),
        &Some(h(&s.env, FINAL)),
    );
}

#[test]
#[should_panic]
fn an_approver_needs_to_approve_the_decline_in_their_wallet() {
    let s = setup();
    s.create_roles(&["A", "S"], false);
    let proof = s.proof(&s.keys[0], 0, &s.w[0]);
    // Take back the mocked approvals: the approver never approved.
    s.env.set_auths(&[]);
    s.client.decline(&s.w[0], &h(&s.env, DOC), &0, &proof);
}

#[test]
fn only_the_sender_can_cancel_a_role_document() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S", "W1"], true);
    assert_eq!(
        s.client.try_cancel(&s.w[0], &h(e, DOC)),
        Err(Ok(Error::NotSender))
    );
    // The sender must approve in their wallet too.
    e.set_auths(&[]);
    assert!(s.client.try_cancel(&s.sender, &h(e, DOC)).is_err());
    assert_eq!(s.client.get_document(&h(e, DOC)).status, Status::Pending);
}

#[test]
fn a_proof_for_one_slot_cannot_be_used_on_another_role() {
    let s = setup();
    let e = &s.env;
    s.create_roles(&["A", "S"], false);
    s.approve(0);
    // The approver's invite secret, signing for the Signer slot.
    let proof = s.proof(&s.keys[0], 1, &s.w[2]);
    let res = s.client.try_sign(
        &s.w[2],
        &h(e, DOC),
        &1,
        &proof,
        &h(e, IMG),
        &Some(h(e, FINAL)),
    );
    assert!(res.is_err());
    // The approver's own proof, made for slot 0, doesn't fit slot 1 either.
    let proof = s.proof(&s.keys[0], 0, &s.w[2]);
    let res = s.client.try_sign(
        &s.w[2],
        &h(e, DOC),
        &1,
        &proof,
        &h(e, IMG),
        &Some(h(e, FINAL)),
    );
    assert!(res.is_err());
    // Nothing was recorded; the real signer can still sign.
    assert_eq!(s.client.get_document(&h(e, DOC)).signed_count, 0);
    s.sign(1, Some(FINAL));
}

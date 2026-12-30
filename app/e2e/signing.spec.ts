import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { drawSignature, linkIn, mailsTo, makePdf, newUser, openInviteAndSignIn, runId, sendDocument, signDocument, signIn, waitForMail, type User } from "./helpers";

test.describe.configure({ mode: "serial" });

test("signers sign one after another, everyone gets the signed copy, and it verifies", async ({ browser }) => {
  const alice = await newUser(browser, "Alice Sender");
  const bob = await newUser(browser, "Bob Signer");
  const carol = await newUser(browser, "Carol Signer");
  const title = `Lease ${runId} in order`;

  await signIn(alice);
  await expect(alice.page).toHaveURL(/\/dashboard/);
  const id = await sendDocument(alice, { title, summary: "One year lease", signers: [bob, carol], inOrder: true });

  // Only the first signer is invited at first.
  const invite = await waitForMail(bob.email, /invited you to sign/);
  expect(await mailsTo(carol.email)).toHaveLength(0);

  await openInviteAndSignIn(bob, linkIn(invite, "/sign/"));
  await expect(bob.page.getByRole("heading", { name: title })).toBeVisible();
  await signDocument(bob);
  await expect(bob.page.getByText("You signed this document.")).toBeVisible({ timeout: 120_000 });

  // Then it's Carol's turn.
  const turn = await waitForMail(carol.email, /Your turn to sign/);
  await openInviteAndSignIn(carol, linkIn(turn, "/sign/"));
  await signDocument(carol);
  await expect(carol.page.getByText("Everyone has signed.")).toBeVisible({ timeout: 120_000 });

  // Everyone hears it's done.
  for (const u of [alice, bob, carol]) await waitForMail(u.email, /Signed by everyone/);

  // The downloaded copy checks out on the Verify page.
  const [download] = await Promise.all([
    carol.page.waitForEvent("download"),
    carol.page.getByRole("link", { name: "Download signed copy" }).click(),
  ]);
  const file = await readFile((await download.path())!);
  await carol.page.goto("/verify");
  await carol.page.locator("#v-file").setInputFiles({ name: "signed.pdf", mimeType: "application/pdf", buffer: file });
  await expect(carol.page.getByText("This document matches the signed version")).toBeVisible({ timeout: 60_000 });

  // Bob sees it under Completed and closed, sent by Alice.
  await bob.page.goto("/dashboard?view=closed");
  const card = bob.page.locator("article", { hasText: title });
  await expect(card).toBeVisible();
  await expect(card.getByText("Alice Sender")).toBeVisible();
  await expect(card.getByText("Completed", { exact: true }).first()).toBeVisible();

  // Alice sees it too, sent by her.
  await alice.page.goto("/dashboard?view=closed");
  await expect(alice.page.locator("article", { hasText: title }).getByText("You", { exact: true })).toBeVisible();

  // Her document page previews the signed copy, including its summary page.
  await alice.page.goto(`/documents/${id}`);
  await expect(alice.page.getByRole("img", { name: "Page 1" })).toBeVisible();
  await expect(alice.page.getByText("of 3", { exact: true })).toBeVisible();
});

test("only the invited person can open and sign their invite", async ({ browser }) => {
  const alice = await newUser(browser, "Alice Owner");
  const bob = await newUser(browser, "Bob Invitee");
  const carol = await newUser(browser, "Carol Invitee");
  const mallory = await newUser(browser, "Mallory Other");
  const stranger = await newUser(browser, "Stranger", { fund: false });
  const title = `Contract ${runId} private`;

  await signIn(alice);
  await sendDocument(alice, { title, signers: [bob, carol], inOrder: false });
  const link = linkIn(await waitForMail(bob.email, /invited you to sign/), "/sign/");

  // Someone else signed in with Bob's link sees nothing of the document.
  await signIn(mallory);
  await mallory.page.goto(link);
  await expect(mallory.page.getByText("This document was sent to someone else")).toBeVisible();
  await expect(mallory.page.getByText(title)).toHaveCount(0);
  await expect(mallory.page.getByRole("button", { name: "Sign here" })).toHaveCount(0);

  // Without the link's key, a visitor doesn't see the title either.
  await stranger.page.goto(link.split("#")[0]);
  await expect(stranger.page.getByText(title)).toHaveCount(0);

  // Bob can.
  await openInviteAndSignIn(bob, link);
  await expect(bob.page.getByRole("heading", { name: title })).toBeVisible();
  await expect(bob.page.getByRole("button", { name: "Sign here" }).first()).toBeVisible();

  // Once Bob confirms his email, it waits for him on his dashboard.
  await bob.page.goto(linkIn(await waitForMail(bob.email, /Confirm your email/), "/confirm-email"));
  await expect(bob.page.getByText("Email confirmed")).toBeVisible();
  await bob.page.goto("/dashboard?view=sign");
  await expect(bob.page.locator("article", { hasText: title })).toBeVisible();
});

test("a signer can decline, and the sender is told why", async ({ browser }) => {
  const alice = await newUser(browser, "Alice Asker");
  const bob = await newUser(browser, "Bob Decliner");
  const carol = await newUser(browser, "Carol Waiting");
  const title = `Offer ${runId} declined`;

  await signIn(alice);
  await sendDocument(alice, { title, signers: [bob, carol], inOrder: false });
  await openInviteAndSignIn(bob, linkIn(await waitForMail(bob.email, /invited you to sign/), "/sign/"));

  await bob.page.getByRole("button", { name: "Decline", exact: true }).click();
  await bob.page.locator("#dc-reason").fill("The dates are wrong");
  await bob.page.getByRole("dialog").getByRole("button", { name: "Decline", exact: true }).click();
  await expect(bob.page.getByText("This document was declined")).toBeVisible({ timeout: 120_000 });

  await expect(bob.page.getByText("Your turn to sign.")).toHaveCount(0);

  // Bob sees what happened, with his own reason.
  const activity = (u: User) => u.page.getByRole("region", { name: "Activity" });
  await expect(activity(bob).getByText("Bob Decliner declined")).toBeVisible();
  await activity(bob).getByRole("button", { name: "See comment" }).click();
  await expect(activity(bob).getByText("The dates are wrong")).toBeVisible();
  await bob.page.getByText("Technical details").click();
  await expect(bob.page.getByText("On-chain document id")).toBeVisible();

  const notice = await waitForMail(alice.email, /declined to sign/);
  expect(notice.text).toContain("The dates are wrong");

  // Carol was invited, but no one else can sign now. She sees the decline, not the reason.
  await openInviteAndSignIn(carol, linkIn(await waitForMail(carol.email, /invited you to sign/), "/sign/"));
  await expect(activity(carol).getByText("Bob Decliner declined")).toBeVisible();
  await expect(activity(carol).getByRole("button", { name: "See comment" })).toHaveCount(0);

  await alice.page.goto("/dashboard?view=closed");
  const card = alice.page.locator("article", { hasText: title });
  await expect(card.getByText("Declined", { exact: true }).first()).toBeVisible();
});

test("one confirmed email belongs to one account", async ({ browser }) => {
  const first = await newUser(browser, "Dana First", { fund: false });
  const second = await newUser(browser, "Dana Second", { fund: false });
  const shared = `dana.${runId}@e2e.test`;

  await signIn(first, { profileEmail: shared });
  const confirm = await waitForMail(shared, /Confirm your email/);
  await first.page.goto(linkIn(confirm, "/confirm-email"));
  await expect(first.page.getByText("Email confirmed")).toBeVisible();

  await signIn(second, { profileEmail: shared, expectProfileError: true });
  await expect(second.page.getByText("That email is already confirmed on another account.")).toBeVisible();
  await expect(second.page).toHaveURL(/\/welcome/);
});

test("the sender can cancel after a signature, and everyone invited is told", async ({ browser }) => {
  const alice = await newUser(browser, "Alice Canceller");
  const bob = await newUser(browser, "Bob Early");
  const carol = await newUser(browser, "Carol Later");
  const title = `Quote ${runId} withdrawn`;

  await signIn(alice);
  const id = await sendDocument(alice, { title, signers: [bob, carol], inOrder: false });

  // Bob signs before Alice changes her mind.
  await openInviteAndSignIn(bob, linkIn(await waitForMail(bob.email, /invited you to sign/), "/sign/"));
  await signDocument(bob);
  await expect(bob.page.getByText("You signed this document.")).toBeVisible({ timeout: 120_000 });

  await alice.page.goto(`/documents/${id}`);
  await alice.page.getByRole("button", { name: "Cancel document" }).click();
  await alice.page.locator("#cx-reason").fill("Sending a new version");
  await alice.page.getByRole("dialog").getByRole("button", { name: "Cancel document" }).click();
  await expect(alice.page.getByText("Cancelled", { exact: true }).first()).toBeVisible({ timeout: 120_000 });
  await expect(alice.page.getByRole("button", { name: "Cancel document" })).toHaveCount(0);

  // Both invitees get the note.
  for (const u of [bob, carol]) {
    const notice = await waitForMail(u.email, /cancelled Quote/);
    expect(notice.text).toContain("Sending a new version");
  }

  // Carol can still open her invite, but there's nothing left to sign.
  await openInviteAndSignIn(carol, linkIn(await waitForMail(carol.email, /invited you to sign/), "/sign/"));
  await expect(carol.page.getByText("cancelled this document")).toBeVisible();
  await expect(carol.page.getByRole("button", { name: "Sign here" })).toHaveCount(0);

  await alice.page.goto("/dashboard?view=closed");
  await expect(alice.page.locator("article", { hasText: title }).getByText("Cancelled", { exact: true }).first()).toBeVisible();
});

test("a file that was never signed doesn't verify", async ({ browser }) => {
  const visitor = await newUser(browser, "Visitor", { fund: false });
  await visitor.page.goto("/verify");
  await visitor.page
    .locator("#v-file")
    .setInputFiles({ name: "unsigned.pdf", mimeType: "application/pdf", buffer: await makePdf(`Never signed ${runId}`) });
  await expect(visitor.page.getByText("This file doesn’t match any signed document")).toBeVisible({ timeout: 60_000 });
});

test("a new signature is used on the next document instead of the saved one", async ({ browser }) => {
  const alice = await newUser(browser, "Alice Again");
  const bob = await newUser(browser, "Bob Resigner");
  const carol = await newUser(browser, "Carol Later");
  const send = (title: string) => sendDocument(alice, { title, signers: [bob, carol], inOrder: false });
  const inviteFor = async (u: User, title: string) =>
    linkIn(await waitForMail(u.email, new RegExp(`invited you to sign ${title}`)), "/sign/");
  // The signature image as this person sees it on the page.
  const signatureSeenBy = async (u: User, name: string) => {
    const url = await u.page.getByRole("img", { name }).first().getAttribute("src");
    return u.page.evaluate(async (src) => [...new Uint8Array(await (await fetch(src!)).arrayBuffer())].join(), url);
  };

  // Bob signs the first document and saves that signature.
  await signIn(alice);
  await send(`First ${runId}`);
  await openInviteAndSignIn(bob, await inviteFor(bob, `First ${runId}`));
  await signDocument(bob);
  await expect(bob.page.getByText("You signed this document.")).toBeVisible({ timeout: 120_000 });
  const first = await signatureSeenBy(bob, "Your signature");

  // On the second one the saved signature is offered, but the new drawing is what gets used.
  await send(`Second ${runId}`);
  await bob.page.goto(await inviteFor(bob, `Second ${runId}`));
  await bob.page.getByRole("button", { name: "Add your signature" }).click();
  await expect(bob.page.getByRole("tab", { name: "Saved" })).toHaveAttribute("aria-selected", "true");
  await bob.page.getByRole("button", { name: "Cancel" }).click();
  await drawSignature(bob, 3);
  const second = await signatureSeenBy(bob, "Your signature");
  expect(second).not.toBe(first);
  await bob.page.getByRole("button", { name: /Sign with Varial/ }).click();
  await expect(bob.page.getByText("You signed this document.")).toBeVisible({ timeout: 120_000 });

  // Carol sees the new one on that document.
  await openInviteAndSignIn(carol, await inviteFor(carol, `Second ${runId}`));
  expect(await signatureSeenBy(carol, "Bob Resigner's signature")).toBe(second);

  // The third one offers the new signature, not the first.
  await send(`Third ${runId}`);
  await bob.page.goto(await inviteFor(bob, `Third ${runId}`));
  await bob.page.getByRole("button", { name: "Sign here" }).first().click();
  await bob.page.getByRole("button", { name: "Use this signature" }).click();
  expect(await signatureSeenBy(bob, "Your signature")).toBe(second);
});

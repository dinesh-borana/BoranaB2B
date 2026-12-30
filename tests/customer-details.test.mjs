// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeMobile,
  maskName,
  maskAddress,
  maskPincode,
  pickParty,
  missingPlace,
  partyMobile,
  releasedMobile,
} from "../src/lib/customer-details.ts";

test("the same number in any format is one number", () => {
  for (const raw of ["9876543210", "+91 98765 43210", "919876543210", "09876543210", "98765-43210"]) {
    assert.equal(normalizeMobile(raw), "9876543210");
  }
});

test("a 10-digit number starting with 91 is kept whole", () => {
  assert.equal(normalizeMobile("9198765432"), "9198765432");
});

test("masking hides most of each value", () => {
  assert.equal(maskName("Ramesh Jain"), "Ra****");
  assert.equal(maskName("Om"), "O****");
  assert.equal(maskName("R"), "****");
  assert.equal(maskAddress("12, MG Road, Pune"), "12, ****");
  assert.equal(maskPincode("400012"), "4000**");
});

const m = (id, isPrimary, isDeleted) => ({ id, isPrimary, isDeleted });

test("party choice", () => {
  assert.equal(pickParty([]), null);
  assert.equal(pickParty([m("alt", false, false), m("main", true, false)]).id, "main");
  assert.equal(pickParty([m("alt", false, false)]).id, "alt");
  assert.equal(pickParty([m("bin", true, true), m("alt", false, false)]).id, "alt");
  // A deleted party is never reused
  assert.equal(pickParty([m("bin", true, true)]), null);
  // An alternate number shared by two parties identifies neither
  assert.equal(pickParty([m("a", false, false), m("b", false, false)]), null);
  assert.equal(pickParty([m("a", false, true)]), null);
});

test("a deleted party's number can be released and shown again", () => {
  const released = releasedMobile("+91 98765 43210", "abc123");
  assert.equal(released, "+91 98765 43210#abc123");
  assert.equal(partyMobile(released), "+91 98765 43210");
  assert.equal(releasedMobile(released, "abc123"), released);
  assert.equal(partyMobile("9876543210"), "9876543210");
});

test("only blanks are filled and addresses are never mixed", () => {
  const typed = { address: "New road", pincode: "400001" };
  assert.deepEqual(missingPlace({ address: null, pincode: null }, typed), typed);
  assert.deepEqual(missingPlace({ address: "Old road", pincode: "500001" }, typed), {});
  assert.deepEqual(missingPlace({ address: "Old road", pincode: null }, typed), {});
  assert.deepEqual(missingPlace({ address: "new road", pincode: "" }, typed), { pincode: "400001" });
  assert.deepEqual(missingPlace({ address: "", pincode: "500001" }, typed), {});
});

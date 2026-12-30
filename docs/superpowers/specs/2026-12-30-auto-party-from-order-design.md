# Auto party account from customer orders

**Why:** customers order without logging in, so their details were saved only on
the order. Parties stayed empty and repeat customers retyped everything.

**Rule that must never break:** one mobile number = one party.

## Behaviour
- Checkout asks for the mobile number first.
- New number: the order creates a party (name, mobile, address, pincode; city and
  state are looked up from the pincode afterwards). Shop name = customer name.
- Known number: the order joins the existing party. Numbers are compared on their
  last 10 digits, so `+91 98765 43210` matches `9876543210`. If no live party has it as
  its main number, one live party with it as alternate number is used.
- The order keeps the address typed for it. The party is not overwritten; only
  blank address fields are filled.
- A party in the recycle bin is restored. An inactive party stays inactive.
- No login or password is created. Old orders are not changed.
- Admin "Add / Edit party" refuses a number another party already has.

## Approaches
- **A (chosen):** full autofill on the phone that ordered before; on any other phone
  only masked details, which the customer can order with. The server fills in the rest.
- **B:** full autofill for any typed number. Rejected: checkout is public, so anyone
  could read a dealer's name and address.

## Safety
Party lookup/creation and the order share one transaction, under a per-number
advisory lock, so two orders at the same moment cannot create two parties.
No schema change.

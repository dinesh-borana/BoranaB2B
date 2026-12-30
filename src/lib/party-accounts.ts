import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { fetchPincodePlace } from "./pincode";
import { missingPlace, pickParty, releasedMobile } from "./customer-details";

type Db = Prisma.TransactionClient;

type PartyRow = {
  id: string;
  mobile: string;
  ownerName: string;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  isPrimary: boolean;
  isDeleted: boolean;
};

/**
 * Makes everyone working on this number wait their turn until the transaction
 * ends. Without it, two orders at the same moment could each create a party.
 */
export async function lockMobile(tx: Db, mobile: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`party:${mobile}`}, 0))`;
}

/** Every party using this 10-digit number, however it was typed when saved. */
async function matchingParties(db: Db, mobile: string): Promise<PartyRow[]> {
  if (!/^\d{10}$/.test(mobile)) return [];
  return db.$queryRaw<PartyRow[]>`
    SELECT * FROM (
      SELECT id, mobile, "ownerName", address, city, state, pincode, "isActive", "createdAt",
             RIGHT(REGEXP_REPLACE(SPLIT_PART(mobile, '#', 1), '[^0-9]', '', 'g'), 10) = ${mobile} AS "isPrimary",
             RIGHT(REGEXP_REPLACE(COALESCE("altMobile", ''), '[^0-9]', '', 'g'), 10) = ${mobile} AS "isAlt",
             "deletedAt" IS NOT NULL AS "isDeleted"
      FROM "Party"
    ) p
    WHERE p."isPrimary" OR p."isAlt"
    ORDER BY p."isPrimary" DESC, p."isDeleted", p."isActive" DESC, p."createdAt"`;
}

export async function findPartyByMobile(mobile: string, db: Db = prisma) {
  return pickParty(await matchingParties(db, mobile));
}

/** A different party, not deleted, that already has this as its main number. */
export async function findMobileOwner(db: Db, mobile: string, exceptId?: string) {
  const matches = await matchingParties(db, mobile);
  return matches.find((p) => p.isPrimary && !p.isDeleted && p.id !== exceptId) ?? null;
}

/** Lets a new party take a number that only deleted parties still hold. */
export async function releaseDeletedMobiles(tx: Db, mobile: string) {
  for (const party of await matchingParties(tx, mobile)) {
    if (!party.isPrimary || !party.isDeleted) continue;
    await tx.party.update({
      where: { id: party.id },
      data: { mobile: releasedMobile(party.mobile, party.id) },
    });
  }
}

export type CustomerDetails = {
  name: string;
  mobile: string;
  address: string;
  pincode: string;
};

/** The party for this order's customer: the existing one, or a new one. */
export async function getOrCreateParty(tx: Db, customer: CustomerDetails) {
  await lockMobile(tx, customer.mobile);
  const party = await findPartyByMobile(customer.mobile, tx);

  if (!party) {
    await releaseDeletedMobiles(tx, customer.mobile);
    const created = await tx.party.create({
      data: {
        shopName: customer.name,
        ownerName: customer.name,
        mobile: customer.mobile,
        address: customer.address,
        pincode: customer.pincode,
      },
      select: { id: true },
    });
    return created.id;
  }

  const data = missingPlace(party, customer);
  if (Object.keys(data).length > 0) {
    await tx.party.update({ where: { id: party.id }, data });
  }
  return party.id;
}

/** Adds city and state from the pincode when the party has neither. */
export async function fillPartyCity(partyId: string) {
  const party = await prisma.party.findUnique({
    where: { id: partyId },
    select: { city: true, state: true, pincode: true },
  });
  if (!party?.pincode || party.city || party.state) return false;
  const place = await fetchPincodePlace(party.pincode);
  if (!place) return false;
  // Matching on the same values again keeps an admin's edit made meanwhile
  const { count } = await prisma.party.updateMany({
    where: { id: partyId, pincode: party.pincode, city: party.city, state: party.state },
    data: place,
  });
  return count > 0;
}

"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import {
  maskAddress,
  maskName,
  maskPincode,
  normalizeMobile,
} from "@/lib/customer-details";
import {
  fillPartyCity,
  findPartyByMobile,
  getOrCreateParty,
} from "@/lib/party-accounts";

const lineSchema = z.object({
  productId: z.string(),
  productName: z.string(),
  unitPrice: z.number().nonnegative(),
  sizeQuantities: z.record(z.string(), z.number().int().positive()),
});

const payloadSchema = z.object({
  guestName: z.string().min(1, "Name is required"),
  guestMobile: z
    .string()
    .regex(/^\d{10}$/, "Enter a valid 10-digit mobile number"),
  guestAddress: z.string().min(3, "Address is required"),
  guestPincode: z
    .string()
    .regex(/^\d{6}$/, "Enter a valid 6-digit pincode"),
  note: z.string().max(500).optional().default(""),
  lines: z.array(lineSchema).min(1, "Cart is empty"),
});

export type PlaceOrderState = {
  error?: string;
  /** Mobile whose saved details can no longer be used; ask for them instead. */
  savedUnavailable?: string;
  fieldErrors?: {
    guestName?: string;
    guestMobile?: string;
    guestAddress?: string;
    guestPincode?: string;
  };
};

export type SavedDetails = { name: string; address: string; pincode: string };

export type CustomerLookup = {
  /** False when there is no party, or the team has deleted it. */
  hasAccount: boolean;
  /** Masked details, when the account has everything an order needs. */
  saved: SavedDetails | null;
};

/** The party's details, when it has everything an order needs. */
function savedDetails(party: Awaited<ReturnType<typeof findPartyByMobile>>) {
  const address = party?.address?.trim() ?? "";
  const pincode = party?.pincode?.trim() ?? "";
  if (!party || address.length < 3 || !/^\d{6}$/.test(pincode)) return null;
  return {
    name: party.ownerName,
    address,
    // The order shows the full place, as the pincode alone does not name it
    fullAddress: [address, party.city, party.state].filter(Boolean).join(", "),
    pincode,
  };
}

/**
 * Checkout is open to everyone, so a typed number must never reveal a dealer's
 * details: only a masked version leaves the server.
 */
export async function lookupCustomerAction(
  rawMobile: string,
): Promise<CustomerLookup> {
  const party = await findPartyByMobile(normalizeMobile(String(rawMobile)));
  const details = savedDetails(party);
  return {
    hasAccount: party !== null,
    saved: details && {
      name: maskName(details.name),
      address: maskAddress(details.address),
      pincode: maskPincode(details.pincode),
    },
  };
}

function makeOrderNumber(prefix: string) {
  const now = new Date();
  const ym = `${now.getFullYear()}${(now.getMonth() + 1)
    .toString()
    .padStart(2, "0")}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ym}-${rand}`;
}

export async function placeOrderAction(
  _prev: PlaceOrderState,
  formData: FormData,
): Promise<PlaceOrderState> {
  const mobile = normalizeMobile(formData.get("guestMobile")?.toString() ?? "");
  const useSaved = formData.get("useSaved") === "1";
  const savedParty = useSaved ? savedDetails(await findPartyByMobile(mobile)) : null;
  if (useSaved && !savedParty) {
    return {
      error: "We could not use your saved details. Please enter them below.",
      savedUnavailable: mobile,
    };
  }

  let parsed;
  try {
    parsed = payloadSchema.parse({
      guestName: savedParty?.name ?? (formData.get("guestName")?.toString().trim() || ""),
      guestMobile: mobile,
      guestAddress: savedParty?.fullAddress ?? (formData.get("guestAddress")?.toString().trim() || ""),
      guestPincode: savedParty?.pincode ?? (formData.get("guestPincode")?.toString().trim() || ""),
      note: formData.get("note")?.toString().trim() || "",
      lines: JSON.parse(formData.get("lines")?.toString() ?? "[]"),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      const fieldErrors: PlaceOrderState["fieldErrors"] = {};
      for (const issue of err.issues) {
        const field = issue.path[0] as string;
        if (
          field === "guestName" ||
          field === "guestMobile" ||
          field === "guestAddress" ||
          field === "guestPincode"
        ) {
          (fieldErrors as Record<string, string>)[field] = issue.message;
        }
      }
      if (Object.keys(fieldErrors).length > 0) {
        return { fieldErrors };
      }
    }
    return { error: "Your cart contents look invalid. Please try again." };
  }

  const gstRate = Number((await getSetting("gst.rate")) || "3");
  const prefix = (await getSetting("order.prefix")) || "BJ";

  const subtotal = parsed.lines.reduce((sum, l) => {
    const pieces = Object.values(l.sizeQuantities).reduce((a, b) => a + b, 0);
    return sum + pieces * l.unitPrice;
  }, 0);
  const totalPieces = parsed.lines.reduce(
    (sum, l) => sum + Object.values(l.sizeQuantities).reduce((a, b) => a + b, 0),
    0,
  );
  const gstAmount = +((subtotal * gstRate) / 100).toFixed(2);
  const total = +(subtotal + gstAmount).toFixed(2);

  // One transaction: the order and its party are saved together or not at all
  const order = await prisma.$transaction(async (tx) => {
    const partyId = await getOrCreateParty(tx, {
      name: parsed.guestName,
      mobile: parsed.guestMobile,
      address: savedParty?.address ?? parsed.guestAddress,
      pincode: parsed.guestPincode,
    });
    return tx.order.create({
      data: {
        orderNumber: makeOrderNumber(prefix),
        partyId,
        guestName: parsed.guestName,
        guestMobile: parsed.guestMobile,
        guestAddress: parsed.guestAddress,
        guestPincode: parsed.guestPincode,
        status: "PENDING",
        subtotal,
        gstRate,
        gstAmount,
        total,
        totalPieces,
        customerNote: parsed.note || null,
        items: {
          create: parsed.lines.map((l) => {
            const pieces = Object.values(l.sizeQuantities).reduce(
              (a, b) => a + b,
              0,
            );
            return {
              productName: l.productName,
              unitPrice: l.unitPrice,
              productId: l.productId,
              sizeQuantities: l.sizeQuantities,
              lineTotal: pieces * l.unitPrice,
              pieces,
            };
          }),
        },
        statusHistory: {
          create: {
            status: "PENDING",
            note: "Order placed",
          },
        },
      },
    });
  });

  revalidateTag("parties", {});
  after(async () => {
    try {
      if (order.partyId && (await fillPartyCity(order.partyId))) {
        revalidateTag("parties", {});
      }
    } catch (err) {
      // The order is already placed; admin can still add the city by hand
      console.error("Could not fill party city from pincode", err);
    }
  });

  redirect(`/customer/checkout/success?orderId=${order.id}`);
}
